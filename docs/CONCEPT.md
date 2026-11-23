# Ghost Scribe

**The scribe that writes the chart while the doctor looks at the patient.**

Kiroween 2026 entry, a second submission next to WRAITH (the rules allow several submissions if each is
substantially different). Category: Frankenstein, unless we give it a costume (then Costume Contest): live
medical speech recognition, an LLM, a deterministic drug-rule engine and a patient record, stitched into one
app. Deadline: 4 Dec 2026, 14:00 PT.

## The problem

Doctors spend a large part of every visit looking at a screen and typing. The patient feels unheard,
and the notes still have to be finished after hours. Most AI scribes help only *after* the visit: they
turn a recording into a note.

## What Ghost Scribe does

It listens *during* the visit and fills in the patient's chart live, in front of the doctor:

- the moment the patient's name is said, their record opens: history, current medications, allergies;
- as the patient speaks, the complaint, symptoms, duration and vitals appear on the chart by themselves;
- when the doctor mentions a drug that clashes with the patient's medications or allergies, a warning
  appears at once, while the patient is still in the room;
- when the visit ends, a SOAP note is ready; the doctor reviews and signs it. No typing.

It records and warns. It never diagnoses or prescribes.

## The demo (under 3 minutes)

1. A patient sits down. The doctor presses **Begin**; the empty chart waits.
2. The doctor greets the patient by name; their record opens: on warfarin, allergic to penicillin.
3. "Three days of headache, and a fever." *Headache, 3 days* and *Fever* write themselves onto the chart.
4. The doctor says "I'll give you ibuprofen." A red warning: **warfarin + ibuprofen, bleeding risk**.
   The doctor changes the plan, out loud, and the chart follows.
5. **End visit.** The SOAP note is ready. The doctor signs. The keyboard was never touched.

## Decisions (23 Nov 2026)

| Topic | Decision |
|---|---|
| Who uses it | The doctor, during an in-person visit (ambient scribe), not a phone line |
| Language | English (AssemblyAI Medical Mode supports EN, ES, DE, FR) |
| Patient history | Yes: saying the patient's name opens their (synthetic) record |
| Data | Synthetic patients and scripted visits only; no real patient data. The README notes HIPAA (AssemblyAI signs a BAA on paid plans). No extra privacy features in the app |
| Look | A clean, calm clinical interface by default. Only the Costume Contest category requires a spooky look, so a Halloween costume is optional (decide before submitting) |
| Name | Ghost Scribe (working name) |

## Technology

- **AssemblyAI streaming** (`assemblyai-stt-3-7-realtime`) with `domain=medical-v1` (Medical Mode),
  `speaker_labels=true` (doctor vs patient) and `keyterms_prompt` (the patient's drugs and allergies).
  The browser connects with a temporary token minted by our small server; the API key never reaches the
  browser.
- **AssemblyAI LLM Gateway** (Claude) updates the chart after each finished turn and writes the SOAP note
  at the end, as JSON.
- **Interaction and allergy checks**: our own rule table (and openFDA if time allows). AssemblyAI only
  recognises drug names; the checking is ours, deterministic, not left to the LLM.
- Built with **Kiro**: spec-driven (requirements, design, tasks), steering for the rules, hooks for tests.

Sources for the AssemblyAI facts: docs/ASSEMBLYAI.md.

## Out of scope

Diagnosis or treatment advice; integration with a real EHR; real patient data; a phone line.
