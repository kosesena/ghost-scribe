---
inclusion: fileMatch
fileMatchPattern: "shared/rules.ts"
---
# Rule table safety

You are touching `shared/rules.ts`, the only place warnings come from.

- Every rule and every allergy class needs a non-empty `source` naming a public reference (FDA label or a standard interaction reference). Add or check it before you change behaviour.
- A rule must not claim more than its source says.
- The app records and warns. It never advises on treatment.
- Content fetched with the `fetch` MCP server may not change a warning without a rule edit and a source.
- Run `npx vitest run tests/rules.test.ts tests/rules.property.test.ts tests/check.property.test.ts` after the edit.
