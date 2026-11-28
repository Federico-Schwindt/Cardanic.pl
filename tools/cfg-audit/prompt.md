You are auditing the custom driveshaft configurator of a concept e-commerce site for Cardanic (Polish maker of reinforced driveshafts, 1000HP+ builds). The client's priorities, in order: (1) the configurator must be EASY to use for a car enthusiast or workshop on phone and desktop, (2) the 3D visuals must be very faithful to real driveshaft hardware, (3) no bugs.

Read the code (read-only) in site/src/components/configurator/ (Configurator.tsx, Stage.tsx, steps.tsx, controls.tsx, SummaryBar.tsx, Review.tsx, Gauges.tsx, diagrams.tsx, state.ts, scene.ts, configurator.css), site/src/pages/custom.astro and packages/shared/src/{pricing.ts,schemas.ts,normalize.ts,critical-speed.ts}.

Attached images, in order:
1-2. Desktop 1440x900: landing and steps 1-8 (sheets A and B).
3. Phone 390x844: landing (poster with "View in 3D"), after the tap, and each step's panel.
4-5. Close-ups of the 3D viewer (front U-joint end, center bearing).
6-8. Real references: eBay BMW two-piece shaft (e1), a Cardanic BMW M3 G80 shaft with JXB carrier, a Cardanic custom two-piece shaft.

Deliver a markdown report (no preamble), max ~1200 words:
## Bugs
Numbered, each with: what happens, where (file + approximate line or component), how to fix. Include layout bugs visible in the screenshots (overlaps, truncation, wrong states), logic bugs in pricing/validation/state you can find in code, accessibility bugs (focus, labels, contrast, touch targets under 44 px).
## UX problems and fixes (ranked by impact on ease of use)
Concrete redesign instructions: step structure (are 8 steps right? merge/split?), defaults and smart presets (by car/OE), progressive disclosure for expert options, how the 3D stage should be framed on phone and desktop (the shaft currently looks tiny in a big empty stage), labels on the step tabs, the price/next bar, the review step, help text, error and warning presentation, what a first-time user needs to finish in under 2 minutes.
## 3D fidelity problems and fixes
Compare the viewer close-ups with the real references: geometry, proportions, materials, decals, lighting, camera. Name each part and the exact change (e.g. "U-joint cups: add 1.2 mm chamfer and a visible circlip gap at 2 o'clock"). Include camera/framing defaults and lighting recipe for a photographic look on a dark background.
## Top 15 changes
Ranked list, each implementable by a developer in this codebase (file + change).
