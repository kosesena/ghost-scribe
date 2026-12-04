# Ghost Scribe

![Ghost Scribe: the haunted villa clinic](docs/img/gs_8.jpg)

<p><img src="docs/img/gs_20.jpg" width="49%"> <img src="docs/img/gs_60.jpg" width="49%"></p>

**Live demo:** https://ghost-scribe-clinic.vercel.app (recorded visits, no microphone, no key)

**Demo video (3 min):** https://youtu.be/S3l3o5Qw768

A Halloween clinic day in Ghost Town. Kiro, the clinic's ghost, checks the patient in at reception. During the visit a scribe listens to the doctor and the patient and fills in the chart as they talk. A rule table in code warns about dangerous medicine combinations and allergies at once, while the patient is still in the room. When the visit ends, a SOAP note is ready and the doctor signs it.

**Synthetic data only.** Every patient, ID card and visit in this repository is made up. There is no real patient data, name, number or audio anywhere.

**Records and warns only.** Ghost Scribe never diagnoses, never recommends a treatment, never chooses a drug and never changes a dose. See [Records and warns only](#records-and-warns-only).

## Setup

You need Node 20 or newer and an AssemblyAI account. The LLM Gateway needs a card on the account (details in `docs/ASSEMBLYAI.md`).

1. Install dependencies:

   ```
   npm install
   ```

2. Create a file named `.env.local` in the repository root with one line: the variable name `ASSEMBLYAI_API_KEY`, an equals sign, and your AssemblyAI key (no spaces, no quotes).

   `.env.local` is listed in `.gitignore` and must never be committed. This repository has no `.env.example`. The key stays on the server. The browser receives a short-lived streaming token from the server and never sees the key.

3. Start the app. The live pipeline needs two processes, so use two terminals:

   ```
   npm run server    # API server on port 8787: holds the key, issues tokens, calls the LLM
   npm run dev       # Vite dev server for the UI; it proxies /api to the API server
   ```

   Open the address that `npm run dev` prints.

4. Run the checks:

   ```
   npm test          # vitest: all tests, including the fast-check property tests
   npm run lint      # tsc --noEmit
   npm run check:pbt # fails if a [PBT] requirement is not cited by a *.property.test.ts file
   ```

The three scripted demo visits in `data/demos/` play through the same pipeline as the microphone.

## Room view and flat view

Ghost Scribe has two views of the same visit.

- **Room view.** A three.js scene of the clinic, from the garden outside to the exam room. All text is real HTML placed in the scene, so it stays sharp and selectable. The control bar has camera buttons such as Outside, Enter the clinic and Overview.
- **Flat view.** The same panels (transcript, chart, record, warning banner, note) in an ordinary page layout. It runs no three.js code and offers every function of the room view.

Use the control bar button **Switch to flat view** or **Switch to room view** at any time. The choice is remembered.

**WebGL requirement.** The room view needs WebGL 2. If WebGL is missing, the scene fails to start, or the graphics context is lost and does not come back within 3 seconds, the app switches to the flat view and shows one line saying why. If the frame rate stays under 24 fps for 5 seconds, it offers the flat view instead. A switch does not interrupt the visit.

## Check-in at reception

Kiro checks the patient in at the reception desk, using a synthetic ID card from `data/idcards/`.

- Synthetic ID cards only. There is no camera and no OCR.
- Matching a card to a patient record is done by deterministic code in `shared/checkin.ts`, not by the LLM. Kiro's lines are fixed templates.
- The result is a match, no match, or an ambiguous match. The sample cards include one for a person who is not registered.

## Records and warns only

- Warnings come only from `shared/rules.ts` (the rule table and allergy classes), applied by `shared/check.ts`. No prompt, model output or other file can create, change or suppress a warning. The LLM may extract what was said. It does not decide what is dangerous.
- Every fact on the chart comes from something said in the visit or from the patient's record.
- Warning text states the risk only. It gives no advice.
- **The interaction table is for demonstration, not for clinical use.** Do not use Ghost Scribe to make decisions about real patients.
- Every rule and every allergy class names a public source (an FDA drug label or a standard interaction reference) in its `source` field, and claims no more than that source says. A rule without a source is not added.

To change a warning, edit `shared/rules.ts` with a `source`, then update `tests/rules.test.ts`.

## HIPAA

Ghost Scribe is a demonstration and holds no real patient data. Anyone who adapted it for real visits would handle protected health information, and HIPAA would apply. AssemblyAI signs a Business Associate Agreement (BAA) on paid accounts (Dashboard, Data Controls). The app adds no privacy features beyond keeping the API key on the server, and it is not HIPAA compliant as shipped.

## Cost estimate

From the prices in `docs/ASSEMBLYAI.md` (check https://www.assemblyai.com/pricing for current rates):

| Item | Rate |
|---|---|
| Streaming speech model | $0.30 per hour |
| Medical mode | $0.15 per hour |
| Speaker labels | $0.12 per hour |

A 10-minute demo visit costs about $0.10 for streaming, plus a few cents for the LLM calls.

## How Kiro built it

Ghost Scribe was built with Kiro, with the safety rules written before any code.

- **Spec.** `.kiro/specs/ghost-scribe/` holds `requirements.md` (EARS criteria, with the property-testable ones marked **[PBT]**), `design.md` and `tasks.md`. Each test file opens with a `// Proves: Req X.Y` comment naming the requirements it covers.
- **Steering.** `.kiro/steering/` holds `product.md`, `structure.md`, `tech.md`, `rules-safety.md` (loaded when `shared/rules.ts` is touched) and `demo-check.md` (run before a demo).
- **Hooks.** `.kiro/hooks/` runs checks on save: the rule tests and source check when `shared/rules.ts` changes, the synthetic-data test when a patient record changes, and the [PBT] citation check when `requirements.md` changes. Another hook blocks tool calls that write to or run commands on `.env` files.
- **MCP.** `.kiro/settings/mcp.json` configures the `fetch` server, used to read public drug labels when a rule's `source` is added or checked. It has no auto-approval, and nothing it fetches can change a warning without a rule edit and a source.
- **Journal.** `docs/KIRO-JOURNAL.md` records what we asked Kiro for, what came back, and what we changed because of it.

## Repository layout

| Path | Contents |
|---|---|
| `shared/` | Pure logic used by server and client: rule table, drug dictionary, checking, chart, note, schemas |
| `server/` | Node server: API key, streaming tokens, LLM calls, records and ID cards |
| `client/` | React and three.js UI (room view and flat view) |
| `data/` | Synthetic patients, ID cards and scripted demo visits |
| `tests/` | All tests, including property tests |
| `docs/` | Concept, API notes, design mockups, journal |

## Licence

MIT. See `LICENSE`.

## Static hosted demo (Vercel)

A build with no server and no key: `npm run build:demo` (`VITE_STATIC_DEMO=1`) writes `client/dist`, and
`vercel.json` points Vercel at it. Patients and ID cards come from `data/`, bundled into the client. The visit is
the stored `turns.json` of a demo, delivered as its WAV plays aloud; `/api/extract` is answered in the browser from
`visit-N.patches.json` by turn id; the note is built from the chart; signing keeps the note in the browser. The
microphone and live choices are hidden and a notice says it is a recorded demo. Warnings still come only from
`shared/rules.ts`. After you re-record a WAV, run `npx tsx scripts/demo-files.ts` to measure its turn times
(`--check` fails when a `turns.json` no longer matches its WAV).
