You are implementing code in the monorepo at D:/Websites/cardanic.pl (Astro 7 + Preact site in `site/`, vitest with jsdom for files named `*.dom.test.tsx`). Task: accessibility hardening of the configurator form controls, with DOM tests.

Files you MAY edit or create (nothing else):
- site/src/components/configurator/controls.tsx
- site/test/controls-a11y.dom.test.tsx (new file)

Do NOT touch any other file. Never edit site/src/components/configurator/scene.ts, blender/, site/public/models/, or anything outside the two files above. Keep every exported name and prop signature of controls.tsx compatible (other files import Group, Disclosure, Segmented, Delta, OptionCard, CardGrid, NumberInput, SliderField, Toggle, LinkButton, IssueList, DraftContext, newDraftRegistry, firstDraft and the types QuickFix, FixContext, DraftRegistry, DraftEntry).

Context: read controls.tsx and site/test/configurator-ux.dom.test.tsx first. The option cards and segmented controls use native radio inputs (visually hidden) inside labels so browsers give arrow-key navigation; extras use native checkboxes. Disclosure bodies stay mounted while closed (hidden attribute) so half-typed numbers survive folding.

Acceptance criteria (write a test for each, using @testing-library/preact):
1. Segmented: renders a fieldset with a legend equal to `label`; one radio per option, all sharing one `name`, exactly one checked matching `value`; a disabled option has a disabled radio and exposes its reason text to assistive technology (not only in a title attribute); choosing a radio calls onChange with the option value.
2. OptionCard inside CardGrid: radios in one CardGrid share a name that differs from another CardGrid; `role="checkbox"` cards render a checkbox; a string `disabled` reason is visible text; the card label contains the title so the radio has an accessible name (getByRole('radio', { name: /title/i }) works).
3. Disclosure: the toggle button has aria-expanded and aria-controls pointing at the body id; the body has `hidden` when closed but its children stay in the DOM; toggling calls onToggle.
4. Toggle: role switch with aria-checked; clicking calls onChange with the inverted value.
5. NumberInput: input has an accessible name from `label`; when invalid after blur, aria-invalid is true and aria-describedby points at the alert with the range text; the alert text never contains em or en dashes.
6. IssueList: fix buttons show their label and the price change text; errors and notes are distinguishable by text, not colour only.
7. Every interactive element these components render has a minimum 44 px target via its classes (check for min-h-11, h-11, min-h-14 or equivalent on buttons, labels and inputs).
Fix controls.tsx where any criterion fails, with the smallest change and without changing the visual design beyond what the fix needs.

Run and make pass: `npm test -w site` (all existing tests must keep passing) and `npm run build -w site`.

Copy rules for any visible text: English, plain, sentence case, no em dashes or en dashes, no emoji.

When done, write a short summary of what you changed and why, and list anything you could not make pass.
