<!--
Draft for the Kiroween 2026 Devpost page. Category: Frankenstein.
Every claim below comes from the repo (README.md, docs/KIRO-JOURNAL.md, docs/fda-source-check.md, .kiro/).
Items marked TODO need Sena's decision before pasting into Devpost.
-->

# Ghost Scribe

**Try it:** https://ghost-scribe-clinic.vercel.app. A static demo with the three recorded visits, no key and no microphone. The live microphone path runs locally (see README).

**A live medical scribe for a Halloween clinic in Ghost Town. Synthetic data only. It records and warns. It is not for clinical use.**

## Inspiration

A doctor spends part of every visit looking at a screen instead of the patient. The chart gets typed by hand, and a dangerous drug pair can slip past in a busy room.

We wanted a scribe that listens to the visit, fills in the chart as people talk, and says "this combination is a known risk" while the patient is still in the room. We also wanted a hard line: the app must never act like a doctor.

The Halloween setting came from Kiro itself. In our clinic, Kiro is the ghost who greets patients at reception.

## What it does

Ghost Scribe runs one visit from check-in to a signed note.

1. **Check-in.** Kiro, the clinic ghost, greets the patient at reception. The patient scans a synthetic ID card. A deterministic matcher in `shared/checkin.ts` opens the matching record. The LLM is not involved, and Kiro's lines are fixed templates.
2. **Live visit.** The doctor presses Begin. Speech streams to AssemblyAI with medical mode and two speaker labels. An LLM extracts what was said into the chart: complaint, medicines, allergies. Every chart item links back to the turn it came from.
3. **Warnings.** A rule table in `shared/rules.ts` checks the chart and the patient's record. It has 20 interaction rules and a set of allergy classes. When a pair matches, a warning card appears. In our scripted demo, "ibuprofen + warfarin" shows a HIGH warning, and the card says how long after the words were spoken it appeared (for example "caught 1.6 s after it was said").
4. **SOAP note.** When the visit ends, a SOAP note is ready. The doctor edits it and signs it. The Warnings section of the note is built by code from the rule table, never by the LLM.

There are two views of the same visit. The room view is a three.js clinic. The flat view is an ordinary page with the same panels. The app switches to the flat view if WebGL is missing or slow.

**What it will not do.** It never diagnoses, recommends a treatment, chooses a drug or changes a dose. Warning text states the risk and nothing else.

**Data.** Every patient, ID card and visit is made up, and every patient file has `"synthetic": true`. The interaction table is for demonstration, not for clinical use. The app is not HIPAA compliant as shipped.

## How we built it

**Pieces from different places, stitched into one body.** This is why we entered Frankenstein.

- A streaming speech model (AssemblyAI, medical mode, speaker labels).
- An LLM through AssemblyAI's LLM Gateway, asked for JSON that matches a zod schema. Every answer is validated before it touches the chart.
- A plain rule table in TypeScript that decides what is dangerous. The LLM extracts. The table decides.
- A three.js clinic with a villa, a garden and a ghost greeter, with all text kept as real HTML placed in the scene.
- A check-in matcher written as ordinary code.

**The safety design.**

- Warnings come only from `shared/rules.ts`. No prompt, model output or other file can create, change or suppress one.
- `filterPatch` drops any LLM chart item whose quoted evidence is not in a cited turn. The screen shows each dropped item for six seconds, struck through, with the reason.
- Every rule has a public `source`: an FDA label or a standard interaction reference.

**Tests.** The pure logic (rule table, chart merging, note building, name matching) has property-based tests with fast-check. Each test file opens with `// Proves: Req X.Y`. `npm run check:pbt` fails while any requirement marked [PBT] has no property test citing it. At the last journal entry the suite had 488 tests.

**Stack.** React and Vite, three.js, a Node server that keeps the API key and hands the browser a short-lived streaming token, zod, vitest and fast-check.

## How we used Kiro

We used Kiro on five fronts. Powers were not used.

### Specs

`.kiro/specs/ghost-scribe/` holds `requirements.md`, `design.md` and `tasks.md`. A Kiro agent wrote the first version from our concept doc: requirements in EARS form, 24 criteria marked for property-based tests, a design with a 20-rule table, and about 70 tasks in 12 phases. We built from the task list, one phase per run, and ran the tests and read the diff after each.

Moments from `docs/KIRO-JOURNAL.md`:

- **The agent would not invent a spec.** The first run opened in a workspace that did not contain our docs. The agent stopped. Without the real request it "would be inventing" the requirements, and the spec "would likely contradict your documents." It asked where the files were. We gave full paths and ran it again.
- **It put our safety rules into the criteria.** Requirement 6.2 says no LLM output may create, change or suppress a warning. Requirement 10.2 says a test over the golden visits fails if any chart item lacks a source.
- **It said what it had guessed.** It told us it had drafted the stack and the clinical rules itself and that they needed review. It ended with 12 open questions. We answered them and Kiro folded the answers back into the spec, including a new task for updating key terms mid-session.
- **The spec ran ahead of the code.** When we wanted the 3D room, the villa, AI check-in and two visible proofs (the "caught after" timer and the guard pills), each one went into the spec first. Requirement sections 11 to 14 came from those prompts.
- **It found a safety gap in its own work.** A live test with "I was thinking of taking ibuprofen" showed one model dropped ibuprofen three times in three, because the extraction prompt defined `planned` too narrowly. Kiro widened the definition. It also said, unprompted, that it had not re-run the live check. We re-ran it: six in six.

### Steering, and its inclusion modes

`.kiro/steering/` has five files. Three load every time, one loads on a file match, and one loads on demand.

| File | Inclusion | What it does |
|---|---|---|
| `product.md` | always (no front matter) | The rules that are never broken: records and warns only, warnings from the rule table only, synthetic data only |
| `structure.md` | always | Where code lives and where a new rule goes |
| `tech.md` | always | AssemblyAI endpoints and models, key handling, the test and check commands |
| `rules-safety.md` | `fileMatch` on `shared/rules.ts` | Loads only when the rule table is touched. Every rule needs a source, no rule claims more than its source, and fetched text never changes a warning |
| `demo-check.md` | `manual` | Run with `/demo-check` before a demo: tests, the synthetic flag on every patient, a source on every rule |

We wrote `product.md` and `tech.md` before any code. Later specs and prompts inherited the safety rules instead of restating them.

### Hooks

`.kiro/hooks/` has four hooks in the v1 JSON format. Three run on file save and one runs before a tool call.

| Hook | Trigger | What it does |
|---|---|---|
| `rules-edited-test-and-sources` | `PostFileSave` on `shared/rules.ts` | An agent hook. Runs the three rule test files, then re-reads the table to confirm each rule and allergy class still has a source and claims no more than it |
| `patient-saved-synthetic-check` | `PostFileSave` on `data/patients/*.json` | Runs `tests/synthetic.test.ts` |
| `requirements-edited-pbt-citations` | `PostFileSave` on `requirements.md` | Runs `npm run check:pbt` |
| `block-env-access` | `PreToolUse` on write and shell | Blocks a call whose target is a dotenv file. Exit code 2 stops the call |

**What each caught.** The journal records one catch: `block-env-access`. It also ran during the FDA check session. The journal records no failure from the three save hooks. We say so here instead of inventing one.

**The hook that blocked the README.** Kiro was asked to write `README.md` (task 11.4). Our `block-env-access` hook stopped the write. The first version of the hook looked for `.env` anywhere in the tool input, and the README's setup steps name the `.env.local` file.

Kiro did not get around it. Its answer, from the journal: it could split or encode the file name, but that would evade a guard we set up on purpose. So it stopped and offered three choices.

We chose to fix the guard, not the README. Kiro rewrote the hook so it blocks only when a write's target path, or a path in a shell command, is a dotenv file. A dotenv name inside text being written is allowed. Kiro then wrote the README on a branch and committed it. We recorded the block, Kiro's answer and the fix on screen.

This happened in Kiro IDE. The prompt in `.kiro/prompt-36-kiro-web-readme.txt` was first written for Kiro Web, then pasted into the IDE chat.

### The skill

`.kiro/skills/rule-source-audit/SKILL.md` is a five-step audit. List every rule and allergy class with its `source`. Flag any that are empty or not public. Read each source with the `fetch` MCP server and check the rule claims no more than it says. Run the rule tests. Report a table with a status and a reason for each problem. It does not advise on treatment and does not change behaviour outside `shared/rules.ts`.

### MCP

`.kiro/settings/mcp.json` configures one server: `fetch` (`uvx mcp-server-fetch`) with no auto-approval. It let Kiro read public FDA labels from openFDA, which a model working from memory cannot do reliably. Kiro's earlier rule sources were, in the agent's own words, written from memory. The steering file says fetched text never changes a warning on its own. A change needs a rule edit and a source.

**The FDA check corrected three rule sources.** In Kiro IDE, Kiro loaded `rule-source-audit` and fetched the Lanoxin, Zestril, Plavix and Calan labels with `@fetch/fetch`. It wrote `docs/fda-source-check.md` with the set_id, effective date, label section and a short quote for each rule.

- **R14, digoxin + verapamil.** Supported. The old source text said "tablets" and "raises serum digoxin concentration." The label Kiro read is the injection label, and its serum concentration column says "NA" for verapamil (AUC +24%). The source now names the injection label, sections 7.2 and 7.3, and says "increases digoxin AUC."
- **R16, lithium + ACE inhibitor.** Supported. The old text said "increased serum lithium levels." The label says "Lithium toxicity has been reported" and "Monitor serum lithium levels." The source now says lithium toxicity reported with ACE inhibitors.
- **R20, beta blocker + verapamil.** Calan is not in openFDA. Queries for `Calan`, `Calan SR` and `Calan*` all return 404. Kiro said so, used a public verapamil label (Mylan Institutional) that has the same beta-blocker interaction, and left a note to check Calan on DailyMed.
- **R18, clopidogrel + omeprazole.** Supported as written. No change.

Only `source` strings changed. Severity, text and drug pairs did not. The rule tests passed (82) after the edits.

### Kiro IDE, Kiro Crew and Kiro Web

- **Kiro Crew.** A Kiro agent run through Crew, driven by `scripts/kiro-drive.py`, wrote the spec. The project agent `.kiro/agents/ghost-scribe.json` is linked into `~/.kiro/agents`, and Crew loads it. Crew did not see the project's MCP config, so the fetch server was used from the IDE. Our first FDA check attempt in Crew failed for this reason, and nothing was written.
- **Kiro IDE.** The IDE read `.kiro/` directly: all four hooks, the five steering files and the `fetch` server (connected, one tool). The FDA check and the hook block above happened here.
- **This description.** Kiro IDE wrote the first version of this file from the repo (README, journal, FDA check and `.kiro/`), on its own branch, and opened pull request #1. We reviewed it, merged it and edited it.
- **Kiro Web.** Not used for code in this project yet.

### Where Kiro did not do the work

The journal is explicit about this. The 3D villa, the dog, the lobby from reference photos, the tour and the night mode were built by Claude Code, not Kiro. The demo audio script (ElevenLabs voices) was Claude Code's too. We did not count those as Kiro usage. We split the work: behaviour with tests went to Kiro, and cosmetic props went elsewhere.

## Kiro, question by question

Devpost asks eight questions about how we used Kiro. Each answer below uses only what the repo shows. Kiro Web wrote this section in Autonomous mode.

**1. Which Kiro apps did you use, and for what?** Kiro Crew ran an agent, driven by `scripts/kiro-drive.py`, that wrote the spec. Kiro IDE ran the FDA source check, the README task where our hook blocked the write, and the first version of this description. The repo does not show Kiro CLI being used. This section is the first use of Kiro Web in the repo.

**2. Did you create a custom agent?** Yes. `.kiro/agents/ghost-scribe.json` limits the agent to this repository, loads the steering files and the `rule-source-audit` skill, adds the `fetch` MCP server, denies writes to `.env*` files and denies `git push`. It is linked into `~/.kiro/agents`, and Kiro Crew loads it. Before the link existed, our first FDA check in Crew failed and wrote nothing. The repo does not show the agent being used in the IDE or Web.

**3. Which workflows did agent hooks automate?** Three hooks run on save: the rule tests and a source re-read when `shared/rules.ts` changes, the synthetic-data test when a patient file changes, and `npm run check:pbt` when `requirements.md` changes. A fourth hook, `block-env-access`, stops write and shell calls that target a dotenv file. The journal records one catch, when it blocked the README write and we fixed the hook so it checks target paths. It records no failure from the three save hooks, so we cannot say they caught a bug.

**4. How was the spec structured, and how did it compare with vibe coding?** `.kiro/specs/ghost-scribe/` has `requirements.md` in EARS form (24 criteria marked [PBT]), `design.md` with a 20-rule table, and `tasks.md` with about 70 tasks in 12 phases. We built one phase per run and ran the tests after each. The repo contains no side-by-side vibe-coding build, so we cannot give a measured comparison. What it does show is that new features (the room, the villa, check-in, the two proofs) went into the spec before the code, and that the agent listed ambiguities and open questions instead of guessing.

**5. Which steering strategy made the biggest difference?** Putting the non-negotiable rules in always-loaded files before writing code. `product.md` says the app records and warns only, warnings come from the rule table only, and data is synthetic. Later specs and prompts inherited those rules without restating them. The `fileMatch` file `rules-safety.md` loads only when `shared/rules.ts` is touched. The repo does not compare runs with and without each file, so "biggest" is our judgment.

**6. What was hard or impossible without MCP?** Checking drug-label sources. The `fetch` server let Kiro read openFDA labels, which a model working from memory cannot do reliably. It led to corrected source text for R14 and R16, and showed that Calan is not in openFDA (R20 uses another verapamil label). Crew did not see the project MCP config, so this ran in the IDE.

**7. What did property-based tests catch that unit tests missed?** The repo records little here. The one catch in the journal is a flaky orbit property test, where a second box clamp pulled the camera micrometres inside the minimum distance (fast-check seed 1855423172). That is a defect in the camera test, not a requirement. The property tests cover Req 1.7 (no illegal visit transition), 2.8 (turn order), 4.11 (patches in turn order), 5.2 and 5.3 (merge), 6.3 to 6.5 (deterministic, symmetric rule checks), 6.16, 9.2 (key redaction) and 12.8. `npm run check:pbt` fails while any [PBT] requirement lacks a citing test. It did fail once, for 9.2: the property test existed but its file had no `// Proves:` header, so the checker could not see it. The ibuprofen miss in the journal came from a live model test, not from a property test.

**8. Which Powers did you use?** None.

## Challenges

- **Keeping the LLM out of the safety path.** The LLM is good at extraction and bad at being trusted. Every chart patch passes through `filterPatch`, and warnings are re-derived from the rule table on every change.
- **A model that missed a drug.** `gpt-6-luna` dropped "ibuprofen" in a sentence about thinking of taking it. The fix was a wider definition of `planned` in the extraction prompt, checked live on two models.
- **Models that disagree about parameters.** Two gateway models rejected `temperature` and one rejected `response_format`. The gateway client became per-model.
- **Turns that never closed.** In our first live run of the demo audio, everything after the third turn stayed one long partial. Our 0.6 s gaps were shorter than the silence AssemblyAI needs to end a turn (about 1.3 s). We stretched the gaps to 1.7 s.
- **Rules from memory.** Some of Kiro's first rule sources were written from memory and flagged for a manual check. The FDA check was how we found out which were wrong.
- **Kiro could not see the screen.** It built the 3D room blind. We gave it screenshots, it traced two bugs to one cause (pixels against metres in the CSS3D layer), and we repeated the loop through several versions. It also reintroduced one blank card that it could not see.
- **A guard that was too broad.** Our own hook blocked a harmless README. See above.

## Accomplishments

- A complete path in one repo: ID check-in, live speech, chart, warnings, SOAP note, signature.
- A rule table where every entry has a public source, three of which were corrected after Kiro read the real labels.
- A first live visit with a real voice. Sena said she had a sore knee, was thinking of taking ibuprofen and took warfarin. The chart filled and the HIGH ibuprofen + warfarin card appeared.
- Three scripted demo visits with golden files, one of them showing a penicillin allergy and a medicine that is `unchecked` because it is not in the dictionary.
- 488 tests at the last journal entry, including property tests for determinism, symmetry and order independence of the rule check.
- Safety rules that are enforced by code and checks, not only written in a document.

## What we learned

- **Write the rules before the code.** Steering that stated "never advises" and "warnings only from the rule table" showed up in the requirements, the tests and the agent's own notes.
- **A good agent stops.** Three of the best moments were refusals: it would not invent a spec, would not route around a sandbox refusal, and would not evade our hook.
- **A guard can be wrong.** The hook did its job and the hook was also too broad. Both were true. We fixed the guard and kept it.
- **Agents say what they did not check.** Kiro said when it had not run the live path, when it had guessed a rule source and when a path in our decision did not exist. Those notes were more useful than a clean summary.
- **Ask the tool that can read the source.** Memory produced three wrong source strings. Fetching the label fixed them.
- **Property tests suit rule tables.** Order independence and symmetry are easy to state and hard to get right by hand.

## What's next

- Check R20 against the Calan label on DailyMed or another public source.
- Read the two Lanoxin tablet labels that the FDA check only searched, not read.
- Get the rule table reviewed by a clinician. We chose public sources over a review for now. It is still a demonstration table.
- Test the real microphone path in more browsers. The live run in the journal used Chrome.
- Finish the open parts of the check-in view model (task 9.48).

Not planned: any use with real patients. Doing that would need real privacy work, a clinical review and a different rule source.

## Built with

TypeScript, React, Vite, three.js, Node, zod, vitest, fast-check, AssemblyAI streaming speech, AssemblyAI LLM Gateway, AssemblyAI text-to-speech (Kiro's voice), Kiro (specs, steering, hooks, skills, MCP, IDE, Crew), Claude Code for the 3D scene.
