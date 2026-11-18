"""The 3D video machine of channels 13 (k13, survival) and 14 (k14, what-if): see AGENT_3D.md.

Python standard library only (no pip install needed): the script check, the voice (VOICEVOX over HTTP), the plan
for the renderer, the final encode and the stills sheet (ffmpeg), the posting caption check.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOGUE = ROOT / "src" / "kit" / "catalogue.json"
LOOK = ROOT / "src" / "look.json"
CHANNELS = ROOT / "channels"
SCRIPTS = ROOT / "scripts"
CAPTIONS = ROOT / "captions"
