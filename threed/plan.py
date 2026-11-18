"""The plan of a video for the renderer: plan.json (src/plan.ts reads it) and subtitles.srt.

python -m threed.plan scripts/<name>.json <work dir>     needs <work dir>/timing.json (python -m threed.voice)

Every beat starts when its first line is spoken; the end card when its first line is spoken (or just after the last
beat). Events become changes of the scene's dials ("level" -> "water", "move" -> "go:people", "vanish"/"appear" ->
"show:bear"), camera moves and cuts, and shakes, all in seconds of the video. The timer of each beat gets its digits
at the start and at the end of the beat.

Refuses (exit 3, nothing written) a video that breaks the iron rules: under 60 s, or outside 80-160 s, unless the
script is a trial ("trial": true) or a sample (mau-…).
"""
import json
from pathlib import Path
import sys

from . import channels as channel_files
from .script import END_HOLD, HIGH_SECONDS, LOW_SECONDS, MIN_SECONDS, TAIL, catalogue, check, is_trial, merged_look

BEAT_LEAD = 0.15   # a beat (its picture and caption) starts this much before its first word
DEFAULT_FOR = {"camera": 2.5, "shake": 2.5, "vanish": 0.5, "appear": 0.6}   # seconds; move and level: to the end of the beat
SUB_DELAY = 0.35   # the sub line comes this long after the caption


class LengthError(SystemExit):
    pass


def resolve_timers(data, channel, spans):
    """The digits of the timer at the start and end of every beat: [{"label", "mode", "from", "to", "format", "unit",
    "note"} or None]. Between known values ("start", a beat's "at" or "to", "end") the timer runs evenly over the video
    time; a beat with "slow" runs at 1/slow of real time; with nothing known ahead it runs in real time."""
    top = {**((channel or {}).get("timer") or {}), **(data.get("timer") or {})}
    state = {"mode": top.get("mode", "up"), "label": top.get("label", ""), "format": top.get("format", "s.mmm"), "unit": top.get("unit", "")}
    beats = data["beats"]
    value = float(top.get("start", 0.0))
    out = []

    def anchor(i, mode):
        """(video time, story value) of the next known value after the start of beat i, or None."""
        for j in range(i, len(beats)):
            timer = beats[j].get("timer") or {}
            if j > i and ("at" in timer or "slow" in timer or timer.get("mode", mode) != mode):
                return (spans[j][0], float(timer["at"])) if "at" in timer and timer.get("mode", mode) == mode else None
            if "to" in timer:
                return spans[j][1], float(timer["to"])
        return (spans[-1][1], float(top["end"])) if "end" in top else None

    for i, beat in enumerate(beats):
        timer = beat.get("timer") or {}
        for key in ("mode", "label", "format", "unit"):
            if key in timer:
                state[key] = timer[key]
        if "at" in timer:
            value = float(timer["at"])
        s, e = spans[i]
        sign = 1 if state["mode"] == "up" else -1
        if "to" in timer:
            end = float(timer["to"])
        elif "slow" in timer:
            end = value + sign * (e - s) / float(timer["slow"])
        else:
            found = anchor(i, state["mode"])
            if found and found[0] > s:
                end = value + (found[1] - value) * (e - s) / (found[0] - s)
            else:
                end = value + sign * (e - s)
        end = max(0.0, end)
        note = timer.get("note", f"×1/{float(timer['slow']):g} スロー" if "slow" in timer else "")
        out.append(None if timer.get("hide") else {**state, "from": round(value, 4), "to": round(end, 4), "note": note})
        value = end
    return out


def build(script_path, timing):
    """(plan, subtitles) from a checked script and its timing.json."""
    problems, _, data = check(script_path)
    if problems:
        raise SystemExit(f"{script_path} has problems: run python -m threed.check {script_path}")
    name = Path(script_path).stem
    channel = channel_files.get(data["channel"])
    kit = catalogue()
    lines = timing["lines"]
    beats = data["beats"]
    starts = {}   # (beat, line) -> (start, end) in the voice
    for line in lines:
        starts[(line["beat"], line["line"])] = (line["s"], line["e"])
    expected = [(b, i + 1) for b, beat in enumerate(beats, 1) for i in range(len(beat["lines"]))]
    expected += [("end", i + 1) for i in range(len((data.get("end") or {}).get("lines") or []))]
    if [(line["beat"], line["line"]) for line in lines] != expected:
        raise SystemExit("timing.json does not match the script (lines added or removed since the voice step): make the voice again")
    voice_end = timing["duration"]
    end = data.get("end")
    first = [starts[(b, 1)][0] for b in range(1, len(beats) + 1)]
    last_spoken = lines[-1]["e"] if lines else voice_end
    if end is not None:
        end_start = starts[("end", 1)][0] - BEAT_LEAD if end.get("lines") else last_spoken + 0.6
        duration = max(voice_end, end_start) + float(end.get("hold", END_HOLD))
    else:
        end_start = None
        duration = voice_end + TAIL
    duration = round(duration, 3)

    # the iron rules on the real length (trial and sample videos excepted)
    if not is_trial(name, data):
        if duration < MIN_SECONDS:
            raise LengthError(3)
        if not LOW_SECONDS <= duration <= HIGH_SECONDS:
            raise LengthError(3)

    spans = []
    for b in range(len(beats)):
        s = 0.0 if b == 0 else max(0.0, first[b] - BEAT_LEAD)
        e = (max(0.0, first[b + 1] - BEAT_LEAD) if b + 1 < len(beats) else (end_start if end_start is not None else duration))
        spans.append((round(s, 3), round(e, 3)))
    timers = resolve_timers(data, channel, spans)

    dials, camera, shakes = {}, {}, []
    plan_beats = []
    for b, beat in enumerate(beats, 1):
        s, e = spans[b - 1]
        scene = beat["scene"]
        if "shot" in beat:
            camera.setdefault(scene, []).append({"s": s, "e": s, "to": beat["shot"]})
        line_starts = [starts[(b, i + 1)][0] for i in range(len(beat["lines"]))]
        for event in beat.get("events", []):
            kind = event["do"]
            at = line_starts[event["line"] - 1] if "line" in event else s + float(event.get("at", 0)) * (e - s)
            if "for" in event:
                stop = at + float(event["for"])
            elif kind in DEFAULT_FOR:
                stop = at + DEFAULT_FOR[kind]
            else:
                stop = max(at + 0.3, e)
            at, stop = round(at, 3), round(stop, 3)
            if kind == "camera":
                camera.setdefault(scene, []).append({"s": at, "e": stop, "to": event["to"]})
            elif kind == "shake":
                shakes.append({"s": at, "e": stop, "strength": float(event.get("strength", 0.6))})
            else:
                key = {"vanish": "show:", "appear": "show:", "move": "go:", "level": ""}[kind] + event["what"]
                to = {"vanish": 0.0, "appear": 1.0}.get(kind, float(event.get("to", 1.0)))
                dials.setdefault(scene, {}).setdefault(key, []).append({"s": at, "e": stop, "to": to})
        caption_at = s + (BEAT_LEAD if b > 1 else 0.0)
        plan_beats.append({
            "n": b, "s": s, "e": e, "scene": scene, "hook": bool(beat.get("hook")),
            "caption": beat.get("caption", ""), "sub": beat.get("sub", ""),
            "captionAt": round(caption_at, 3), "subAt": round(caption_at + SUB_DELAY, 3),
            "cut": beat.get("cut", "hard"), "timer": timers[b - 1],
        })
    plan_end = None
    if end is not None:
        scene = end.get("scene", beats[-1]["scene"])
        if "shot" in end:
            camera.setdefault(scene, []).append({"s": round(end_start, 3), "e": round(end_start, 3), "to": end["shot"]})
        plan_end = {"s": round(end_start, 3), "e": duration, "scene": scene, "fact": end.get("fact", ""),
                    "headline": end.get("headline", ""), "ask": end.get("ask", ""), "source": end.get("source", "")}
    for segs in (*camera.values(), *(seg for scene in dials.values() for seg in scene.values())):
        segs.sort(key=lambda seg: seg["s"])
    shakes.sort(key=lambda seg: seg["s"])
    subtitles = [cue for line in lines for cue in line["cues"]]
    for cue, nxt in zip(subtitles, subtitles[1:]):
        cue["e"] = round(max(cue["e"], min(nxt["s"], cue["e"] + 0.6)), 3)   # no flicker between lines
    voice = channel["voice"]
    plan = {
        "version": 1, "name": name, "channel": data["channel"], "duration": duration, "title": data["title"],
        "credit": f"VOICEVOX:{voice['speaker']}", "look": {k: v for k, v in merged_look(data, channel).items()},
        "beats": plan_beats, "end": plan_end, "dials": dials, "camera": camera, "shakes": shakes, "subtitles": subtitles,
    }
    # the scenes must exist in the kit (checked already; this guards against a catalogue edited since)
    for beat in plan_beats:
        if beat["scene"] not in kit:
            raise SystemExit(f"scene {beat['scene']} is not in src/kit/catalogue.json")
    return plan, subtitles


def srt(subtitles):
    def stamp(seconds):
        ms = round(seconds * 1000)
        return f"{ms // 3600000:02d}:{ms // 60000 % 60:02d}:{ms // 1000 % 60:02d},{ms % 1000:03d}"
    return "".join(f"{i}\n{stamp(cue['s'])} --> {stamp(cue['e'])}\n{cue['text'].replace('{', '').replace('}', '')}\n\n"
                   for i, cue in enumerate(subtitles, 1))


def main():
    if len(sys.argv) != 3:
        sys.exit("usage: python -m threed.plan scripts/<name>.json <work dir>")
    script_path, work = sys.argv[1], Path(sys.argv[2])
    timing = json.loads((work / "timing.json").read_text(encoding="utf-8"))
    try:
        plan, subtitles = build(script_path, timing)
    except LengthError:
        problems, _, data = check(script_path)
        end = (data or {}).get("end") or {}
        length = timing["duration"] + (float(end.get("hold", END_HOLD)) if data and data.get("end") is not None else TAIL)
        rule = ("under 60 seconds (iron rule 2)" if length < MIN_SECONDS else
                f"outside {LOW_SECONDS}-{HIGH_SECONDS} seconds (iron rule 3)")
        print(f"::error::the video would be {length:.1f} s, {rule}: nothing is rendered. "
              f"{'Write the script longer (true facts, nothing invented)' if length < LOW_SECONDS else 'Shorten the script'} "
              f"and push it again (a trial or sample video: \"trial\": true).")
        (work / "length.txt").write_text(f"{length:.1f}\n", encoding="utf-8")
        sys.exit(3)
    (work / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    (work / "subtitles.srt").write_text(srt(subtitles), encoding="utf-8")
    minutes, seconds = divmod(round(plan["duration"]), 60)
    print(f"plan: {len(plan['beats'])} beats, {plan['duration']:.1f} s ({minutes} min {seconds:02d} s) -> {work / 'plan.json'}")


if __name__ == "__main__":
    main()
