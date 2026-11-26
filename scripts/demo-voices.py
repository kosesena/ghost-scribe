"""Make the demo visit audio (task 10.2) from the written scripts with ElevenLabs text-to-speech.

    python3 scripts/demo-voices.py [visit-1 visit-2 ...] [--force]

Reads data/demos/visit-N/visit-N.script.md ("Doctor: ..." and "Patient: ..." lines), speaks each line
with one of two clearly different premade voices, and writes data/demos/visit-N/visit-N.wav as 16 kHz
mono 16-bit PCM with a short pause between lines. The key is ELEVENLABS_API_KEY from this repo's
.env.local or, failing that, ~/Desktop/wraith/.env.local; it is never printed. Existing WAVs are kept
unless --force. All people in the scripts are synthetic. Written by Claude Code (Kiro wrote the scripts).
"""
import json
import pathlib
import re
import sys
import urllib.request
import wave

ROOT = pathlib.Path(__file__).resolve().parent.parent
DEMOS = ROOT / "data" / "demos"
RATE = 16000
PAUSE = b"\x00\x00" * int(RATE * 1.7)  # 1.7 s between turns: AssemblyAI needs about 1.3 s of silence to close a turn

DOCTOR = "onwK4e9ZLuTAKqWW03F9"  # Daniel: calm, formal British
PATIENT = {                       # by the patient's record, so the voice fits the person
    "female": "EXAVITQu4vr4xnSDxMaL",  # Sarah: soft, warm
    "male": "pqHfZKP75CvOlQylNhV4",    # Bill: older, wise
}
FEMALE_NAMES = ("maria", "priya")


def key() -> str:
    for env in (ROOT / ".env.local", pathlib.Path.home() / "Desktop" / "wraith" / ".env.local"):
        if env.exists():
            for line in env.read_text().splitlines():
                if line.startswith("ELEVENLABS_API_KEY="):
                    return line.split("=", 1)[1].strip().strip("'\"")
    sys.exit("ELEVENLABS_API_KEY not found in .env.local")


def speak(k: str, voice: str, text: str) -> bytes:
    body = {"text": text, "model_id": "eleven_multilingual_v2",
            "voice_settings": {"stability": 0.5, "similarity_boost": 0.8, "style": 0.2}}
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{voice}?output_format=pcm_16000",
        data=json.dumps(body).encode(), method="POST",
        headers={"xi-api-key": k, "Content-Type": "application/json", "Accept": "audio/pcm"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        sys.exit(f"ElevenLabs refused a line ({e.code}): {e.read()[:200].decode(errors='replace').replace(k, '[key]')}")


def turns(script: pathlib.Path) -> list[tuple[str, str]]:
    out = []
    for line in script.read_text().splitlines():
        m = re.match(r"\s*\**(Doctor|Patient)\**\s*:\s*(.+)", line)
        if m:
            out.append((m.group(1).lower(), m.group(2).strip()))
    return out


def main() -> None:
    force = "--force" in sys.argv
    wanted = [a for a in sys.argv[1:] if not a.startswith("--")]
    k = key()
    for folder in sorted(p for p in DEMOS.iterdir() if p.is_dir()):
        if wanted and folder.name not in wanted:
            continue
        script = folder / f"{folder.name}.script.md"
        wav = folder / f"{folder.name}.wav"
        if not script.exists():
            continue
        if wav.exists() and not force:
            print(f"{wav.relative_to(ROOT)} exists, kept")
            continue
        lines = turns(script)
        text = script.read_text().lower()
        patient = PATIENT["female"] if any(n in text for n in FEMALE_NAMES) else PATIENT["male"]
        pcm = bytearray()
        for i, (who, said) in enumerate(lines):
            pcm += speak(k, DOCTOR if who == "doctor" else patient, said)
            if i < len(lines) - 1:
                pcm += PAUSE
        with wave.open(str(wav), "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(RATE)
            w.writeframes(bytes(pcm))
        print(f"{wav.relative_to(ROOT)}: {len(lines)} turns, {len(pcm) / 2 / RATE:.1f} s")


if __name__ == "__main__":
    main()
