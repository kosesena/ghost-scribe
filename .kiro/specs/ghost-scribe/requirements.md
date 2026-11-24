# Requirements: Ghost Scribe

Ghost Scribe is a web app for a doctor during an in-person visit. It streams the visit audio to AssemblyAI,
fills in the patient's chart live, warns about drug interactions and allergies from a deterministic rule
table, and produces a SOAP note for the doctor to edit and sign. Concept: docs/CONCEPT.md. API facts:
docs/ASSEMBLYAI.md. Rules: .kiro/steering/.

## Conventions

- Criteria use EARS patterns: ubiquitous ("The system shall"), event-driven ("When ... the system shall"),
  state-driven ("While ..."), unwanted behaviour ("If ... then the system shall"), optional ("Where ...").
- **[PBT]** marks a criterion that is proven by a property-based test (fast-check) in addition to any
  example tests. Every test names the criterion it proves (for example `// Req 6.3`).
- "Medication" means a drug name normalised to a canonical generic name through the drug dictionary.
- "Turn" means one finished utterance (`end_of_turn=true`) from the streaming API, with a speaker label.

## Glossary

- **Visit**: one session from Begin to End, for one patient.
- **Chart**: the live structured summary of the visit (section 4).
- **Record**: the stored synthetic patient file (section 3).
- **Rule table**: the in-code list of interaction rules and allergy classes (section 6).
- **Demo mode**: playing a scripted visit audio file through the same pipeline as the microphone.
- **Room view**: the default interface, a 3D exam room built with three.js (section 11).
- **Flat view**: the 2D fallback interface that shows the same panels in an ordinary page layout (11.12).
- **Panel**: one HTML component (transcript, chart, record, warning, note, controls) that either view
  places on screen. A panel holds the text; the 3D scene holds no text.
- **Lobby**: the reception scene shown while no visit is running (state `idle`). It is a villa-style clinic
  with a garden (11.24), or the coded lobby when the villa model is not available (11.25).
- **Villa**: the one 3D model file (`villa.glb`) that holds the clinic building and garden, modelled in
  Blender by Claude Code and loaded as a single compressed GLB (11.24).
- **Crowd**: the visual-only patients and animals in the garden and on the benches (11.26). The crowd is not
  part of the visit.

---

## 1. Visit lifecycle

**User story:** As a doctor, I start and end a visit with one button each, so that I never need the keyboard.

1.1 The system shall provide one **Begin** control and one **End visit** control, and show only the one that
applies to the current state.
1.2 When the doctor activates Begin while no visit is running, the system shall start a new visit in the
state `listening` with an empty chart and an empty transcript.
1.3 While a visit is in the state `listening`, the system shall disable the Begin control.
1.4 When the doctor activates End visit, the system shall stop audio capture, close the streaming session,
wait for pending chart updates to finish, and move the visit to the state `ended`.
1.5 When a visit reaches `ended`, the system shall start SOAP note generation (section 7).
1.6 If the doctor activates Begin while another visit is not signed or discarded, then the system shall
refuse to start a second visit and keep the current one.
1.7 The visit state shall change only along `idle → listening → ended → signed`, or `ended → idle` on
discard. **[PBT]** (a random sequence of actions never produces any other transition)

## 2. Streaming and live transcript

**User story:** As a doctor, I see what is being said, with who said it, as it is said.

2.1 When a visit starts with a microphone, the system shall request a temporary streaming token from the
server and open the AssemblyAI streaming WebSocket with that token.
2.2 The system shall open the WebSocket with `speech_model=assemblyai-stt-3-7-realtime`,
`domain=medical-v1`, `speaker_labels=true`, `max_speakers=2`, `sample_rate=16000`, `encoding=pcm_s16le`,
`min_turn_silence=800`, `max_turn_silence=3600`, and `keyterms_prompt` set from the visit's key terms
(2.9).
2.3 When the `Begin` message arrives, the system shall verify that `configuration.model` equals
`assemblyai-stt-3-7-realtime`, and if it does not, then the system shall end the session and show an error
naming the model it received.
2.4 While a visit is `listening`, the system shall send microphone audio to the WebSocket as 16 kHz mono
16-bit PCM frames.
2.5 When a `Turn` message arrives with `end_of_turn=false`, the system shall show its text as the current
partial turn, replacing any earlier partial text for the same turn.
2.6 When a `Turn` message arrives with `end_of_turn=true`, the system shall append a final turn to the
transcript with its text, speaker, and start time, and shall start a chart update (section 4) for that turn.
2.7 The system shall label each transcript turn **Doctor** or **Patient** by mapping the AssemblyAI speaker
labels, with the first speaker to speak mapped to Doctor unless the doctor swaps them with one control.
2.8 If the same turn is delivered more than once, then the system shall keep one copy. **[PBT]** (turn
reducer is idempotent and keeps turn order for any delivery order with duplicates)
2.9 The system shall build the key terms list from the patient's current medications and allergies (or, while
no record is open, from a default list of common drug names). The list shall contain no more than 100 terms,
each term shall be at most 50 characters (AssemblyAI ignores longer ones), and the list shall contain no
duplicates. **[PBT]**
2.10 If the WebSocket closes while the visit is `listening`, then the system shall try to reconnect with a
fresh token up to 3 times with growing delay, keep the transcript so far, and show a "reconnecting" status.
Each new connection starts its own `turn_order` numbering, so the system shall offset turn ids by a
per-connection epoch to keep them unique.
2.11 If all reconnect attempts fail, then the system shall keep the visit and its data, show an error, and
let the doctor end the visit.
2.12 If microphone permission is denied or no microphone exists, then the system shall tell the doctor and
offer demo mode (section 8).

## 3. Patient records

**User story:** As a doctor, I say the patient's name and their record opens.

3.1 The system shall ship 4 synthetic patients as JSON files. Each has an id, full name, age, conditions,
current medications (with dose), allergies (with reaction), and two past visit notes.
3.2 The system shall validate every record against a schema when it loads, and shall refuse to load a
record that fails, naming the file and the field.
3.3 When a final turn contains a full name or a unique first or last name of exactly one patient, the system
shall open that patient's record in the side panel and attach it to the visit.
3.4 If a final turn matches more than one patient (for example a shared surname), then the system shall
not open any record and shall show a "which patient?" choice listing the matching names.
3.5 While a record is attached, the system shall ignore further name matches for other patients, unless the
doctor changes the patient with a control.
3.6 The name matcher shall be case-insensitive, ignore titles ("Mr", "Mrs", "Ms", "Dr") and punctuation, and
tolerate one character of difference for names of 6 or more characters. **[PBT]** (it matches any
case/punctuation variant of a patient name, and never matches text that has no name in it)
3.7 When a record opens, the system shall add the record's current medications and allergies to the safety
check (section 6) within one render, and shall keep the rebuilt key terms as the set used for any later
reconnect.
3.8 When a record opens, the system shall send the rebuilt key terms (2.9) to the open session in an
`UpdateConfiguration` message with `keyterms_prompt` as an array, which replaces the whole set. The system
shall not close or reconnect the session for this update.
3.9 The system shall show a record's medications and allergies as read-only; the doctor cannot edit them in
the visit view.
3.10 If a record file is missing or unreadable at start-up, then the system shall refuse to start a visit
and show which file failed.

## 4. Live chart extraction

**User story:** As a doctor, I watch the chart fill in from what was said.

4.1 The chart shall contain: chief complaint, symptoms (each with an optional duration), vitals,
medications mentioned as current, and medications planned.
4.2 When a final turn is added, the system shall send the LLM Gateway the turn, a window of the previous
turns, and the current chart, and ask for a JSON patch that matches the extraction schema.
4.3 The system shall request the response in strict JSON using the extraction schema, and shall set
temperature to 0.
4.4 The system shall validate each LLM response against the schema before using it, and shall discard an
invalid response without changing the chart.
4.5 If an LLM response is invalid, then the system shall retry once, and if the retry is also invalid, then
the system shall skip that turn, mark it "not extracted" in the transcript, and continue.
4.6 The extraction schema shall require, for every item, a `sourceTurnIds` array with at least one turn id.
4.7 The system shall discard any extracted item whose `sourceTurnIds` contains an id that is not a turn of
this visit. **[PBT]**
4.8 The system shall discard any extracted item whose `evidence` text (the quoted words) is not a substring
of one of its source turns, after case and whitespace normalisation. **[PBT]** (no chart item survives
without a verbatim source)
4.9 When the doctor or patient speaks a medication in a turn, the system shall add it to "current" or
"planned" according to the LLM output, with the medication normalised through the drug dictionary.
4.10 If an extracted medication is not in the drug dictionary, then the system shall keep it on the chart
as written and mark it "unchecked".
4.11 The system shall process chart updates in turn order, one at a time, so that a late response for turn
*n* never overwrites the result for turn *n+1*. **[PBT]** (for any response timing, the final chart equals
the chart built by applying patches in turn order)
4.12 While an LLM call for a turn is pending, the system shall show that turn as "updating".
4.13 If the LLM Gateway answers 429, then the system shall wait for the `Retry-After` time (or a default
backoff) and retry, up to 3 times, without dropping the turn.
4.14 If the LLM Gateway is unreachable or answers 5xx, then the system shall mark the turn "not extracted"
and continue the visit; the transcript and the safety checks shall keep working.
4.15 The system shall never infer a diagnosis, a vital, or a medication that is not stated in a turn or in
the record. The prompt shall say so, and 4.8 enforces it.
4.16 The doctor shall be able to remove an item from the chart; a removed item shall not be re-added from
the same turn.

## 5. Chart merging and provenance

**User story:** As a doctor, I can trust where every chart entry came from.

5.1 The system shall merge each validated patch into the chart with a pure function `mergeChart(chart,
patch)`.
5.2 `mergeChart` shall be idempotent: applying the same patch twice gives the same chart as applying it
once. **[PBT]**
5.3 `mergeChart` shall never remove an item that a patch does not mention (patches only add or update, and
removal is a doctor action only). **[PBT]**
5.4 `mergeChart` shall keep one entry per medication, symptom and vital kind, and merge `sourceTurnIds` of
duplicates without repeats. **[PBT]**
5.5 When a later turn changes a symptom's duration or a vital's value, `mergeChart` shall keep the latest
value and keep the earlier source turn in `sourceTurnIds`.
5.6 When a medication moves from planned to "not planned" because the doctor says so, `mergeChart` shall
move it to a `dropped` list and keep its source turns, so that the warning for it clears (6.9).
5.7 `mergeChart` shall return a chart where every item has at least one source turn. **[PBT]**
5.8 When the doctor selects a chart item, the system shall highlight and scroll to each source turn in the
transcript.
5.9 When the doctor selects a transcript turn, the system shall highlight the chart items that cite it.
5.10 The chart view shall be derived only from the merged chart state and the record; it shall hold no
other state.

## 6. Interaction and allergy checks

**User story:** As a doctor, I see a warning at once if a drug clashes with the patient's medications or
allergies.

6.1 The system shall hold a rule table in code with at least 15 interaction rules and the allergy classes
penicillins, sulfonamides and NSAIDs. Each interaction rule has two drug (or drug class) members, a
severity, and a one-line risk text. Each allergy class has its member drugs.
6.2 The system shall decide every warning from the rule table alone. No LLM output, and no model-generated
text, shall create, change or suppress a warning.
6.3 The check function `checkMedications(meds, allergies)` shall be pure and deterministic. For the same
inputs it returns the same warnings in the same order. **[PBT]**
6.4 `checkMedications` shall be symmetric: a rule between drug A and drug B fires for the pair (A, B) and
for (B, A). **[PBT]**
6.5 `checkMedications` shall be order-independent: any permutation of the medication list returns the same
set of warnings. **[PBT]**
6.6 `checkMedications` shall report a warning for every pair of medications on the combined list (record
current medications, visit current medications, visit planned medications) that matches a rule, and shall
report no warning for a pair that matches no rule. **[PBT]** (checked against a naive reference
implementation over generated medication lists)
6.7 `checkMedications` shall report an allergy warning for every medication that belongs to a class the
patient is allergic to, including through class membership (for example amoxicillin for a penicillin
allergy), and for no other medication. **[PBT]**
6.8 Each warning shall name both drugs (or the drug and the allergy), the severity, and the risk text from
the rule.
6.9 When a medication is added, changed or dropped on the chart, the system shall re-run the check on the
full list and show the result within one render, adding new warnings and clearing warnings whose cause no
longer exists. **[PBT]** (the shown warnings always equal `checkMedications` of the current list)
6.10 When a new warning appears, the system shall show it in a banner that stays visible until the cause is
gone or the doctor acknowledges it, and the system shall mark it as new for 5 seconds.
6.11 When the doctor acknowledges a warning, the system shall keep it listed as "acknowledged" while its
cause remains, and shall record the acknowledgement time with the visit.
6.12 The drug dictionary shall map brand names and common spoken variants to a canonical generic name
(for example "Coumadin" to warfarin, "Advil" to ibuprofen). Normalisation shall be idempotent and
case-insensitive. **[PBT]**
6.13 If a medication is not in the drug dictionary, then the system shall show it as "unchecked" and shall
not claim it is safe.
6.14 The warning text shall state the risk only. It shall not recommend a drug, a dose or a change of plan.
6.15 Each rule shall carry a `source` that is a public reference (an FDA drug label or a standard
published drug-interaction reference) in the table, and a test shall fail if any rule lacks one. The rules
make no clinical claim beyond that source, and no clinician review is required.
6.16 The rule table and the drug dictionary shall be validated at load time: no duplicate rule, no rule
that names an unknown drug, and no empty class. **[PBT]** (over generated tables the validator accepts
exactly the well-formed ones)

## 7. SOAP note

**User story:** As a doctor, I get a SOAP note when the visit ends, edit it, and sign it.

7.1 When a visit reaches `ended`, the system shall generate a SOAP note with Subjective, Objective,
Assessment and Plan sections.
7.2 The system shall build the note input with a pure function `buildNoteInput(transcript, chart, record,
warnings)` that returns the same output for the same input. **[PBT]**
7.3 `buildNoteInput` shall include every final turn exactly once, in order, and shall include every chart
item and every warning. **[PBT]**
7.4 The system shall ask the LLM Gateway for the note as JSON matching the note schema, validate it, and
retry once if it is invalid.
7.5 The note schema shall allow in each section a list of statements, and each statement shall cite at
least one source turn id or record field.
7.6 The system shall discard a statement that cites no existing turn or record field, or whose cited
source does not support it by the same verbatim check as 4.8 for quoted evidence. **[PBT]**
7.7 The Assessment section shall contain only what the doctor stated, as said. The prompt shall forbid the
LLM to add a diagnosis; and the note shall show "Assessment: not stated" if the doctor said none.
7.8 The Plan section shall list the planned medications from the chart and any follow-up the doctor said.
It shall add none.
7.9 The note shall list every warning that was shown during the visit, with whether it was acknowledged and
whether the drug stayed on the plan at the end.
7.10 `renderNote(note)` shall output Markdown, and `parseNote(renderNote(note))` shall equal `note`.
**[PBT]** (round trip)
7.11 While the note is generating, the system shall show progress, and shall allow the doctor to read the
transcript and chart.
7.12 If note generation fails after the retry, then the system shall offer "Try again" and shall show a
skeleton note built without the LLM from the chart and the transcript (`buildFallbackNote`) so the doctor
is never left without a note.
7.13 The doctor shall be able to edit any statement of the note as text.
7.14 When the doctor activates Sign, the system shall store the note as final, with the signing time and
the patient id, and move the visit to `signed`.
7.15 A signed note shall be read-only. If the doctor wants to change it, then the system shall store an
addendum and keep the original.
7.16 When a signed note is stored, the system shall add it to the patient's record as a past visit note, and
shall show it in the record on the next visit.
7.17 If the visit has no attached record, then the system shall ask the doctor to choose a patient before
signing.
7.18 If saving the signed note fails, then the system shall keep the note on screen, keep the visit in
`ended`, and show the error. The system shall never show a note as signed unless the file was written.

## 8. Demo mode

**User story:** As a presenter, I play a scripted visit that goes through the same pipeline, so the demo
never depends on the room.

8.1 The system shall provide 3 scripted visits. Each has a recorded audio file (16 kHz mono WAV), a script
text, and a list of the events it is expected to produce.
8.2 When the doctor selects a scripted visit and activates Begin, the system shall stream that file to the
same WebSocket, token flow, transcript, chart and checks as the microphone does.
8.3 The system shall send the file at real-time speed (frames at their natural rate), with an optional
speed-up control for testing.
8.4 The demo visits shall together show: a record opening by name, symptoms with duration, a planned drug
that triggers an interaction warning, and a drug that triggers an allergy warning.
8.5 The system shall use the same code path for audio source selection. Only the audio source (microphone or
file) differs between live and demo mode. Chart, checks and note code shall not know which was used.
8.6 While a demo plays, the system shall label the visit "Demo" on screen.
8.7 The repo shall hold, for each scripted visit, a "golden" file with the expected final chart, warning
list and the key facts of the note, and a test shall compare the pipeline's result for a fixed transcript
with it, using a stub of the LLM.
8.8 When the visit is a demo, the system shall also offer a "transcript only" replay (a stored list of
turns, no audio, no AssemblyAI) so the demo can run if the network fails.
8.9 All voices and patients in demo audio shall be synthetic, and the audio files shall be listed with how
they were made.

## 9. Server, configuration and data

**User story:** As a developer, I keep the server minimal and the key off the browser.

9.1 The server shall expose only: token minting, an LLM proxy for extraction and note generation, record
read, and signed-note write.
9.2 The server shall read `ASSEMBLYAI_API_KEY` from `.env.local` and shall never send it to the browser,
write it to a log, or include it in an error message. **[PBT]** (for any generated error or log input, the
redaction function removes the key value)
9.3 When the browser requests a streaming token, the server shall call `POST
https://token.assemblyai.com/v1/token` with `product=streaming` and `expires_in_seconds` between 60 and
600, and shall return only the token and its expiry.
9.4 The server shall mint a fresh token for each connection, including each reconnect, and shall not cache
tokens.
9.5 If `ASSEMBLYAI_API_KEY` is missing at start-up, then the server shall refuse to start and print which
variable is missing, without printing any key.
9.6 If the token call fails, then the server shall return an error with a clear message and the browser shall
show it; the visit shall stay in `idle`.
9.7 The server shall accept requests only from the local origin and shall bind to `127.0.0.1` by default.
9.8 The server shall store records and signed notes as JSON files, writing to a temporary file and then
renaming it, so that a crash never leaves a half-written file.
9.9 The server shall validate every request body against a schema and shall answer 400 for an invalid one.
9.10 The LLM proxy shall call `https://llm-gateway.assemblyai.com/v1/chat/completions`, shall limit
requests to 30 per minute (the free-tier limit) with a queue, and shall time out a call after 30 seconds.
9.11 The server shall not store audio. When a note is signed, the server shall store the full transcript of
the visit with the signed note (all data is synthetic).
9.12 The system shall contain only synthetic patients and scripted visits. A test shall fail if a record
lacks the `synthetic: true` flag.
9.13 The repo shall contain no key, no `.env.local`, and no real person's data.

## 10. Safety boundaries and interface

**User story:** As a doctor, I use a calm, clear screen, and the app never oversteps.

10.1 The system shall record and warn only. It shall not display a diagnosis, a treatment recommendation
or a drug suggestion as its own.
10.2 The chart, the warnings and the note shall show only text the doctor, the patient or the record
supplied, or fixed text from the rule table. A test over the golden visits shall fail if any chart item
lacks a source (links to 4.8, 5.7).
10.3 The interface shall show all user-facing text in English.
10.4 The main visit view, in the room view and in the flat view, shall show at once: the live transcript,
the live chart, the open record, and the warning banner. In the room view this holds for the live shot
without the doctor moving the camera (11.4).
10.5 The warning banner shall use colour and an icon and a text label for severity, so that it does not rely
on colour alone.
10.6 The interface, in both views, shall be keyboard-reachable and shall give each control an accessible
name. Section 11 adds the rules for the room view.
10.7 The interface shall show a persistent line, "Synthetic demo data. Not for clinical use."
10.8 The system shall show the connection state (connecting, listening, reconnecting, error) at all times
while a visit runs.
10.9 The interface shall use one calm clinical theme in both views, including the room (colours, materials
and panels). This version has no Halloween costume theme.
10.10 The README shall state that the interaction table is for demonstration and not for clinical use.

---

## 11. Exam room interface

**User story:** As a doctor, I sit in a calm exam room with my patient, and everything the app knows is
placed where I would look for it. As a user of a screen reader, a small screen or an old machine, I get the
same content in a flat page.

11.1 The system shall present the visit as a 3D exam room drawn with three.js: a doctor and a patient seated
at a desk, a screen built into the back wall, a door in the right side wall, and a floating warning. The
room shall follow the style in 11.23. The exam room shall use only stylised
geometry built in code. Except for the villa file of 11.24, the system shall not load, download or bundle any
3D model, texture, HDRI or font file for the scene, and shall make no network request for scene content. The
villa file is the only allowed exception, and it applies to the lobby only.
11.2 The room view shall place the content as follows:
  (a) the transcript and the chart on the wall screen (11.21);
  (b) the open record, with the patient profile card (11.22), on the same wall screen;
  (c) the live line (the current partial turn, 2.5) and the latest final turn of each speaker in speech
  bubbles above the doctor and the patient;
  (d) the warnings floating above the desk;
  (e) the SOAP note as a sheet that rises from the desk when the visit is `ended`.
11.3 The system shall draw all text as real HTML elements placed in the scene with `CSS3DRenderer`. The
WebGL canvas shall contain no text, shall not be needed to read any content, and shall be hidden from
assistive technology.
11.4 While a visit is `listening`, the live shot shall show the transcript, the chart, the record, the
speech bubbles and the warning at once, at a text size the doctor can read without zooming. The camera shall
not have to move for any of them to be readable in the Live view (11.19).
11.5 While no visit is running (state `idle`), the system shall show the lobby: a villa-style clinic with a
garden, a garden gate, a path to the entrance and waiting benches (11.24), and the Begin control with the demo
picker (8.2). The lobby shall be the first scene after loading. While the villa is loading, or if it fails,
the coded lobby (a stylised desk, a waiting area and a plant) shall stand in for it (11.25).
11.6 When the doctor activates Begin, the system shall start the visit (1.2) and move the camera from the
lobby to the exam room. When the visit returns to `idle` (discard, 1.7), the system shall move the camera
back to the lobby. The camera move, the called patient's walk (11.27) and the patient's entrance (11.20)
shall not delay, block or reorder any step of the visit.
11.7 When a visit reaches `ended`, the system shall move the camera to the note shot and raise the note
sheet. The sheet shall hold the editable note (7.13) and the Sign control (7.14) as real HTML.
11.8 The room view shall be derived only from the visit store and the record (as in 5.10). The scene shall
hold no domain state, and no chart, warning or note logic shall live in scene code.
11.9 When a warning appears, the floating warning shall show the same content as the banner (6.8, 6.10,
10.5): severity icon, colour and text label, both drugs, and the risk text. It shall face the camera, stay
in view, and not be hidden behind another object. The acknowledge control (6.11) shall be reachable by
keyboard and by pointer.
11.10 The room view shall give every control an accessible name and a visible focus mark. The Begin, End
visit, swap speakers, view switch and sign controls shall sit in a fixed 2D control bar over the scene, not
inside the 3D space. The view buttons (11.19) shall sit in the same control bar. Tab order shall follow the
reading order: control bar, transcript, chart, record, patient profile card, warning, note.
11.11 The room view shall keep the content order in the document the same as the reading order in 11.10.
The speech bubbles shall repeat text that the transcript already holds and shall therefore be hidden from
assistive technology. A new warning shall be announced once through an alert region (10.5).
11.12 The system shall provide a flat view: the same panels in an ordinary page layout (transcript, chart,
record, warning banner, note), with no WebGL and no three.js code running. Every function of the room view
shall be available in the flat view.
11.13 If WebGL is unavailable, if the scene fails to start, or if the graphics context is lost and does not
come back, then the system shall switch to the flat view and show one line saying why.
11.14 The doctor shall be able to switch between the room view and the flat view with one control at any
time, including during a visit. Switching shall not change the visit state, the transcript, the chart, the
warnings, the audio stream or the extraction queue, and shall not drop a turn. The system shall remember
the choice on this device.
11.15 While the operating system asks for reduced motion (`prefers-reduced-motion`), the system shall cut
between views instead of moving the camera, shall not sway the camera with the pointer, shall not coast
after a drag, shall show the patient already seated on Begin (11.20), and shall show new chart items,
bubbles, the warning, the profile card and the note sheet without animation (as in 5.10 and 9.4 for the
chart).
11.16 The room view shall keep to a frame budget on a mid-range laptop with integrated graphics: the scene
shall stop drawing while the page is hidden, shall limit the pixel ratio to 2, and shall draw no more
geometry than a simple room needs (curved walls included) (no shadow maps from more than one light, no post-processing pass). If
the measured frame rate stays below 24 frames per second for 5 seconds, then the system shall offer the flat
view.
11.17 The room view shall not change what the system records or warns about. Chart, checks and note code
shall not know which view is shown (as in 8.5). The pure core in `shared/` shall stay unchanged by this
section.
11.18 The room view shall show the persistent lines "Synthetic demo data. Not for clinical use." (10.7),
the connection state (10.8) and the "Demo" label (8.6) in the control bar, so they stay readable in every
shot.
11.19 The doctor shall be able to look all the way around the room, a full 360 degrees. Dragging with the
pointer shall orbit the camera around the room without a limit on the horizontal angle, and the mouse wheel
or a pinch shall zoom it. The camera shall never pass through the floor, the desk, the figures or the door,
and its distance shall stay between a minimum and a maximum. A wall, or the ceiling, shall be cut away (not
drawn, and not casting a shadow) while the camera is on its outer side, so the doctor always sees into the
room. Walls shall be drawn again as soon as the camera is back on the inner side. The wall screen and the
panels placed on it (11.21) shall stay readable from the inner side and shall fade out, and ignore the
pointer, while the camera is behind the screen; their content stays in the document and the control bar
(11.10), and Live shows it again. The same orbit, zoom and cut-away rule shall apply in the lobby: the camera
may circle the villa and garden, and any villa wall the model marks as cut-away (11.24) shall follow the same
rule. The control bar shall offer four view buttons: Live (the default shot of 11.4), Doctor's view (from the
doctor's seat), From the door, and Exam corner. One click on Live from any camera position shall return to
the Live view. Every view button shall be reachable by keyboard and have an accessible name; looking around
shall not be the only way to reach any content. Looking around shall not change the visit state, the
transcript, the chart, the warnings or the audio stream. This replaces the earlier rules of fixed shots and
of a camera clamped inside the room. The note shot (11.7) and the focus rule (design 12.5) still move the
camera by themselves; the doctor's own view choice does not stop a visit from starting or ending.
11.20 The right side wall shall have a door near the front of the room. When the doctor activates Begin, the
system shall start the visit at once (1.2) and shall show the patient opening the door, walking in and
sitting down, taking 2 to 3 seconds. The visit, the audio stream and the transcript shall not wait for the
walk. While the visit is `idle` the patient shall not be seated in the room. When the visit returns to `idle`
(1.7) the patient shall be removed from the room without animation. With reduced motion (11.15) the patient
shall appear already seated and the door shall not animate. The door, the walk and the seat shall use only
stylised geometry built in code (11.1).
11.21 The room shall have one screen built flush into the back wall, set into the wall surface with a thin
frame and no gap, and not floating in front of it. The transcript, the chart and the open record shall be
shown on this screen as real HTML (11.3). The transcript, the chart and the record shall not be drawn as
separate floating cards. The note sheet (11.7), the speech bubbles (11.2c) and the warning (11.9) remain
separate objects.
11.22 When a record opens (3.3), the system shall show a patient profile card on the wall screen. The card
shall show a portrait, the patient's name, age, current medications and allergies, all from the record
(3.1). The portrait shall be rendered in code from the 3D patient figure of the room (a still image drawn
from that figure by the scene, with no photograph, image file or download), and shall be given alternative
text that names the patient. The card shall show medications and allergies read-only (3.9) and shall carry
the same wording as the record panel. The card shall follow the open record: it shall update when the doctor
changes the patient (3.5) and be removed when the record is detached or the visit returns to `idle`. In the
flat view (11.12), which runs no three.js code, the card shall show the same text fields with a plain
drawn silhouette in place of the portrait. If the portrait cannot be rendered, the card shall still show
all text fields.
11.23 The room's style shall be inspired by a calm Nordic body-scan clinic: walls that curve into the floor,
ceiling and each other with rounded corners, light wood surfaces (floor, desk, door, wall trim), pale matte
walls, and soft indirect light with no hard shadows, using one warm teal accent and red only for the
warning. The room shall not show any brand name, logo or product name, and the scene code, the interface
text and the spec files shall not name a clinic brand or product as the style source (10.9, 11.1).
11.24 The lobby shall be modelled in Blender by Claude Code as a villa-style clinic with a garden and exported
as one compressed GLB, `villa.glb`, served from the app's own origin. The file shall be at most 3 MB on the
wire, shall use mesh compression (meshopt) and compressed or downscaled textures (at most 2048 px), and the
scene it holds shall stay within 60,000 triangles and 40 draw calls after load. The model shall contain
named anchor nodes for the garden gate, the path points, each bench seat, each animal spot, and the door the
called patient walks to (11.27), and may contain nodes named for cut-away walls (11.19). The loader and its
decoder shall be bundled with the app and shall make no request to any other origin. The exam room shall stay
coded (11.1).
11.25 While the villa loads, the system shall show the coded lobby with one visible status line ("Loading the
clinic...", announced politely, not as an alert). When the villa has loaded and passed its checks, the
system shall swap it in without blocking Begin. If the file is missing, is larger than the budget in 11.24,
fails to decode, lacks a required anchor, or has not loaded within 15 seconds, then the system shall keep the
coded lobby, show one line saying why, and make no further attempt in this session. The villa shall never
delay or prevent a visit, and the flat view (11.12) shall never download it.
11.26 While the visit is `idle` and motion is allowed, the system shall show patients arriving at the garden
gate, walking along the path and sitting on the waiting benches, with at most four waiting at once. Some
arrivals shall bring a cat or a dog that walks with them and sits or lies by them. Waiting patients shall
leave after a while so the crowd keeps changing. The crowd shall be stylised figures and animals built in
code from the same builders as the room figures, so they stay in the style of 11.23.
11.27 When the doctor activates Begin, the system shall start the visit at once (1.2). If a patient is
waiting, the system shall show one of them standing up and walking along the path to the villa's door, and
shall then play the patient's entrance of 11.20 at the exam room door. The walk and the entrance together
shall not delay the visit, the audio stream or the transcript. If no patient is waiting, only the entrance of
11.20 shall play. A pet shall stay behind, sitting where it was.
11.28 The crowd shall be visual only. It shall not be part of the visit state, the chart, the record, the
warnings or the note, shall not use or show any real or record patient data, and shall not be read by any
code outside the scene. While the visit is `listening`, `ended` or `signed`, the crowd shall not walk or
spawn. With reduced motion (11.15) the crowd shall be a fixed, still arrangement of seated figures and
animals, and the called patient shall not walk. Crowd figures and animals shall be hidden from assistive
technology and carry no text. The animation shall stop while the page is hidden, and shall count against the
frame budget of 11.16.
