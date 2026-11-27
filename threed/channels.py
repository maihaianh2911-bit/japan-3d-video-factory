"""The channels this machine makes videos for: channels/<id>.json (k13 survival, k14 what-if).

A channel file holds
    id, number      "k13", 13: its scripts are scripts/k13-<YYYY-MM-DD>-<short>.json, its sample scripts/mau-k13.json
    name_vi         its name for the owner (Vietnamese)
    tag             what the titles of its issues start with: "[K13]"
    voice           its VOICEVOX voice, always {"speaker": "青山龍星", "style": "ノーマル"} (VOICE: the one voice of
                    every channel, owner 27/11/2026): the narration and the on-screen credit VOICEVOX:青山龍星
    pace            {"speed", "line_pause", "beat_pause"}: how fast the voice reads, the silences after a line and a beat
    hashtags        the hashtags every posting caption of the channel carries (#shorts among them)
    sources_required  true: every script lists its official sources (k13: the advice must follow official guidance)
    timer           defaults of the timer: {"mode": "down"|"up", "format": …, "unit": …}
    look            the channel's changes to the default look (src/look.json); PROVISIONAL like the look itself

python -m threed.channels    checks every channel file
"""
import json
import re
import sys

from . import CHANNELS

KEYS = {"id", "number", "name_vi", "tag", "voice", "pace", "hashtags", "sources_required", "timer", "look"}
# The one voice of every channel (owner, 27/11/2026: "Ép tất cả các kênh quay về giọng nhật cũ, k đổi lung tung nữa,
# giọng nam cũ của kênh hoàng gia nhật ấy"): a channel file naming another is refused.
VOICE = {"speaker": "青山龍星", "style": "ノーマル"}
HASHTAG = re.compile(r"^#[^\s#]+$")


def all_channels():
    found = {}
    for path in sorted(CHANNELS.glob("*.json")):
        try:
            data = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            continue
        if isinstance(data, dict):
            found[path.stem] = data
    return found


def get(channel_id):
    return all_channels().get(channel_id) if isinstance(channel_id, str) else None


def problems(stem, data):
    found = []
    if not isinstance(data, dict):
        return [f"channels/{stem}.json: not a JSON object"]
    unknown = set(data) - KEYS
    if unknown:
        found.append(f"channels/{stem}.json: unknown keys {sorted(unknown)} (known: {sorted(KEYS)})")
    if data.get("id") != stem:
        found.append(f'channels/{stem}.json: "id" must be "{stem}" (the file name)')
    if not isinstance(data.get("number"), int):
        found.append(f'channels/{stem}.json: "number" must be a whole number')
    if not re.fullmatch(r"\[K\d+\]", str(data.get("tag", ""))):
        found.append(f'channels/{stem}.json: "tag" must look like "[K13]"')
    if data.get("voice") != VOICE:   # owner, 27/11/2026: one voice for every channel, never changed again
        found.append(f'channels/{stem}.json: "voice" must be {{"speaker": "青山龍星", "style": "ノーマル"}} (the one voice '
                     f'of every channel, owner 27/11/2026: "k đổi lung tung nữa"), got {data.get("voice")!r}')
    pace = data.get("pace")
    if not (isinstance(pace, dict) and all(isinstance(pace.get(k), (int, float)) for k in ("speed", "line_pause", "beat_pause"))):
        found.append(f'channels/{stem}.json: "pace" must have numbers "speed", "line_pause", "beat_pause"')
    tags = data.get("hashtags")
    if not (isinstance(tags, list) and tags and all(isinstance(t, str) and HASHTAG.match(t) for t in tags) and "#shorts" in tags):
        found.append(f'channels/{stem}.json: "hashtags" must be a list of #words including "#shorts"')
    if not isinstance(data.get("sources_required"), bool):
        found.append(f'channels/{stem}.json: "sources_required" must be true or false')
    timer = data.get("timer")
    if not (isinstance(timer, dict) and timer.get("mode") in ("up", "down")):
        found.append(f'channels/{stem}.json: "timer" must be an object with "mode": "up" or "down"')
    if not isinstance(data.get("look", {}), dict):
        found.append(f'channels/{stem}.json: "look" must be an object')
    return found


def main():
    channels = all_channels()
    found = [problem for stem, data in channels.items() for problem in problems(stem, data)]
    if not channels:
        found.append("no channel file in channels/")
    if found:
        sys.exit("error: " + "\n  - ".join([f"{len(found)} channel problem(s):"] + found))
    print(f"channels: {', '.join(channels)} OK")


if __name__ == "__main__":
    main()
