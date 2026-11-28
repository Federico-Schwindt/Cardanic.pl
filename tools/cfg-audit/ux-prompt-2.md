You are an independent usability reviewer for the custom driveshaft configurator of a concept e-commerce site for Cardanic (Polish maker of reinforced driveshafts). Client priorities: very EASY to use on phone and desktop, a known-car build finishable in under 2 minutes, zero bugs. Ignore 3D model fidelity (handled elsewhere): judge usability, layout, copy, accessibility and logic only.

This is review round 2. Round 1 is in tools/cfg-audit/ux-review-1.md. Since then: an explicit length confirmation gates the cart (Confirm button on Measurements, and a confirm card on Review; typing or sliding a length also confirms it); invalid typed drafts now show in the action bar as "Fix overall length" and survive folding a section; cars with two drivetrains (RWD / xDrive) ask which one before choosing a starting point; edited fields and the confirmed length persist across reloads; the Hardware status message comes from validation; prices update instantly; the phone action bar is sticky inside the configurator (not over the footer); the folded phone preview is inert; Show 3D moves the page so the visible field stays visible; phones load three.js only on request or after a build-changing option control; labels are sentence case; input borders meet 3:1; copy fixes ("best value", reply-time promise, duplicate-charge line, OE spelled out).

Read (read-only) site/src/components/configurator/ (Configurator.tsx, steps.tsx, controls.tsx, Review.tsx, SummaryBar.tsx, Stage.tsx, VehiclePicker.tsx, fixes.ts, state.ts, configurator.css), site/src/pages/custom.astro and packages/shared/src/ (normalize.ts, critical-speed.ts, recommend.ts, input.ts).

Attached screenshots, in order:
1. Desktop 1440x900: M3 G80 picked (drivetrain question), RWD chosen, Measurements with an invalid typed length after pressing the primary action, Hardware with sections open.
2. Desktop: Review of a shared link with a split error (two-piece at 480 mm) and its fixes, Review of a shared three-piece link with a weak second carrier, Review of a confirmed build, the Help menu.
3. Phone 390x844: landing, drivetrain question, RWD chosen, Measurements, invalid length, Hardware, Hardware sections open, Review, checks row, Help menu.
4. Phone: preview folded while scrolling, preview opened with Show 3D, end of Review (bar above the footer), Hardware via the step bar.

Copy rules: English, plain, sentence case, no em or en dashes in visible text, no emoji, no invented claims, power figures labelled as guide ratings.

Deliver a markdown report (no preamble), max about 800 words:
## Score
Usability score out of 10 for phone and for desktop, one line each with the main reason.
## Bugs
Numbered: what happens, where (file and approximate line), how to fix. Only real, reproducible problems.
## Remaining usability problems (ranked by impact)
Concrete, implementable fixes for this codebase.
## Copy issues
## Top 8 changes
Ranked, each with file and change.
