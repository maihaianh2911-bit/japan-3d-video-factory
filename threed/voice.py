"""The narration of a script: voice.wav and timing.json (when every line and every subtitle cue is spoken).

python -m threed.voice scripts/<name>.json <work dir>            VOICEVOX (the engine at $VOICEVOX_URL, default
                                                                 http://127.0.0.1:50021; the workflow runs it in Docker)
python -m threed.voice scripts/<name>.json <work dir> --silent   no engine: silence, each line as long as the usual
                                                                 reading speed says (offline checks and previews)

The speaker is the channel's (channels/<id>.json "voice", found by name and style in the engine), the pace the
channel's changed by the script's "voice". The WAV starts with a short silence, then every line with a pause after
it (a longer one after the last line of a beat). Prints the real length: iron rule 2 checks it (threed/plan.py
refuses a video outside the rule).

Timing per character (adapted from japan-news-video-factory news/voice.py): VOICEVOX gives the length of every sound
(audio_query: accent_phrases[].moras[]), so a subtitle cue can start exactly when the voice reaches it.
"""
from io import BytesIO
import json
import os
from pathlib import Path
import sys
from urllib.parse import urlencode
from urllib.request import Request, urlopen
import wave

from . import channels as channel_files
from .script import LEAD, check, narration, pace
from .text import PAUSES, cues, estimate_seconds, reading_weight, sounds_of

RATE = 24000
CUE_LEAD = 0.1   # a cue comes this much before its first sound, when the voice pauses there


def engine_url():
    return os.environ.get("VOICEVOX_URL", "http://127.0.0.1:50021").rstrip("/")


def request(path, *, params=None, data=None):
    url = engine_url() + path + (f"?{urlencode(params)}" if params else "")
    headers = {"Content-Type": "application/json"} if data else {}
    with urlopen(Request(url, data=data, headers=headers), timeout=90) as response:
        return response.read()


def speaker_id(speaker, style):
    speakers = json.loads(request("/speakers"))
    found = next((s["id"] for person in speakers if person["name"] == speaker for s in person["styles"] if s["name"] == style), None)
    if found is None:
        available = ", ".join(f"{p['name']}/{s['name']}" for p in speakers for s in p["styles"])
        raise SystemExit(f"VOICEVOX voice {speaker}/{style} not found in this engine. Available: {available}")
    return found


def spoken_times(text, query, duration):
    """When the voice says every character of `text`: a list of (begin, end) seconds from the start of the line's
    sound, from the real lengths of its sounds, stretched to the real `duration`. None when the text and the reading
    cannot be laid side by side (then the caller estimates)."""
    phrases = query.get("accent_phrases") or []
    groups, pauses = [[]], []
    for number, phrase in enumerate(phrases):
        groups[-1] += [(m.get("consonant_length") or 0.0) + (m.get("vowel_length") or 0.0) for m in phrase.get("moras") or []]
        pause = phrase.get("pause_mora")
        if pause and number < len(phrases) - 1:
            pauses.append((pause.get("vowel_length") or 0.0) * (query.get("pauseLengthScale") or 1.0))
            groups.append([])
    stretches, waiting = [[]], False
    for index, char in enumerate(text):
        if char in PAUSES:
            waiting = bool(stretches[-1])
        elif reading_weight(char) > 0 or sounds_of(char) is not None:
            if waiting:
                stretches.append([])
            waiting = False
            stretches[-1].append(index)
    if len(stretches) != len(groups) or not all(stretches) or not all(groups) or duration <= 0:
        return None
    said = {}
    clock = query.get("prePhonemeLength") or 0.0
    for stretch, lengths, pause in zip(stretches, groups, [*pauses, 0.0]):
        known = [sounds_of(text[i]) for i in stretch]
        guessed = [reading_weight(text[i]) if s is None else 0.0 for i, s in zip(stretch, known)]
        rest = len(lengths) - sum(s or 0.0 for s in known)
        if sum(guessed) > 0 and rest > 0:
            counts = [w * rest / sum(guessed) if s is None else s for s, w in zip(known, guessed)]
        elif not sum(guessed) and abs(rest) < 0.5:
            counts = known
        else:
            weights = [reading_weight(text[i]) for i in stretch]
            counts = [w * len(lengths) / (sum(weights) or 1.0) for w in weights]
        edges = [0.0]
        for length in lengths:
            edges.append(edges[-1] + length)

        def moment(sounds):
            whole = min(int(sounds), len(lengths) - 1)
            return edges[whole] + (edges[whole + 1] - edges[whole]) * min(1.0, sounds - whole)

        done = 0.0
        for index, count in zip(stretch, counts):
            said[index] = (clock + moment(done), clock + moment(done + count))
            done += count
        clock += edges[-1] + pause
    total = clock + (query.get("postPhonemeLength") or 0.0)
    scale = duration / total if total > 0 else 1.0
    times, last = [], said[stretches[0][0]][0] * scale
    for index in range(len(text)):
        if index in said:
            times.append((said[index][0] * scale, said[index][1] * scale))
            last = times[-1][1]
        else:
            times.append((last, last))
    return times


def line_cues(text, start, duration, times=None):
    """The subtitle cues of one spoken line, with their times: [{"s", "e", "text"}]. A cue starts when the voice
    reaches it (exact `times`), else at its share of the line by reading weight."""
    groups = cues(text)
    flat = ["".join(rows) for rows in groups]
    offsets = [sum(map(len, flat[:k])) for k in range(len(flat) + 1)]
    weight = [sum(map(reading_weight, part)) or 1.0 for part in flat]
    out = []
    for k, rows in enumerate(groups):
        if times and len(times) == len(text):
            first = times[offsets[k]][0]
            s = start + (max(0.0, first - CUE_LEAD) if k else 0.0)
        else:
            s = start + duration * sum(weight[:k]) / sum(weight)
        out.append({"s": round(s, 3), "text": "\n".join(rows)})
    for k, cue in enumerate(out):
        cue["e"] = out[k + 1]["s"] if k + 1 < len(out) else round(start + duration, 3)
    return out


def synthesize(script_path, out_dir, silent=False):
    problems, _, data = check(script_path)
    if problems:
        raise SystemExit(f"{script_path} has problems: run python -m threed.check {script_path}")
    channel = channel_files.get(data["channel"])
    p = pace(data, channel)
    voice = channel["voice"]
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    lines = narration(data)
    timing = {"engine": "estimate (silent)" if silent else "voicevox", "speaker": voice["speaker"], "style": voice["style"],
              "speed": p["speed"], "lead": LEAD, "lines": []}
    position = 0.0
    with wave.open(str(out_dir / "voice.wav"), "wb") as output:
        output.setparams((1, 2, RATE, 0, "NONE", "not compressed"))

        def silence(seconds):
            nonlocal position
            frames = round(RATE * seconds)
            if frames > 0:
                output.writeframesraw(b"\x00\x00" * frames)
                position += frames / RATE

        speaker = None if silent else speaker_id(voice["speaker"], voice["style"])
        silence(LEAD)
        for k, (beat, number, text, say) in enumerate(lines):
            start, times = position, None
            if silent:
                silence(estimate_seconds(say, p["speed"]))
                duration = position - start
            else:
                query = json.loads(request("/audio_query", params={"text": say, "speaker": speaker}, data=b""))
                query.update(speedScale=p["speed"], prePhonemeLength=0.07, postPhonemeLength=0.12, pauseLengthScale=0.72,
                             outputSamplingRate=RATE, outputStereo=False)
                sound = request("/synthesis", params={"speaker": speaker}, data=json.dumps(query).encode())
                with wave.open(BytesIO(sound)) as segment:
                    if (segment.getnchannels(), segment.getsampwidth(), segment.getframerate()) != (1, 2, RATE):
                        raise SystemExit("unexpected VOICEVOX audio format")
                    duration = segment.getnframes() / RATE
                    output.writeframesraw(segment.readframes(segment.getnframes()))
                    position += duration
                if say == text:   # the per-character timing only fits when the voice read the text itself
                    try:
                        times = spoken_times(text, query, duration)
                    except (AttributeError, KeyError, TypeError, ValueError, IndexError):
                        times = None
            timing["lines"].append({"beat": beat, "line": number, "text": text, "s": round(start, 3), "e": round(position, 3),
                                    "cues": line_cues(text, start, duration, times)})
            silence(p["line_pause"])
            last_of_beat = k + 1 == len(lines) or lines[k + 1][0] != beat
            if last_of_beat and k + 1 < len(lines):
                silence(p["beat_pause"])
    timing["duration"] = round(position, 3)
    (out_dir / "timing.json").write_text(json.dumps(timing, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    minutes, seconds = divmod(round(position), 60)
    print(f"voice ({timing['engine']}, {voice['speaker']}/{voice['style']}, speed {p['speed']}): {len(lines)} lines, "
          f"{position:.1f} s ({minutes} min {seconds:02d} s) -> {out_dir / 'voice.wav'}")
    return timing


def main():
    args = [a for a in sys.argv[1:] if a != "--silent"]
    if len(args) != 2:
        sys.exit("usage: python -m threed.voice scripts/<name>.json <work dir> [--silent]")
    synthesize(args[0], args[1], silent="--silent" in sys.argv[1:])


if __name__ == "__main__":
    main()
