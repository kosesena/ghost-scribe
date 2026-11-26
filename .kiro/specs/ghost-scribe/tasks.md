# Tasks: Ghost Scribe

Order matters: pure core first (tests before shell), then server, then streaming, then UI (flat panels first, then the 3D room), then demo.
Each task is small and names the requirements it satisfies. Tests cite the requirement they prove.
**[PBT]** = write a fast-check property test.

## Phase 0: Project setup

- [x] 0.1 Initialise the TypeScript project (Node 20, ESM) with React 18 + Vite (`react`, `react-dom`,
  `@vitejs/plugin-react`), `vitest` (with `jsdom` and `@testing-library/react`), `fast-check`, `zod`, `tsx`;
  add `npm test`, `npm run dev`, `npm run lint`. Check `.env.local` stays in `.gitignore`.
  _Requirements: 9.2, 9.13_
- [x] 0.2 Create the folder layout from design section 3 (including `client/App.tsx`, `client/store/`,
  `client/components/`) with empty modules and one passing smoke test.
  _Requirements: 9.1_
- [x] 0.3 Add a script that fails when a requirement marked **[PBT]** is not cited by a
  `*.property.test.ts` file.
  _Requirements: all [PBT] criteria_

## Phase 1: Schemas and data

- [x] 1.1 Write zod schemas and types: `Turn`, `Evidence`, `Chart`, `ChartPatch`, `PatientRecord`,
  `Warning`, `Visit`, `Note`.
  _Requirements: 3.1, 4.1, 4.6, 7.5_
- [x] 1.2 Write the 4 synthetic patient JSON files (age, conditions, medications, allergies, two past
  notes, `synthetic: true`). Include one patient on warfarin, one penicillin-allergic, one on an SSRI, one
  with no interactions.
  _Requirements: 3.1, 9.12_
- [x] 1.3 Record loader with schema validation and clear errors naming file and field; test with a broken
  file.
  _Requirements: 3.2, 3.10_
- [x] 1.4 Test that every record has `synthetic: true` and that the repo has no key-like strings.
  _Requirements: 9.12, 9.13_

- [x] 1.5 Check-in schemas (Sena's decision, design 12.18): add `birthDate`, `idNumber` (starts with `SYN-`)
  and `appointment { doctor, room }` to `PatientRecord`; add `IdCard` (`synthetic: true`, label, `idNumber`
  with `SYN-`, `fullName`, `birthDate`), `CheckInResult` and `CheckInState`. Update the schema tests.
  _Requirements: 3.1, 12.4, 12.5_
- [x] 1.6 Add `birthDate`, `idNumber` and `appointment` to the 4 synthetic records (other fields unchanged).
  Re-run the record loader tests of 1.3 and 1.4.
  _Requirements: 3.1, 3.2, 9.12_
- [x] 1.7 Write the synthetic ID cards in `data/idcards/`: one exact-ID card per patient, one card with an
  unknown `SYN-` number and a matching name and birth date, one card that matches nobody. Loader with schema
  validation naming file and field. Tests: every card has `synthetic: true` and a `SYN-` number; a broken card
  is refused with file and field; the shipped set covers match, fallback and none (the ambiguous case is a
  test fixture, not a shipped card).
  _Requirements: 12.4, 12.9, 9.12, 9.13_

## Phase 2: Safety core (rules and checks)

- [x] 2.1 Drug dictionary: canonical generics, brand names, spoken variants, class membership; `normalise()`.
  _Requirements: 6.12_
- [x] 2.2 **[PBT]** `normalise` is idempotent and case-insensitive.
  _Requirements: 6.12_
- [x] 2.3 Rule table with the 20 rules from design section 8, each with a `source` that is a public
  reference (FDA label or standard interaction reference) and risk text; allergy classes (penicillins,
  sulfonamides, NSAIDs). No clinician review.
  _Requirements: 6.1, 6.15_
- [x] 2.4 `validateRules()`: no duplicates, no unknown drugs, no empty classes, source present at load.
  _Requirements: 6.15, 6.16_
- [x] 2.5 **[PBT]** Validator accepts exactly the well-formed generated tables.
  _Requirements: 6.16_
- [x] 2.6 `checkMedications(meds, allergies)`: pairs, classes, allergies, stable sort, no LLM input.
  _Requirements: 6.2, 6.3, 6.6, 6.7, 6.8, 6.13, 6.14_
- [x] 2.7 **[PBT]** Determinism, symmetry, order independence.
  _Requirements: 6.3, 6.4, 6.5_
- [x] 2.8 **[PBT]** Completeness and precision against a naive reference for pairs and for allergy classes.
  _Requirements: 6.6, 6.7_
- [x] 2.9 Example tests for each of the 20 rules and each allergy class (one test per rule).
  _Requirements: 6.1, 6.8_

## Phase 3: Chart core

- [x] 3.1 `filterPatch(patch, turns)`: drop items with unknown turn ids or unsupported evidence; return
  dropped list.
  _Requirements: 4.6, 4.7, 4.8_
- [x] 3.2 **[PBT]** `filterPatch` keeps only items whose evidence is a normalised substring of a cited
  turn, and whose turn ids exist.
  _Requirements: 4.7, 4.8_
- [x] 3.3 `mergeChart(chart, patch)`: keys, latest value wins, source merge, `dropped` handling, removed
  keys respected.
  _Requirements: 5.1, 5.4, 5.5, 5.6, 4.16_
- [x] 3.4 **[PBT]** `mergeChart` is idempotent and never removes unmentioned items.
  _Requirements: 5.2, 5.3_
- [x] 3.5 **[PBT]** One entry per key with merged unique sources; every item has at least one source.
  _Requirements: 5.4, 5.7_
- [x] 3.6 Medication normalisation step for patches: canonical name, mark unknown drugs "unchecked".
  _Requirements: 4.9, 4.10, 6.13_
- [x] 3.7 **[PBT]** Applying patches in turn order gives the same chart regardless of response timing
  (ordered queue model).
  _Requirements: 4.11_

## Phase 4: Visit core

- [x] 4.1 Visit state machine: `idle → listening → ended → signed`, discard to `idle`, reject second visit.
  _Requirements: 1.2, 1.3, 1.6, 1.7_
- [x] 4.2 **[PBT]** Random action sequences never produce an illegal transition.
  _Requirements: 1.7_
- [x] 4.3 Turn reducer: dedupe by id, keep order, partial replacement, speaker mapping with swap.
  _Requirements: 2.5, 2.6, 2.7, 2.8_
- [x] 4.4 **[PBT]** Reducer is idempotent and ordered for any duplicate delivery order.
  _Requirements: 2.8_
- [x] 4.5 Key terms builder: record medications and allergies (default drug list when no record), no
  duplicates, at most 100 terms, each at most 50 characters.
  _Requirements: 2.9_
- [x] 4.6 **[PBT]** Key terms have no duplicates, never exceed 100, and no term exceeds 50 characters.
  _Requirements: 2.9_
- [x] 4.7 `matchPatients(text, patients)`: case, titles, punctuation, one-character tolerance for names of
  6 or more characters, ambiguity result.
  _Requirements: 3.3, 3.4, 3.6_
- [x] 4.8 **[PBT]** Matches name variants; never matches text without a name.
  _Requirements: 3.6_
- [x] 4.9 Attach-record logic: first match opens, later matches ignored, manual change allowed.
  _Requirements: 3.3, 3.5_
- [x] 4.10 Derived warnings: after every chart or record change, `warnings = checkMedications(...)`;
  acknowledgement kept while the cause remains; history in `warningsShown`.
  _Requirements: 3.7, 6.9, 6.10, 6.11_
- [x] 4.11 **[PBT]** Shown warnings equal `checkMedications` of the current list after any edit sequence.
  _Requirements: 6.9_

- [x] 4.12 `shared/checkin.ts`: `matchIdCard(card, records)` (exact ID number, then normalised full name plus
  exact birth date, else none; candidates sorted by record id; no LLM). Example tests: match by ID, ID wins
  over a conflicting name, fallback by name and birth date, wrong birth date gives none, off-by-one ID gives
  none, two-record fixture gives ambiguous.
  _Requirements: 12.5, 12.8_
- [x] 4.13 **[PBT]** `matchIdCard`: exact ID returns that record whatever the name; name and birth date only
  when no ID matches; a different birth date never matches; all and only matches are listed, independent of
  record order; two or more matches never give a match; no match gives none.
  _Requirements: 12.8_
- [x] 4.14 `buildGreeting(state)`: welcome, match (full name, doctor, room from the record) and choice
  templates. **[PBT]** for any record the match line contains the full name, doctor and room exactly, and the
  same input gives the same text. Unit test: nothing in `shared/checkin.ts` imports a network or LLM client.
  _Requirements: 12.7_
- [x] 4.15 `reduceCheckIn` and `beginAllowed`: stage `outside -> inside` on Enter, `inside -> outside` on
  return to `idle` or reload; `scan`, `choose`, `detach` actions; `checkedIn` set only by a match or a choice.
  **[PBT]** for any action sequence Begin is allowed only in `inside` and the stage takes no other
  transition.
  _Requirements: 12.2, 12.5, 12.1_
- [x] 4.16 **[PBT]** Extend the generator of 4.2 with check-in actions: no sequence produces a visit
  transition that 1.7 forbids, and check-in actions never change the state, transcript, chart or warnings of a
  running visit.
  _Requirements: 12.1, 1.7_
- [x] 4.17 Begin with a checked-in record: the visit starts with that record attached, key terms built from it,
  later name matches ignored (3.5); without a check-in the name fallback attaches the record as before.
  _Requirements: 12.5, 3.3, 3.5, 2.9_

## Phase 5: Note core

- [x] 5.1 `buildNoteInput(turns, chart, record, warnings)`.
  _Requirements: 7.2, 7.3_
- [x] 5.2 **[PBT]** Deterministic; every final turn once, in order; every chart item and warning present.
  _Requirements: 7.2, 7.3_
- [x] 5.3 Note statement filter: drop statements with no valid source or unsupported evidence.
  _Requirements: 7.5, 7.6_
- [x] 5.4 **[PBT]** Filtered notes contain only statements with valid sources.
  _Requirements: 7.6_
- [x] 5.5 Warnings section built by code; Assessment fallback "not stated"; Plan from chart.
  _Requirements: 7.7, 7.8, 7.9_
- [x] 5.6 `buildFallbackNote` without the LLM.
  _Requirements: 7.12_
- [x] 5.7 `renderNote` and `parseNote`. **[PBT]** round trip.
  _Requirements: 7.10_
- [x] 5.8 Signing logic: signed note read-only, addendum keeps original, add to record past notes.
  _Requirements: 7.14, 7.15, 7.16_

## Phase 6: Server

- [x] 6.1 Server skeleton: bind `127.0.0.1`, local-origin check, start-up check for
  `ASSEMBLYAI_API_KEY`, request schema validation, 400 on invalid bodies.
  _Requirements: 9.1, 9.5, 9.7, 9.9_
- [x] 6.2 `redact()` and use it in every log and error path. **[PBT]** no generated input leaves the key
  value in the output.
  _Requirements: 9.2_
- [x] 6.3 `GET /api/token`: mint a fresh token each call; return only token and expiry; error path with
  mocked fetch.
  _Requirements: 9.3, 9.4, 9.6_
- [x] 6.4 `GET /api/patients` and `GET /api/patients/:id` from JSON files.
  _Requirements: 3.1, 3.10, 9.1_
- [x] 6.5 Atomic JSON store (write temp, rename) and `POST /api/notes` (stores the signed note with the full transcript, no audio); test a
  simulated write failure.
  _Requirements: 7.14, 7.16, 7.18, 9.8, 9.11_
- [x] 6.6 Gateway client: chat completions with JSON schema, temperature 0, 30 s timeout, queue at 30
  requests per minute, `Retry-After` handling.
  _Requirements: 4.3, 4.13, 9.10_
- [x] 6.7 Extraction prompt and `POST /api/extract` (prompt snapshot test; no network in tests).
  _Requirements: 4.2, 4.3, 4.15_
- [x] 6.8 Note prompt and `POST /api/note`.
  _Requirements: 7.4, 7.7, 7.8_

- [x] 6.9 `GET /api/idcards`: read the synthetic cards from `data/idcards/`, validate each, name the file and
  field on failure; no write route. Test with a broken card file.
  _Requirements: 9.1, 12.4, 12.9_

## Phase 7: Streaming client

- [x] 7.1 WAV reader and PCM framer (16 kHz mono 16-bit, 50 ms frames); unit test frame sizes.
  _Requirements: 2.4, 8.3_
- [x] 7.2 `AudioSource` interface, `FileSource` (real-time pacing, speed-up option).
  _Requirements: 8.2, 8.3, 8.5_
- [x] 7.3 `MicSource` with AudioWorklet downsampling to 16 kHz; permission-denied path.
  _Requirements: 2.4, 2.12_
- [x] 7.4 `StreamClient`: token fetch, URL with parameters (`keyterms_prompt` as a JSON string), `Begin`
  model check, send frames, parse `Turn` and `Termination`. Tested against a fake WebSocket server.
  _Requirements: 2.1, 2.2, 2.3, 2.5, 2.6_
- [x] 7.4a `StreamClient.updateKeyTerms(terms)`: send `{"type":"UpdateConfiguration","keyterms_prompt":[...]}`
  (array, replaces the whole set) on the open socket without reconnecting. Test with the fake server that
  the message is sent once, the socket stays open, and the terms are kept for a later reconnect.
  _Requirements: 3.8, 2.9_
- [x] 7.5 Reconnect with fresh token, 3 attempts, growing delay, per-connection `epoch` offset for turn ids
  (numbering is per connection); tests with the fake server dropping connections and restarting
  `turn_order` at 0.
  _Requirements: 2.10, 2.11, 9.4_
- [x] 7.6 End-visit sequence: `Terminate`, wait for `Termination`, stop audio, drain extraction queue.
  _Requirements: 1.4_

## Phase 8: Pipeline

- [x] 8.1 Extraction queue: serial, in order, validate, filter, retry once, 429 back-off, failed marking.
  _Requirements: 4.2, 4.4, 4.5, 4.11, 4.12, 4.13, 4.14_
- [x] 8.2 Wire turns → name matcher → record open → rebuilt key terms → `UpdateConfiguration` (no
  reconnect).
  _Requirements: 3.3, 3.7, 3.8, 2.9_
- [x] 8.3 Wire chart patches → merge → checks → store.
  _Requirements: 5.1, 6.9_
- [x] 8.4 Note generation flow: build input, call server, validate, retry, fallback.
  _Requirements: 1.5, 7.1, 7.4, 7.11, 7.12_
- [x] 8.5 Pipeline integration test with fake WebSocket and stub LLM covering a full scripted visit.
  _Requirements: 8.5, 8.7_

- [x] 8.6 Wire check-in: `CheckIn` state in the store, cards from `/api/idcards`, scan -> `matchIdCard` ->
  record open (record panel, profile card, key terms), choice and "Not this patient". Integration test with a
  stub fetch that check-in makes no LLM request and no request other than the card list.
  _Requirements: 12.5, 12.7, 12.12_

## Phase 9: Interface

- [x] 9.1 React app shell (`App.tsx`, store provider, `Controls`, `StatusBar`): Begin/End controls, connection state, demo label, synthetic-data line, English text. Mount the store, pipeline and stream above the view layer so a view switch never remounts them (see 9.12).
  _Requirements: 1.1, 1.3, 10.3, 10.7, 10.8, 8.6_
- [x] 9.2 `Transcript` component: partial turn, final turns, speaker labels, swap control, per-turn status.
  _Requirements: 2.5, 2.6, 2.7, 4.12, 4.5_
- [x] 9.3 `RecordPanel` component: read-only record, "which patient?" choice, manual change control.
  _Requirements: 3.3, 3.4, 3.5, 3.9_
- [x] 9.4 `Chart` component: sections, "unchecked" badge, remove action, light entry animation for new
  items (respect `prefers-reduced-motion`).
  _Requirements: 4.1, 4.10, 4.16, 5.10_
- [x] 9.5 Provenance links between chart items and transcript turns, both directions.
  _Requirements: 5.8, 5.9_
- [x] 9.6 `WarningBanner` component: severity icon, colour and label, new-warning mark, acknowledge action, clear on
  cause removal.
  _Requirements: 6.8, 6.10, 6.11, 10.5_
- [x] 9.7 `NoteEditor` component: sections, statement editing, Try again, Sign, addendum, patient choice if no record,
  save-failure message.
  _Requirements: 7.11, 7.13, 7.14, 7.15, 7.17, 7.18_
- [x] 9.8 Error surfaces: token failure, wrong model, mic denied, reconnect states.
  _Requirements: 2.3, 2.11, 2.12, 9.6_
- [ ] 9.9 Keyboard and accessible-name pass over every control, with component tests (Testing Library
  queries by role and name), run against the flat view. The room view repeats it in 9.16 to 9.21.
  _Requirements: 10.6_

### 9b. Exam room interface (3D, with flat fallback)

Panels from 9.1 to 9.7 stay the only place text and controls are written. The room is a view over them
(design section 12). The pure core in `shared/` is not edited in this phase. Reference only:
`docs/design/room-mockup.html`; build no asset loading for the exam room (the one exception is the villa
model of 9.36 to 9.45). Style reference for geometry, materials, lighting
and camera easing: design section 12.9 (`docs/design/reference/go2-*.html`).

- [x] 9.10 Add `three` and `@types/three`. Add an import check (lint rule or test) that fails if `client/`
  imports a GLTF, DRACO, RGBE or other loader, or any URL for scene content, and that fails if `shared/` or
  the flat view imports `three`.
  _Requirements: 11.1, 11.12, 11.17_
- [x] 9.11 `client/room/viewModel.ts` and `shots.ts`: pure mapping from visit state to
  `{ shot, bubbles, warningVisible, noteRaised, activeSpeaker }` and to camera positions; ease function and
  reduced-motion cut. Unit tests for every visit state, partial-over-final bubbles, and the cut.
  _Requirements: 11.2, 11.6, 11.7, 11.8, 11.15_
- [x] 9.12 `FlatView` (panels in a plain page layout, from `screen-mockup.html`) and `ViewHost` with the
  remembered switch (`ghost-scribe.view`). Build and test this before any 3D: it is the fallback and must
  work alone. Component tests: no three import, all panels and controls present, roles and names.
  _Requirements: 10.4, 10.6, 11.12, 11.14_
- [x] 9.13 `capability.ts`: WebGL check, context-loss timer (3 s), and the frame-rate watch (24 fps for 5 s);
  dynamic `import()` of the scene module. Unit tests with a mocked canvas and a fake clock.
  _Requirements: 11.13, 11.16_
- [x] 9.14 `scene.ts` base: WebGL and CSS3D renderers, camera, hemisphere and one directional light, resize,
  render loop, pause when hidden, pixel ratio cap, `dispose()`. Mount in `RoomView`; canvas `aria-hidden`.
  _Requirements: 11.1, 11.3, 11.16_
- [x] 9.15 `props.ts`: exam room shell, desk, chairs, doctor and patient (stylised, in code), wall screen
  frame, second screen. Clinical palette, no texture files, no models (9.25 allows a texture drawn in code; the villa GLB of 9.36 is the only model,
and only for the lobby).
  _Requirements: 11.1, 11.2, 10.9_
- [x] 9.16 `panels3d.ts`: portal each panel into a container, wrap in `CSS3DObject`; transcript and chart on
  the wall screen, record on the second screen. Keep DOM order as the reading order. Check the live shot
  fits all panels at 1280x720 with text of at least 14 px on screen.
  _Requirements: 11.2, 11.3, 11.4, 11.10, 11.11_
- [x] 9.17 Speech bubbles: billboarded CSS3D elements above each head showing the partial and last final
  turn; `aria-hidden`; active-speaker lean (off for reduced motion).
  _Requirements: 11.2, 11.11, 11.15_
- [x] 9.18 Floating warning above the desk: billboarded, same content as `WarningBanner`, `role="alert"`
  announced once per new warning, acknowledge control reachable by keyboard and pointer.
  _Requirements: 11.9, 11.11, 6.10, 6.11, 10.5_
- [x] 9.19 Note sheet: rises from the desk on `ended`, holds `NoteEditor` and Sign; camera moves to the note
  shot. Camera moves to the shot of any panel that receives keyboard focus.
  _Requirements: 11.7, 11.10_
- [x] 9.20 Reception lobby: stylised desk, benches, plant, sign; Begin and the demo picker live in the fixed
  control bar and the lobby panel; camera cut or glide between lobby and room on Begin and on return to
  `idle`. Test that the visit starts before the camera move ends.
  _Requirements: 11.5, 11.6, 8.2_
- [x] 9.21 Fixed control bar: Begin, End visit, swap speakers, view switch, connection state, "Demo" label,
  synthetic-data line; visible in every shot and in the flat view.
  _Requirements: 11.10, 11.18, 10.7, 10.8, 8.6_
- [x] 9.22 Fallback wiring: on missing WebGL, scene error or lost context, switch to the flat view with a
  one-line reason; offer (do not force) the flat view on low frame rate. Test that switching views mid-visit
  keeps visit state, transcript, chart, warnings and the extraction queue, and drops no turn.
  _Requirements: 11.13, 11.14, 11.16, 11.17_
- [x] 9.23 Reduced motion pass: camera cuts, no pointer sway, no animation on bubbles, warning, sheet and
  chart items.
  _Requirements: 11.15, 5.10_
- [ ] 9.24 Manual 3D check in a real browser (live shot readable, shots, fallback forced off, context loss,
  keyboard and screen-reader pass in both views); record the result in `docs/`.
  _Requirements: 11.4, 11.10, 11.11, 11.13, 11.16_

Revision (Sena's decisions): tasks 9.25 to 9.35 change the room built in 9.15 to 9.20. They replace the
second screen with a wall-flush screen, replace "fixed shots, no free orbit" with a clamped look-around
(design 12.12), add the door and entrance, the profile card and the Nordic style. Where a done task says
"second screen" or "fixed shots", these tasks take precedence. 9.24 should be run after 9.35.

- [x] 9.25 Style pass, shell (design 12.10): rebuild the room shell as a coved shape (curved wall corners and
  wall-to-ceiling edge, rounded profiles merged per material), light wood floor, desk top and trim from a
  small canvas-drawn wood texture generated in code, matte pale walls. No brand name, logo or product name
  anywhere in code or strings. Add a test that scans `client/room/` for a short list of banned brand words
  kept in the test itself.
  _Requirements: 11.1, 11.23, 10.9, 11.16_
- [x] 9.26 Style pass, light: hemisphere fill, one warm directional light with a soft shadow, emissive cove
  strips along the ceiling curve and behind the screen, `RoomEnvironment` reflections; no extra lights, no
  hard shadow edge. Check the frame budget is unchanged (still one shadow-casting light).
  _Requirements: 11.23, 11.16_
- [x] 9.27 Wall screen: remove the second screen. Recess one screen frame into the back wall with the glass
  flush with the wall surface; move transcript, chart and record onto it as one CSS3D panel layout; remove
  floating-card placement for them. Keep DOM order. Re-check 14 px text at 1280x720 in the Live view.
  _Requirements: 11.2, 11.4, 11.21, 11.11_
- [x] 9.28 Door: add a door in the right side wall near the front (frame, leaf, hinge, light wood). Unit test
  for the door pose at each stage of the entrance sequence.
  _Requirements: 11.1, 11.20_
- [x] 9.29 Patient entrance: extend `viewModel.ts` with `patient: absent | entering | seated`; scene sequence
  of door open, walk, sit, door close (2 to 3 s total); patient hidden while `idle`; snap to the model on End
  or discard mid-walk; reduced motion places the patient seated with a closed door. Tests: visit starts
  before the walk ends and no turn is delayed, `idle` shows no patient, reduced motion shows seated,
  discard mid-walk.
  _Requirements: 11.6, 11.15, 11.20_
- [x] 9.30 Camera views and controller: add named views `live`, `doctor`, `door`, `corner` to `shots.ts`;
  orbit by drag and zoom by wheel and pinch, clamped inside the room (box, distance and angle limits, no
  pan); drag cancels a glide; no inertia in reduced motion. Unit tests: any drag or zoom input stays inside
  the clamp, each view pose lies inside the room, Live restores the exact default pose.
  _Requirements: 11.19, 11.15, 11.16_
- [x] 9.31 View buttons in the control bar: Live, Doctor's view, From the door, Exam corner; accessible
  names, visible focus, keyboard activation, one click on Live returns from any pose. Panels stop
  pointer-down propagation so text selection and controls still work with drag-to-orbit. Component tests by
  role and name; test that looking around changes no visit state, transcript, chart or warning.
  _Requirements: 11.19, 11.10, 11.14, 11.17_
- [x] 9.32 `PatientProfileCard` component (name, age, medications, allergies, portrait) in the shared panels,
  read-only; shown when a record opens, updated on patient change, removed on detach or `idle`. In the flat
  view it shows the same text with a CSS silhouette and no three import. Tab order: record, card, warning.
  Component tests including the "record changes" and "no portrait" cases.
  _Requirements: 11.22, 11.12, 11.10, 3.3, 3.5, 3.9_
- [x] 9.33 `portrait.ts`: render the patient figure (own geometry copy, per-patient code-set look) off-screen
  to a 256 x 256 PNG data URL with a fixed head-and-shoulders camera; cache by patient id; pass to the card;
  on failure leave the card text-only. Add a check that no image file or URL is loaded for it (extends the
  import check of 9.10). Test with a mocked renderer: the card receives a data URL, and a thrown error
  leaves `portraitUrl` undefined.
  _Requirements: 11.22, 11.1_
- [ ] 9.34 Update the focus and reduced-motion passes for the new parts: panel focus moves the camera to
  Live (a no-op there), the card and view buttons are reachable by keyboard, and the entrance, door, card
  and drag all respect reduced motion. Update the `ghost-scribe.view` and flat-view tests so the card and
  all panels still appear in the flat view.
  _Requirements: 11.10, 11.12, 11.15, 11.19, 11.22_
- [ ] 9.35 Update design mockup note: record in `docs/design/` that `room-mockup.html` is superseded for
  the screen, door and views (no second screen, no fixed-only shots), and that the Nordic style is a
  look reference with no brand or product named.
  _Requirements: 11.21, 11.23_

Revision (Sena's decision, villa lobby): tasks 9.36 to 9.46 replace the coded lobby of 9.20 with a villa-style
clinic and garden loaded from one compressed GLB, keep the coded lobby as the fallback, add the visual-only
crowd, and change the look-around of 9.30 and 9.31 to a full 360 degrees with wall cut-away (requirement
11.19). This replaces "no models" for the villa only; the exam room stays coded. Where 9.10 says "fails if
`client/` imports a GLTF loader" and where 9.30 says "clamped inside the room", these tasks take precedence.
Do 9.36 first (the file and its contract), then 9.37 and 9.38 can run in parallel. Run 9.24 after 9.46.

- [x] 9.36 Model the villa in Blender (Claude Code): villa-style clinic with a garden, garden gate, path,
  waiting benches, a door for the called patient, and the anchor empties named in design 12.15 (`gate`,
  `path_0..n`, `bench_0..k`, `pet_0..k`, `villa_door`, optional `cutaway_*`). Style as in 11.23. Export one
  GLB with meshopt compression and textures at most 2048 px to `public/models/villa.glb`; keep the `.blend`
  source and export settings in `docs/design/villa/`. Budget: at most 3 MB, 60,000 triangles, 40 draw calls.
  A script (`scripts/check-villa.ts`) reports size, triangles, draw calls and anchors, and fails over budget.
  _Requirements: 11.24, 11.23_
- [x] 9.37 Relax the import check of 9.10: allow `GLTFLoader` and `MeshoptDecoder` only inside
  `client/room/villa.ts`, and only for the one URL `/models/villa.glb`; still fail on any other loader
  (DRACO, RGBE, FBX, OBJ), any other model, texture or HDRI URL, and any `three` import in `shared/` or the
  flat view. Add a test that the flat view bundle holds no loader code.
  _Requirements: 11.1, 11.12, 11.24_
- [x] 9.38 `villa.ts`: load with a 15 s timeout, refuse a file over 3 MB, decode, validate anchors and
  triangle count, swap in for the coded lobby, rebuild the anchor table, set `loading | ready | failed`;
  status line "Loading the clinic..." (`role="status"`, polite) and a one-line failure reason; no retry.
  Add the coded lobby's anchor table to `props.ts`. Tests with a mocked loader and fake clock: success swap,
  timeout, oversize, decode error, missing anchor, Begin works in every state, no request to another origin,
  flat view never fetches the file.
  _Requirements: 11.5, 11.24, 11.25, 11.1, 11.12_
- [x] 9.39 Crowd scheduler (`crowd.ts`, pure): seeded arrivals, walk, sit, leave; at most 4 people and 4
  animals; pets follow their owner and settle at a pet spot; the called patient is chosen on Begin. Unit and
  property tests: counts never exceed the caps, every member stays on the anchor path, a pet never exists
  without an owner arriving or sitting, same seed gives the same list, no spawning outside `idle`.
  _Requirements: 11.26, 11.27, 11.28_
- [x] 9.40 Crowd figures and animals in `props.ts`: reuse the person builder with per-member palettes; add cat
  and dog builders (capsules, spheres, tail, swinging legs); scene driver places them from the scheduler and
  the active anchor table; snap members to the new table when the villa swaps in.
  _Requirements: 11.26, 11.23, 11.16_
- [ ] 9.41 Called patient walk: on Begin the waiting patient stands, walks to `villa_door`, vanishes, then the
  existing entrance of 9.29 plays at the exam room door (no change to the door or its timing); pet stays
  seated; with nobody waiting only the entrance plays. Tests: the visit starts before the walk ends, no turn
  is delayed, discard mid-walk resets the crowd, the visit state and the store hold no crowd data.
  _Requirements: 11.6, 11.20, 11.27, 11.28_
- [ ] 9.42 Reduced motion and hidden page for the crowd: fixed arrangement of two seated people and one pet,
  no walking, no tick; animation stops while the page is hidden; crowd stays out of the accessibility tree.
  Add to the pass of 9.34.
  _Requirements: 11.15, 11.28_
- [ ] 9.43 Cut-away (`cutaway.ts`): split the exam room shell into per-wall pieces plus the ceiling (coved
  corners go with the wall they bend into), each with an outward normal; pure function from camera position
  to the hidden set with hysteresis; apply to the room and to villa `cutaway_*` nodes; hidden pieces leave the
  shadow pass. Check the frame budget (still one shadow-casting light). Unit and property tests: for any camera
  position, no hidden piece lies on the room side of the camera, floor and ground never hide, no flicker
  at the boundary.
  _Requirements: 11.19, 11.16, 11.23_
- [ ] 9.44 Full 360 controller: remove the azimuth limit and the "inside the room" clamp of 9.30; keep the
  polar limit above the floor, the distance limits and the figure, desk and door keep-out; same orbit in the
  lobby. Wall screen panels fade out and ignore the pointer while the camera is behind the back wall; keyboard
  focus on one moves the camera to Live. Update the unit tests of 9.30: any drag or zoom input keeps the
  camera above the floor and outside the keep-out boxes and within the distance limits, a full turn of drag
  returns to the start angle, each named view still lies in its range, Live restores the exact default pose,
  looking around changes no visit state.
  _Requirements: 11.19, 11.4, 11.10, 11.15, 11.17_
- [ ] 9.45 Update the view tests of 9.31 and 9.34 for the new behaviour: view buttons still reach every pose,
  panels stay in the document and the accessibility tree while faded, and the flat view is unchanged.
  _Requirements: 11.10, 11.12, 11.19_
- [ ] 9.46 Budget and manual check: measure the frame rate in the villa lobby with a full crowd and in the
  exam room with cut-away on a mid-range laptop (at least 24 fps); test with the file missing, renamed, and
  cut to over 3 MB; record the results in `docs/` with the check of 9.24. Update `docs/design/` to say the
  mockup models and HDRI are still not used, and that `villa.glb` is the only model.
  _Requirements: 11.16, 11.24, 11.25_

Revision (Sena's decision, AI check-in at reception): tasks 9.47 to 9.55 add Kiro the ghost greeter, the
check-in flow and the exam room inside the villa. They change what 9.20 (lobby with Begin), 9.36 and 9.38
(villa anchors), 9.41 (called patient walk), 9.43 and 9.44 (cut-away, 360 degree look) built: the exam room
now stands in the villa at the `exam_slot` anchor, the scene opens outside, Begin is offered only after Enter
the clinic, and a record can already be open before Begin. Where an earlier task says "lobby" with Begin, or a
separate room group, these tasks take precedence. Do 4.12 to 4.17 first (pure core); 9.47 and 9.48 can run in
parallel with 9.52. Run 9.24 and 9.46 after 9.55.

- [x] 9.47 `CheckIn` panel (shared component, both views): Enter the clinic, Kiro's line in a `role="status"`
  region (polite), Scan ID card, card list as buttons named by card label, "which patient?" choice, "Not this
  patient". Component tests by role and name in the flat view; reading order after the control bar; no
  `getUserMedia`, file input or OCR in check-in code (extend the import check of 9.10 to these files).
  _Requirements: 12.3, 12.4, 12.5, 12.10, 10.6_
- [ ] 9.48 Control bar and view model: Enter the clinic control; Begin hidden while `outside`; `viewModel.ts`
  adds shots `outside` and `reception`, `kiroLine`, and the stage from the store. Unit tests for every
  stage and visit state, a record opened by check-in shows the profile card while `idle`, and the stage
  returns to `outside` on return to `idle`.
  _Requirements: 1.1, 11.5, 11.6, 11.22, 11.31, 12.2_
- [ ] 9.49 Kiro in `props.ts`: ghost figure from the figure builder (white, teal accent, no costume), placed
  at the `reception` anchor, small float and turn to the camera on a scan; still with reduced motion; speech
  bubble billboard `aria-hidden`. Add to the brand-word scan of 9.25 if needed. Unit tests: still under
  reduced motion; no model, texture or font load.
  _Requirements: 12.6, 12.7, 12.11, 11.1, 10.9_
- [ ] 9.50 Place the exam room at the `exam_slot` anchor: parent the room group to the active lobby's anchor
  (villa node, or the coded lobby's constant), re-parent when the villa swaps in, store the camera poses
  (`live`, `doctor`, `door`, `corner`, `note`) room-local and compose with the anchor transform. Unit tests: the
  Live pose in world space follows the anchor, and framing at 1280x720 is unchanged.
  _Requirements: 11.29, 11.19, 11.4_
- [ ] 9.51 Coded lobby: add `reception` and `exam_slot` to its anchor table and place its desk and Kiro; the
  coded lobby must hold the exam room clear of the benches and path. Tests with the villa in `loading` and
  `failed`: Enter the clinic, check-in, Begin and the exam room all work.
  _Requirements: 11.25, 11.29, 11.31, 12.5_
- [ ] 9.52 Re-export `villa.glb` (Blender, Claude Code) with a `reception` empty, an `exam_slot` empty with a
  free volume for the room, and the roof and surrounding walls as `cutaway_*` nodes; keep the budget (3 MB,
  60,000 triangles, 40 draw calls); update the `.blend` and export notes in `docs/design/villa/`.
  _Requirements: 11.24, 11.29, 11.30_
- [ ] 9.53 Update `scripts/check-villa.ts` and the validator of `villa.ts`: require exactly one `reception`
  and one `exam_slot`, check the free volume at the slot is clear of villa meshes, fail with "model
  incomplete" otherwise. Tests with a mocked loader: missing `exam_slot` keeps the coded lobby and one reason
  line; Begin works in every state.
  _Requirements: 11.24, 11.25, 11.29_
- [ ] 9.54 Camera flow outside -> Enter the clinic -> Begin: poses `outside` (framing villa and garden from the
  gate) and `reception`; glide or cut (reduced motion); drag cancels a glide; cut-away applies to the roof
  and walls around the slot so the room is visible from outside. Tests: Begin starts the visit before the
  camera move ends and no turn is delayed; Live from any pose restores the exact pose; crowd and called patient
  walk are unaffected and carry no record or card data.
  _Requirements: 11.6, 11.19, 11.30, 11.31, 12.12, 11.28_
- [ ] 9.55 Manual check in a real browser: the full flow with the villa and with the coded lobby (outside, Enter
  the clinic, scan an exact-ID card, fallback card and no-match card, choice, Not this patient, Begin, End);
  both views; keyboard and screen-reader pass for the check-in; reduced motion. Record the result in
  `docs/` with 9.24.
  _Requirements: 12.3, 12.5, 12.10, 12.11, 11.31_

## Phase 10: Demo mode

- [x] 10.1 Write the 3 scripts (see design section 10) with expected events.
  _Requirements: 8.1, 8.4_
- [x] 10.2 Produce 3 synthetic WAV files (16 kHz mono) with ElevenLabs TTS, two clearly different voices
  (doctor, patient), from the written scripts (`scripts/voice-tour.py` pattern); list how they were made.
  _Requirements: 8.1, 8.9_
- [x] 10.3 Demo picker (a panel shown in the lobby and in the flat view) and Begin-with-file flow through
  the same pipeline.
  _Requirements: 8.2, 8.5_
- [x] 10.4 Golden files per demo and a golden test with the stub LLM; check no chart item lacks a source.
  _Requirements: 8.7, 10.2_
- [x] 10.5 Offline "transcript only" replay from `turns.json`.
  _Requirements: 8.8_

## Phase 11: Checks and finish

- [ ] 11.1 Verify against live AssemblyAI once: `Begin` shows the expected model, Medical Mode output looks
  right, token flow works. Record the result in `docs/`.
  _Requirements: 2.2, 2.3, 9.3_
- [ ] 11.2 Run all three demos end to end in the room view and once in the flat view, starting each from
  outside through Enter the clinic and a check-in; time them against the 3-minute limit.
  _Requirements: 8.4, 10.4, 11.14, 12.5_
- [x] 11.3 Steering and hooks: add a test-on-save hook; confirm tests cite requirements.
  _Requirements: tooling for all [PBT]_
- [ ] 11.4 README: setup, `.env.local`, running, the HIPAA note, cost estimate, "records and warns only",
  and a statement that the interaction table is for demonstration, not clinical use; the room and flat views,
  the view switch, and the WebGL requirement; check-in at reception (Kiro, synthetic ID cards only, no camera
  or OCR, matching is code and not the LLM).
  _Requirements: 9.13, 10.1, 10.10, 12.4, 12.7_
- [ ] 11.5 Repo audit: no keys, no real data, all records synthetic, licence present.
  _Requirements: 9.12, 9.13_

## Phase 12: Time to catch and visible guard

- [x] 12.1 `endMs` on turns (stream, demo script, `turns.json`), `AudioClock`, `stampCaught`, `caughtAfterMs`
  on warnings and note summaries, text on the warning card and in the note, tests.
  _Requirements: 13.1 to 13.5_
- [x] 12.2 `GuardPills` in the chart panel from `store.dropped`, 6 s, polite status, reasons, tests.
  _Requirements: 14.1 to 14.5_

## Phase 13: Static hosted demo

- [x] 13.1 `measureSpeech` and `withMeasuredTimes` in `shared/demo.ts`; `scripts/demo-files.ts` reads the WAVs;
  regenerate `turns.json`; tests that each file matches its WAV, and a property test.
  _Requirements: 15.4, 15.5_
- [x] 13.2 `client/staticDemo.ts`: bundled data, `createStaticFetch`, `useDemo`; tests for every route.
  _Requirements: 15.1 to 15.3, 15.7_
- [x] 13.3 `WavPlayer`; pipeline replay on the audio clock; `chartNoteOnly` and the note sentence.
  _Requirements: 15.4, 15.6, 15.10_
- [x] 13.4 UI: hide the microphone and live choices, the recorded demo notice, `App` wiring behind the flag.
  _Requirements: 15.1, 15.8, 15.9_
- [x] 13.5 `build:demo`, `vercel.json`, `vite-env.d.ts`, `server.fs.allow`, README section; build once and
  check the bundle has no live code path.
  _Requirements: 15.1, 15.11_
- [x] 13.6 `npm test`, `npm run lint`, `npm run check:pbt` pass.
  _Requirements: all of 15_
