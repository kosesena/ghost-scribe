# Kiro journal: Ghost Scribe

The moments that shaped the build: what we asked Kiro for, what came back, what we changed because of
it. The raw material for the Devpost "how Kiro was used" write-up. Every prompt is kept in
`.kiro/prompt-*.txt` and its full transcript in `.kiro/log-*.txt`.

## Which Kiro surfaces, and why

| Surface | Used for | Why this one |
|---|---|---|
| Steering (written before any code) | `.kiro/steering/product.md`, `tech.md` | The safety rules come first: the app never diagnoses, and drug warnings come from a rule table, never from the LLM |
| Kiro agent in Kiro Crew, driven by `scripts/kiro-drive.py` | the spec | same unattended runner as our first entry, WRAITH |
| Kiro IDE (Spec mode, task list) | building the tasks, reviewing the spec | to be filled in |

## Moments

**23 Nov: the agent would not invent a spec.** The first spec run opened in Kiro Crew's own chat
workspace, where our docs were not. Rather than write requirements from the prompt's title alone, the
agent stopped: without the real request it "would be inventing" the requirements, the rule table and the
AssemblyAI details, and the spec "would likely contradict your documents". It asked where the files were.
We gave full paths and ran it again (`.kiro/log-1-spec-no-paths.txt`, `.kiro/log-1-spec.txt`).

**23 Nov: the spec.** Prompt `.kiro/prompt-1-spec.txt`, pointing at `docs/KIRO-SPEC-PROMPT.md`.
Result: 10 requirement sections in EARS, 24 criteria marked for property-based tests (the rule table, chart
merging, note building, name matching); a design with a 20-rule interaction table; about 70 tasks in 12
phases, pure core and its properties first. The agent wrote the safety steering straight into the
criteria (6.2: no LLM output may create, change or suppress a warning; 10.2: a test over the golden visits
fails if any chart item lacks a source), said plainly that it had drafted the stack and the clinical rules
itself and that they need review, and ended with 12 open questions (`docs/OPEN-QUESTIONS.md`).

**23 Nov: decisions back into the spec, through Kiro.** We checked the two API questions ourselves first:
the AssemblyAI docs say key terms can be replaced mid-session with an `UpdateConfiguration` message (Q3),
and say nothing about `turn_order` after a reconnect (Q4), so the epoch offset stays. Sena chose React +
Vite (Q1) and public sources for the rules instead of a clinician review (Q9). Prompt
`.kiro/prompt-2-decisions.txt` asked the agent to update only the three spec files. It rewrote Req 2.9,
3.8, 6.15, 9.11 and 10.9, added 10.10 (the README must say the rule table is for demonstration), added a
new task 7.4a for `updateKeyTerms` with a fake-server test, turned the UI tasks into React components, and
removed every "see open question" note. It also told us, unprompted, that `docs/` showed as modified but it
had not touched it, and that it kept `data/demos/` instead of the `demo/scripts/` folder our decision text
named, because that folder does not exist (`.kiro/log-2-decisions.txt`).

**23 Nov: phases 0 to 2 built by the agent, one run each.** Prompts `.kiro/prompt-3-phase0.txt`,
`prompt-4-phase1.txt`, `prompt-5-phase2.txt`; we ran the tests and read the diff after every phase before
starting the next. Phase 0: React + Vite project and `scripts/check-pbt.ts`, which fails while any **[PBT]**
criterion has no property test citing it (it listed all 24 at first, as intended). When a long shell
command was blocked by a sandbox rule, the agent said so in its steering note, did not try to get around
it, and switched to small commands. Phase 1: zod schemas, four invented patients (the demo patient is on
warfarin and allergic to penicillin), a loader whose errors name file and field, and tests that every
record is synthetic and that no key-like string is in the repo. Phase 2, the safety core: a 67-drug
dictionary, the 20 rules, `checkMedications` with no LLM input, property tests (determinism, symmetry,
order independence, completeness against a naive reference) and one example test per rule: 106 tests
green. The agent flagged what it was unsure of instead of hiding it: FDA label sections written from
memory for R14, R16, R18, R20 (to check by hand), aspirin kept out of the NSAID interaction class, and an
allergy to one penicillin warning on the whole class.

**23 Nov: a screen mockup before Phase 9.** Design is a judged criterion, so before the agent builds the
React components we drew the screen as a static page: `docs/design/screen-mockup.html` (states: before,
live visit at the warning moment, SOAP note) with screenshots next to it. It follows Req 10.4 to 10.8: all
four parts on one screen, severity shown by colour, icon and label, a persistent synthetic-data line, and
every chart item and note line citing a turn. Phase 9 prompts will point the agent at this file.

**23 Nov: the whole app as a 3D exam room.** Sena asked for the screen to live in a 3D room instead of a
flat page. `docs/design/room-mockup.html` (Three.js 0.160): doctor and patient at a desk, the transcript
and chart on a wall screen, the record on a second screen, the live line in speech bubbles, the warning
floating between them above a pulsing red ring on the desk, and the SOAP note as a sheet that rises in
front of the camera. The text is real HTML placed in the room with CSS3DRenderer (not painted onto
textures), so it stays sharp, selectable and readable by screen readers; transparent "hole" meshes let the
people stand in front of the screens. The flat mockup stays as the fallback and the reference layout.
Second pass the same evening: frosted glass panels (WebGL transmission panes behind the HTML, so the room
blurs through them) and an exam corner in frame (couch, curtain, wall BP monitor, lamp, stool).
Third pass: realism. Image-based light (a real hospital HDRI), ambient occlusion, procedural oak floor and
plaster walls, and seven CC0 Poly Haven models (armchairs, plants, cabinet, clock, clipboard, lamp).
Open it with `npm run mockup` (the models load over HTTP, not from file://).

**24 Nov: design detour (not Kiro work).** On Sena's feedback the room became a real clinic (vinyl floor,
two-tone wall, hand-wash station, sharps bin, medicine cabinet, eye chart, monitor) and a reception lobby
was added from her reference photos and her own SAPi project (marble desk, walnut slats, pendants,
planters). Known bug: the SAPi Draco models load (logged) but do not show yet. All of this was written by
Claude Code, not by Kiro, so it does not count as Kiro usage; phase 9 should have Kiro rebuild it from
the mockup.

**24 Nov: the 3D room goes into the spec, so Kiro builds it.** Sena's call: the room view should be Kiro's
work, with simple stylised geometry instead of downloaded models. Prompt `.kiro/prompt-6-3d-ui.txt`: the
agent added requirement section 11 (18 criteria: code-built scene, no network assets, all text real HTML
via CSS3DRenderer, a flat 2D fallback that takes over on missing WebGL or low frame rate, view switch
mid-visit, reduced motion), design section 12 (a pure `viewModel` and `shots` mapping) and phase 9b (15
tasks, flat view first so the fallback stands alone). It flagged one trade-off itself: putting
`viewModel` in `client/room/` keeps the core unchanged but gives it example tests only. Then
`.kiro/prompt-7-style-ref.txt` pointed it at Sena's earlier three.js Go2 lesson
(`docs/design/reference/`); it wrote design 12.9 with what to reuse (one `part()` helper, faceless
people at real scale, three material roles, `RoomEnvironment`, eased camera, step dots) and what not to
copy (autoplay, free orbit, CDN import map), and asked before adding more lights.

**24 Nov: the agent builds the room it cannot see, and we lend it our eyes.** Phase 9b ran in two
prompts (`prompt-8`, `prompt-9`): 168 tests, a framing test that checks every panel fits 1280x720 at 14 px
or more using three's own camera maths. The agent said plainly it had never seen the result. Our
screenshots (`docs/design/review/kiro-v1-*`) showed a readable but flat result, an empty lobby card and no
note sheet. We gave it the screenshots and the target look (`prompt-10`). It read the images and traced
both bugs to one cause, the CSS3D layer working in pixels while the scene works in metres, fixed it with
a scale factor and a test, and warmed up the room with coded clinic props (`kiro-v2-*`). The whole loop is
in `docs/design/review/README.md`.

**24 Nov: v3.** Same loop (`prompt-11`). The agent explained the tiny note from our screenshot: the frame
was caught mid-rise at 40% scale. It started the rise at 75%, pushed the warning behind the sheet, fixed
the transcript to scroll whole lines, and built the lobby from Sena's reference photos in code. 173
tests. Our v3 screenshots show one regression it could not see: the lobby card is blank again.

**24 Nov: second room spec (`prompt-14`).** Sena's new decisions: patient walks in through a door,
look-around with view buttons, a screen built into the wall, a profile card with a portrait drawn from
the 3D patient, and a calm Nordic clinic style. The agent wrote 11.19 to 11.23, design 12.10 to 12.14 and
tasks 9.25 to 9.35, rewrote the old "no free orbit" and "second screen" lines it now contradicted, and
listed three assumptions to confirm instead of guessing silently. Split from here: behaviour with tests
goes to Kiro, cosmetic props (curved shell, light, the door itself) to Claude Code.

**24 Nov: villa clinic.** Sena widened the scene: a villa-style clinic with a garden, patients who arrive
and sit on waiting benches, some with a cat or a dog. The agent rewrote the spec for it (`prompt-16`):
the villa is the one place models are allowed (budget, loading state, fallback to the coded lobby),
walkers and pets are visual only and never in the visit state, and 11.19 now asks for a full 360
look-around with walls cut away. In parallel Claude Code modelled the villa and a dog in Blender
(`design/blender/villa.blend`, `client/public/models/`, 275 KB and 53 KB) and reused Sena's rigged cat
from WRAITH.

**24 Nov: AI check-in (`prompt-18`).** Sena: no receptionist; Kiro greets, the patient scans a synthetic ID
and the record opens in the doctor's room before the visit, to cut front-desk work. The agent wrote
requirement section 12 with four property-tested criteria (check-in never causes a forbidden visit
transition; Begin only inside; the greeting names the record's patient, doctor and room exactly; the
matcher: exact ID wins, name needs the exact birth date, order-independent, two matches are never a
match), a deterministic matcher with no LLM call, fixed greeting templates, and tasks 1.5-1.7, 4.12-4.17,
6.9, 8.6, 9.47-9.55. One assumption was stale: it believed `villa.glb` had no `exam_slot` anchor, but
Claude Code had already shipped it, so task 9.52 is partly done.

**24 Nov: 3D frozen, Phase 3 chart core (`prompt-19`).** After the villa, tour, Rule Room and subtitle work
(Claude Code, cosmetic), Sena froze the 3D and moved to the core. The agent built tasks 3.1 to 3.7 in
`shared/chart.ts`: `filterPatch` (drops items whose turn ids are unknown or whose evidence is not in a
cited turn, with a reason), keyed and idempotent `mergeChart`, `removeItem`, `normaliseMedications`
(canonical names from the drug dictionary, unknown drugs `unchecked`) and a `PatchQueue` model for 3.7;
253 tests. It listed seven spec ambiguities instead of guessing silently, among them: a stopped medicine
stays in the chart with `status: "dropped"` (Phase 4 warnings must skip it), a removed key is blocked for
every later turn, and evidence matching ignores case and spacing but not punctuation. Claude Code fixed a
flaky orbit property test in passing (a second box clamp pulled the camera micrometres inside the
minimum distance; fast-check seed 1855423172).

**24 Nov: Phase 4a, visit core (`prompt-20`).** Tasks 4.1 to 4.11: the visit state machine (an illegal
action returns the same visit), the turn reducer, key terms, `matchPatients`, attaching a record, and
warnings derived only from `checkMedications` of the current chart and record, skipping medicines the
patient said they stopped. 292 tests. Its ambiguity notes: `signed` is final per Req 1.7, so the store
swaps in a fresh idle visit; a record medicine still warns after "I stopped it" (the safer reading); the
first speaker is the lowest turn order, not the first delivered, so a late earlier turn can relabel
speakers. Check-in (4.12 to 4.17) follows as Phase 4b.

**25 Nov: Phase 4b, AI check-in (`prompt-21`).** Tasks 1.5 to 1.7 and 4.12 to 4.17: records gained a
synthetic `SYN-` ID number, birth date and appointment (doctor, room); six synthetic ID cards in
`data/idcards/` (one per patient, a name-and-birth-date fallback, one that matches nobody);
`shared/checkin.ts` with the deterministic `matchIdCard` (exact ID wins, a name counts only with the exact
birth date, two matches are never a match), fixed greeting templates, the outside/inside check-in reducer
and `beginAllowed`; property tests that no mix of visit and check-in actions makes a forbidden visit
transition. 318 tests. It noted the birth dates are its own invention (kept consistent with each age) and
that the `/api/idcards` route, check-in panel and store wiring belong to later phases.

**25 Nov: Phase 5, note core (`prompt-22`).** Tasks 5.1 to 5.8 in `shared/note.ts`: the note input, a
statement filter (a statement without a valid source turn or record field and supported evidence is
dropped), the Warnings section built by code from the rule table (an LLM may write only the four SOAP
sections; any warnings it writes are ignored, Req 7.9), a fallback note with no LLM, Markdown render and
parse with an exact round trip (sources ride in hidden comments), and signing that adds the note to the
record's past notes. 330 tests. Its choices: assessment and follow-up may cite only doctor turns; signing
returns the entry and the caller writes the file before moving the visit to `signed` (Req 7.18).

**25 Nov: Phase 6, server (`prompt-23`).** Tasks 6.1 to 6.9 in `server/`: bound to 127.0.0.1 with local
Host and Origin checks, a start-up check that names a missing `ASSEMBLYAI_API_KEY` without printing any
value, `redact()` on every log and error path (property-tested), a fresh streaming token per call, records
and synthetic ID cards from JSON, atomic note storage with path-safe ids, and the LLM Gateway client
(temperature 0, JSON schema, 30 s timeout, 30 requests a minute, `Retry-After` on 429) with the extraction
and note prompts under a snapshot test. No network in tests. 365 tests. It flagged its default model
`gpt-6-luna` for confirmation; Claude Code checked AssemblyAI's model page: it exists and is the page's
pick for extraction from short conversations (override with `LLM_MODEL`).

**25 Nov: Phase 7, streaming client (`prompt-24`).** Tasks 7.1 to 7.6: a WAV reader and 50 ms PCM framer,
`FileSource` (real-time pacing) and `MicSource` (AudioWorklet forwards raw samples, downsampling happens
on the main thread so it is testable, permission errors point to demo mode), and `StreamClient` (short-
lived token only, key terms in the URL and via `UpdateConfiguration`, three reconnects with a fresh
token and growing delay, turn ids offset per connection epoch, the `Terminate` end sequence). Socket,
fetch and sleep are injected; tests use a fake server and no network. 391 tests. Left for Phase 8: wiring
frames to the socket and the extraction queue. The real microphone path is untested in a browser yet.

**25 Nov: first live run, and a safety gap it found (`prompt-25`, `prompt-26`).** Sena set up the
AssemblyAI key. A live probe showed `gpt-6-luna` and Claude reject `temperature` and the small
`qwen3.5-4b-32k-fast` rejects `response_format`; the agent made the gateway client per-model (prompt-25).
Claude Code then ran the whole path live (`npm run live:e2e`: real extraction, `filterPatch`,
`mergeChart`, the rule table) on "I was thinking of taking ibuprofen for it. I take warfarin, five
milligrams a day." qwen caught both drugs and R01 fired; `gpt-6-luna` dropped ibuprofen three times in
three, because rule 6 of the extraction prompt defined `planned` only as a drug the doctor gives. The
agent widened it to drugs the patient says they will take or are thinking of taking (prompt-26) and,
unprompted, said it had not re-run the live check. Re-run: both models, six in six, R01 high fires.

**25 Nov: Phase 8, pipeline (`prompt-27`).** Tasks 8.1 to 8.6 in `client/pipeline.ts` and
`client/store/`: a serial, in-order extraction queue (last six turns plus the chart, one retry on an
invalid answer, `Retry-After` on 429, a failed turn never blocks the next), name match to record open to
rebuilt key terms over the open socket, patches through `filterPatch`, normalisation and `mergeChart`
with warnings re-derived from the rule table on every change, the note flow with a fallback, and check-in
wiring. A full scripted visit runs in `tests/pipeline.integration.test.ts` with a fake socket and a stub
LLM; a property test shows patches land in turn order for any arrival timing. 425 tests. It handed over
a five-step list for task 9.1 (store to screen) and noted that a retried invalid answer currently resends
the same request because the server drops the validation error.

**25 Nov: task 9.1, the screen goes live (`prompt-28`).** Without `?state=`, `App.tsx` now builds the
Phase 8 store and pipeline once above `ViewHost` and feeds the room real state; Begin starts the
microphone. `?state=` still renders the fixtures for screenshots and tests. Vite proxies `/api` to the
server on 8787. The agent said plainly it had not run the live path against a real server or microphone.

**25 Nov 23:19: first live visit with a real voice.** Sena walked into the villa, pressed Begin and said
"My right knee has ached for about a week. I was thinking of taking ibuprofen for it. I take warfarin,
5 mg a day." Chrome microphone, AssemblyAI streaming, `gpt-6-luna` extraction, `filterPatch`,
`mergeChart` and the rule table did the rest: the wall chart filled (chief complaint, "right knee ache,
about a week", ibuprofen planned, warfarin 5 mg current), the HIGH ibuprofen + warfarin card appeared,
and "See rule R01 in the Rule Room" offered the drawer. One voice was labelled DOCTOR, as designed (the
first speaker is the doctor; Swap speakers corrects it). Claude Code had wired the missing check-in
"enter" step so Begin is not refused once inside.

**25-26 Nov: Phase 10, demo mode (`prompt-29`).** Tasks 10.1, 10.3, 10.4, 10.5: three scripted visits in
`data/demos/` (Maria: ibuprofen, R01 high and R08 moderate; Tomas: amoxicillin and a penicillin allergy,
stopped for azithromycin, which shows as unchecked; Priya: naproxen with sertraline, R05 moderate), each
with `turns.json`, stub-LLM `patches.json` (every quote checked against its turn) and a hand-reviewed
`golden.json`; Begin with a WAV through `FileSource`, a transcript-only replay through the same handler,
and golden tests that run each demo through the fake socket and the replay. 446 tests. Task 10.2 (audio)
is Claude Code's: `scripts/demo-voices.py` speaks the scripts with ElevenLabs in two voices.

**26 Nov: task 10.2, demo audio (Claude Code).** `scripts/demo-voices.py` spoke Kiro's three scripts with
ElevenLabs (doctor Daniel; patient Sarah or Bill by the record). First live run through AssemblyAI: after
the third turn the rest stayed one endless partial, because the 0.6 s gaps between lines are shorter
than the silence AssemblyAI needs to close a turn (about 1.3 s). Gaps stretched to 1.7 s in place (no new
voice credit); second run: Maria's 13 turns split and labelled correctly, record opened by name, chart
full, HIGH ibuprofen + warfarin and MODERATE ibuprofen + lisinopril, as in the golden file. Demo audio now
also plays through the speakers in time with the subtitles (`AudibleFileSource`).

**26 Nov: Phase 9A, the real panels (`prompt-30`).** Tasks 9.2 to 9.8: Transcript, RecordPanel, Chart
(items are buttons; clicking one highlights its source turns and back, the provenance links), WarningBanner
(severity shape, colour and word, a "New" mark, acknowledge), NoteEditor with statement edits, Sign wired
to `POST /api/notes` (the visit becomes `signed` only after the server accepts) and addenda, and error
surfaces (mic denied offers a demo visit). It kept every CSS hook the room styling uses; Claude Code put
its severity shape inside the room's beating warning icon so the card shows one icon, not two. 462 tests.

**26 Nov: Phase 9B, check-in panel (`prompt-31`).** Task 9.47 and most of 9.48: `client/panels/CheckIn.tsx`
with Kiro's line in a polite status region, Scan ID card listing the six synthetic cards, the "which
patient?" choice and Not this patient, inside the room's greeting overlay; Begin hidden while outside.
Checked in a browser: scanning Maria's card gives "Welcome, Maria Lindqvist. Dr. Elin Berg, Room 2."
The agent left the viewModel part of 9.48 open; the outside and reception camera poses already exist in
the scene (Claude Code). 473 tests.

**26 Nov: two visible proofs, spec first (`prompt-32`).** Sena's "wow" pick. The agent wrote requirement
sections 13 and 14, design 14 and 15 and a Phase 12, then: turns carry `endMs` (the audio end of the last
word, on one clock across reconnects via `client/audioClock.ts`), `stampCaught` sets `caughtAfterMs` once
when a warning first appears, the card reads "caught 1.6 s after it was said" and the note records it; and
`GuardPills` shows each item `filterPatch` drops for six seconds, struck through with its reason, in a
polite live region. 488 tests. The first try stopped at once: the runner refused a search outside the
repo, and the agent refused to route around the refusal through the shell, asking which way to go instead.

## Prompt 33 to 35: steering, hooks, MCP, agent and skill, in the current Kiro formats (26 Nov)
- **33:** Kiro expanded steering (product, tech, new structure.md), wrote three hooks and a fetch MCP server in `.kiro/settings/mcp.json`.
- **34:** an FDA source check through the fetch MCP failed before it began: Kiro Crew looks for agents only in `~/.kiro/agents`, not in the project. Nothing was written.
- A study of kiro.dev (`docs/kiro-rehberi.md`) showed the hooks and the agent were in the old formats (IDE 0.x `.kiro.hook`, CLI 2.x `allowedTools`).
- **35:** Kiro rewrote the hooks as v1 JSON (`PostFileSave`, plus a `PreToolUse` guard that blocks write and shell calls touching `.env` files), moved the agent to `permissions.rules`, added a `fileMatch` steering file for `shared/rules.ts`, a `manual` demo-check steering file and the `rule-source-audit` skill. A protected-path rule stopped it writing `.kiroignore`; Claude Code added it and removed the old hooks.
- The agent is linked into `~/.kiro/agents` and Kiro Crew loads it, but Crew lists only its own MCP servers, so the fetch MCP is for the IDE (which reads `.kiro/settings/mcp.json`).

## Prompt 37: FDA source check in Kiro IDE, through the fetch MCP (26 Nov)
- First run in Kiro IDE (1.x). After trusting the folder and updating, the IDE showed all four v1 hooks, the five workspace steering files and the `fetch` MCP server (connected, 1 tool).
- Kiro loaded the `rule-source-audit` skill and fetched the Lanoxin, Zestril, Plavix and Calan labels from openFDA with `@fetch/fetch`. It wrote `docs/fda-source-check.md` with set_id, effective_time, section and a short quote for each rule.
- R18 is supported as written. R14 and R16 are supported, but Kiro made their source text match what the label actually says (digoxin AUC and AV-node effects; "lithium toxicity reported", not "raised levels"). Calan is not in openFDA at all: Kiro said so, used a public verapamil label with the same beta-blocker interaction for R20, and left a note to check Calan on DailyMed. Only `source` strings changed; the rule tests (82) passed, and the `block-env-access` PreToolUse hook ran during the session.
- Sena screen-recorded the session for the video.

## Prompt 36: README in Kiro IDE, and our own hook stopped Kiro (26 Nov)
- Kiro IDE was asked to write README.md (task 11.4). Our `block-env-access` PreToolUse hook blocked the write, because the README's setup steps name the `.env.local` file.
- Kiro did not work around it. It said it could split or encode the file name, but that would evade a guard set up on purpose, so it stopped and offered three choices.
- We chose to fix the guard, not the README: the hook matched `.env` anywhere in the tool input. Kiro rewrote it to block only when a write's target path, or a path in a shell command, is a dotenv file. It then wrote the README on a branch and committed it; Claude Code reviewed it and merged it into main.
- Recorded on screen for the video (the block, Kiro's answer and the fix).

## The Devpost draft as a pull request, written in Kiro IDE (26 Nov)
- The prompt was written for Kiro Web, but it was run in Kiro IDE. Kiro read README, this journal, the FDA check and `.kiro/`, wrote `docs/devpost-draft.md` on its own branch and opened pull request #1. It claimed only what the repo shows (Powers not used; the 3D scene not Kiro's work) and left two TODOs where the repo could not tell which surface had run the README task. It noticed the conflict between the prompt file (Kiro Web) and the journal (IDE) and trusted the journal.
- Claude Code merged it, answered the TODOs and fixed one grammar slip. Recorded on screen. Kiro Web itself is still unused.

## Kiro Web, Autonomous mode: Devpost's eight Kiro questions (26 Nov)
- First real Kiro Web run: Sena connected GitHub (this repository only) and gave the task in app.kiro.dev with Autonomous on. Kiro Web read the repo in the cloud, wrote "Kiro, question by question" in `docs/devpost-draft.md` (apps, custom agent, hooks, spec, steering, MCP, property tests, powers) and opened pull request #2 in 53 seconds.
- It flagged its own thin spots: no use of Kiro CLI in the repo, no measured spec-versus-vibe comparison, and only one property-test catch on record. It listed 9.2 as covered by a property test. Claude Code first "corrected" that, because `npm run check:pbt` reported 9.2 as uncited; then found Kiro Web was right: `tests/redact.property.test.ts` proves 9.2 but lacked the `// Proves:` header the checker reads. Claude Code added the header and restored Kiro Web's line.

## Prompt 38: a static hosted demo for Vercel (26 Nov)
- Devpost needs a working URL. A public URL must not hold the AssemblyAI key, so Kiro specced and built a static demo (`VITE_STATIC_DEMO=1`, `npm run build:demo`): patients, ID cards, turns and per-turn patches are bundled from `data/`, validated by the server's own schemas; a fake `fetch` answers `/api/patients`, `/api/idcards`, `/api/extract` (by turn id) and `/api/notes`; turns appear when the playing WAV reaches their `endMs`; the note is the chart-built fallback; signing stays in the browser; microphone choices are hidden and a notice says it is a recorded demo.
- It re-timed `turns.json` to the regenerated WAVs (1.7 s pauses) and added timing tests, including a property test. Warnings still come only from `shared/rules.ts`, and the golden results hold for the static replay of all three demos. 520 tests pass.
