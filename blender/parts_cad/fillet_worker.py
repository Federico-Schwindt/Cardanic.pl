"""Child process for cadlib.safe_fillet: OCCT's fillet builder can crash the interpreter on awkward edge chains, so
risky fillets run here. argv: in.brep spec.json out.brep. spec = {"groups": [[[[x, y, z], ...], r], ...],
"scales": [1.0, 0.7, 0.45]}. Edges are found again by their midpoints."""
import json
import sys

from build123d import Compound, import_brep, export_brep
from OCP.BRepFilletAPI import BRepFilletAPI_MakeFillet


def main():
    src, spec_path, dst = sys.argv[1:4]
    shape = import_brep(src)
    spec = json.load(open(spec_path))
    edges = shape.edges()
    mids = [e.position_at(0.5) for e in edges]
    groups = []
    for pts, r in spec['groups']:
        sel = []
        for p in pts:
            best, bd = None, 1e9
            for e, m in zip(edges, mids):
                d = ((m.X - p[0]) ** 2 + (m.Y - p[1]) ** 2 + (m.Z - p[2]) ** 2) ** 0.5
                if d < bd:
                    best, bd = e, d
            if best is not None and bd < 1e-3:
                sel.append(best)
        if sel:
            groups.append((sel, r))
    for k in spec.get('scales', [1.0, 0.7, 0.45]):
        mk = BRepFilletAPI_MakeFillet(shape.wrapped)
        for es, r in groups:
            for e in es:
                mk.Add(r * k, e.wrapped)
        try:
            mk.Build()
        except Exception:
            continue
        if not mk.IsDone():
            continue
        sols = Compound(mk.Shape()).solids()
        out = sols[0] if len(sols) == 1 else Compound(sols)
        if out.is_valid:
            export_brep(out, dst)
            print(f'SCALE {k}')
            return 0
    return 3


if __name__ == '__main__':
    sys.exit(main())
