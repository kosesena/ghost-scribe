"""Word timings for Kiro's voice lines, so the subtitle can light up the word being said.

    python3 scripts/kiro-words.py [--force]

Transcribes each client/public/voice/kiro/<name>.mp3 once with AssemblyAI and writes <name>.words.json:
{"words": [[start_ms, end_ms], ...], "text": [heard word, ...]}. The text on screen stays the line from the code; only the timing
comes from the transcript. Needs ASSEMBLYAI_API_KEY in .env.local (read, never printed).
"""
import json
import pathlib
import sys
import time
import urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "client" / "public" / "voice" / "kiro"
sys.path.insert(0, str(ROOT / "scripts"))
from importlib import import_module  # noqa: E402

key = import_module("kiro-voice").key


def call(k: str, url: str, data: bytes | None = None, ctype: str = "application/json") -> dict:
    req = urllib.request.Request(url, data=data, method="POST" if data is not None else "GET",
                                 headers={"authorization": k, "content-type": ctype})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.loads(r.read())


def main() -> None:
    force = "--force" in sys.argv
    k = key()
    for mp3 in sorted(OUT.glob("*.mp3")):
        out = mp3.with_suffix(".words.json")
        if out.exists() and not force and out.stat().st_mtime >= mp3.stat().st_mtime:
            continue
        url = call(k, "https://api.assemblyai.com/v2/upload", mp3.read_bytes(), "application/octet-stream")["upload_url"]
        job = call(k, "https://api.assemblyai.com/v2/transcript", json.dumps({"audio_url": url}).encode())
        while job["status"] not in ("completed", "error"):
            time.sleep(1.5)
            job = call(k, f"https://api.assemblyai.com/v2/transcript/{job['id']}")
        if job["status"] == "error":
            sys.exit(f"{mp3.name}: {job.get('error')}")
        out.write_text(json.dumps({"words": [[w["start"], w["end"]] for w in job["words"]], "text": [w["text"] for w in job["words"]]}))
        print(f"{out.relative_to(ROOT)}: {len(job['words'])} words")


if __name__ == "__main__":
    main()
