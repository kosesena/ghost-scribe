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

**23 Nov: the spec.** Prompt `.kiro/prompt-1-spec.txt`, pointing at `docs/KIRO-SPEC-PROMPT.md`.
Result: to be filled in after review.
