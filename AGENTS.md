# AGENTS.md

Rules for coding agents working in this repo. DESIGN.md holds the visual system; this file holds working rules.

### UI Minimalism & Layout Clarity

- **Let the layout do the explaining:** cut taglines, helper text and secondary labels. If a screen needs them to make sense, fix the layout instead of patching it with copy.
- This rule wins over Figma and DESIGN.md copy. When you touch a screen, remove such copy there and list every removal in the PR.

### Verify your change like a user

- Before you call a UI change done, drive it with `npm run verify` (skill: `.agents/skills/verify-hh/SKILL.md`; feature map: `.agents/skills/verify-hh/features/README.md`).
- Put the evidence in the PR: the `flow` or `fit` result in Verification, and for a bug fix the failing output before and the passing output after. Say what you did not check.
- When the change is visible, embed screenshots at 390 and 1440 of each changed page: `npm run verify -- publish --pr <N> --label <label> --only <screens>` prints Markdown for an `## Evidence` section (images live on the `verify-evidence` branch, never merged). File paths under `.verify/` are not evidence: nobody else can open them. When nothing visible changed, paste a short output snippet instead.
- When you add or change a route or journey, update the feature map (a test checks it) and add or adjust a flow in `scripts/verify/project.mjs`.
