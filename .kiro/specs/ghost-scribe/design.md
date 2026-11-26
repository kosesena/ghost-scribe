# Design: Ghost Scribe

Requirement numbers (for example *Req 6.3*) refer to requirements.md.

## 1. Overview and principles

- **Pure core, thin shell.** All decisions (name matching, chart merging, safety checks, note input,
  validation) are pure TypeScript functions in `shared/`. The browser and the server only move data to and
  from them. Property-based tests live on this core (Req 1.7, 2.8, 2.9, 3.6, 4.7, 4.8, 4.11, 5.x, 6.x, 7.x, 12.1, 12.2,
  12.7, 12.8).
- **The LLM extracts, the table decides.** The LLM output is untrusted text that must pass a schema and a
  verbatim-evidence check before it reaches the chart. Warnings come only from the rule table (Req 6.2).
- **One pipeline, two audio sources.** Microphone and demo file feed the same `AudioSource` interface
  (Req 8.5).
- **The interface is a view.** The visit is shown as a 3D exam room (three.js) or as a flat page. Both
  render the same React panels from the same store, so the room is a presentation choice and never touches
  the pure core (Req 11.8, 11.17).
- **Check-in is code, not the LLM.** Kiro the ghost greeter fronts a deterministic matcher and fixed text
  templates. No model call is made at reception (Req 12.7, 12.8).
- **Server minimal.** Five jobs: mint tokens, proxy LLM calls, read records, read synthetic ID cards, write
  signed notes (Req 9.1).

## 2. Stack

| Part | Choice | Reason |
|---|---|---|
| Language | TypeScript, Node 20+ | One language for shared pure code |
| Server | Node `http` with a tiny router, no framework | Four routes only |
| Client | React 18 + Vite (TypeScript), state in one `useReducer` store with context | A polished live UI (animated chart, warning banners) is quicker to build well in React |
| 3D room | `three` (WebGL for the room and people, `CSS3DRenderer` for all text) | Real HTML text in the scene stays sharp, selectable and accessible (Req 11.1, 11.3) |
| Schemas | `zod` | One source for types and runtime validation (Req 3.2, 4.4, 9.9) |
| Tests | `vitest`, `fast-check` | fast-check is required by steering |

Dependencies: `react`, `react-dom`, `zod`, `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`,
`fast-check`, `tsx`, `three`; dev only: `@types/react`, `@types/react-dom`, `@types/three`, `@testing-library/react`, `jsdom`
(component tests and accessible-name checks, Req 10.6). Nothing else without a reason. Only the `three` core, its `addons/renderers/CSS3DRenderer.js`, `GLTFLoader` and `MeshoptDecoder` are used:
the two loader files load `villa.glb` and nothing else (Req 11.24). No DRACO/RGBE loaders, no
post-processing, no CDN (Req 11.1). Stylised geometry (boxes, cylinders,
spheres, capsules) is built in code with flat `MeshStandardMaterial` colours from the clinical theme.

## 3. Repository layout

```
shared/            pure code, imported by client, server and tests
  schema.ts        zod schemas and types
  drugs.ts         drug dictionary + normalise()
  rules.ts         rule table + allergy classes + validateRules()
  check.ts         checkMedications()
  chart.ts         mergeChart(), filterPatch() (provenance checks)
  names.ts         matchPatients()
  checkin.ts       matchIdCard(), buildGreeting(), check-in and stage reducer (Req 12)
  turns.ts         turn reducer
  visit.ts         visit state machine
  note.ts          buildNoteInput(), renderNote(), parseNote(), buildFallbackNote()
  redact.ts        redact() for logs and errors
server/
  index.ts         routes, start-up checks
  token.ts         temporary-token minting
  llm.ts           Gateway client, queue, retry
  store.ts         records and signed notes, atomic writes
  prompts.ts       extraction and note prompts
client/
  index.html       Vite entry
  main.tsx         React root
  App.tsx          screen layout, wiring of store and pipeline
  store/           visit reducer, context, selectors (derived chart and warnings)
  audio/           mic source, file source, PCM encoder (AudioWorklet)
  stream.ts        AssemblyAI WebSocket client (framework-free)
  pipeline.ts      turn -> extraction queue -> chart store (framework-free)
  components/      Transcript, Chart, RecordPanel, WarningBanner, NoteEditor, Controls, StatusBar, CheckIn
                   (panels: the only place text and controls are written; used by both views)
  room/
    ViewHost.tsx   picks room or flat view, holds the switch and the remembered choice (Req 11.14)
    FlatView.tsx   panels in a plain page layout; imports no three code (Req 11.12)
    RoomView.tsx   mounts the scene, portals panels into CSS3D elements (Req 11.3)
    controlBar.tsx fixed 2D bar: Enter the clinic, Begin, End, swap, view switch, status lines (Req 11.10, 11.18, 12.2)
    viewModel.ts   pure: store state -> { shot, bubbles, warningVisible, noteRaised } (Req 11.8)
    shots.ts       pure: camera positions per shot (lobby, live, note) and easing
    scene.ts       framework-free three setup: renderers, lights, loop, resize, dispose
    props.ts       stylised geometry builders: room shell, desk, chairs, people, screens, coded lobby, animals, Kiro
    villa.ts       loads villa.glb, checks size and anchors, swaps it in or keeps the coded lobby (Req 11.24, 11.25)
    crowd.ts       visual-only arrivals, benches, pets and the called patient's walk; pure scheduler plus scene driver (Req 11.26 to 11.28)
    cutaway.ts     pure: which walls and ceiling to hide for a camera position; applies it to room and villa (Req 11.19)
    panels3d.ts    wraps panel DOM nodes in CSS3DObject; billboards bubbles and the warning
    capability.ts  WebGL check, context-loss handling, frame-rate watch (Req 11.13, 11.16)
public/models/
  villa.glb        the one compressed model: villa clinic and garden, from Blender (Req 11.24)
data/
  patients/*.json  4 synthetic records
  idcards/*.json   synthetic ID cards for check-in (Req 12.4)
  demos/*.wav|json 3 scripted visits, scripts, golden files
tests/             unit, property and golden tests
```

## 4. Components

```mermaid
flowchart LR
  Mic[Mic / file AudioSource] --> PCM[PCM 16 kHz encoder]
  PCM --> WS[Stream client]
  WS <--> AAI[(AssemblyAI v3 WebSocket)]
  WS -->|final turns| Store[Visit store]
  Store --> Names[matchPatients]
  Names -->|open record| Server
  Store --> Q[Extraction queue, in order]
  Q --> Server[Server]
  Server --> GW[(LLM Gateway)]
  Server --> Tok[(Token endpoint)]
  Q -->|validated patch| Merge[mergeChart]
  Merge --> Store
  Store --> Check[checkMedications]
  Check --> UI[Transcript / Chart / Record / Warnings]
  Store --> UI
  Store -->|visit ended| Note[Note builder -> LLM -> editor -> sign]
```

| Component | Responsibility | Requirements |
|---|---|---|
| `AudioSource` | `start()`, `stop()`, emits PCM frames. `MicSource` uses `getUserMedia` and an AudioWorklet; `FileSource` reads a WAV and emits frames at real-time pace | 2.4, 2.12, 8.2, 8.3, 8.5 |
| `StreamClient` | Token fetch, WebSocket open, `Begin` check, frame send, `Turn` events, `UpdateConfiguration` for key terms, reconnect | 2.1 to 2.11, 3.8 |
| React components (panels) | Render the store state only; no domain logic (pure core in `shared/`) | 5.10, 10.x |
| `ViewHost` | Chooses room or flat view; falls back on failure; keeps the choice in `localStorage` | 11.12 to 11.14 |
| `RoomView` and `scene.ts` | Draw the exam room and lobby; place panels in 3D; move the camera | 11.1 to 11.11, 11.19, 11.24 to 11.28 |
| `VisitStore` | Single source of truth: state, transcript, chart, record, warnings, acknowledgements | 1.x, 5.10, 6.9 |
| `NameMatcher` | `matchPatients(text, patients)`; the fallback when no record is attached | 3.3 to 3.6 |
| `CheckIn` | `matchIdCard(card, records)`, `buildGreeting(result)`, stage and check-in reducer; the `CheckIn` panel lists cards and the choice; Kiro is drawn by the scene | 12.1 to 12.12 |
| `ExtractionQueue` | Serial queue of turns; calls server; validates; retries; merges | 4.2 to 4.14 |
| `Checker` | `checkMedications(meds, allergies)` run on every chart or record change | 6.x |
| `NoteBuilder` | Builds input, calls LLM, validates, falls back | 7.x |
| Server routes | Token, LLM proxy, records, notes | 9.x |

## 5. Data model

All types are zod schemas in `shared/schema.ts`.

```ts
type Speaker = "doctor" | "patient";

interface Turn {
  id: string;            // `t${turn_order}`; stable across duplicate delivery (Req 2.8)
  order: number;         // AssemblyAI turn_order (per connection) + epoch offset
  speaker: Speaker;
  rawSpeakerLabel: string; // "A", "B"
  text: string;
  startMs: number;
  extraction: "pending" | "done" | "failed";   // Req 4.5, 4.12, 4.14
}

interface Evidence { sourceTurnIds: string[]; evidence: string } // evidence = verbatim quote (Req 4.6-4.8)

interface MedItem extends Evidence { name: string; canonical?: string; dose?: string; status: "current" | "planned" | "dropped"; unchecked: boolean }
interface SymptomItem extends Evidence { name: string; duration?: string }
interface VitalItem extends Evidence { kind: "temperature" | "bp" | "hr" | "rr" | "spo2" | "weight" | "other"; value: string }

interface Chart {
  chiefComplaint?: { text: string } & Evidence;
  symptoms: SymptomItem[];
  vitals: VitalItem[];
  medications: MedItem[];        // keyed by canonical name (or lowercase raw if unchecked)
  removed: string[];             // keys removed by the doctor (Req 4.16)
}

interface ChartPatch {           // what the LLM may return; every item has Evidence
  chiefComplaint?: ...; symptoms?: SymptomItem[]; vitals?: VitalItem[]; medications?: MedItem[];
}

interface PatientRecord {
  synthetic: true;               // Req 9.12
  id: string; fullName: string; age: number;
  birthDate: string;             // ISO date, used by check-in (Req 12.8)
  idNumber: string;              // starts with "SYN-" (Req 12.4)
  appointment: { doctor: string; room: string };   // Kiro names these (Req 12.7)
  conditions: string[];
  medications: { name: string; dose: string }[];
  allergies: { substance: string; reaction: string }[];
  pastNotes: { date: string; text: string }[];   // two at first
}

interface IdCard {               // data/idcards/*.json (Req 12.4)
  synthetic: true; label: string;
  idNumber: string;              // starts with "SYN-"
  fullName: string; birthDate: string;   // ISO date
}

type CheckInResult =             // output of matchIdCard (Req 12.8)
  | { kind: "match"; record: PatientRecord }
  | { kind: "ambiguous"; candidates: PatientRecord[] }   // two or more, stable order
  | { kind: "none" };

interface CheckInState {         // lives in the store beside Visit, not inside it (Req 12.1)
  stage: "outside" | "inside";   // Req 12.2
  scanning: boolean;             // card list open
  result?: CheckInResult;        // last scan
  checkedIn?: string;            // record id opened by check-in; becomes visit.record on Begin
}

interface Warning {
  id: string;                    // stable hash of rule id + sorted members
  kind: "interaction" | "allergy";
  severity: "high" | "moderate";
  drugs: string[];               // both drugs, or drug + allergy substance
  ruleId: string;
  risk: string;                  // text from the rule table only (Req 6.14)
  acknowledgedAt?: string;
}

interface Visit {
  id: string; state: "idle" | "listening" | "ended" | "signed";
  demo?: string; record?: PatientRecord;
  turns: Turn[]; chart: Chart; acknowledgements: Record<string, string>;
  warningsShown: Warning[];      // history for the note (Req 7.9)
  note?: Note;
}

interface NoteStatement { text: string; sources: ({ turnId: string } | { recordField: string })[]; evidence?: string }
interface Note { subjective: NoteStatement[]; objective: NoteStatement[]; assessment: NoteStatement[]; plan: NoteStatement[];
                 warnings: WarningSummary[]; signedAt?: string; addenda: { at: string; text: string }[] }
```

**Storage (Req 9.8):** `data/patients/<id>.json` (record plus appended `pastNotes`) and
`data/notes/<patientId>/<visitId>.json`, and `data/idcards/<id>.json` (read-only). Writes go to `*.tmp` and
are renamed.

## 6. Streaming flow

1. Doctor presses Begin (Req 1.2), which is offered only after Enter the clinic (Req 12.2). The client builds
   key terms from the record's medications and allergies if known (a record opened by check-in is known,
   Req 12.5), else a default list of common drug names (Req 2.9). Terms are capped at 100 and 50
   characters each. As a connection parameter, `keyterms_prompt` is a JSON string.
2. `GET /api/token` -> server calls `POST https://token.assemblyai.com/v1/token`
   (`product=streaming`, `expires_in_seconds=600`, `max_session_duration_seconds` = 3600) and returns
   `{ token, expiresAt }` (Req 9.3, 9.4).
3. Client opens `wss://streaming.assemblyai.com/v3/ws` with query parameters from Req 2.2 plus `token`.
4. On `Begin`, check `configuration.model` (Req 2.3). On mismatch: close, show error, state stays `idle`.
5. Audio: an AudioWorklet converts microphone float samples to 16 kHz mono `pcm_s16le`, sends ~50 ms
   binary frames (Req 2.4). `FileSource` slices a WAV into the same frame size and paces it at real time
   (Req 8.3).
6. `Turn` messages: partials replace the live line (Req 2.5); finals pass through the turn reducer (dedupe,
   order; Req 2.8), are labelled (Req 2.7), appended, and queued for extraction (Req 2.6).
7. On each final turn the `NameMatcher` runs while no record is attached (Req 3.3 to 3.5); a record opened
   by check-in counts as attached (Req 3.5), so the name matcher is only the fallback. When a record
   opens, the client rebuilds the key terms and sends
   `{"type": "UpdateConfiguration", "keyterms_prompt": [...]}` (an array; it replaces the whole set) on the
   open socket. No reconnect (Req 3.8). The same terms are used if a reconnect happens later.
8. End visit: the client sends `Terminate`, waits for `Termination` (max 5 s), stops the audio source,
   waits for the extraction queue to drain, then moves to `ended` (Req 1.4).
9. Reconnect (Req 2.10): on unexpected close, wait 1 s, 2 s, 4 s; each attempt fetches a fresh token and
   keeps the visit state. Turn ids come from `turn_order`. The AssemblyAI docs do not say whether numbering
   continues after a reconnect and offer no session resume, so every connection counts as new numbering: the
   stream client adds an `epoch` offset (incremented per connection) so ids stay unique.

**Speaker mapping (Req 2.7):** the first raw label seen is `doctor`, the other is `patient`. The swap
control flips the mapping for the whole transcript and re-labels past turns; chart provenance is unaffected
because it uses turn ids.

## 7. LLM flow

### 7.1 Extraction (per final turn)

```
final Turn n
  -> queue (serial, in order; Req 4.11)
  -> POST /api/extract { turnId, turns[n-6..n], chart, record summary }
  -> server: build prompt, call Gateway (temperature 0 only if the model accepts it; JSON schema as response_format, or in the system prompt with fence-stripping if the model rejects response_format), 30 s timeout
  -> server returns raw JSON
  -> client: zod validate (Req 4.4)  -> filterPatch (Req 4.7, 4.8) -> normalise meds (Req 4.9, 4.10)
  -> mergeChart (Req 5.x) -> store -> checkMedications (Req 6.9) -> UI
```

- **Prompt rules (in `prompts.ts`):** extract only what was said in the listed turns; quote the exact words
  in `evidence`; cite turn ids; never infer a diagnosis, vital or drug; return an empty patch when nothing
  new was said; a drug the doctor says "I'll give you" or "let's start" is `planned`, a drug the patient
  says they take is `current`, a drug the patient says they will take, are thinking of taking, want to
  take or have just started is also `planned` (never left out, so the rule table can check it), "let's stop" or "no ibuprofen" is `dropped`.
- **`filterPatch(patch, turns)`** is pure: drops items whose source ids are unknown or whose evidence is not
  a normalised substring of a cited turn. It reports what it dropped, for the debug panel.
- **Failure handling:** invalid -> retry once with the validation error appended -> else mark turn
  `failed` (Req 4.5). 429 -> wait `Retry-After`, up to 3 tries (Req 4.13). 5xx or timeout -> `failed`
  (Req 4.14). The queue always moves on.
- **Rate:** the server queue limits to 30 requests per minute (Req 9.10). A visit of 10 minutes with about
  40 turns stays under the limit; if the queue is longer than 5 turns, the client may batch pending turns
  into one call.

### 7.2 SOAP note

```
ended -> buildNoteInput(turns, chart, record, warningsShown)  (pure)
      -> POST /api/note -> Gateway (JSON schema) -> validate -> filter statements (Req 7.6)
      -> editor -> Sign -> POST /api/notes -> atomic write -> state signed
```

- `buildNoteInput` makes a stable JSON document: all final turns in order, chart, record summary, warnings.
- Prompt rules: statements only from the input; each statement cites sources; Assessment only what the
  doctor said; Plan only chart-planned medications and stated follow-up (Req 7.7, 7.8).
- `buildFallbackNote` (no LLM): Subjective from chief complaint and symptoms, Objective from vitals, Plan
  from planned medications, Assessment "not stated" (Req 7.12).
- The warnings section is added by code from `warningsShown`, never by the LLM (Req 7.9).

## 8. Rule table

`shared/rules.ts` holds the table. Member names are canonical generics or class names defined in
`drugs.ts` (for example `nsaid`, `ssri`, `ace_inhibitor`, `nitrate`, `opioid`, `benzodiazepine`). A rule
fires for a pair when one medication is a member of side A and another is a member of side B. A drug is
never paired with itself.

| # | Side A | Side B | Severity | Risk text |
|---|---|---|---|---|
| R01 | warfarin | nsaid | high | Higher risk of bleeding |
| R02 | warfarin | aspirin | high | Higher risk of bleeding |
| R03 | warfarin | metronidazole | high | Raises INR, higher risk of bleeding |
| R04 | warfarin | amiodarone | high | Raises INR, higher risk of bleeding |
| R05 | ssri | nsaid | moderate | Higher risk of gastrointestinal bleeding |
| R06 | ssri | tramadol | high | Risk of serotonin syndrome |
| R07 | ssri | maoi | high | Risk of serotonin syndrome |
| R08 | ace_inhibitor | nsaid | moderate | Reduced blood pressure effect and risk of kidney injury |
| R09 | ace_inhibitor | spironolactone | high | Risk of high potassium |
| R10 | ace_inhibitor | potassium | moderate | Risk of high potassium |
| R11 | simvastatin | clarithromycin | high | Risk of muscle damage |
| R12 | sildenafil | nitrate | high | Risk of severe low blood pressure |
| R13 | digoxin | amiodarone | high | Risk of digoxin toxicity |
| R14 | digoxin | verapamil | moderate | Risk of digoxin toxicity and slow heart rate |
| R15 | lithium | nsaid | high | Risk of lithium toxicity |
| R16 | lithium | ace_inhibitor | moderate | Risk of lithium toxicity |
| R17 | methotrexate | sulfamethoxazole | high | Risk of bone marrow suppression |
| R18 | clopidogrel | omeprazole | moderate | May reduce the effect of clopidogrel |
| R19 | opioid | benzodiazepine | high | Risk of slowed breathing and sedation |
| R20 | beta_blocker | verapamil | high | Risk of slow heart rate and heart block |

Twenty rules, above the minimum of 15 (Req 6.1). Every rule carries a `source` that is a public reference,
such as an FDA label or a standard drug-interaction reference (Req 6.15), and a `note` that is not shown to
the doctor. There is no clinician review; the rules claim nothing beyond their source, and the README says
the table is for demonstration (Req 10.10).

**Allergy classes** (`allergyClasses`): each has `id`, `label`, `aliases` (words the record or doctor may
use), and `members`.

| Class | Members (canonical) |
|---|---|
| penicillins | penicillin, amoxicillin, ampicillin, amoxicillin-clavulanate, piperacillin, flucloxacillin |
| sulfonamides | sulfamethoxazole (and co-trimoxazole), sulfadiazine, sulfasalazine |
| nsaids | ibuprofen, naproxen, diclofenac, ketorolac, meloxicam, celecoxib, indomethacin, aspirin |

A record allergy matches a class if its substance normalises to the class id, an alias, or a member. An
allergy to a single drug matches that drug only (and its class only if the table says so). Cross-reactions
between classes (for example penicillin and cephalosporin) are not in scope; future work.

**`checkMedications(meds, allergies)`**: normalise all names; deduplicate; expand each medication to its
member classes; for each unordered pair, for each rule, emit a warning when sides match in either order;
for each medication, emit an allergy warning when it is a member of an allergy class. Sort by severity,
then rule id, then drug names. Pure, no I/O (Req 6.3 to 6.7). A naive O(n²·r) reference in the tests
checks it (Req 6.6).

**Property tests** (generators for medication lists, permutations, brand-name variants): determinism,
symmetry, order independence, completeness against reference, no false allergy match, warnings equal check
of current list after any chart edit sequence, normalise idempotent, validator accepts exactly well-formed
tables.

## 9. Error handling

| Situation | Behaviour | Req |
|---|---|---|
| Missing API key at start-up | Server refuses to start, names the variable | 9.5 |
| Token call fails | Error on screen; visit stays `idle` | 9.6 |
| `Begin` reports wrong model | Close session; error names the model | 2.3 |
| Mic denied / absent | Message, offer demo mode | 2.12 |
| WebSocket drops | Reconnect 3 times with fresh tokens; keep data | 2.10, 2.11 |
| Reconnect fails | Error; doctor can still end the visit | 2.11 |
| LLM invalid JSON | Retry once, else turn `failed` | 4.4, 4.5 |
| LLM 429 | Back off, retry up to 3 times | 4.13 |
| LLM 5xx / timeout | Turn `failed`; safety checks and transcript continue | 4.14 |
| Unknown drug | Shown "unchecked", never "safe" | 4.10, 6.13 |
| Unsupported evidence | Item dropped (debug panel lists it) | 4.7, 4.8 |
| Record file invalid | Refuse to start a visit; name file and field | 3.2, 3.10 |
| Ambiguous patient name | Choice list, no auto-open | 3.4 |
| ID card matches no record or two or more | No record opens; "which patient?" choice (candidates, or all records for none) | 12.5b |
| ID card file or record list invalid | Name the file; hide Scan ID card; Begin and name fallback still work | 12.9 |
| Note generation fails | Retry, then fallback note | 7.12 |
| Save of signed note fails | Stay `ended`, show error, never show "signed" | 7.18 |
| Bad request body | 400 with field list | 9.9 |
| WebGL missing, scene start fails, context lost for good | Switch to flat view, one line saying why; visit untouched | 11.13 |
| Frame rate under 24 fps for 5 s | Offer the flat view; do not switch on its own | 11.16 |
| `villa.glb` missing, too large, undecodable, missing anchors (`exam_slot` and `reception` included) or slower than 15 s | Keep the coded lobby, one line with the reason, no retry; Begin and visit untouched | 11.25 |
| Secrets in logs | `redact()` on every log line and error | 9.2 |

Logging: one line per event with turn id and status; no transcript text and no key in logs by default.

## 10. Demo mode

- Each demo folder: `visit-N.wav`, `visit-N.script.md`, `visit-N.turns.json` (stored finals for the offline
  replay; Req 8.8), `visit-N.golden.json` (expected chart, warnings, note facts; Req 8.7).
- Planned content: visit 1 (warfarin patient, headache and fever, ibuprofen -> R01), visit 2
  (penicillin-allergic patient, amoxicillin -> allergy warning), visit 3 (a calm visit with a moderate rule,
  for example sertraline and naproxen -> R05, plus a normal plan).
- Audio is generated with ElevenLabs text-to-speech using two clearly different voices (doctor, patient),
  from the written scripts (`visit-N.script.md`), and saved as 16 kHz mono WAV.
- The offline replay feeds `turns.json` into the same reducer at the original pace, skipping only the
  WebSocket; the LLM still runs, or a stored `patches.json` is used when the network is down.

## 11. Testing strategy

| Level | What | Tools |
|---|---|---|
| Property | `check`, `chart`, `names`, `checkin` (matcher, greeting, stage and check-in reducer), `turns`, `visit`, `note`, `redact`, rule validator | fast-check |
| Unit | check-in: card schema and `SYN-` prefix, shipped cards cover match, fallback and none, a two-record fixture gives ambiguous, no fetch and no `getUserMedia` during check-in (spy), "Not this patient" detaches; `exam_slot` and `reception` anchor validator | vitest |
| Unit | zod schemas, prompts (snapshot), token route with mocked fetch, store atomic write | vitest |
| Golden | Fixed transcript + stub LLM -> expected chart, warnings, note facts, per demo | vitest |
| Integration | Fake WebSocket server replays `Begin`, `Turn`, `Termination`; client end-to-end | vitest |
| Component | `CheckIn` panel in both views: Enter the clinic, Scan ID card, card list by role and name, choice list, Kiro line in a polite status region; `ViewHost` switches views without touching the store; flat view has no three import; controls have roles and names in both views; bubbles are `aria-hidden`; warning is an alert region | vitest + Testing Library |
| Unit | `viewModel` and `shots` (state -> shot, bubbles, note raised), reduced-motion cut | vitest |
| Manual (3D) | WebGL cannot run in jsdom: check the room in a real browser (live shot readable, camera cuts, fallback by forcing `capability` off, context loss, 24 fps offer, reduced motion), screen-reader pass in both views | checklist |
| Manual | Live mic visit; check `configuration.model`; a demo run-through | checklist |

Every test file begins with a comment listing the requirements it proves. A small script checks that every
requirement marked **[PBT]** is cited by at least one test file whose name ends in `.property.test.ts`.

## 12. Exam room interface

Reference only: `docs/design/room-mockup.html` (and `screen-mockup.html` for the flat layout). The mockup
shows the intended look and the three shots. It loads downloaded models, an HDRI and a CDN; the app does
none of that for the exam room (Req 11.1). Copy its layout and palette, not its asset code. The only model the
app loads is `villa.glb` for the villa, which now holds the exam room too (12.2, 12.15).

### 12.1 Layers

```
<body>
  <ControlBar/>                 fixed 2D, z-index top, real buttons (Req 11.10)
  <div id="css3d"/>             CSS3DRenderer root: panels as HTML in 3D space (above the canvas)
  <canvas id="gl"/>             WebGL: room, people, desk, props. aria-hidden, no text (Req 11.3)
```

The CSS3D layer sits above the canvas so panels receive pointer and keyboard events. Objects that must hide
behind room geometry would need a depth trick. The design avoids it two ways: the wall screen is flush with
the back wall (no geometry in front of it), and walls are cut away when the camera is behind them (12.12), so
no wall is ever drawn between the camera and the room. A panel seen from behind fades out (12.12). Orbit and zoom listen on the CSS3D root; panels
stop pointer-down propagation so text can still be selected and controls clicked.

### 12.2 Scene content (exam room coded; villa from one GLB)

| Element | Built from | Notes |
|---|---|---|
| Exam room shell | one coved shell: floor, curved wall corners, curved wall-to-ceiling edge, built from extruded rounded-rectangle profiles and cylinder quarter-sections | Style in 12.10 (Req 11.23, 10.9) |
| Door | thin wood box in a frame set in the right side wall near the front, hinged on one edge | Opens for the patient entrance (12.11, Req 11.20) |
| Desk | rounded box top in light wood, four legs | Doctor on one side, patient on the other, both facing the camera at an angle |
| Doctor, patient | sphere head, capsule body, box arms; doctor in a white coat, patient in a teal top | Stylised, no faces; a small lean toward the speaker for the active speaker (skipped for reduced motion) |
| Chairs | boxes | Static |
| Wall screen | thin frame recessed into the back wall, glass plane flush with the wall surface, one CSS3D panel behind it in front of the wall | Holds transcript, chart, record and profile card (12.13, Req 11.21); record is read-only (Req 3.9) |
| Speech bubbles | CSS3D elements, billboarded to the camera, anchored above each head | Show the partial turn and the last final turn of that speaker (Req 11.2c) |
| Warning | CSS3D element above the desk, billboarded | Same content as the banner (Req 11.9) |
| Note sheet | CSS3D element plus a thin white box; rises from the desk when `ended` | Holds `NoteEditor` (Req 11.7) |
| Lobby, villa | the nodes of `villa.glb` (building, garden, gate, path, benches, reception desk, cut-away roof and walls) | Loaded once, see 12.15 (Req 11.24). The exam room group is placed at its `exam_slot` node (12.17) |
| Lobby, coded | same slot: reception desk, two bench boxes, a plant from cylinders and spheres, a sign panel, anchors from a code table (`exam_slot` and `reception` included) | Shown while the villa loads and whenever it fails (12.15, Req 11.25). Holds Begin, the check-in panel and the demo picker panel (Req 11.5) |
| Kiro | ghost figure from the figure builder in `props.ts`: rounded sheet-body capsule, two dot eyes, white with a teal accent, gentle float | Stands at the `reception` anchor; visual only, still with reduced motion (12.18, Req 12.6, 12.11) |
| Crowd | stylised figures and animals from the figure builder in `props.ts` | Visual only, see 12.16 (Req 11.26 to 11.28) |

The villa (or the coded lobby) is the outer group and the exam room is a child group placed at the `exam_slot`
anchor (12.17). The patient figure is a child of the room group, built once and reused for the entrance walk,
the seated pose and the portrait (12.14). The camera cuts or glides between outside, reception and the room;
nothing is unloaded, so a second visit starts instantly.

### 12.3 Panels and the store

Each panel (`Transcript`, `Chart`, `RecordPanel`, `WarningBanner`, `NoteEditor`, `DemoPicker`) is a normal
React component. `RoomView` creates one container `div` per panel, wraps it in a `CSS3DObject`, and renders
the component into it with a React portal. `FlatView` renders the same components into a CSS grid. Because
the components and the store are shared, switching views only changes where the containers live; the store,
the pipeline, the stream and the extraction queue are mounted above `ViewHost` and are untouched
(Req 11.14, 11.17).

`viewModel.ts` is a pure function of the visit state and the check-in state (`CheckInState`, same store, not in
`shared/`, so the core stays unchanged):

```ts
interface RoomViewModel {
  shot: "outside" | "reception" | "live" | "note";   // idle + stage outside -> outside; idle + inside -> reception;
                                                     // listening -> live; ended or signed -> note (Req 11.31)
  patient: "absent" | "entering" | "seated";  // idle -> absent; Begin -> entering; after the walk -> seated
  profileCard?: { name: string; age: number; medications: string[]; allergies: string[] };  // from the open record, by check-in or by name
  kiroLine?: string;                          // buildGreeting(result), idle and inside only (Req 12.7)
  bubbles: { doctor?: BubbleText; patient?: BubbleText };   // partial turn wins over last final
  warningVisible: boolean;                    // any warning in the current derived list
  noteRaised: boolean;                        // state is ended or signed
  activeSpeaker?: "doctor" | "patient";
}
```

The camera view the doctor picks (`live`, `doctor`, `door`, `corner`) is scene-local UI state in the room
module, not visit state (12.12). The scene reads this model and the view choice, and nothing else
(Req 11.8). A `signed` visit stays on the note shot until the
doctor starts a new visit or returns to the lobby.

### 12.4 Camera and motion

`shots.ts` gives a position and a look-at point per shot and per named view. A move is a fixed-length ease
(about 0.9 s) between two poses, driven by the render loop; a new request mid-move starts from the current
position. Moves are visual only: `Begin` starts the visit at once (Req 11.6, 11.20). With `prefers-reduced-motion` the camera cuts,
the pointer sway and drag inertia are off, the patient appears seated, and bubbles, warning, profile card
and sheet appear and disappear without animation (Req 11.15).
The live shot is framed so that the wall screen (with the record and profile card), both bubbles and the warning are inside
the view at 1280x720 and larger, with panel text at least 14 px on screen (Req 11.4).

### 12.5 Accessibility in 3D

- Panels are real DOM, so text can be selected, read by a screen reader and zoomed with the browser.
- The DOM order of the panels is control bar, transcript, chart, record, warning, note, independent of their
  position in space; `tabindex` is not used to reorder (Req 11.10, 11.11).
- CSS3D transforms can move a focused element off screen. When a panel gets keyboard focus, the camera moves
  to the shot that shows it (a no-op for the live shot) and the panel keeps a visible focus ring.
- Speech bubbles carry `aria-hidden="true"` because the transcript holds the same text. The warning panel is
  a `role="alert"` region and is announced once per new warning (Req 11.11).
- The canvas is `aria-hidden="true"` and has no focusable content.
- The control bar is plain 2D HTML, so Begin, End, swap, sign, the view switch and the four view buttons stay
  reachable at any camera position. Orbit and zoom are pointer and wheel only; the view buttons are the
  keyboard route to every camera pose, and Live is always one activation away (Req 11.19).
- The profile card is real DOM after the record in reading order; the portrait is an `img` with alt text
  naming the patient (Req 11.22).

### 12.6 Fallback and capability

`capability.ts` tests for WebGL (`canvas.getContext("webgl2")`) before the scene module is imported. The
scene module is loaded with a dynamic `import()` so the flat view never downloads three (Req 11.12).
Switch to flat when: WebGL is missing, `scene.start()` throws, or `webglcontextlost` has no
`webglcontextrestored` within 3 s (Req 11.13). A one-line notice names the reason. The doctor can switch
back and forth by hand; the choice is stored under `ghost-scribe.view` (Req 11.14). Default is the room
view.

### 12.7 Performance (Req 11.16)

Pixel ratio `min(devicePixelRatio, 2)`; one directional light with a soft shadow map for the room,
hemisphere light for fill, no post-processing; the soft indirect look comes from emissive cove strips and
the environment map, not from extra lights; the portrait render (12.14) is one off-screen draw per patient,
cached by patient id, and does not run in the render loop; the villa stays within 60,000 triangles and 40 draw
calls and the crowd within 4 figures and 4 animals (12.15, 12.16); geometry reused and instanced where repeated; the render loop stops on
`visibilitychange` to hidden; `dispose()` frees geometries, materials and renderers on unmount. A small
frame-time monitor in `capability.ts` offers the flat view when the rolling frame rate stays under 24 fps
for 5 seconds.

### 12.8 What does not change

`shared/` (schemas, drugs, rules, check, chart, names, turns, visit, note, redact), the server, the stream
client, the pipeline, and the golden tests. The room adds files under `client/room/` and changes how
`App.tsx` mounts the existing components.

### 12.9 Style reference: Sena's Go2 lesson

Second reference, alongside the mockup: `docs/design/reference/go2-lesson.html` and `go2-anatomy.html` (a
Unitree Go2 lesson). Same author, same three.js approach as the room: everything built in code, people at
real scale, a full-screen scene with a side panel, stepped by buttons. Open them for the look; do not
lift their code wholesale.

Reuse:

- **Geometry.** `RoundedBoxGeometry`, capsules, spheres and cylinders, small bevel radii. Build every prop
  through one `part()` helper that sets cast and receive shadow and picks a material by role. People: capsule
  limbs, box torso, stretched sphere head, hair cap, no face; the lesson builds a figure about 0.4 units
  tall and scales it by 4.5 to adult height, so keep one `HUMAN` scale constant and size desk and chairs
  from it.
- **Materials.** `MeshPhysicalMaterial` with a few roles: glossy shell (roughness about 0.3, light
  clearcoat) for walls, desk and coat; satin dark for screens and frames; matte for fabric. Pale, almost
  white surfaces with one teal accent and red only for the warning (palette in the lesson `:root`).
- **Lighting.** Hemisphere light, one warm directional light with a soft shadow (PCF, radius about 6,
  small `normalBias`), a `ShadowMaterial` catcher on the floor, ACES tone mapping at exposure about 1.05,
  sRGB output. `RoomEnvironment` through `PMREMGenerator` for reflections: it is generated in code, so it
  fits Req 11.1.
- **Camera.** Perspective, FOV about 30 so the room reads as a diorama, not a wide-angle interior. Moves are
  an exponential ease toward a target position and look-at point (`1 - exp(-k dt)` style), and the lesson
  skips the ease when reduced motion is set. This matches 12.4; use it for the shot glide.
- **Panel layout (control bar and note shot).** Step buttons as numbered round dots on a thin progress line,
  previous and next as round buttons, mono small-caps captions, `:focus-visible` ring in teal, a
  `prefers-reduced-motion` rule that turns off transitions. Use these for the 2D control bar and the shot
  switcher (lobby, live, note).

Do not copy:

- **Autoplay.** The anatomy file starts playing on a timer. The room never advances by itself: shots change
  on Begin, End, Sign, return to lobby, or focus (12.5). No timer, no auto-step toggle.
- **Unbounded orbit, pan and zoom.** The lesson lets the user move the camera anywhere. The room allows orbit
  and zoom (Req 11.19) but clamps them to the inside of the room (12.12), has no pan, and always offers the
  Live view in one click, so the panels stay readable (Req 11.4). Use the orbit idea, not the lesson's
  unbounded limits.
- **Orthographic camera** (anatomy file): it breaks the CSS3D panel perspective.
- **CSS2D labels.** Text in the room lives in React panels on the CSS3D layer, not in canvas-attached labels.
- **Ghosting parts by opacity** (focus, x-ray), edge-line overlays, hazard zones, signal rings, step
  `hz` and `net` logic: teaching effects with no counterpart here. Transparent materials also cost sort
  and shadow work (Req 11.16).
- **The three extra lights** (fill and rim in addition to the sun). Keep hemisphere plus one directional
  (12.7).
- **Google Fonts and the CDN import map.** Use the app's bundled fonts and the `three` package (Req 11.1).
- **Language toggle, "FIG" captions, side panel of 580 px.** The room has no side panel; its text sits on
  the wall screen.

### 12.10 Style: calm Nordic body-scan clinic (Req 11.23)

A look, not a brand. No name, logo, text or product from any clinic appears in code, strings or the room.

- **Shape.** Walls meet the floor, the ceiling and each other with large radii (about 0.6 to 1.0 m at room
  scale), so the room reads as one soft shell. Built from extrude geometry with rounded profiles and
  cylinder quarter-sections, merged per material to keep the geometry count low (Req 11.16).
- **Materials.** Light wood (pale birch, satin, a warm off-white base colour with faint stripes from a small
  procedural canvas texture generated at start-up, which is allowed because it is drawn in code) for floor,
  desk top, door and trim. Matte pale walls and ceiling. Satin dark only for the screen glass.
- **Light.** Hemisphere fill, one warm directional light with a very soft shadow (large PCF radius, low
  intensity), `RoomEnvironment` for reflections, and emissive cove strips along the wall-to-ceiling curve
  and behind the screen for indirect glow. No point lights, no hard shadow edges.
- **Colour.** Warm whites, light wood, a muted teal accent shared with the panels, red only for the warning
  (Req 10.9).

### 12.11 Door and patient entrance (Req 11.20)

The door sits in the right side wall near the front. On Begin the store starts the visit first; the scene
then reads `patient: "entering"` and plays one scripted sequence: the door opens (about 0.4 s), the patient
walks a short path to the chair (about 1.6 s) with a simple stride from swinging limbs, sits (about 0.6 s)
and the door closes. Total 2 to 3 s. The sequence is visual only: it adds no state to the visit, and the
view model returns `seated` when it ends. If the visit ends or returns to `idle` mid-walk, the patient
snaps to `absent` or `seated` to match the model. With reduced motion the patient is placed seated and the
door stays closed. When idle the patient is hidden (`absent`); the doctor sits in the room from the start.
When a villa patient was called on Begin (12.16), their walk to the villa door runs first or in parallel and
ends where this entrance starts; this sequence is the same one, with no change to its timing or door.

### 12.12 Looking around (Req 11.19)

Named views in `shots.ts`: `live` (the default framed shot of 12.4), `doctor` (from the doctor's seat toward
the patient and wall screen), `door` (from the doorway looking into the room), `corner` (the exam corner,
seen from a rear corner of the room). Orbit and zoom use a small hand-written controller (or three's
`OrbitControls` imported from `three/examples/jsm`, which is code, not an asset) around a target near the
desk (or near the villa entrance outside, or the reception desk inside). Named views and the Live pose are
stored room-local and composed with the `exam_slot` transform (12.17). Limits:

- horizontal angle: none, a full 360 degrees; the camera may go outside the walls;
- polar angle limited so the camera stays above the floor (or ground) with a margin and does not flip over
  the top;
- distance clamped: a minimum so it never enters the desk, figures or door, and a maximum that keeps the
  whole room (or villa and garden) in range;
- no pan.

Cut-away (`cutaway.ts`, Req 11.19). The room shell is built as separate pieces per wall plus the ceiling (the
coved corners belong to the wall they bend into). Each piece has an outward normal. A pure function takes the
camera position and returns the set of pieces to hide: a piece is hidden while the camera is on its outer side
(dot of the camera offset from the piece centre with the outward normal greater than zero, with a small hysteresis
so a piece does not flicker on the boundary). Hidden pieces get `visible = false`, which also removes them
from the shadow pass. The same function is applied to villa nodes whose names start with `cutaway_` and carry
the outward direction in their name (`cutaway_north`, `cutaway_east`, ...). Floor and ground never hide.

Wall screen from behind. The wall screen sits on the back wall. While the camera is on the outer side of that
wall, its CSS3D panels get `opacity: 0` and `pointer-events: none` (a short fade, none with reduced motion).
They stay in the DOM and the accessibility tree and keep their reading order (Req 11.10, 11.11). If one
receives keyboard focus, the camera moves to Live (12.5). Speech bubbles and the warning are billboards and
need no change.

Dragging stops any glide in progress. A view button starts the standard ease to that pose and resets the
orbit target. Live restores the exact shot of 12.4. With reduced motion, buttons cut and drag has no
damping. The note shot after `ended` still moves the camera by itself; a later drag moves it again.

### 12.13 Wall screen and profile card (Req 11.21, 11.22)

The wall screen is a recessed frame set into the back wall; its glass plane is flush with the wall surface
and carries one CSS3D panel that is a layout of the existing components: transcript and chart columns as
before, and the record as a third region. The `PatientProfileCard` is a React component shown above the
record when a record is attached:

```ts
interface PatientProfileCardProps {
  name: string; age: number;
  medications: string[];       // "name dose" strings from the record
  allergies: string[];         // "substance (reaction)"
  portraitUrl?: string;        // data URL from the scene; absent in the flat view or on failure
}
```

It reads only the open record and the portrait; it holds no domain logic. The flat view uses the same
component with `portraitUrl` undefined and draws a CSS silhouette.

### 12.14 Portrait from the 3D figure (Req 11.22)

`portrait.ts` (room module, may import three) renders the patient figure to an off-screen
`WebGLRenderTarget` or a small second canvas (256 x 256) with a fixed head-and-shoulders camera, soft
light, a pale background and a transparent edge, then returns a PNG data URL (`toDataURL`). The figure's
look can vary by patient with only code-set parameters from the record (skin tone, hair colour and shape
chosen from the patient id), so the four patients differ. Cached per patient id. No photo, image file or
network request is involved. Called when a record opens, from the room module, and passed to the card as
`portraitUrl`; failure leaves it undefined and the card shows text only. Because the seated figure may not
yet exist (Begin plays the walk), the portrait uses its own copy of the figure geometry, not the animated
one.

### 12.15 Villa model and fallback (Req 11.24, 11.25)

`villa.glb` is modelled in Blender by Claude Code and exported once as a binary glTF with meshopt compression
and textures resized to at most 2048 px (WebP or KTX2 inside the file, one material per surface kind). It lives in
`public/models/` and is served from the app's own origin. Budget: at most 3 MB over the wire, 60,000 triangles,
40 draw calls after load. The Blender source and the export settings are kept under `docs/design/villa/`.

Required nodes (empties, names exact): `gate`, `path_0` to `path_n` (in walking order), `bench_0` to
`bench_k` (seat position and facing), `pet_0` to `pet_k` (spots beside a bench or the path), `villa_door`
(where the called patient leaves the garden), `reception` (where Kiro stands, with facing), `exam_slot`
(origin and facing of the exam room, 12.17). Optional: `cutaway_*` walls (12.12); the roof and the walls
around `exam_slot` must be cut-away nodes (Req 11.30). A validator checks the anchor names and counts (at
least one gate, three path points, four bench seats, four pet spots, one door, exactly one `reception`,
exactly one `exam_slot`) and that the free volume at `exam_slot` is clear of villa meshes (Req 11.29).

Loading in `villa.ts`, started by the scene after it has drawn its first frame, so it never delays start-up:

```
state: "loading" | "ready" | "failed"   (scene-local, not in the visit store)
1. show the coded lobby, show the status line "Loading the clinic..." (role="status", aria-live polite)
2. fetch villa.glb with a 15 s timeout; if Content-Length or the body is over 3 MB -> failed("too large")
3. decode with GLTFLoader + MeshoptDecoder (bundled; no decoder URL)
4. validate anchors and triangle count -> failed("model incomplete") if they do not pass
5. build the villa group, swap it for the coded lobby, rebuild the anchor table from the nodes, state = ready
any failure or timeout: keep the coded lobby, show one line with the reason, state = failed, no retry
```

The coded lobby gets its anchor table (gate, path, benches, pet spots, door, reception, exam slot) from a small constant in
`props.ts`, so the crowd (12.16) runs the same way on either lobby; the coded lobby has a short straight path
and two benches. Begin, the demo picker and all panels work in `loading` and `failed`. A swap while a crowd
member is walking snaps that member to the matching spot of the new anchor table. Because the villa group
is loaded once and kept (12.2), a second visit needs no reload. `dispose()` frees the villa geometry and
textures. The flat view and the import check keep the flat bundle free of the loader (9.10).

### 12.16 Crowd: arrivals, benches, pets, called patient (Req 11.26 to 11.28)

`crowd.ts` has two parts. A pure scheduler (seeded random, so tests are repeatable) takes the anchor table and the
elapsed time and returns a list of members: `{ id, kind: "person" | "cat" | "dog", owner?, phase, position }`.
Phases: `arriving` (gate to a path point), `walking` (along the path), `sitting` (on a bench or a pet spot),
`leaving` (back along the path to the gate). A scene driver turns this list into figures.

- At most 4 people and 4 animals. A new arrival every 6 to 12 s while fewer than 4 wait; a person sits for 25 to
  60 s, then leaves. About one in three arrivals brings a cat or a dog, which follows the owner a step behind,
  then sits or lies at the nearest pet spot.
- People use the figure builder of `props.ts` with a per-member palette (no faces, as in 12.2). Cat and dog are
  small capsule-and-sphere builders with a tail and legs that swing for the stride. They are not in the GLB, so
  the file stays static and small.
- The crowd runs only while the visit is `idle` (outside or reception shot); it is unlinked from check-in
  (Req 12.12). On Begin the scheduler stops
  spawning, and picks the waiting person who has sat the longest (none if nobody sits). The called patient
  stands (about 0.5 s), walks the path to `villa_door` (about 1.5 s) and disappears into the door, then the
  entrance of 12.11 plays at the exam room. The pet stays seated. This is about the same length as the room
  entrance and runs while the camera glides, so it adds no wait. The store has already started the visit.
- When the visit returns to `idle`, the crowd restarts from a small seeded starting arrangement (two seated, one pet).
- Reduced motion: no scheduler ticks; the crowd is a fixed arrangement of two seated people and one pet, and the
  called patient is simply removed on Begin.
- Nothing in the crowd reads or writes the visit store, the record or any patient name. The scene stops it when
  the page is hidden. Figures and animals live in the canvas, which is `aria-hidden` and has no text.

### 12.17 Exam room inside the villa (Req 11.29 to 11.31)

The exam room is no longer a separate group beside the lobby. `scene.ts` builds the room group once, then
parents it to the active lobby's `exam_slot` anchor: the villa node when the villa is ready, the constant of
the coded lobby otherwise. When the villa swaps in (12.15), the room group is re-parented to the new anchor in
the same frame, with the same snap rule the crowd uses. Camera poses for `live`, `doctor`, `door`, `corner`
and `note` are stored in room-local coordinates and composed with the anchor transform, so Live frames the room
identically wherever the anchor sits (12.4 framing at 1280x720 is unchanged). The roof and the walls around the
slot are `cutaway_*` nodes (12.12), so a camera outside the villa sees into the room. The two outer poses,
`outside` (framing the villa and garden from the gate) and `reception` (framing the desk with Kiro), are
villa-relative and defined from the `gate` and `reception` anchors.

Flow and stage, all scene-local except the stage flag in `CheckInState`:

```
page load: stage = outside, shot = outside
Enter the clinic: stage = inside, shot = reception (glide, or cut with reduced motion)
Begin (only when inside): store starts the visit (1.2) first, then shot = live; the called patient walk
  (12.16) and entrance (12.11) play without delay
visit back to idle: stage = outside, shot = outside, check-in cleared, crowd restarts
```

The shipped villa file has no `exam_slot` or `reception`, so it needs one re-export (task 9.52); until then
the validator fails it, and the app runs on the coded lobby, which already holds both anchors.

### 12.18 Check-in at reception (Req 12)

`shared/checkin.ts` is pure and holds all decisions; the panel and Kiro only show its output.

```ts
matchIdCard(card: IdCard, records: PatientRecord[]): CheckInResult
  1. byId = records.filter(r => r.idNumber === card.idNumber)          // strict ===, no trim, no case fold
     byId.length === 1 -> match; >= 2 -> ambiguous(byId)
  2. else byName = records.filter(r => norm(r.fullName) === norm(card.fullName) && r.birthDate === card.birthDate)
     // norm = 3.6 normalisation (case, titles, punctuation, whitespace) without the one-character tolerance
     byName.length === 1 -> match; >= 2 -> ambiguous(byName)
  3. else none
  candidates sorted by record id, so the result does not depend on input order

buildGreeting(state): string       // fixed templates, only record fields, no LLM
  before scan:  "Welcome. Please scan your ID card."
  match:        `Welcome, ${record.fullName}. ${record.appointment.doctor}, ${record.appointment.room}.`
  choice:       "I could not match this card. Doctor, please choose the patient."
```

`reduceCheckIn(state, action)` handles `enter`, `openScan`, `scan(card, records)`, `choose(recordId)`,
`detach`, `visitReturnedIdle`, `reload`. It is the only code that changes `stage` and `checkedIn`; `beginAllowed(state)` is
`stage === "inside"`. The visit reducer does not import it. On Begin, the pipeline reads `checkedIn` and passes
that record to `startVisit`, so the key terms (2.9) come from it and no `UpdateConfiguration` is needed (3.8
covers records opened later by name).

Flow when a card is scanned in `inside`: the `CheckIn` panel lists the cards from `GET /api/idcards` (read-only,
`synthetic: true`, validated with the record loader's pattern; Req 9.1). Selecting one calls `scan`. On a match
the store sets `checkedIn` and the record panel, the profile card (12.13) and the key terms follow the open
record exactly as for a name match, so the wall screen of the exam room shows the record before Begin. On none
or ambiguous the panel shows the "which patient?" choice used by 3.4; `choose` then behaves like a match.
"Not this patient" dispatches `detach` and clears the record.

Kiro: built from the figure builder (12.2), placed at `reception`, with a small float and a turn toward the
camera on a scan, all skipped with reduced motion. Kiro's line is the `kiroLine` of the view model, rendered as
real HTML in a speech bubble (CSS3D, `aria-hidden`) and repeated in the `CheckIn` panel inside a
`role="status"` region (polite), so a screen reader hears it once. Kiro never calls the server except the
card list, never calls the LLM, and has no access to the camera or the microphone. No `getUserMedia`, `<input
type="file">`, canvas image read or OCR library is used by check-in; the import check of 9.10 adds these to its
banned list for `client/room/checkin*` and `client/components/CheckIn*`.

Flat view: the `CheckIn` panel sits first after the control bar (Enter the clinic, Kiro's line with a plain CSS
silhouette, Scan ID card, card list, choice, Not this patient). No three code.

Demo data: `data/idcards/` holds one exact-ID card per patient, one card with an unknown `SYN-` number and a
matching name and birth date (fallback step 2), and one card matching no one. The ambiguous case needs two records
with the same ID number or the same name and birth date, which the four shipped records avoid, so it is covered
by a two-record test fixture and by the property test, not by a shipped card. The four records gain `birthDate`,
`idNumber` and `appointment`; the other fields are unchanged.

## 13. Traceability: property-based criteria

2.8, 2.9, 3.6, 4.7, 4.8, 4.11, 5.2, 5.3, 5.4, 5.7, 6.3, 6.4, 6.5, 6.6, 6.7, 6.9, 6.12, 6.16, 7.2, 7.3, 7.6,
7.10, 9.2, 1.7, 12.1, 12.2, 12.7, 12.8. Section 11 (exam room interface) has no property-based criteria: it
is covered by component, unit and manual tests (section 11 of this document), because it is a view over the
tested core. Section 12 (check-in) marks the matcher, the greeting, the stage and the "check-in never changes
the visit" rule as property-based; Kiro, the scanner list and the camera moves are covered by component and
unit tests (card schema and `SYN-` prefix, no-camera and no-network spy, anchors) and the manual 3D check.

## 14. Time to catch (Req 13)

- `Turn` and `IncomingTurn` gain optional `endMs`: the end of the last word. `parseTurn` reads it from the last
  word of the `Turn` message and adds the audio sent before that connection began, so it is on one clock across
  reconnects. `scriptToTurns` estimates it from the speaking pace; `turns.json` is regenerated.
- `client/audioClock.ts`: `AudioClock`, in milliseconds. Live and file audio: `addMs` for every frame handed to
  the stream (rate 0, the clock is the audio). Replay: `seek(endMs)` at each stored turn and a rate equal to the
  replay speed against an injected wall clock, so the extraction latency counts.
- `shared/visit.ts` `stampCaught(before, after, audioMs)` is pure. For each warning in `after.warningsShown` that
  is not in `before.warningsShown`, it takes the chart medications that match each warning drug, the lowest-order
  source turn that has `endMs`, the latest of those ends over the drugs, and sets `caughtAfterMs = max(0, audioMs -
  end)` rounded to the millisecond. No such turn: no field. `deriveWarnings` copies `caughtAfterMs` from
  `warningsShown`, so the card and the note both read the stored value.
- `Warning` and `WarningSummary` gain optional `caughtAfterMs`. `formatCaught` gives "caught 1.6 s after it was
  said". The pipeline calls `stampCaught` where it already calls `setChart` and `setRecord`.

## 15. Visible guard (Req 14)

- `PanelData.dropped` (from `store.dropped`, which already holds `filterPatch` output) feeds a `GuardPills`
  region inside the chart panel. It remembers how many items it had at mount, shows each later item for
  `GUARD_MS = 6000` with a timer, and clears on a shorter list (new visit).
- Reason text: `unsupported-evidence` is "quote not in that turn"; `unknown-turn` and `no-source` are "not said in
  this visit". The region is a plain element with `aria-live="polite"` (no `role`, so the page keeps one status region). The strike-through is on the item text only.

## 16. Static hosted demo (Req 15)

- **Flag.** `client/staticDemo.ts` is the only module that reads data for the static build. `App.tsx` imports
  it with `if (import.meta.env.VITE_STATIC_DEMO === "1") await import("./staticDemo")`-style dynamic loading, so
  without the flag Vite removes the branch and the data never enters the bundle. `client/vite-env.d.ts` types
  `import.meta.env`. Vite's `server.fs.allow` lets the dev server read `data/` above the `client` root.
- **Data.** `import.meta.glob("../data/{patients,idcards}/*.json", { eager: true })` and the same for
  `turns.json` and `patches.json`; the WAVs come as hashed asset URLs (`?url`). `staticDemoData()` returns
  them; `createStaticFetch(data)` takes the data as an argument, so tests pass the real files without the flag.
- **Fake `/api`.** `createStaticFetch` returns a `fetch`: `GET /api/patients` and `/api/idcards` answer the
  bundled lists; `POST /api/extract` answers `patches[turnId] ?? {}` for the demo set with `useDemo(id)`;
  `POST /api/notes` answers 200 with `{ saved: true }` and stores nothing (the pipeline's store already holds the
  signed note); every other route answers 404. The pipeline is unchanged and cannot tell the answers from a
  server's (4.4 validation, evidence filter and merge all run).
- **Note.** `PipelineDeps.chartNoteOnly` makes `generateNote` skip `requestDraft` and set `buildFallbackNote`
  with `noteStatus: "chart"` (a new value) and no error. `NoteEditor` shows one sentence for it and no
  "Try again". `assembleNote` is not used.
- **Clock and audio.** `client/audio/player.ts` `WavPlayer` decodes the WAV into a Web Audio buffer, plays it,
  and reports `positionMs()` from `AudioContext.currentTime`. With no `AudioContext` or a decode failure it
  uses the wall clock and plays nothing. `begin({ replay, demo, player })`: the replay source starts the player,
  and for each turn waits until `positionMs() >= endMs`, then seeks the `AudioClock` to `endMs` and delivers the
  final turn through the same handler as the stream. Without a player the replay is that of 8.8 (startMs, wall
  clock). `stop()` stops the player. Because the turns are delivered by the audio's position, the subtitles
  cannot drift from the voices.
- **Timings.** `shared/demo.ts` `measureSpeech(pcm)` finds runs of at least 1.6 s of exact-zero samples (the
  1.7 s pause of `demo-voices.py` is exact zeros; speech from the voice service is never that long) and returns
  `{ startMs, endMs }` per stretch in between. `withMeasuredTimes(turns, stretches)` replaces the times and
  throws when the counts differ. `scripts/demo-files.ts` writes `turns.json` from the script text and the WAV;
  `--check` fails on a mismatch. `scriptToTurns` stays as the estimate for a script without audio.
- **UI.** `PanelData.recordedDemo` hides "Live microphone" and "Replay transcript only" in `DemoPicker`, and
  `RoomView` does not pass `onBeginLive` to Kiro's dialogue. `App` renders `RecordedDemoNotice` (a `role="note"`
  paragraph, fixed at the top left, small text) and selects `visit-1` first so Begin always has a demo.
- **Hosting.** `npm run build:demo` runs `VITE_STATIC_DEMO=1 vite build`, output `client/dist`; `vercel.json`
  gives that command and directory. The three WAVs (about 8.6 MB) are part of the output.
- **Tests.** `tests/static-demo.test.ts` (fake fetch routes; full replay of each demo through the pipeline with
  a fake player, golden result, no `/api/token`, no WebSocket, fallback note, signing keeps the note, warnings
  equal the rule table's); `tests/demo-timing.test.ts` (turns.json against the WAV) and
  `tests/demo-timing.property.test.ts` (15.5); panel tests for 15.8 and 15.9.
