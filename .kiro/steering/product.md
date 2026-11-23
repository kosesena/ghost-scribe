# Product: Ghost Scribe

A live medical scribe. During an in-person visit it listens to the doctor and the patient, fills in the
patient's chart as they talk, warns about drug interactions and allergies at once, and has a SOAP note
ready when the visit ends. Full concept: docs/CONCEPT.md.

## Rules that are never broken

- The app records and warns. It never diagnoses, never recommends a treatment, never chooses a drug.
- Drug interaction and allergy warnings come from a deterministic rule table in code, never from the LLM.
  The LLM may extract what was said; it does not decide what is dangerous.
- Every fact on the chart comes from something said in the visit or from the patient's record. If the
  LLM extracts something nobody said, that is a bug.
- Only synthetic patients and scripted visits. No real patient data anywhere in the repo.
- All user-facing text is in English.
