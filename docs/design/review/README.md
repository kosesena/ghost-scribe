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
