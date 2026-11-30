"""Generates one voiceover clip per scene from demo/narration.json.

Usage: python scripts/make_voiceover.py [voice]
Default voice: en-US-BrianNeural (young, casual male). Needs: pip install edge-tts

Clips are written outside the repo, to ~/Videos/HybridAI/voiceover/<voice>/,
so the project folder holds only project files. Set GHOSTSIGNAL_MEDIA_DIR to change it.
"""

import asyncio
import json
import os
import sys
from pathlib import Path

import edge_tts

ROOT = Path(__file__).resolve().parent.parent
VOICE = sys.argv[1] if len(sys.argv) > 1 else "en-US-BrianNeural"
MEDIA = Path(os.environ.get("GHOSTSIGNAL_MEDIA_DIR", Path.home() / "Videos" / "HybridAI"))
OUT = MEDIA / "voiceover" / VOICE


async def main() -> None:
    scenes = json.loads((ROOT / "demo" / "narration.json").read_text(encoding="utf-8"))
    OUT.mkdir(parents=True, exist_ok=True)
    for scene in scenes:
        target = OUT / f"{scene['id']}.mp3"
        await edge_tts.Communicate(scene["text"], VOICE, rate="+4%").save(str(target))
        print(f"wrote {target}")


asyncio.run(main())
