## Score

**Phone 7/10.** Search and Next are easy to find at 390 px. The preview takes 176 px before the first question, while the checks button loses its visible label.

**Desktop 7.5/10.** The four steps, price and primary action stay in view. A buyer can still reach the cart with an unanswered drivetrain question or a length confirmed for a different shaft.

## Bugs

1. **A suggested length counts as a measurement.** Open the shared 480 mm two-piece build and choose “Set length to 500 mm.” The split error clears and Add to cart becomes available. The buyer never said they measured 500 mm. Give quick fixes a separate update path that clears length confirmation. [fixes.ts:68](D:/Websites/cardanic.pl/site/src/components/configurator/fixes.ts:68) · [Configurator.tsx:284](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:284)

2. **Confirmation follows the buyer to another shaft.** Enter a rear shaft length, return to Vehicle and select Front shaft. Review accepts the rear measurement for the front shaft. Changing cars can also preserve the confirmed value. Keep the number for reference and require confirmation again when the car, drivetrain or shaft position changes. [Configurator.tsx:282](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:282) · [steps.tsx:200](D:/Websites/cardanic.pl/site/src/components/configurator/steps.tsx:200)

3. **The M3 drivetrain question is skippable.** Pick the G80, leave RWD and xDrive unanswered, then use Next or jump to Review. The previous build remains in place and confirming its length unlocks the cart. Route both paths to the drivetrain choices while the answer is pending. After RWD is selected, remove the “Transfer case to front diff” option for that car. [Configurator.tsx:322](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:322) · [Review.tsx:92](D:/Websites/cardanic.pl/site/src/components/configurator/Review.tsx:92) · [steps.tsx:200](D:/Websites/cardanic.pl/site/src/components/configurator/steps.tsx:200)

4. **Folding Hardware still discards an invalid entry.** Under Edit specifications, type `2` for gear ratio, then close the section. Its children unmount, the error disappears and Next works with the previous ratio. Keep the fields mounted inside the existing hidden disclosure body so Fix can reopen and focus the input. [steps.tsx:555](D:/Websites/cardanic.pl/site/src/components/configurator/steps.tsx:555) · [controls.tsx:289](D:/Websites/cardanic.pl/site/src/components/configurator/controls.tsx:289)

5. **Checks contradict the length error.** With `2700` in Measurements, desktop shows “Checks OK” beside “Fix overall length.” The phone shows the same green check. Include invalid drafts in the summary status and accessible label. [Configurator.tsx:270](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:270) · [SummaryBar.tsx:29](D:/Websites/cardanic.pl/site/src/components/configurator/SummaryBar.tsx:29)

## Remaining usability problems (ranked by impact)

1. **Shorten the known-car route.** Once the buyer confirms the measurement and hardware has no outstanding issues, offer “Confirm and review” with “Edit hardware” alongside it. Time car search through Add to cart on both devices with a measurement in hand. The screenshots and source do not establish a sub-two-minute finish.
2. **Make a warning lead to its cause.** On the three-piece shared build, tapping “1 note” opens gauges without explaining the weak second support. Show the support warning and its fix in that panel. On Review, place it ahead of the optional missing-car prompt.
3. **Put search first on phones.** Start with the existing 52 px preview bar. Keep Show 3D available and use the recovered space for car selection.
4. **Explain valid long measurements at entry.** From the 1,700 mm preset, typing `2400` only yields “Enter 300 to 2200 mm.” Offer “Use three-piece for 2400 mm” beside the field and retain the typed measurement.

## Copy issues

For the 480 mm build, replace “Move the split point” with “Two 250 mm sections need at least 500 mm overall.” Label preset power as a **target** and component capacity as a **guide rating**. Remove “workhorse for 1000HP+ builds.” Replace the demo quote success message “We reply by email” with “Quote request saved for this demo.”

## Top 8 changes

1. `Configurator.tsx`, `fixes.ts` — Require measurement confirmation after a length repair.
2. `Configurator.tsx` — Tie confirmation to the selected vehicle and shaft.
3. `Configurator.tsx`, `steps.tsx`, `Review.tsx` — Resolve drivetrain before ordering and filter shaft positions.
4. `steps.tsx` — Preserve folded numeric fields and their errors.
5. `SummaryBar.tsx`, `Configurator.tsx` — Show draft errors and actionable warning details.
6. `Configurator.tsx` — Offer direct Review when hardware checks pass.
7. `Configurator.tsx`, `configurator.css` — Start phones with the compact preview.
8. `steps.tsx`, `critical-speed.ts` — Offer a three-piece transition for long measurements and explain impossible splits.