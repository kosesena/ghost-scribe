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
