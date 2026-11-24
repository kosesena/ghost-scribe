# Room view review loop

The Kiro agent builds the 3D room but cannot see it. After each run we build the app, take 1280x720
screenshots in headless Chrome (`?state=idle|listening|ended`) and hand them back to the agent in the next
prompt. Each round is kept here.

| Round | Prompt | What we saw | What the agent did |
|---|---|---|---|
| v1 | `.kiro/prompt-8-room-a.txt`, `prompt-9-room-b.txt` | Readable, but big flat panels hide the room; lobby card empty; no note sheet on ended | (built from the spec and maths only) |
| v2 | `.kiro/prompt-10-room-fix.txt` | Warm room, frosted cards, clinic props, people in their own clothes; lobby card fixed; note sheet appears | Found the root cause itself: scene in metres, CSS3D layer in pixels, so near panels shrank about 250 times and Chrome dropped them; added `CSS_SCALE` and a test |
| v3 | `.kiro/prompt-11-room-v3.txt` | Note sheet readable (about 19 px) with the warning behind it; transcript heading fixed and whole-line scroll; lobby rebuilt in code (slat wall, pendants, planters, stone desk, bench) | Traced the tiny note to a frame captured mid-rise at 40% scale; added tests for 14 px note text and whole-line scroll |

Open after v2 (fixed in v3): the note sheet text is far below 14 px and the unacknowledged warning sits in front of it;
the transcript card cuts its first line when it scrolls; the lobby is still bare.

Open after v3: the lobby card is blank again (glass card with no text) and the lobby camera is too close; the transcript's first visible line can start mid-sentence.

**Between v3 and v4 (Claude Code, not Kiro):** two-part arms with hands on the forearm ends, simple faces
(eyes with a catch-light, brows, a smile) and a real stethoscope, in `person()` of `client/room/props.ts`
(`claude-people-arms-face.png`). Cosmetic work was split off to Claude Code so Kiro's runs stay on the
spec, the core and the tests.

**v4 attempt 1 (`prompt-12`):** the agent compared v2 and v3 with `git diff`, found nothing in the lobby
code that changed, and stopped without editing anything: it would not write a regression test for a
cause it could not confirm, and asked for a render or a go-ahead on the likely fix.

**v4b (`prompt-13`):** we answered the agent's question (option 3). It made the lobby card opaque with no
blur and its own layer, framed the whole reception, and snapped the transcript to turn starts; 175 tests.
Our headless screenshot still shows the lobby card blank, although its DOM holds the text and button and
is not hidden, so the remaining question is whether this is a software-rendering artefact of headless
Chrome or a real bug: to be checked in a normal browser. Claude Code also fixed one-legged figures (two
legs now) and moved the stethoscope off the coat surface.

**Checked in a real browser (Sena's Chrome, 24 Nov 19:06):** the lobby card shows "Reception", the demo
visit and Begin visit. The blank card was an artefact of our headless, software-rendered screenshots,
not a bug in the app. The agent had suspected exactly this ("probably in how Chrome draws the page") and
refused to write a test for a cause it could not confirm. Open: the card is large and covers part of the
bench and the desk.

**Tasks 9.27, 9.29-9.33 (Kiro, `prompt-15`) and 9.25, 9.26, 9.28 (Claude Code):** Kiro built the wall
screen, the door data and entrance timeline, look-around with view buttons, the profile card and the code
portrait (209 tests), and stated what it could not check by eye. Claude Code then cut the doorway into
the right wall, hung the door leaf on Kiro's hinge pivot, added a corridor behind it, coved back corners
and warm cove light strips. Headless screenshots again show the CSS3D text blank; real-browser check
pending. Open: the control bar overflows with the four view buttons.

**Sena's look-around feedback, fixed by Claude Code (24 Nov evening):** rotating made text draw over the
people and the camera could not pull back. Now the canvas sits over the CSS3D layer with a transparent
"hole" mesh per panel (people in front of the wall screen hide it), the camera can pull back and rise
over the open-topped room, the orbit goes a full 360 degrees with a doll's-house cutaway (a wall and what
hangs on it hide while the camera is behind it), and the lobby moved far away so the orbit never sees it.
Three orbit tests were updated to the new decision, each with a comment. The spec text (11.19 "kept
inside the room") still needs the agent to update it.

**Villa build A (Kiro, `prompt-17`, tasks 9.37-9.40):** loader with size, timeout, anchor, triangle and
draw-call checks and a fallback to the coded lobby; a pure seeded crowd scheduler with property tests;
coded cat and dog; a crowd driver. 241 tests. The agent flagged mismatches with what Claude Code shipped:
three pet anchors where the design says four, a path that is a tree (pergola branch) rather than a line,
and the missing `scripts/check-villa.ts` from 9.36. Those are Claude Code's to fix in the next Blender
pass. Not yet seen in a browser.

**Same building (Sena, 24 Nov 20:07, Claude Code):** the exam room now sits inside the villa. The villa
was rebuilt with an empty slot at the back of an open hall (`exam_slot` anchor) that the coded exam room
fills; reception moved left of the door, treatment and emergency in the left wing, the Rule Room, a side
corridor and a second exam room in the right wing, offices and a staff room upstairs, annex, ambulance and
the vet as before (830 KB, 36,662 triangles, 38 draw calls). Flow: idle opens outside the garden gate,
"Enter the clinic" walks in to the hall, Begin goes to the exam room; roof and upper floor lift away
inside. No receptionist: Kiro, a purple ghost, floats behind the reception desk. Framing tests for the
lobby were rewritten for the villa reception. The coded lobby fallback still sits at the old offset.

**Crowd (Claude Code, 24 Nov evening):** women in the crowd (long hair, bun) and Maria Lindqvist, the exam
room patient, now has a grey bun; some seated neighbours (a stable choice, not all) turn toward each
other and take turns with a "…" bubble. Reception greeting is no longer a card: Kiro's welcome floats in
the hall; the mirrored RECEPTION sign was fixed.
