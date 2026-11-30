"""Generates one voiceover clip per scene from demo/narration.json.

Usage: python scripts/make_voiceover.py [voice]
Default voice: en-US-BrianNeural (young, casual male). Needs: pip install edge-tts
"""

import asyncio
import json
import sys
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
VOICE = sys.argv[1] if len(sys.argv) > 1 else "en-US-BrianNeural"
OUT = ROOT / "demo" / "voiceover" / VOICE


async def main() -> None:
    scenes = json.loads((ROOT / "demo" / "narration.json").read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    for scene in scenes:
        target = OUT / f"{scene['id']}.mp3"
        await edge_tts.Communicate(scene["text"], VOICE, rate="+4%").save(str(target))
        print(f"wrote {target.relative_to(ROOT)}")


asyncio.run(main())
