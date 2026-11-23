# Design: Ghost Scribe

Requirement numbers (for example *Req 6.3*) refer to requirements.md.

## 1. Overview and principles

- **Pure core, thin shell.** All decisions (name matching, chart merging, safety checks, note input,
  validation) are pure TypeScript functions in `shared/`. The browser and the server only move data to and
  from them. Property-based tests live on this core (Req 1.7, 2.8, 2.9, 3.6, 4.7, 4.8, 4.11, 5.x, 6.x, 7.x).
- **The LLM extracts, the table decides.** The LLM output is untrusted text that must pass a schema and a
  verbatim-evidence check before it reaches the chart. Warnings come only from the rule table (Req 6.2).
- **One pipeline, two audio sources.** Microphone and demo file feed the same `AudioSource` interface
  (Req 8.5).
- **Server minimal.** Four jobs: mint tokens, proxy LLM calls, read records, write signed notes (Req 9.1).

## 2. Stack

| Part | Choice | Reason |
|---|---|---|
| Language | TypeScript, Node 20+ | One language for shared pure code |
| Server | Node `http` with a tiny router, no framework | Four routes only |
| Client | React 18 + Vite (TypeScript), state in one `useReducer` store with context | A polished live UI (animated chart, warning banners) is quicker to build well in React |
| Schemas | `zod` | One source for types and runtime validation (Req 3.2, 4.4, 9.9) |
| Tests | `vitest`, `fast-check` | fast-check is required by steering |

Dependencies: `react`, `react-dom`, `zod`, `vite`, `@vitejs/plugin-react`, `typescript`, `vitest`,
`fast-check`, `tsx`; dev only: `@types/react`, `@types/react-dom`, `@testing-library/react`, `jsdom`
(component tests and accessible-name checks, Req 10.6). Nothing else without a reason.

## 3. Repository layout

```
shared/            pure code, imported by client, server and tests
  schema.ts        zod schemas and types
  drugs.ts         drug dictionary + normalise()
  rules.ts         rule table + allergy classes + validateRules()
  check.ts         checkMedications()
  chart.ts         mergeChart(), filterPatch() (provenance checks)
  names.ts         matchPatients()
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
  components/      Transcript, Chart, RecordPanel, WarningBanner, NoteEditor, Controls, StatusBar
data/
  patients/*.json  4 synthetic records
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
| React components | Render the store state only; no domain logic (pure core in `shared/`) | 5.10, 10.x |
| `VisitStore` | Single source of truth: state, transcript, chart, record, warnings, acknowledgements | 1.x, 5.10, 6.9 |
| `NameMatcher` | `matchPatients(text, patients)` | 3.3 to 3.6 |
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
  conditions: string[];
  medications: { name: string; dose: string }[];
  allergies: { substance: string; reaction: string }[];
  pastNotes: { date: string; text: string }[];   // two at first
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
`data/notes/<patientId>/<visitId>.json`. Writes go to `*.tmp` and are renamed.

## 6. Streaming flow

1. Doctor presses Begin (Req 1.2). The client builds key terms from the record's medications and allergies
   if known, else a default list of common drug names (Req 2.9). Terms are capped at 100 and 50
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
7. On each final turn the `NameMatcher` runs while no record is attached (Req 3.3 to 3.5). When a record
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
  -> server: build prompt, call Gateway (temperature 0, JSON schema response_format), 30 s timeout
  -> server returns raw JSON
  -> client: zod validate (Req 4.4)  -> filterPatch (Req 4.7, 4.8) -> normalise meds (Req 4.9, 4.10)
  -> mergeChart (Req 5.x) -> store -> checkMedications (Req 6.9) -> UI
```

- **Prompt rules (in `prompts.ts`):** extract only what was said in the listed turns; quote the exact words
  in `evidence`; cite turn ids; never infer a diagnosis, vital or drug; return an empty patch when nothing
  new was said; a drug the doctor says "I'll give you" or "let's start" is `planned`, a drug the patient
  says they take is `current`, "let's stop" or "no ibuprofen" is `dropped`.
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
| Note generation fails | Retry, then fallback note | 7.12 |
| Save of signed note fails | Stay `ended`, show error, never show "signed" | 7.18 |
| Bad request body | 400 with field list | 9.9 |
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
| Property | `check`, `chart`, `names`, `turns`, `visit`, `note`, `redact`, rule validator | fast-check |
| Unit | zod schemas, prompts (snapshot), token route with mocked fetch, store atomic write | vitest |
| Golden | Fixed transcript + stub LLM -> expected chart, warnings, note facts, per demo | vitest |
| Integration | Fake WebSocket server replays `Begin`, `Turn`, `Termination`; client end-to-end | vitest |
| Manual | Live mic visit; check `configuration.model`; a demo run-through | checklist |

Every test file begins with a comment listing the requirements it proves. A small script checks that every
requirement marked **[PBT]** is cited by at least one test file whose name ends in `.property.test.ts`.

## 12. Traceability: property-based criteria

2.8, 2.9, 3.6, 4.7, 4.8, 4.11, 5.2, 5.3, 5.4, 5.7, 6.3, 6.4, 6.5, 6.6, 6.7, 6.9, 6.12, 6.16, 7.2, 7.3, 7.6,
7.10, 9.2, 1.7.
