Hardened `recommendHardware` so tube selection respects weld-on yokes and checks critical speed with the wall thickness the patch will apply. A required switch from carbon to metal now replaces an incompatible carbon finish with satin black. Both weak OEM supports upgrade in one pass. Passing carbon tubes and deliberate joint families are preserved.

Fixed `parseNumberDraft` so `1.005` rounds to `1.01` at two decimal places. Added tests for signed input, `.5`, whitespace, empty input, inclusive bounds, step clamping, and rejection of scientific notation.

The 3,300-build grid passed without new validation errors or second-pass changes. All **121 shared tests** and **47 site tests** passed, including the legacy totals of `697.1` and `1694.84`. Only the three authorized files were edited.