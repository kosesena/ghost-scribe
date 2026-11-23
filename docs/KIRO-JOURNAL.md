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
