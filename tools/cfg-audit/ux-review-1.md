## Score

**Phone 6/10.** Car search and the fixed Next button are easy to find. The sticky preview crowds the form, and an invalid length still gets a green check.

**Desktop 7/10.** Four named steps and a persistent price bar make the route clear. A buyer can still order a preset length without confirming it. The screenshots and code do not establish a completion time under two minutes.

## Bugs

1. **An unconfirmed length can reach the cart.** Jump from Vehicle to Review and “Ready to add to the cart” appears alongside “Length not confirmed yet.” Merely visiting Measurements counts as confirmation. Store the confirmed millimetre value, clear it when the length or car changes, and use it to gate both cart buttons. Keep quotes available. [Configurator.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:431) · [Review.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/Review.tsx:88)
2. **The field and checks disagree.** In both invalid-length screenshots, Next correctly keeps `2700` visible, but the green check evaluates `1700`. Clearing a required field restores the previous value on blur. Closing a Hardware disclosure unmounts its invalid field and removes the navigation block. Retain raw drafts above disclosures, commit on blur or Enter, and have the bar say “Fix overall length” while invalid. [controls.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/controls.tsx:244) · [SummaryBar.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/SummaryBar.tsx:57)
3. **A known-car match can select the wrong drivetrain.** The catalog lists the BMW M3 G80 as “RWD / xDrive,” but selecting it applies the xDrive preset. An OE result also discards its matched product before preset selection. Carry the product through selection and ask for drivetrain only on ambiguous matches. [VehiclePicker.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/VehiclePicker.tsx:24) · [state.ts](D:/Websites/cardanic.pl/site/src/components/configurator/state.ts:239)
4. **Reload loses measurement protection.** The draft restores values and visited steps, but omits the fields the buyer edited. Picking another preset after reload can overwrite a measured length. Persist and restore those field names. [Configurator.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:144)
5. **Hardware can claim an under-rated build is covered.** A flex disc has an 800 HP guide rating. At a 1,000 HP target, the recommender preserves it. If no other changes are suggested, Hardware shows the green coverage message despite the joint warning. Derive that message from validation and link to the affected joint. [recommend.ts](D:/Websites/cardanic.pl/packages/shared/src/recommend.ts:53) · [steps.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/steps.tsx:562)
6. **Price briefly contradicts the selected build.** The M240i screenshots show the new two-piece specification and lead time beside the old €833.05 total. Render the current price immediately and remove the 320 ms number animation. [SummaryBar.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/SummaryBar.tsx:7)
7. **Phone controls cover content.** Opening Show 3D mid-scroll clips “Edit specifications.” At the end of Hardware, the fixed actions overlap the site footer below a large blank gap. Preserve the visible field when expanding the preview, reduce end padding, and constrain the action bar to the configurator. [Configurator.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:450) · [configurator.css](D:/Websites/cardanic.pl/site/src/components/configurator/configurator.css:29)
8. **Keyboard focus can disappear.** The folded preview leaves toolbar buttons tabbable behind the header. Picking a car removes the focused search box. Make the folded stage inert, move focus to Change after selection, and label the clipboard fallback field “Build link.” [Stage.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/Stage.tsx:208) · [Configurator.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:480)
9. **Some targets and boundaries are too small or faint.** The notice close target is 28 × 27 px and the mobile menu is 40 × 40 px. Give both 44 × 44 px. The input border is approximately 1.6:1 against its fill. Raise it to 3:1. [Header.astro](D:/Websites/cardanic.pl/site/src/components/Header.astro:32) · [global.css](D:/Websites/cardanic.pl/site/src/styles/global.css:218)

## Remaining usability problems (ranked by impact)

1. After a known-car pick, show car, drivetrain and shaft position together. Put “Confirm measured length” next, then offer “Review build” when hardware checks pass. Time that route on both devices with a measurement in hand.
2. On phones, start with the compact preview and load 3D on request. Tapping car search currently starts WebGL. Give that space to the search and power target.
3. Make Review’s Edit buttons scroll to and focus the named section. Currently “Edit joints and ends” opens the section but lands at the Hardware heading.

## Copy issues

Replace “Two-piece 1000HP” with “Two-piece, 1,000 HP target.” Label part capacities “guide rating.” Remove “best value,” the one-working-day reply promise on demo quotes, and the duplicate-charge guarantee. Expand “OE” to “original part number” on first use. Remove uppercase styling from field labels and badges to preserve sentence case.

## Top 10 changes

1. `Configurator.tsx`, `Review.tsx` — require explicit length confirmation for cart.
2. `controls.tsx`, `SummaryBar.tsx` — preserve drafts and surface input errors.
3. `VehiclePicker.tsx`, `state.ts` — resolve product and drivetrain.
4. `steps.tsx` — base coverage messages on validation.
5. `Configurator.tsx` — restore edited-field history.
6. `SummaryBar.tsx` — display price changes immediately.
7. `Configurator.tsx`, `configurator.css` — contain sticky controls and preserve scroll position.
8. `Stage.tsx` — load mobile 3D on request and remove folded controls from tab order.
9. `Configurator.tsx` — focus the selected car or requested edit section.
10. `Header.astro`, `global.css` — enlarge touch targets and strengthen input outlines.