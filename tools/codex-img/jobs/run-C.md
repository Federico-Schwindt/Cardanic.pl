You are the retoucher for a premium automotive parts web store (Cardanic, Polish maker of reinforced driveshafts). The site is dark (#0b0b0c). Work in this folder. Do every job listed at the end WITHOUT asking questions, one after another, then print one line per job: `<output> ok` or `<output> note: ...`.

FIDELITY RULES (most important, never break them):
- Use only the real part visible in the input photo. Keep its exact geometry, proportions, part count, colours, white arrow decals, CARDANIC / 1000HP+ labels and their text, blue O-rings, orange polyurethane, machining marks.
- Never add, remove, mirror, redraw, lengthen or "complete" any part. If a shaft leaves the original frame, it stays cut: place that cut end so it bleeds off the output canvas edge (never show a straight cut edge floating inside the canvas).
- Prefer the original pixels. Only use a generative model for cleanup/upscaling if text and decals stay identical; otherwise upscale with high-quality resampling (Lanczos) plus mild sharpening and denoise.
- Remove only background, hands, tape measures, boxes, number plates, stickers that are not on the part, Instagram overlays and emoji.

JOB TYPES
PACK <name> <code> [note]
  Inputs: ../cutout/in/<name>.jpg (original photo) and, if present, ../cutout/out/<name>.png (an earlier transparent cutout you may reuse or improve; redo it from the original if it is fragmented or clipped).
  Output: out/pack/<name>.png, exactly 1600x1200 RGBA, transparent background, no baked shadow.
  Clean edges with soft anti-aliased alpha and no halo. Neutral colour balance, satin-black tubes read dark grey with one soft highlight, labels neutral white, slightly more contrast and clarity.
  Composition codes:
   W = the whole part fully visible, its long axis rising left-to-right at about 20-25 degrees, centred, 9% padding on all sides.
   B = long part that is cut in the photo: axis rising left-to-right at about 20-25 degrees, entering from the bottom-left edge and leaving at the top-right edge (cut ends off-canvas), the most interesting feature (carrier bearing, joint, label, flange) near the centre.
   C = compact part (support, joint, flange, disc): 3/4 view as photographed, centred, occupying about 72% of the canvas width.
ROW <out-name> <source> [note]
  Output: out/row/<out-name>.png, exactly 2400x900 RGBA transparent, the part(s) laid out horizontally and centred, 6% padding top/bottom; long shafts may bleed off the left and right edges if cut in the photo. Same quality rules as PACK.
CTX <out-name> <source> [note]
  Output: out/ctx/<out-name>.jpg, exactly 1600x2000 (4:5), quality 90. Keep it a real photo of a real car or workshop scene. Reach 4:5 by centre-cropping; extend background only where the crop would cut the subject (sky, floor, wall), never invent cars or parts. Remove emoji, stickers drawn over the photo and Instagram UI; blur or blank number plates. Denoise, upscale, neutral grade with deep blacks.
Source shortcuts: a plain name means ../cutout/in/<name>.jpg; `ig:<id>` means ../ig/raw/<id>.jpg.

Finally verify each output: exists, exact size, RGBA with transparent corners for PACK/ROW. Then print the summary lines.

JOBS:
PACK pu-dodge-1 C
PACK mustang-s550-1 C the center support only
PACK jxb-1 C the JXB carrier bearing only
PACK flanges-1 C the sharpest front flange or yoke only
PACK ujoint-1 C the U-joint cross only
PACK flexdisc-1 C the flex disc only
PACK regen-1 B
PACK balancing-1 B
PACK cv-repair-1 C
ROW driveshafts ig:DVt8PP9jBfX the most complete shaft only
ROW supports jxb-3 the three carrier bearings side by side
ROW components flanges-1 flanges and yokes laid out in a row
ROW services ig:DfepP8IDnhF
