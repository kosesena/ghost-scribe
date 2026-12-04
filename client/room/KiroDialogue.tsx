// Kiro's dialogue at reception (Claude Code, Sena 26 Nov: "start it like a game: we enter the lobby, Kiro
// talks, then we pick the options"). A game-style box at the bottom: Kiro's line types out, then numbered
// choices. Nothing advances by itself: every step waits for a click or a number key. The check-in rules stay
// in shared/checkin.ts; this only presents them. Kiro's spoken lines play from public/voice/kiro/ when present.
import { useEffect, useRef, useState } from "react";
import { buildGreeting } from "../../shared/checkin";
import type { PanelData } from "../panels/types";

export type WaitingId = "p1" | "p2" | "p3";

interface Props {
  checkIn: NonNullable<PanelData["checkIn"]>;
  /** Begin the visit with the microphone (the visitor is the patient). */
  onBeginLive?: () => void;
  /** Begin the recorded visit of the patient who was checked in from the waiting line. */
  onBeginChosen?: () => void;
  chosen?: WaitingId;
  onMeetPatients: () => void;
  onTour: () => void;
  /** Where the greeting opens: "menu" once Kiro has already said hello (after the tour). */
  startAt?: "hello" | "menu";
  reducedMotion: boolean;
  /** Kiro is speaking (its line is playing, or typing out when there is no audio). */
  onTalking?: (talking: boolean) => void;
  /** A gesture that goes with the words being said (Sena: "point at itself when it says I am Kiro"). */
  onGesture?: (gesture: KiroGesture) => void;
  /** Loudness of Kiro's voice, 0 to 1, many times a second while it speaks: the mouth and body follow it. */
  onLevel?: (level: number) => void;
}

/** One audio context for the page, made on the first line Kiro speaks (after a click, so it may play). */
let audioCtx: AudioContext | undefined;

export type KiroGesture = "open" | "self" | "point" | "palm" | "exam" | "rules" | "patients";
/** Words that carry a gesture; each fires when the voice (or the typing) reaches them. */
const CUES: { re: RegExp; g: KiroGesture }[] = [
  { re: /\bwelcome\b/i, g: "open" },
  { re: /\bI'm Kiro\b/, g: "self" },
  { re: /patients are waiting|Pick one/i, g: "point" },
  { re: /ID card/i, g: "palm" },
  { re: /choose the patient/i, g: "point" },
  // Camera cues (Sena, 4 Dec: "let Kiro tell about the rooms and the camera move in"): the welcome line
  // looks into the exam room, then the Rule Room, then back at the waiting patients.
  { re: /the doctor looks/i, g: "exam" },
  { re: /table of twenty/i, g: "rules" },
  { re: /Pick one of the waiting/i, g: "patients" },
];
const cuesFor = (text: string) =>
  CUES.flatMap(({ re, g }) => {
    const i = text.search(re);
    return i < 0 ? [] : [{ at: i / Math.max(1, text.length), g }];
  }).sort((a, b) => a.at - b.at);

type Step = "hello" | "menu" | "patients" | "cards" | "welcome";

const LINES: Record<Exclude<Step, "welcome">, { text: string; voice: string }> = {
  hello: { text: "Happy Halloween, and welcome to Ghost Scribe Clinic! I'm Kiro, the AI coding agent from AWS. I helped build this clinic, and today I'm its assistant. In the US, medicine side effects send about 1.3 million people to the emergency room every year. When older adults are admitted for one, about one in three cases involves warfarin, a blood thinner. So we built Ghost Scribe. It listens to the visit and writes the chart and the note, so the doctor looks at the patient, not at a keyboard. And it catches risky medicine pairs: the AI only writes, while a table of twenty fixed rules, each with an FDA source, decides every warning. Pick one of the waiting patients and watch it happen.", voice: "hello" },
  menu: { text: "What would you like to do?", voice: "menu" },
  patients: { text: "Three patients are waiting. Pick one and I'll check them in.", voice: "patients" },
  cards: { text: "Hold an ID card up to me. Any of these will do.", voice: "cards" },
};

/** The sentence that contains character `reach` of `text`, cut at `reach`. */
/** When each word on screen starts in the voice (ms). The transcript can split words differently from the
 * line ("GhostScribe", "20" for "twenty"), so the two are lined up by their letters, not by word count. */
function wordStarts(all: string[], times: [number, number][], heard: string[] | null): number[] {
  if (!heard || heard.length !== times.length) {
    if (times.length === all.length) return times.map((t) => t[0]);
    return all.map((_, i) => times[Math.round((i * (times.length - 1)) / Math.max(1, all.length - 1))]![0]);
  }
  const norm = (w: string) => Math.max(1, w.toLowerCase().replace(/[^a-z0-9]/g, "").length);
  const hc: number[] = [];
  let H = 0;
  for (const w of heard) { hc.push(H); H += norm(w); }
  const dc: number[] = [];
  let D = 0;
  for (const w of all) { dc.push(D); D += norm(w); }
  return dc.map((c) => {
    const pos = (c * H) / D;
    let j = 0;
    while (j + 1 < hc.length && hc[j + 1]! <= pos + 0.01) j++;
    const [a, b] = times[j]!;
    return a + Math.min(1, (pos - hc[j]!) / norm(heard[j]!)) * (b - a);
  });
}

/** The words of the sentence that holds word `at`, and the index of its first word. */
function sentenceWords(all: string[], at: number): { words: string[]; first: number } {
  let first = 0;
  for (let i = 0; i < all.length; i++) {
    const end = /[.!?]$/.test(all[i]!) && !/^\d+\.\d+$/.test(all[i]!);
    if (i >= at && end) return { words: all.slice(first, i + 1), first };
    if (end) first = i + 1;
  }
  return { words: all.slice(first), first };
}

// Sources for the opening: CDC, Adverse Drug Events (about 1.3 million ED visits a year); Budnitz et al.,
// NEJM 2011;365:2002-12 (warfarin in 33.3% of emergency hospitalizations for adverse drug events, age 65+).
function sentenceAt(text: string, reach: number): string {
  const parts = text.match(/.+?(?:[.!?]+(?:\s+|$)|$)/g) ?? [text];
  let start = 0;
  for (const p of parts) {
    if (reach <= start + p.length) return p.slice(0, reach - start).trimEnd();
    start += p.length;
  }
  return parts[parts.length - 1]!.trim();
}

function useTypewriter(text: string, reduced: boolean): [string, boolean, () => void] {
  const [n, setN] = useState(reduced ? text.length : 0);
  useEffect(() => {
    if (reduced) return setN(text.length);
    setN(0);
    const t = setInterval(() => setN((i) => (i >= text.length ? i : i + 1)), 55); // about the pace of speech
    return () => clearInterval(t);
  }, [text, reduced]);
  return [text.slice(0, n), n >= text.length, () => setN(text.length)];
}

function useVoice(name: string | undefined, onLevel?: (level: number) => void): { playing: boolean; progress: number; ms: number; words: [number, number][] | null; heard: string[] | null } {
  const levelRef = useRef(onLevel);
  levelRef.current = onLevel;
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [progress, setProgress] = useState(0);
  const [ms, setMs] = useState(0);
  const [words, setWords] = useState<[number, number][] | null>(null);
  const [heard, setHeard] = useState<string[] | null>(null);
  // Word timings from the voice's own transcript (scripts/kiro-words.py), so the word lit on screen is the one heard.
  useEffect(() => {
    setWords(null);
    if (!name || typeof fetch === "undefined") return;
    let live = true;
    fetch(`/voice/kiro/${name}.words.json`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (live && j?.words) { setWords(j.words); setHeard(Array.isArray(j.text) ? j.text : null); } }).catch(() => undefined);
    return () => { live = false; };
  }, [name]);
  useEffect(() => {
    audio.current?.pause();
    setPlaying(false);
    if (!name || typeof Audio === "undefined") return;
    const a = new Audio(`/voice/kiro/${name}.mp3`);
    audio.current = a;
    setProgress(0);
    a.addEventListener?.("playing", () => setPlaying(true));
    a.addEventListener?.("timeupdate", () => { if (a.duration > 0) setProgress(a.currentTime / a.duration); });
    let clock = 0;
    const follow = () => { setMs(a.currentTime * 1000); clock = requestAnimationFrame(follow); };
    a.addEventListener?.("playing", () => { cancelAnimationFrame(clock); clock = requestAnimationFrame(follow); });
    for (const ev of ["ended", "pause", "error"]) a.addEventListener?.(ev, () => cancelAnimationFrame(clock));
    // Loudness for the mouth (Sena: "we should see and feel that Kiro is really talking"): an analyser on the
    // voice, read every frame while it plays. Without Web Audio the mouth falls back to a speaking rhythm.
    let raf = 0;
    try {
      const Ctx = (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext);
      if (Ctx) {
        audioCtx ??= new Ctx();
        void audioCtx.resume?.();
        const src = audioCtx.createMediaElementSource(a);
        const an = audioCtx.createAnalyser();
        an.fftSize = 512;
        src.connect(an);
        an.connect(audioCtx.destination);
        const buf = new Uint8Array(an.fftSize);
        const tick = () => {
          an.getByteTimeDomainData(buf);
          let sum = 0;
          for (const v of buf) sum += ((v - 128) / 128) ** 2;
          levelRef.current?.(Math.min(1, Math.sqrt(sum / buf.length) * 4));
          raf = requestAnimationFrame(tick);
        };
        a.addEventListener("playing", () => { cancelAnimationFrame(raf); raf = requestAnimationFrame(tick); });
        for (const ev of ["ended", "pause"]) a.addEventListener(ev, () => { cancelAnimationFrame(raf); levelRef.current?.(0); });
      }
    } catch {
      /* no Web Audio here: the scene uses its own speaking rhythm */
    }
    for (const ev of ["ended", "pause", "error"]) a.addEventListener?.(ev, () => setPlaying(false));
    try {
      // play() returns nothing in some environments (jsdom); a missing file or blocked autoplay just leaves the text.
      void a.play()?.catch(() => undefined);
    } catch {
      /* no audio here: the text still shows */
    }
    return () => {
      cancelAnimationFrame(raf);
      cancelAnimationFrame(clock);
      try {
        a.pause();
      } catch {
        /* nothing playing */
      }
    };
  }, [name]);
  return { playing, progress, ms, words, heard };
}

export function KiroDialogue({ checkIn, onBeginLive, onBeginChosen, chosen, onMeetPatients, onTour, startAt = "hello", reducedMotion, onTalking, onGesture, onLevel }: Props) {
  const [step, setStep] = useState<Step>(startAt);
  const result = checkIn.state.result;
  // A scan or a patient pick moves the dialogue to Kiro's welcome for that record.
  useEffect(() => {
    if (result) setStep("welcome");
  }, [result]);
  const welcome = buildGreeting(checkIn.state);
  const line = step === "welcome" ? { text: welcome, voice: result?.kind === "match" ? `welcome-${result.record.id}` : "choice" } : LINES[step];
  const [shown, done, skip] = useTypewriter(line.text, reducedMotion);
  const voice = useVoice(line.voice, onLevel);
  const talking = voice.playing || !done;
  // Gestures on cue: the voice's progress when it plays, else how far the typing has got.
  const progress = voice.playing ? voice.progress : shown.length / Math.max(1, line.text.length);
  // One sentence at a time (Sena, 4 Dec: "not the whole text, one by one"): the words follow the voice
  // when it plays, else the typing; only the sentence being said is on screen.
  // Karaoke (Sena, 4 Dec: "the word Kiro says turns yellow"): the sentence being said is on screen whole,
  // the word being heard is lit, from the voice's word timings; without them, from the typing.
  const all = line.text.split(/\s+/).filter(Boolean);
  let at: number;
  if (voice.playing && voice.words?.length) {
    const starts = wordStarts(all, voice.words, voice.heard);
    at = 0;
    while (at + 1 < starts.length && starts[at + 1]! <= voice.ms) at++;
  } else if (voice.playing) at = Math.min(all.length - 1, Math.floor(voice.progress * all.length));
  else at = done ? all.length : shown.split(/\s+/).filter(Boolean).length - 1;
  const { words: sentence, first } = sentenceWords(all, Math.min(at, all.length - 1));
  const fired = useRef<{ text: string; n: number }>({ text: "", n: 0 });
  const gestureRef = useRef(onGesture);
  gestureRef.current = onGesture;
  useEffect(() => {
    const cues = cuesFor(line.text);
    if (fired.current.text !== line.text) fired.current = { text: line.text, n: 0 };
    while (fired.current.n < cues.length && progress >= cues[fired.current.n]!.at) {
      gestureRef.current?.(cues[fired.current.n]!.g);
      fired.current.n++;
    }
  }, [line.text, progress]);
  const talkRef = useRef(onTalking);
  talkRef.current = onTalking;
  useEffect(() => {
    talkRef.current?.(talking);
  }, [talking]);
  useEffect(() => () => talkRef.current?.(false), []);

  const choices: { label: string; act: () => void }[] = [];
  if (step === "hello") choices.push({ label: "Happy Halloween, Kiro!", act: () => setStep("menu") });
  if (step === "menu") {
    choices.push({ label: "Meet today's patients", act: () => { onMeetPatients(); setStep("patients"); } });
    if (onBeginLive) choices.push({ label: "I'm the patient: use my microphone", act: onBeginLive });
    choices.push({ label: "Show me around first", act: onTour });
    if (checkIn.cards.length > 0 && !checkIn.cardsError && checkIn.onOpenScan)
      choices.push({ label: "Scan an ID card", act: () => { checkIn.onOpenScan?.(); setStep("cards"); } });
  }
  if (step === "patients" || step === "cards") choices.push({ label: "Back", act: () => setStep("menu") });
  if (step === "cards")
    for (const c of checkIn.cards) choices.unshift({ label: c.label, act: () => checkIn.onScanCard?.(c) });
  if (step === "welcome") {
    if (result?.kind === "match" && chosen && onBeginChosen) choices.push({ label: "Go to the exam room", act: onBeginChosen });
    else if (result?.kind === "match" && onBeginLive) choices.push({ label: "Go to the exam room (microphone)", act: onBeginLive });
    if (result?.kind !== "match" && checkIn.onChoose)
      for (const r of result?.kind === "ambiguous" ? result.candidates : []) choices.push({ label: r.fullName, act: () => checkIn.onChoose?.(r.id) });
    choices.push({ label: "Not this patient", act: () => { checkIn.onNotThisPatient?.(); setStep("menu"); } });
  }

  // Number keys pick a choice, like a game menu; Enter or Space finishes the typing first.
  const keys = useRef(choices);
  keys.current = choices;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest?.("input, textarea, [contenteditable]")) return;
      const i = Number(e.key) - 1;
      if (i >= 0 && i < keys.current.length) keys.current[i]!.act();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="kiro-dialogue" role="dialog" aria-label="Kiro at reception">
      <div className="kiro-dialogue-name">Kiro</div>
      <p className="kiro-dialogue-line" role="status" aria-live="polite" onClick={skip}>
        <span aria-hidden="true">
          {sentence.map((w, i) => (
            <span key={first + i} className={first + i < at ? "said" : first + i === at ? "now" : "next"}>{w} </span>
          ))}
        </span>
        <span className="kiro-sr">{line.text}</span>
        {!done && <span className="kiro-caret" aria-hidden="true" />}
      </p>
      {done && (
        <ol className="kiro-dialogue-choices">
          {choices.map((c, i) => (
            <li key={c.label}>
              <button type="button" onClick={c.act}>
                <kbd aria-hidden="true">{i + 1}</kbd>
                {c.label}
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
