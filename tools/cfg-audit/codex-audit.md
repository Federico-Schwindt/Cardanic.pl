## Bugs

1. **Invalid measurements can become valid-looking orders.** Paste `2700` into Overall length and press Next. `NumberInput` marks the draft invalid on blur, but navigation discards it. Review and cart use the previous length and price. Keep the draft until corrected, show the allowed range beside it, and focus the field when Next is pressed. [controls.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/controls.tsx:173) · [Configurator.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:161)
2. **The action bar loses essential information.** At 1440×900 the desktop summary starts below the viewport because its stage takes nearly a full viewport *after* the introduction. At 390×844 the footer cuts critical speed to “8,061…”. WhatsApp also covers desktop panel content. Anchor the actions to the visible viewport, move chat into Help, and put RPM in expandable details. [Configurator.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:212) · [Base.astro](D:/Websites/cardanic.pl/site/src/layouts/Base.astro:92)
3. **Reload falsely marks the build complete.** Editing writes `cfg` into the URL. Reloading treats it as a shared build, opens Review and marks every step visited. Store draft progress separately and derive completion from confirmed inputs. [Configurator.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:55)
4. **Carbon pricing and calculations disagree with the controls.** With default rules, the same carbon build costs €1,577.60 with Raw clear and €1,552.60 with Carbon clear, yet both render identically. Changing the hidden wall from 2.1 to 3 mm changes critical speed from 12,898 to 12,768 rpm. Resolve one carbon finish and one documented layup assumption before pricing, calculation and rendering. [steps.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/steps.tsx:580) · [pricing.ts](D:/Websites/cardanic.pl/packages/shared/src/pricing.ts:190) · [critical-speed.ts](D:/Websites/cardanic.pl/packages/shared/src/critical-speed.ts:30)
5. **“Reset split to auto” can repeat the error.** A 500 mm two-piece defaults to 275/225 mm and fails its 250 mm section minimum, although 250/250 fits. Use one constrained, rounded split for sliders, review, geometry and validation. Offer a length change when no split fits. [normalize.ts](D:/Websites/cardanic.pl/packages/shared/src/normalize.ts:52) · [steps.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/steps.tsx:254)
6. **Validation misses the second carrier.** A 1,000 HP three-piece with JXB first and OEM rubber second produces no support warning. Check `supportsInUse()` and make the fix target the flagged carrier. [critical-speed.ts](D:/Websites/cardanic.pl/packages/shared/src/critical-speed.ts:125)
7. **Paid hardware changes can leave the model unchanged.** The loaded CV mesh ignores bolt count and pitch-circle diameter. The slip-yoke mesh ignores spline inputs, and selecting in-tube slip adds a charge without adding its assembly. Generate the selected interface around the joint core and include slip type and travel in the geometry update. [scene.ts](D:/Websites/cardanic.pl/site/src/components/configurator/scene.ts:1177)
8. **Keyboard and low-vision users lose their place.** Inactive step names disappear below `2xl`, their numbers are hidden from assistive technology, Next leaves focus behind, and custom radios lack arrow navigation. Toolbar buttons are 36 px, range inputs 22 px high, and dim review text measures 3.93:1 on its panel. Give steps permanent names, focus each new heading, use native radios, provide 44 px targets and raise ordinary text contrast to 4.5:1. [Configurator.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/Configurator.tsx:247) · [controls.tsx](D:/Websites/cardanic.pl/site/src/components/configurator/controls.tsx:47) · [configurator.css](D:/Websites/cardanic.pl/site/src/components/configurator/configurator.css:19)

## UX problems and fixes (ranked by impact on ease of use)

1. **Make a known-car build finishable in two minutes.** Open with one car/OE search. Reuse the catalog vehicle index, normalized OE numbers and saved vehicle. Show the matched drivetrain and position for confirmation. Preserve entered measurements when applying a preset. For an unknown installation, offer a workshop quote with missing measurements identified.
2. **Reduce eight steps to four named destinations:** **Vehicle**, **Measurements**, **Hardware**, **Review**. Ask for use and power first. Show an illustrated ride-height measurement next. Present recommended tube, ends and support together, with spline count, bolt circle, wall and gearing under “Edit specifications”. Fold finish, balancing and optional extras into Hardware. Use a named step picker on phones.
3. **Give the form the first screen.** Shorten the introduction in `custom.astro`. Use a 140–160 px phone preview that collapses after scrolling and expands on demand. Keep price, delivery and one named Next action visible. On desktop, fit the preview and actions between the header and viewport bottom.
4. **Make Review answer “Can I order this?”** Lead with vehicle, confirmed length, total, delivery and unresolved items. Put blocking errors beside the responsible field with a direct fix. Explain warnings separately and show the price change before applying a fix. Collapse the full specification and line items. Return workshop users to Review after an edit.

## 3D fidelity problems and fixes

- **U-joint and end fittings.** The front close-up has glossy, rippled yoke ears and nearly flush cups. Match the custom two-piece photo’s textured forging, recessed cup and distinct retaining clip. Start with a 1 mm cup-edge chamfer and a visible clip gap at two o’clock, then verify against the part drawing. For the E46 variant, reproduce the pictured four-lobed flange and alternating flex-disc fasteners.
- **Center carrier.** The PU close-up and G80 JXB photo depict different products. Give JXB its own black anodized housing, drilled mounting ears, recessed black insert and stepped boot. Keep the orange insert for PU. Size the carrier independently of joint series; the current GLB scales the whole assembly.
- **Tube, decal and studio.** Match the photographed reducer taper and narrow painted weld. Use the white alignment arrow near the G80 carrier and the appropriate Cardanic artwork per variant. Frame both ends at 90–94% of available width on a 12–18° diagonal. Offer Front, Center and Rear close-ups with label clearance. Keep the charcoal floor and contact shadow. Start with one long overhead strip reflection, a cool rear rim at half key intensity and neutral frontal fill at one quarter.

## Top 15 changes

1. `controls.tsx` — retain invalid drafts and block progression.
2. `custom.astro` — supply vehicle and OE lookup data.
3. `Configurator.tsx` — implement four named steps.
4. `Configurator.tsx` / `Base.astro` — reserve viewport space for actions and relocate chat.
5. `Stage.tsx` — add the collapsible phone preview.
6. `steps.tsx` — group recommended hardware and disclose expert fields.
7. `Review.tsx` — lead with fitment, cost and actionable issues.
8. `Configurator.tsx` — restore the actual draft step and focus its heading.
9. `controls.tsx` / `configurator.css` — fix radio navigation, target sizes and contrast.
10. `normalize.ts` — unify carbon defaults and constrained split calculations.
11. `critical-speed.ts` — validate both carriers independently.
12. `scene.ts` — render selected bolt patterns, splines and slip hardware.
13. `scene.ts` — separate carrier meshes from joint-series scaling.
14. `scene.ts` — fit assembly bounds and add part-specific camera targets.
15. `scene.ts` and part assets — refine cup seats, forging texture, decals and strip lighting.