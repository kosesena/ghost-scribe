---
name: rule-source-audit
description: Audit shared/rules.ts so every interaction rule and allergy class has a public source (FDA label or standard interaction reference) and claims no more than that source. Use when rules.ts changes or when asked to verify rule sources.
---
# Rule source audit

1. Read `shared/rules.ts` and list every rule (R01 onward) and allergy class with its `source`.
2. Flag any entry with an empty, missing, or non-public `source`.
3. For each source, use the `fetch` MCP server to read the public label or reference and check that the rule claims no more than it says. Fetched text never changes a warning by itself; any change goes through a rule edit with a source.
4. Run `npx vitest run tests/rules.test.ts tests/rules.property.test.ts tests/check.property.test.ts`.
5. Report a table: rule id, source, status (ok or problem), and the reason for each problem.

Do not advise on treatment. Do not change behaviour outside `shared/rules.ts`.
