## Score

**Phone 7.5/10.** The price and next action stay visible. The opening preview pushes car search halfway down the screen.

**Desktop 8/10.** The steps panel keeps the form, price and next action together. A known-car build with passing hardware can go straight from Measurements to Review.

## Bugs

1. **Reload can turn a typing error into an orderable length.** Type `16120` one digit at a time. The form flags the error, but it has already saved and confirmed `1612`. Reload and open Review. Add to cart is available for 1612 mm. Save the raw entry and its validity. Require a completed, valid entry before recording confirmation. [controls.tsx:302](D:/Websites/cardanic.pl/site/src/components/configurator/controls.tsx:302) · [Configurator.tsx:297](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:297)

2. **An RWD car can still reach the cart with a front shaft.** Choose M3 G80, select RWD, then press Change. Front shaft reappears below search. Select it, continue without picking another car, and confirm the length. Review accepts the RWD M3 with a front shaft. Apply the RWD restriction while search is open and validate the combination before ordering. [steps.tsx:264](D:/Websites/cardanic.pl/site/src/components/configurator/steps.tsx:264)

3. **Front shaft buyers get rear shaft measuring instructions.** Select Front shaft and open Measurements. The diagram still shows the gearbox and rear differential. Use the selected shaft position to set the diagram, instructions and accessible description. For Front shaft, identify the transfer case and front differential. [steps.tsx:403](D:/Websites/cardanic.pl/site/src/components/configurator/steps.tsx:403) · [diagrams.tsx:264](D:/Websites/cardanic.pl/site/src/components/configurator/diagrams.tsx:264)

4. **Editing the year can bypass the drivetrain question.** Select M3 G80, leave drivetrain unanswered, change the year to `2022` under Edit car details, then reload. Next works, and confirming the length enables ordering. Store the catalog vehicle ID and drivetrain answer separately from the editable display text. [steps.tsx:165](D:/Websites/cardanic.pl/site/src/components/configurator/steps.tsx:165) · [Configurator.tsx:211](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:211)

5. **Changing the original part number can retain confirmation for the previous shaft.** Confirm a known-car build, press Change and select an unmatched part number such as `999999999`. Review still offers Add to cart. Include the part number in the confirmation alongside the car and shaft position. [Configurator.tsx:48](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:48)

6. **Choose the drivetrain can lead nowhere.** Select M3 G80, leave drivetrain unanswered, press Change, then press Choose the drivetrain. Search stays open with neither choice visible. Close search before focusing the drivetrain controls. [steps.tsx:155](D:/Websites/cardanic.pl/site/src/components/configurator/steps.tsx:155)

## Remaining criticisms

1. Put **front shaft** or **rear shaft** beside the vehicle and length on Review. Today the buyer must expand Full specification to verify which shaft they are ordering.
2. Start phones with the existing 52 px preview bar. This gives car search 124 px more space. Give the checks button a visible “Checks” label at 390 px.
3. The two-minute target remains unverified. Time first-time buyers from car search through Add to cart on both devices, with a measurement in hand. Include the M3 so the test covers the drivetrain decision.