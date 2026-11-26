"""Make Kiro's spoken reception lines with ElevenLabs text-to-speech.

    python3 scripts/kiro-voice.py [--force]

Reads the lines from the code so voice and text cannot drift apart: the dialogue lines (LINES in
client/room/KiroDialogue.tsx), the "could not match" line (CHOICE_LINE in shared/checkin.ts) and one welcome per
synthetic patient record in data/patients ("Welcome, <name>. <doctor>, <room>.", as buildGreeting says it).
Writes client/public/voice/kiro/<voice>.mp3, which KiroDialogue plays when the line shows. Kiro's voice is
"Flicker", a character voice from the ElevenLabs library, picked by Sena over Jessica, which sounded like a
stock AI assistant. The key is ELEVENLABS_API_KEY from this repo's .env.local or
~/Desktop/wraith/.env.local; it is never printed. Existing files are kept unless --force. Written by Claude Code.
"""
import json
import pathlib
import re
import sys
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "client" / "public" / "voice" / "kiro"
VOICE = "piI8Kku0DcvcL6TTSeQt"  # Flicker: cheerful fairy, a character voice (Sena: Jessica sounded like a stock AI voice)


def key() -> str:
    for env in (ROOT / ".env.local", pathlib.Path.home() / "Desktop" / "wraith" / ".env.local"):
        if env.exists():
            for line in env.read_text().splitlines():
                if line.startswith("ELEVENLABS_API_KEY="):
                    return line.split("=", 1)[1].strip().strip("'\"")
    sys.exit("ELEVENLABS_API_KEY not found in .env.local")


def lines() -> dict[str, str]:
    out: dict[str, str] = {}
    dialogue = (ROOT / "client" / "room" / "KiroDialogue.tsx").read_text()
    for text, voice in re.findall(r'text:\s*"((?:[^"\\]|\\.)*)",\s*voice:\s*"([\w-]+)"', dialogue):
        out[voice] = text.replace('\\"', '"')
    m = re.search(r'CHOICE_LINE\s*=\s*"([^"]+)"', (ROOT / "shared" / "checkin.ts").read_text())
    if m:
        out["choice"] = m.group(1)
    for f in sorted((ROOT / "data" / "patients").glob("*.json")):
        r = json.loads(f.read_text())
        out[f"welcome-{r['id']}"] = f"Welcome, {r['fullName']}. {r['appointment']['doctor']}, {r['appointment']['room']}."
    return out


def speak(k: str, text: str) -> bytes:
    body = {"text": text, "model_id": "eleven_multilingual_v2",
            "voice_settings": {"stability": 0.45, "similarity_boost": 0.8, "style": 0.35}}
    req = urllib.request.Request(
        f"https://api.elevenlabs.io/v1/text-to-speech/{VOICE}?output_format=mp3_44100_128",
        data=json.dumps(body).encode(), method="POST",
        headers={"xi-api-key": k, "Content-Type": "application/json", "Accept": "audio/mpeg"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        sys.exit(f"ElevenLabs refused a line ({e.code}): {e.read()[:200].decode(errors='replace').replace(k, '[key]')}")


def main() -> None:
    force = "--force" in sys.argv
    k = key()
    OUT.mkdir(parents=True, exist_ok=True)
    for name, text in lines().items():
        path = OUT / f"{name}.mp3"
        if path.exists() and not force:
            print(f"{path.relative_to(ROOT)} exists, kept")
            continue
        path.write_bytes(speak(k, text))
        print(f"{path.relative_to(ROOT)}: {text}")


if __name__ == "__main__":
    main()
