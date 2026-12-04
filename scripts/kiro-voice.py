"""Make Kiro's spoken reception lines with AssemblyAI text-to-speech (AssemblyAI-TTS-1).

    python3 scripts/kiro-voice.py [--force]

Reads the lines from the code so voice and text cannot drift apart: the dialogue lines (LINES in
client/room/KiroDialogue.tsx), the "could not match" line (CHOICE_LINE in shared/checkin.ts) and one welcome per
synthetic patient record in data/patients ("Welcome, <name>. <doctor>, <room>.", as buildGreeting says it).
Writes client/public/voice/kiro/<voice>.mp3, which KiroDialogue plays when the line shows. Kiro's voice is
AssemblyAI's "aai-yasmin", picked by Sena on 4 Dec from fourteen samples (before that "aai-annabelle", and
before that ElevenLabs' Jessica, which sounded like a stock AI assistant). The same AssemblyAI account already transcribes the visit. The key is
ASSEMBLYAI_API_KEY from this repo's .env.local; it is never printed. Existing files are kept unless --force. Written by Claude Code.
"""
import json
import pathlib
import re
import sys
import urllib.error
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "client" / "public" / "voice" / "kiro"
KEY_NAME = "ASSEMBLYAI_API_KEY"  # read from .env.local, never printed
VOICE = "aai-yasmin"  # AssemblyAI library voice, picked by Sena on 4 Dec from fourteen samples (was aai-annabelle)


def key() -> str:
    env = ROOT / ".env.local"
    if env.exists():
        for line in env.read_text().splitlines():
            if line.startswith(KEY_NAME + "="):
                return line.split("=", 1)[1].strip().strip("'\"")
    sys.exit("ASSEMBLYAI_API_KEY not found in .env.local")


def lines() -> dict[str, str]:
    out: dict[str, str] = {}
    dialogue = (ROOT / "client" / "room" / "KiroDialogue.tsx").read_text()
    for text, voice in re.findall(r'text:\s*"((?:[^"\\]|\\.)*)",\s*voice:\s*"([\w-]+)"', dialogue):
        out[voice] = text.replace('\\"', '"')
    # Kiro's one line per room (KIRO_SAYS in client/room/scene.ts), spoken when the Rooms menu goes there.
    scene = (ROOT / "client" / "room" / "scene.ts").read_text()
    for room, text in re.findall(r'^\s*"(Exam room|Rule Room)":\s*"((?:[^"\\]|\\.)*)"', scene, re.M):
        out["room-" + room.split()[0].lower()] = text
    m = re.search(r'CHOICE_LINE\s*=\s*"([^"]+)"', (ROOT / "shared" / "checkin.ts").read_text())
    if m:
        out["choice"] = m.group(1)
    for f in sorted((ROOT / "data" / "patients").glob("*.json")):
        r = json.loads(f.read_text())
        out[f"welcome-{r['id']}"] = f"Welcome, {r['fullName']}. {r['appointment']['doctor']}, {r['appointment']['room']}."
    return out


def speak(k: str, text: str) -> bytes:
    body = {"text": text, "voice_id": VOICE, "language": "english", "encoding": "mp3",
            "sample_rate": 44100, "bit_rate": 128000, "stream": False}
    req = urllib.request.Request(
        "https://tts.us.assemblyai.com/v1/speech", data=json.dumps(body).encode(), method="POST",
        headers={"Authorization": k, "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        sys.exit(f"AssemblyAI refused a line ({e.code}): {e.read()[:200].decode(errors='replace').replace(k, '[key]')}")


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
