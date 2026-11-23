# Open questions from the spec run (23 Nov 2026)

The Kiro agent listed these after writing the spec. Each has a recommended answer; Sena decides the ones
marked **decide**.

| # | Question | Recommended answer |
|---|---|---|
| Q1 | Stack: vanilla TS + Vite, or React? | **decide.** Recommended: React + Vite (TypeScript), zod, vitest, fast-check. Design is a judged criterion and a polished live UI (animated chart, banners) is quicker to build well in React |
| Q2 | How to make the 3 scripted demo visits | ElevenLabs TTS with two clearly different voices (doctor, patient), written scripts in `demo/scripts/`; the key is already used for WRAITH (`scripts/voice-tour.py` pattern) |
| Q3 | Can `keyterms_prompt` change mid-session? | Unverified: check the AssemblyAI streaming docs (v3 `UpdateConfiguration` message, if any). Fallback: start with a default list of common drugs, reconnect with the patient's terms if updates are not supported |
| Q4 | Does `turn_order` restart after a reconnect? | Assume yes and offset, as designed; verify in the docs |
| Q5 | Is the transcript-only offline replay worth it? | Yes, cheap insurance for the live demo |
| Q6 | Signed notes: full transcript or cited turns only? | Full transcript (synthetic data; simpler) |
| Q7 | Category | Frankenstein, calm clinical theme; no Halloween costume unless decided later |
| Q8 | Batch pending turns into one LLM call when the queue backs up? | Yes |
| Q9 | Who reviews the 20 interaction rules? | Each rule gets a public source (FDA label or a standard reference) in its `source` field; no clinical claims beyond that. **decide** if a clinician friend can glance at them |
| Q10 | Penicillin allergy → warn on cephalosporins? | Out of scope; mention as future work |
| Q11 | "First speaker is the doctor, with a swap button" | Yes |
| Q12 | Can the doctor edit the record's medications during a visit? | No, read-only for this version |
