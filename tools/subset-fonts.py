"""Slim the self-hosted variable fonts: limit axes to what the site uses and keep only the glyphs it needs.

python tools/subset-fonts.py   ->  site/src/assets/fonts/{archivo-latin,archivo-pl,mono-latin}.woff2
Archivo: wght 400-800, wdth 100-125. Polish letters live in a tiny separate file (unicode-range), so it is
only fetched on pages that show them (the footer address).
"""
import os
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer
from fontTools import subset

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FS = os.path.join(ROOT, 'node_modules', '@fontsource-variable')
OUT = os.path.join(ROOT, 'site', 'src', 'assets', 'fonts')
os.makedirs(OUT, exist_ok=True)

LATIN = 'U+0020-007E,U+00A0-00FF,U+0131,U+0152-0153,U+02C6,U+02DA,U+02DC,U+2013-2014,U+2018-201E,U+2022,U+2026,U+2039-203A,U+20AC,U+2122,U+2190-2193,U+2212'
POLISH = 'U+0104-0107,U+0118-0119,U+0141-0144,U+015A-015B,U+0179-017C'
MONO = 'U+0020-007E,U+00B7,U+00D7,U+20AC,U+2192'


def unicodes(spec):
    out = []
    for part in spec.split(','):
        part = part.replace('U+', '')
        if '-' in part:
            a, b = part.split('-')
            out.extend(range(int(a, 16), int(b, 16) + 1))
        else:
            out.append(int(part, 16))
    return out


def build(src, dst, axes, spec):
    font = TTFont(src, lazy=False)
    if axes:
        try:
            font = instancer.instantiateVariableFont(font, axes)
        except Exception as e:  # some woff2 builds trip the instancer; keep full axes then
            print('  axes kept for', os.path.basename(src), type(e).__name__)
            font = TTFont(src, lazy=False)
    opts = subset.Options()
    opts.flavor = 'woff2'
    opts.layout_features = ['kern', 'liga', 'calt', 'tnum', 'zero', 'ss01', 'case']
    opts.notdef_outline = True
    opts.name_IDs = [1, 2, 3, 4, 6]
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=unicodes(spec))
    sub.subset(font)
    subset.save_font(font, dst, opts)
    print(os.path.basename(dst), os.path.getsize(src) // 1024, 'KB ->', os.path.getsize(dst) // 1024, 'KB')


A = os.path.join(FS, 'archivo', 'files')
M = os.path.join(FS, 'jetbrains-mono', 'files')
build(os.path.join(A, 'archivo-latin-wdth-normal.woff2'), os.path.join(OUT, 'archivo-latin.woff2'), {'wght': (400, 800), 'wdth': (100, 125)}, LATIN)
build(os.path.join(A, 'archivo-latin-ext-wdth-normal.woff2'), os.path.join(OUT, 'archivo-pl.woff2'), {'wght': (400, 800), 'wdth': (100, 125)}, POLISH)
# JetBrains Mono stays on fontsource (latin file only, ~40 KB): its woff2 does not survive fontTools subsetting
