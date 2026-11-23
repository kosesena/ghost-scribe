# AssemblyAI: what we use and where it is documented

Checked 23 Nov 2026. Models changed on 17 Nov 2026, so older tutorials use wrong names
(`universal-streaming`, LeMUR).

## Streaming speech-to-text

- WebSocket: `wss://streaming.assemblyai.com/v3/ws`. Messages: `Begin`, `Turn` (with `end_of_turn`,
  `speaker_label`), `Termination`. Sessions up to 3 h. Unknown parameters are silently ignored, so check
  `configuration.model` in the `Begin` message.
  https://www.assemblyai.com/docs/streaming/api-spec/streaming-websocket.md
- Model `assemblyai-stt-3-7-realtime` ($0.30/h): live speaker labels, for notetakers and ambient
  transcription. https://www.assemblyai.com/llms/models.md, https://www.assemblyai.com/pricing
- Parameters we use: `speech_model`, `sample_rate` (16000), `encoding`, `speaker_labels`, `max_speakers`
  (2), `domain=medical-v1`, `keyterms_prompt` (up to 100 terms, free in streaming), `min_turn_silence=800`,
  `max_turn_silence=3600` (recommended for medical audio).
  https://www.assemblyai.com/docs/streaming/medical-mode.md
- Medical Mode: corrects drug names, procedures and conditions; +$0.15/h; EN, ES, DE, FR.
  https://www.assemblyai.com/docs/pre-recorded-audio/medical-mode.md
- Speaker labels in streaming: +$0.12/h. https://www.assemblyai.com/pricing
- Browser: the server calls `POST https://token.assemblyai.com/v1/token` with
  `{"product":"streaming","expires_in_seconds":60..600,"max_session_duration_seconds":...}`; the browser
  opens the WebSocket with `?token=`. Mint a fresh token per connection.
  https://www.assemblyai.com/docs/temporary-tokens.md

## Mid-session updates and reconnects (verified 23 Nov 2026)

- **Q3, key terms can change mid-session: yes.** "Both `prompt` and `keyterms_prompt` can be updated
  during an active streaming session without reconnecting." Send
  `{"type": "UpdateConfiguration", "keyterms_prompt": ["warfarin", "penicillin"]}`; a new array replaces the
  whole set, `[]` clears it. Limits: 100 key terms per session, each at most 50 characters (longer ones are
  ignored, more than 100 is an error). As a connection parameter `keyterms_prompt` is a JSON string; in
  `UpdateConfiguration` it is an array. `min_turn_silence` and `max_turn_silence` can be updated the same way.
  https://www.assemblyai.com/docs/streaming/keyterms-prompting.md,
  https://www.assemblyai.com/docs/streaming/api-spec/streaming-websocket.md
- Other client messages: `Terminate`, `ForceEndpoint`, `KeepAlive`. Same api-spec page.
- **Q4, `turn_order` after a reconnect: not stated.** The docs describe it only as "Order of this turn in
  the conversation" and offer no session resume; each `Begin` has its own session `id`. So we treat every
  connection as a new numbering and offset turn ids by an epoch (design section 6, step 9).
  https://www.assemblyai.com/docs/streaming/api-spec/streaming-websocket.md

## LLM Gateway (replaces LeMUR, deprecated 31 Mar 2026)

- OpenAI-compatible: `POST https://llm-gateway.assemblyai.com/v1/chat/completions`; models at `/v1/models`.
  Needs a card on the account. https://www.assemblyai.com/docs/llm-gateway/choose-a-model.md
- SOAP note guide: https://www.assemblyai.com/docs/guides/soap-note-generation.md
- Medical scribe example (roles Provider/Patient):
  https://www.assemblyai.com/docs/getting-started/end-to-end-examples/medical-scribe.md

## Account

- $50 free credit on sign-up, no card. Free-tier limits: 5 new streaming sessions per minute, LLM Gateway
  30 requests per minute. https://www.assemblyai.com/pricing, https://www.assemblyai.com/docs/errors.md
- HIPAA: paid accounts can sign a BAA in Dashboard → Data Controls.
  https://assemblyai.com/docs/faq/can-you-sign-a-baa

## Estimated cost

A 10-minute demo visit: streaming about $0.10 (0.30 + 0.15 + 0.12 per hour), LLM calls a few cents.
