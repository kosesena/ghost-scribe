// Subtitles (Claude Code, Sena 24 Nov: "write what they say as subtitles with no background, the word
// being spoken in yellow"). Shows the active speaker's line at the bottom centre. Spoken words are white,
// the current word is yellow, the rest are dim. A partial (live) turn marks its last word as current; a
// final turn is read out at speaking pace until live word timings arrive. aria-hidden: the transcript
// panel already carries the same text for assistive tech.
import { useEffect, useState } from "react";
import type { RoomViewModel } from "./viewModel";

const WORD_MS = 330;

/** Drug names of the live warnings: in the subtitle they turn red as they are said (Sena, 26 Nov: show the
 * link between what was heard and what the rule table caught). */
const clean = (w: string) => w.toLowerCase().replace(/[^a-z0-9-]/g, "");

export function Subtitle({ model, reducedMotion, warnedDrugs = [] }: { model: RoomViewModel; reducedMotion: boolean; warnedDrugs?: readonly string[] }) {
  const warned = new Set(warnedDrugs.flatMap((d) => d.toLowerCase().split(/\s+/)).map(clean));
  const who = model.activeSpeaker;
  const line = who ? model.bubbles[who] : undefined;
  const words = line ? line.text.split(/\s+/).filter(Boolean) : [];
  const [at, setAt] = useState(0);
  const key = `${who ?? ""}|${line?.text ?? ""}|${line?.partial ? 1 : 0}`;
  useEffect(() => {
    if (!line || line.partial || reducedMotion) {
      setAt(words.length - 1);
      return;
    }
    setAt(0);
    const t = setInterval(() => setAt((i) => (i >= words.length ? i : i + 1)), WORD_MS);
    return () => clearInterval(t);
    // the key captures every input that should restart the read-out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!line || !who || model.shot === "lobby") return null;
  return (
    <div className="room-subtitle" aria-hidden="true" data-who={who}>
      <span className="room-subtitle-who">{who === "doctor" ? "Doctor" : "Patient"}</span>
      <p>
        {words.map((w, i) => (
          <span key={i} className={`${i < at ? "said" : i === at ? "now" : "next"}${warned.has(clean(w)) && i <= at ? " warned" : ""}`}>
            {w}{" "}
          </span>
        ))}
      </p>
    </div>
  );
}
