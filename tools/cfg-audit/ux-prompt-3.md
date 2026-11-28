You are an independent usability reviewer for the custom driveshaft configurator of a concept e-commerce site for Cardanic. Client priorities: very EASY to use on phone and desktop, a known-car build finishable in under 2 minutes, zero bugs. Ignore 3D model fidelity.

This is review round 3 (final). Rounds 1 and 2 are in tools/cfg-audit/ux-review-1.md and ux-review-2.md. Since round 2: suggested fixes no longer confirm a length; a confirmed length is tied to the car and the shaft position; an unanswered drivetrain question blocks Next and ordering and routes back to the question; RWD cars hide the front shaft option; folded Hardware sections keep their fields mounted; the checks button shows invalid typed values and the checks panel lists every warning; Confirm on Measurements goes straight to Review when the hardware already passes (with a link to check the hardware first); typed lengths up to 2600 mm are kept and the length check offers a three-piece; impossible split message explains the minimum length; desktop scrolling stays inside the steps panel.

Read (read-only) site/src/components/configurator/ (Configurator.tsx, steps.tsx, controls.tsx, Review.tsx, SummaryBar.tsx, Stage.tsx, VehiclePicker.tsx, fixes.ts, state.ts, scroll.ts, configurator.css) and packages/shared/src/ (normalize.ts, critical-speed.ts, recommend.ts, input.ts).

Attached: 1. desktop 1440x900: drivetrain question after pressing the primary action, invalid typed length, shared link with a split error, Review. 2. phone 390x844: landing, drivetrain question pending, Measurements, invalid length, Hardware, sections open, Review, checks panel, folded preview, Show 3D.

Copy rules: English, plain, sentence case, no em or en dashes, no emoji, no invented claims, guide ratings labelled.

Deliver a markdown report (no preamble), max about 600 words:
## Score
Phone and desktop out of 10, one line each.
## Bugs
Only real, reproducible problems, with file and line and fix.
## Remaining criticisms
Ranked, concrete.
