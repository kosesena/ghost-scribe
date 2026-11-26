# Structure

- `shared/`: pure logic used by server and client. `rules.ts` (rule table and allergy classes, the only source
  of warnings), `drugs.ts` (drug dictionary), `check.ts` (applies the rules), `chart.ts`, `note.ts`,
  `schema.ts` (zod), `visit.ts`, `turns.ts`, `checkin.ts`, `redact.ts`, `names.ts`, `demo.ts`.
- `server/`: Node server. Holds the API key, issues streaming tokens (`token.ts`), calls the LLM (`llm.ts`,
  `prompts.ts`), reads records and ID cards (`records.ts`, `idcards.ts`, `store.ts`).
- `client/`: React and three.js UI (room view and flat view).
- `data/patients/*.json`: synthetic patient records, each with `"synthetic": true`.
  `data/idcards/`: synthetic ID cards. `data/demos/`: scripted visits (script, turns, golden, patches, audio).
- `tests/`: all tests, flat. Rule tests: `rules.test.ts`, `rules.property.test.ts`, `check.property.test.ts`.
  Property tests end in `.property.test.ts`. Synthetic data: `synthetic.test.ts`. `tests/fakes/` holds fakes.
- `scripts/`: `check-pbt.ts`, `check-villa.ts`, demo and live-e2e helpers.
- `docs/`: concept, API notes, design mockups.
- `.kiro/specs/ghost-scribe/`: `requirements.md`, `design.md`, `tasks.md`.
  `.kiro/steering/`: these rules. `.kiro/hooks/`: save hooks. `.kiro/settings/mcp.json`: MCP servers.

## Where rules go

- Add or change a warning only in `shared/rules.ts`, with a `source`, and update `tests/rules.test.ts`.
- Safety rules: see `product.md`.
