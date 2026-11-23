# Prompt for Kiro (Spec mode)

Paste the text below into a new Spec session in Kiro, with this folder open. Kiro writes
requirements.md, design.md and tasks.md under .kiro/specs/ghost-scribe/; review each before moving on.

---

Create the spec for Ghost Scribe, described in docs/CONCEPT.md, using the AssemblyAI details in
docs/ASSEMBLYAI.md and the rules in .kiro/steering/.

Ghost Scribe is a web app for a doctor during an in-person visit. It must:

1. Start and end a visit with one button each. While a visit runs, stream the microphone to AssemblyAI
   (Medical Mode, speaker labels) through a temporary token from our own small server, and show the live
   transcript, each turn labelled Doctor or Patient.
2. Open the patient's record when the doctor says the patient's name. Records are synthetic: 4 patients,
   each with age, conditions, current medications, allergies and two past visit notes.
3. After each finished turn, update the live chart (chief complaint, symptoms with duration, vitals, current
   medications mentioned, planned medications) from what was said, using the LLM Gateway with a strict JSON
   schema. Every chart entry links to the transcript turn it came from.
4. Check every medication on the chart (from the record and from the visit) against a deterministic rule
   table of interactions and allergy classes, and show a warning the moment a clash appears, naming both
   drugs and the risk. At least 15 well-known interaction rules and the main allergy classes (penicillins,
   sulfonamides, NSAIDs).
5. When the visit ends, produce a SOAP note from the transcript and the chart; the doctor can edit it and
   sign it. Signed notes are stored with the patient's record.
6. Work without a microphone too: a demo mode plays one of 3 scripted visits (recorded audio files)
   through the same pipeline, so the demo never depends on a live room.

Write EARS acceptance criteria. Mark which criteria get property-based tests (the rule table, chart merging
and note building at least). Keep the server minimal (token minting, LLM calls, record storage in JSON
files).
