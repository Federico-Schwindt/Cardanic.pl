"""B-rep helpers for the configurator parts (build123d / OCCT 8). Millimetres everywhere; the shaft axis is +X.

Pieces are collected as Piece(shape, mat, ...) and tessellated with exact surface normals: every B-rep face is meshed
on its own and its vertex normals come from the analytic surface, so fillets shade round, machined planes stay dead
flat and edges between faces stay crisp. Coincident vertices whose normals agree are welded afterwards.
"""
from __future__ import annotations

import math
from dataclasses import dataclass, field

import numpy as np
from build123d import (Axis, Box, BuildLine, BuildPart, BuildSketch, Circle, Cylinder, Face, Location, Locations,
                       Mode, Plane, Polyline, Pos, Rot, Solid, Sphere, Torus, Vector, Wire, extrude, fillet, make_face,
                       revolve, Compound)
from OCP.BRep import BRep_Tool
from OCP.BRepLib import BRepLib_ToolTriangulatedShape
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.TopAbs import TopAbs_FACE, TopAbs_REVERSED
from OCP.TopExp import TopExp_Explorer
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS

TAU = 2 * math.pi
FAILS = []                 # labels of fillets that could not be built (callers may try another construction)


# ------------------------------------------------------------------------------------------------ profiles
def round_profile(pts, radii, n_min=2, seg=0.6):
    """Closed polyline [(x, r)] with a fillet of radii[i] (mm, 0 = sharp) at every corner, as a dense point list
    (arcs sampled every `seg` mm, at least n_min steps). Used for turned parts: revolving a polyline of short
    segments gives conical bands that tessellate cleanly and shade smoothly once normals are welded."""
    out = []
    N = len(pts)
    for i in range(N):
        B = np.array(pts[i], float)
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        A = np.array(pts[i - 1], float)
        C = np.array(pts[(i + 1) % N], float)
        ab, cb = np.linalg.norm(A - B), np.linalg.norm(C - B)
        if r <= 0 or ab < 1e-6 or cb < 1e-6:
            out.append(tuple(B))
            continue
        u, v = (A - B) / ab, (C - B) / cb
        ang = math.acos(max(-1.0, min(1.0, float(u @ v))))
        if ang > math.pi - 1e-3:
            out.append(tuple(B))
            continue
        t = r / math.tan(ang / 2)
        t = min(t, ab * 0.49, cb * 0.49)
        rr = t * math.tan(ang / 2)
        p1, p2 = B + u * t, B + v * t
        bis = (u + v) / np.linalg.norm(u + v)
        c = B + bis * (rr / math.sin(ang / 2))
        a1 = math.atan2(*(p1 - c)[::-1])
        a2 = math.atan2(*(p2 - c)[::-1])
        da = (a2 - a1 + math.pi) % TAU - math.pi
        n = max(n_min, int(math.ceil(abs(da) * rr / seg)))
        for k in range(n + 1):
            a = a1 + da * k / n
            out.append((c[0] + rr * math.cos(a), c[1] + rr * math.sin(a)))
    # drop near-duplicates
    clean = [out[0]]
    for p in out[1:]:
        if math.dist(p, clean[-1]) > 1e-4:
            clean.append(p)
    if math.dist(clean[0], clean[-1]) < 1e-4:
        clean.pop()
    return clean


def profile_face(pts, radii=0.0, plane=None):
    """Closed polyline face [(u, v)] on `plane` (default XY) with true circular fillets of radii[i] at its corners
    (clamped to fit the adjacent segments)."""
    pl = plane or Plane.XY
    pts = [(float(x), float(r)) for x, r in pts]
    n = len(pts)
    rr = list(radii) if isinstance(radii, (list, tuple)) else [float(radii)] * n
    with BuildSketch(pl) as sk:
        with BuildLine():
            Polyline(*pts, close=True)
        make_face()
    face = sk.sketch.faces()[0]
    groups = {}
    for k in range(n):
        if rr[k] <= 0:
            continue
        a, b, c = np.array(pts[k - 1]), np.array(pts[k]), np.array(pts[(k + 1) % n])
        lim = 0.45 * min(np.linalg.norm(a - b), np.linalg.norm(c - b))
        u, v = (a - b), (c - b)
        cosang = float(u @ v / (np.linalg.norm(u) * np.linalg.norm(v) + 1e-12))
        if cosang < -0.9995:
            continue
        ang = math.acos(max(-1.0, min(1.0, cosang)))
        rmax = lim * math.tan(ang / 2)
        r = round(min(rr[k], rmax * 0.98), 4)
        if r > 1e-3:
            groups.setdefault(r, []).append(pl.from_local_coords(Vector(*pts[k], 0)) if plane else Vector(*pts[k], 0))
    for r, ps in sorted(groups.items(), reverse=True):
        vs = [v for v in face.vertices() if any((Vector(v.X, v.Y, v.Z) - p).length < 1e-5 for p in ps)]
        if vs:
            try:
                face = face.fillet_2d(r, vs)
            except Exception:
                for v in vs:
                    try:
                        cand = min(face.vertices(), key=lambda q: (Vector(q.X, q.Y, q.Z) - Vector(v.X, v.Y, v.Z)).length)
                        face = face.fillet_2d(r * 0.7, [cand])
                    except Exception:
                        pass
    return face


def revolve_x(pts, radii=0.0, angle=360.0, n_min=2, seg=0.6):
    """Solid of revolution about +X from a closed (x, r) profile (r >= 0), corners rounded with true arcs."""
    pts = [(x, max(r, 0.0)) for x, r in pts]
    face = profile_face(pts, radii) if radii else profile_face(pts, 0.0)
    return Solid.revolve(face, angle, Axis.X)


def revolve_smooth(pts, angle=360.0):
    """Like revolve_x, but the profile is a B-spline through the points (for bellows and smooth swages)."""
    from build123d import Spline, Line
    with BuildPart() as bp:
        with BuildSketch(Plane.XY):
            with BuildLine():
                Spline(*pts[1:-1])
                Line(pts[-2], pts[-1])
                Line(pts[-1], pts[0])
                Line(pts[0], pts[1])
            make_face()
        revolve(axis=Axis.X, revolution_arc=angle)
    return bp.part


def ring(r_in, r_out, x0, x1, fil=0.0):
    """Washer / band about X from x0 to x1."""
    return revolve_x([(x0, r_in), (x1, r_in), (x1, r_out), (x0, r_out)], fil)


def cyl_x(r, x0, x1):
    return Solid.make_cylinder(r, x1 - x0, Plane(origin=(x0, 0, 0), x_dir=(0, 1, 0), z_dir=(1, 0, 0)))


def cyl_axis(r, p0, p1):
    """Cylinder of radius r from point p0 to p1."""
    p0, p1 = Vector(*p0), Vector(*p1)
    d = p1 - p0
    return Solid.make_cylinder(r, d.length, Plane(origin=p0, z_dir=d.normalized()))


def hex_x(af, x0, x1, chamfer=(True, True), phase=0.0):
    """Hex (across flats af) about +X from x0 to x1, with the 30-degree turned chamfer on the chosen ends."""
    rc = af / math.sqrt(3)
    pts = [(rc * math.cos(math.radians(phase + 30 + 60 * i)), rc * math.sin(math.radians(phase + 30 + 60 * i)))
           for i in range(6)]
    pl = Plane(origin=(x0, 0, 0), x_dir=(0, 1, 0), z_dir=(1, 0, 0))
    with BuildPart() as bp:
        with BuildSketch(pl):
            with BuildLine():
                Polyline(*pts, close=True)
            make_face()
        extrude(amount=x1 - x0)
    h = bp.part
    if any(chamfer):
        c = min((rc - af / 2 + 0.25) * math.tan(math.radians(30)) * 2.2, 0.38 * (x1 - x0))
        r0 = af / 2 - 0.25
        prof = [(x0, 0)]
        prof += [(x0, r0), (x0 + c, rc + 0.05)] if chamfer[0] else [(x0, rc + 0.05)]
        prof += [(x1 - c, rc + 0.05), (x1, r0)] if chamfer[1] else [(x1, rc + 0.05)]
        prof += [(x1, 0)]
        h = h & revolve_x(prof)
    return h


def about_x_to(shape_about_x, origin, direction, spin=0.0):
    """Move a solid authored about +X (origin at 0) so that +X points along `direction` from `origin`; `spin` turns
    it about its own axis first (degrees)."""
    s = shape_about_x.rotate(Axis.X, spin) if spin else shape_about_x
    s = s.rotate(Axis.Y, -90)          # +X -> +Z
    d = Vector(*direction).normalized()
    return s.moved(Location(Plane(origin=Vector(*origin), z_dir=d)))


# ------------------------------------------------------------------------------------------------ pieces
@dataclass
class Piece:
    shape: object
    mat: str                   # default glTF material name for every face
    lin: float = 0.02          # linear deflection, mm (full set; the lite set multiplies it)
    ang: float = 0.2           # angular deflection, rad
    classify: object = None    # optional fn(face_info) -> material name or None (keeps `mat`)
    uv: dict | None = None     # {'origin': (x,y,z), 'axis': (x,y,z), 'size': mm}: planar cap UVs across one diameter
    name: str = ''
    lite_scale: float = 2.2    # deflection multiplier for the phone set
    xform: object = None       # optional 3x4 numpy [R | t]: the shape is authored (and classified) in its own frame
    min_size: float = 0.35     # smallest triangle edge the mesher may create, mm
    weld_deg: float = 2.0      # normals of coincident vertices closer than this are averaged (soft creases)
    meta: dict = field(default_factory=dict)


@dataclass
class FaceInfo:
    kind: str                  # PLANE, CYLINDER, CONE, SPHERE, TORUS, BSPLINE, OTHER
    center: tuple              # area centroid
    normal: tuple | None       # plane normal (outward), or None
    axis: tuple | None         # cylinder / cone axis direction
    loc: tuple | None          # cylinder / cone axis point
    radius: float | None       # cylinder / sphere / torus major radius
    area: float


def face_info(f):
    from OCP.BRepAdaptor import BRepAdaptor_Surface
    from OCP.GeomAbs import GeomAbs_Plane, GeomAbs_Cylinder, GeomAbs_Cone, GeomAbs_Sphere, GeomAbs_Torus
    from OCP.GProp import GProp_GProps
    from OCP.BRepGProp import BRepGProp
    s = BRepAdaptor_Surface(f)
    t = s.GetType()
    g = GProp_GProps()
    BRepGProp.SurfaceProperties_s(f, g)
    c = g.CentreOfMass()
    center = (c.X(), c.Y(), c.Z())
    rev = f.Orientation() == TopAbs_REVERSED
    if t == GeomAbs_Plane:
        pl = s.Plane()
        d = pl.Axis().Direction()
        n = (d.X(), d.Y(), d.Z())
        if rev:
            n = (-n[0], -n[1], -n[2])
        return FaceInfo('PLANE', center, n, None, None, None, g.Mass())
    if t in (GeomAbs_Cylinder, GeomAbs_Cone):
        ax = (s.Cylinder() if t == GeomAbs_Cylinder else s.Cone()).Axis()
        d, p = ax.Direction(), ax.Location()
        r = s.Cylinder().Radius() if t == GeomAbs_Cylinder else None
        return FaceInfo('CYLINDER' if t == GeomAbs_Cylinder else 'CONE', center, None, (d.X(), d.Y(), d.Z()),
                        (p.X(), p.Y(), p.Z()), r, g.Mass())
    if t == GeomAbs_Sphere:
        return FaceInfo('SPHERE', center, None, None, None, s.Sphere().Radius(), g.Mass())
    if t == GeomAbs_Torus:
        tor = s.Torus()
        d, p = tor.Axis().Direction(), tor.Axis().Location()
        return FaceInfo('TORUS', center, None, (d.X(), d.Y(), d.Z()), (p.X(), p.Y(), p.Z()), tor.MajorRadius(), g.Mass())
    return FaceInfo('OTHER', center, None, None, None, None, g.Mass())


def tessellate(shape, lin, ang, classify=None, default='mat', min_size=0.35):
    """{material: (verts[N,3], normals[N,3], tris[M,3])}: analytic normals, every face meshed on its own. min_size
    (mm) stops OCCT from shredding small fillets on large turned radii into thousands of slivers."""
    from OCP.gp import gp_Dir
    from OCP.BRepTools import BRepTools
    from OCP.IMeshTools import IMeshTools_Parameters
    BRepTools.Clean_s(shape.wrapped)
    prm = IMeshTools_Parameters()
    prm.Deflection = lin
    prm.Angle = ang
    prm.MinSize = min_size
    prm.InParallel = True
    BRepMesh_IncrementalMesh(shape.wrapped, prm)
    out = {}
    exp = TopExp_Explorer(shape.wrapped, TopAbs_FACE)
    while exp.More():
        f = TopoDS.Face(exp.Current())
        exp.Next()
        loc = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(f, loc)
        if tri is None:
            continue
        mat = default
        if classify is not None:
            m = classify(face_info(f))
            if m:
                mat = m
        if not tri.HasNormals():
            BRepLib_ToolTriangulatedShape.ComputeNormals_s(f, tri)
        tr = loc.Transformation()
        rev = f.Orientation() == TopAbs_REVERSED
        n = tri.NbNodes()
        pv = np.empty((n, 3))
        nv = np.empty((n, 3))
        for i in range(1, n + 1):
            p = tri.Node(i).Transformed(tr)
            pv[i - 1] = (p.X(), p.Y(), p.Z())
            d = tri.Normal(i)
            if abs(d.X()) + abs(d.Y()) + abs(d.Z()) > 1e-9:
                dd = gp_Dir(d.X(), d.Y(), d.Z()).Transformed(tr)
                nv[i - 1] = (dd.X(), dd.Y(), dd.Z())
            else:
                nv[i - 1] = (0.0, 0.0, 0.0)
        if rev:
            nv = -nv
        m = tri.NbTriangles()
        tv = np.empty((m, 3), np.int64)
        for i in range(1, m + 1):
            a, b, c = tri.Triangle(i).Get()
            tv[i - 1] = (a - 1, b - 1, c - 1)
        fn = np.cross(pv[tv[:, 1]] - pv[tv[:, 0]], pv[tv[:, 2]] - pv[tv[:, 0]])
        bad = np.linalg.norm(nv, axis=1) < 0.5
        if bad.any():          # degenerate surface points (apex of a cone): use the face normal of a neighbour
            acc = np.zeros_like(nv)
            for k in range(3):
                np.add.at(acc, tv[:, k], fn)
            nv[bad] = acc[bad] / (np.linalg.norm(acc[bad], axis=1, keepdims=True) + 1e-12)
            if rev:
                nv[bad] = -nv[bad]
        vn = nv[tv[:, 0]] + nv[tv[:, 1]] + nv[tv[:, 2]]
        if (np.einsum('ij,ij->i', fn, vn) < 0).mean() > 0.5:
            tv = tv[:, [0, 2, 1]]
        lst = out.setdefault(mat, [[], [], [], 0])
        lst[0].append(pv)
        lst[1].append(nv)
        lst[2].append(tv + lst[3])
        lst[3] += n
    return {k: (np.vstack(v[0]), np.vstack(v[1]), np.vstack(v[2])) for k, v in out.items()}


def weld(V, N, T, angle_deg=1.0, pos_tol=1e-3):
    """Merge coincident vertices whose normals agree within angle_deg (averaging them). Splits stay where faces
    meet at a real edge."""
    if len(V) == 0:
        return V, N, T
    key = np.round(V / pos_tol).astype(np.int64)
    order = np.lexsort((key[:, 2], key[:, 1], key[:, 0]))
    ks = key[order]
    new_id = np.empty(len(V), np.int64)
    cos_t = math.cos(math.radians(angle_deg))
    outV, outN, outC = [], [], []
    i = 0
    nV = len(V)
    while i < nV:
        j = i + 1
        while j < nV and (ks[j] == ks[i]).all():
            j += 1
        group = order[i:j]
        reps = []          # (index into out, normal sum)
        for g in group:
            n = N[g]
            for rid in reps:
                if outN[rid] @ n / (np.linalg.norm(outN[rid]) + 1e-12) > cos_t:
                    outN[rid] = outN[rid] + n
                    new_id[g] = rid
                    break
            else:
                outV.append(V[g])
                outN.append(n.copy())
                new_id[g] = len(outV) - 1
                reps.append(len(outV) - 1)
        i = j
    outV = np.array(outV)
    outN = np.array(outN)
    outN /= np.linalg.norm(outN, axis=1, keepdims=True) + 1e-12
    T2 = new_id[T]
    keep = (T2[:, 0] != T2[:, 1]) & (T2[:, 1] != T2[:, 2]) & (T2[:, 0] != T2[:, 2])
    return outV, outN, T2[keep]


def piece_mesh(p: Piece, lite=False):
    """{material: (V, N, T)} for a piece, normals welded across smooth face seams."""
    s = p.lite_scale if lite else 1.0
    res = tessellate(p.shape, p.lin * s, min(p.ang * math.sqrt(s), 0.75), p.classify, p.mat, p.min_size * math.sqrt(s))
    out = {}
    for k, (V, N, T) in res.items():
        if p.xform is not None:
            R, t = np.asarray(p.xform)[:, :3], np.asarray(p.xform)[:, 3]
            V, N = V @ R.T + t, N @ R.T
        out[k] = weld(V, N, T, p.weld_deg)
    return out


def rot_x(deg):
    a = math.radians(deg)
    return np.array([[1, 0, 0], [0, math.cos(a), -math.sin(a)], [0, math.sin(a), math.cos(a)]])


def rot_z(deg):
    a = math.radians(deg)
    return np.array([[math.cos(a), -math.sin(a), 0], [math.sin(a), math.cos(a), 0], [0, 0, 1]])


def xform(R, t=(0.0, 0.0, 0.0)):
    return np.hstack([np.asarray(R, float), np.asarray(t, float).reshape(3, 1)])


def bbox(shape):
    b = shape.bounding_box()
    return (b.min.X, b.min.Y, b.min.Z), (b.max.X, b.max.Y, b.max.Z)


# ------------------------------------------------------------------------------------------------ fillet helpers
def _faces_compound(shape):
    return Compound(shape.faces())


def junction_edges(result, a, b, tol=2e-3):
    """Edges of `result` that lie on the surface of both `a` and `b` (the seams a boolean of a and b created)."""
    fa, fb = _faces_compound(a), _faces_compound(b)
    out = []
    for e in result.edges():
        p = e.position_at(0.5)
        from build123d import Vertex
        v = Vertex(p.X, p.Y, p.Z)
        if v.distance_to(fa) < tol and v.distance_to(fb) < tol:
            out.append(e)
    return out


def edges_on(result, a, tol=2e-3):
    """Edges of `result` lying on the surface of `a`."""
    from build123d import Vertex
    fa = _faces_compound(a)
    return [e for e in result.edges() if Vertex(*tuple(e.position_at(0.5))).distance_to(fa) < tol]


def try_fillet(shape, edges, radii, label=''):
    """Fillet `edges` with the first radius that works; returns the shape unchanged if none does."""
    edges = sharp(shape, edges)
    if not edges:
        return shape
    for r in radii:
        try:
            out = shape.fillet(r, edges)
            if out.is_valid:
                return out
        except Exception:
            pass
    # one by one as a last resort
    s = shape
    ok = 0
    for e in edges:
        for r in radii:
            try:
                # find the same edge on the current shape by position
                p = e.position_at(0.5)
                cand = min(s.edges(), key=lambda q: (q.position_at(0.5) - p).length)
                s2 = s.fillet(r, [cand])
                if s2.is_valid:
                    s = s2
                    ok += 1
                    break
            except Exception:
                continue
    print(f'  fillet {label}: group failed, {ok}/{len(edges)} edges filleted singly', flush=True)
    return s


def _edge_face_map(shape):
    from OCP.collections import IndexedDataMap_TopoDS_Shape_List_TopoDS_Shape_TopTools_ShapeMapHasher as TopTools_IndexedDataMapOfShapeListOfShape
    from OCP.TopExp import TopExp
    from OCP.TopAbs import TopAbs_EDGE
    m = TopTools_IndexedDataMapOfShapeListOfShape()
    TopExp.MapShapesAndAncestors_s(shape.wrapped, TopAbs_EDGE, TopAbs_FACE, m)
    return m


def dihedral_deg(shape, edge, m=None):
    """Angle between the normals of the two faces meeting at `edge` (at its midpoint); 0 for tangent seams."""
    from build123d import Face
    m = m or _edge_face_map(shape)
    try:
        lst = m.FindFromKey(edge.wrapped)
    except Exception:
        return 180.0
    faces = []
    for f in lst:
        faces.append(Face(TopoDS.Face(f)))
    if len(faces) < 2:
        return 180.0
    p = edge.position_at(0.5)
    try:
        n1 = faces[0].normal_at(p)
        n2 = faces[1].normal_at(p)
    except Exception:
        return 180.0
    d = max(-1.0, min(1.0, n1.dot(n2)))
    return math.degrees(math.acos(d))


def sharp(shape, edges, min_deg=6.0):
    """Drop tangent seams (fillets on them fail) and duplicates."""
    m = _edge_face_map(shape)
    out, seen = [], set()
    for e in edges:
        h = e.wrapped.__hash__()
        if h in seen:
            continue
        seen.add(h)
        if dihedral_deg(shape, e, m) >= min_deg:
            out.append(e)
    return out


def fillet_multi(shape, groups, label=''):
    """One OCCT fillet operation with per-group radii [(edges, r), ...]; tangent seams are dropped. On failure the
    radii are scaled down (0.7, 0.45) before giving up (returns the input)."""
    from OCP.BRepFilletAPI import BRepFilletAPI_MakeFillet
    from build123d import Solid
    groups = [(sharp(shape, list(es)), r) for es, r in groups]
    groups = [(es, r) for es, r in groups if es]
    if not groups:
        return shape
    for k in (1.0, 0.7, 0.45):
        try:
            mk = BRepFilletAPI_MakeFillet(shape.wrapped)
            for es, r in groups:
                for e in es:
                    mk.Add(r * k, e.wrapped)
            mk.Build()
            if not mk.IsDone():
                continue
            sols = Compound(mk.Shape()).solids()
            out = sols[0] if len(sols) == 1 else Compound(sols)
            if out.is_valid:
                if k < 1.0:
                    print(f'  fillet {label}: radii scaled x{k}', flush=True)
                return out
        except Exception:
            continue
    print(f'  fillet {label}: FAILED ({sum(len(e) for e, _ in groups)} edges)', flush=True)
    FAILS.append(label)
    return shape


def safe_fillet(shape, groups, label='', scales=(1.0, 0.7, 0.45)):
    """fillet_multi in a child process (OCCT can segfault on awkward chains); returns the input on any failure."""
    import json as _json
    import os as _os
    import subprocess as _sp
    import sys as _sys
    import tempfile as _tf
    from build123d import export_brep, import_brep
    groups = [(sharp(shape, list(es)), r) for es, r in groups]
    groups = [(es, r) for es, r in groups if es]
    if not groups:
        return shape
    d = _tf.mkdtemp(prefix='fil_')
    src, spec, dst = _os.path.join(d, 'in.brep'), _os.path.join(d, 'spec.json'), _os.path.join(d, 'out.brep')
    export_brep(shape, src)
    _json.dump(dict(groups=[[[list(tuple(e.position_at(0.5))) for e in es], r] for es, r in groups],
                    scales=list(scales)), open(spec, 'w'))
    worker = _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), 'fillet_worker.py')
    r = _sp.run([_sys.executable, worker, src, spec, dst], capture_output=True, text=True)
    if r.returncode == 0 and _os.path.exists(dst):
        out = import_brep(dst)
        sols = out.solids() if hasattr(out, 'solids') else [out]
        res = sols[0] if len(sols) == 1 else out
        if 'SCALE 1.0' not in r.stdout:
            print(f'  fillet {label}: {r.stdout.strip()}', flush=True)
        return res
    print(f'  fillet {label}: FAILED (code {r.returncode}, {sum(len(e) for e, _ in groups)} edges)', flush=True)
    FAILS.append(label)
    return shape
