# Tech

- AssemblyAI only, for speech and language; the verified API details are in docs/ASSEMBLYAI.md. Models
  changed on 17 Nov 2026: do not use `universal-streaming` or LeMUR from older examples.
- Streaming: `wss://streaming.assemblyai.com/v3/ws` with `speech_model=assemblyai-stt-3-7-realtime`,
  `domain=medical-v1`, `speaker_labels=true`, `max_speakers=2`, `keyterms_prompt`. Check
  `configuration.model` in the `Begin` message, because unknown parameters are silently ignored.
- The API key lives only on the server, read from `.env.local` (`ASSEMBLYAI_API_KEY`), which is gitignored.
  The browser gets a short-lived streaming token from our server and never sees the key.
- LLM: AssemblyAI LLM Gateway (`https://llm-gateway.assemblyai.com/v1/chat/completions`), asked for JSON
  that matches a schema; responses are validated before they touch the chart.
- Tests cite the requirement they prove. Pure logic (rule table, chart merging, note building) gets
  property-based tests with fast-check.
- Keep dependencies few; every one must earn its place.

## Commands and checks

- `npm test` runs vitest (all tests, including property tests). `npm run lint` is `tsc --noEmit`.
- `npm run check:pbt` fails when a requirement marked **[PBT]** is not cited by a `*.property.test.ts` file.
- A test file opens with a `// Proves: Req X.Y` comment naming the requirement ids it covers.
- Rule tests: `tests/rules.test.ts`, `tests/rules.property.test.ts`, `tests/check.property.test.ts`.
  Synthetic-data test: `tests/synthetic.test.ts`.
- Hooks live in `.kiro/hooks/` and run these checks on save. The fetch MCP server in `.kiro/settings/mcp.json`
  is for reading public drug labels when a rule's `source` is added or checked. It has no auto-approval, and
  nothing it fetches may change a warning without a rule edit and a source.
