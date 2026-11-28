You are implementing code in the monorepo at D:/Websites/cardanic.pl (Astro 7 + Preact site in `site/`, shared TypeScript logic in `packages/shared`). Task: harden the driveshaft hardware recommendations and the typed-number parsing in the shared package, with unit tests.

Files you MAY edit or create (nothing else):
- packages/shared/src/recommend.ts
- packages/shared/src/input.ts
- packages/shared/test/recommend-input.test.ts (new file)

Do NOT touch any other file. In particular never edit site/src/components/configurator/scene.ts, blender/, site/public/models/, other files in packages/shared/src, or existing test files. Do not change exported function names or signatures (the site imports `parseNumberDraft`, `rangeText`, `recommendHardware`, `recommendTube`, `recommendConstruction`, `recommendUJoint`, `upgradeJoint`, `recommendSupport`, `criticalOk`, `constructionFits`).

Context: read packages/shared/src/{schemas,normalize,pricing,critical-speed,recommend,input}.ts and packages/shared/test/ux-fixes.test.ts first. `recommendHardware(cfg)` must only address shortfalls against the guide ratings (tube power rating, critical speed margin CRITICAL_MARGIN, U-joint rating, carbon needs 1350+ joints, weak OEM rubber support at 1000 HP+, high-speed balancing above HIGH_SPEED_RPM shaft rpm, drag safety loop) and must leave deliberate choices alone (CV, flex disc and double cardan joints keep their family; a carbon tube stays carbon when it already passes).

Acceptance criteria:
1. For every combination in a reasonable grid (constructions x materials x ODs x powers 500..2000 x maxRpm 5000..9000 x lengths 600..2600 that pass `constructionFits`), applying `recommendHardware(cfg).patch` must never introduce a new validation error (`validateShaft` level 'error') that the original config did not have, and must never return a tube OD that `ratedHp` marks as unavailable for the material.
2. After applying the patch, warnings `joint_rating` (when all joints are U-joints), `power_exceeds_rating`, `high_speed_balancing`, `oem_support_power` and `drag_safety_loop` must be gone whenever a fix exists within the catalog (POWER_RATING and JOINT_RATING_HP).
3. `recommendHardware` is idempotent: applying its patch and calling it again returns an empty patch and no changes.
4. `changes` strings are plain English, sentence case, no em or en dashes, no emoji.
5. `parseNumberDraft`: add tests for leading plus sign, '.5', '1e3' (must be invalid: scientific notation is not a typed measurement), whitespace, min/max boundaries inclusive, decimals rounding, step rounding that would cross a bound (clamped), and empty input. Fix input.ts if any of these fail.
6. Fix any bug the tests reveal in recommend.ts or input.ts with the smallest change. Keep the doc comments accurate.

Run and make pass: `npm test -w packages/shared` (all existing tests must keep passing, especially the legacy totals 697.1 and 1694.84). Then run `npm test -w site` to confirm nothing in the site broke.

Copy rules for any user-visible strings: English, plain, sentence case, no em dashes or en dashes, no emoji, no invented claims.

When done, write a short summary of what you changed and why, and list any test you could not make pass.
