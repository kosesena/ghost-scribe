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

## Safety rules, stated once

- Warnings come only from `shared/rules.ts` (the rule table, run by `shared/check.ts`). No other file,
  prompt, or model output may create, change, or suppress a warning.
- Every rule in the table keeps a public `source` (FDA drug label or standard interaction reference). A rule
  without a source is not added.
- Synthetic data only. Every file in `data/patients/` has `"synthetic": true`. No real name, number, or audio.
- The app records and warns. It never advises: no diagnosis, no treatment, no drug choice, no dose change.
  Warning text states the risk only.
- The interaction table is for demonstration, not clinical use.
