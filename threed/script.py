"""A video script: scripts/<channel>-<YYYY-MM-DD>-<short>.json (samples: scripts/mau-<channel>.json).

What a script holds is described in AGENT_3D.md ("The script format"). This module reads a script and lists its
problems (the machine refuses a script with problems) and warnings (worth a look, the machine goes on), in plain
words. The scene names, shots, dials, things and movers come from src/kit/catalogue.json, the look keys from
src/look.json: both are shared with the renderer.
"""
import json
from pathlib import Path
import re

from . import CATALOGUE, LOOK
from . import channels as channel_files
from .text import estimate_seconds, fit_size, has_japanese, latin_words, plain, vietnamese_letters

NAME = re.compile(r"^(k\d+)-(\d{4})-(\d{2})-(\d{2})-[a-z0-9][a-z0-9-]*$")
SAMPLE = re.compile(r"^mau-(k\d+)$")
TOP_KEYS = {"channel", "issue", "stage", "trial", "title", "voice", "timer", "look", "beats", "end", "sources", "notes"}
BEAT_KEYS = {"scene", "shot", "hook", "lines", "caption", "sub", "cut", "timer", "events", "notes"}
END_KEYS = {"scene", "shot", "lines", "fact", "headline", "ask", "source", "hold"}
TIMER_KEYS = {"mode", "label", "start", "end", "format", "unit"}
BEAT_TIMER_KEYS = {"mode", "label", "at", "to", "slow", "format", "unit", "note", "hide"}
VOICE_KEYS = {"speed", "line_pause", "beat_pause"}
FORMATS = ("m:ss", "m:ss.cc", "m:ss.mmm", "s", "s.cc", "s.mmm")
STAGES = ("draft", "render")
CUTS = ("hard", "fade", "flash")
WHEN = {"at", "line", "for"}
EVENTS = {  # what each event may say besides "do" and when it happens
    "camera": {"to"},
    "shake": {"strength"},
    "vanish": {"what"},
    "appear": {"what"},
    "move": {"what", "to"},
    "level": {"what", "to"},
}
# official bodies whose guidance k13's advice must follow (a source must name one of them; extend when needed)
OFFICIAL = ("気象庁", "内閣府", "消防庁", "環境省", "国土交通省", "林野庁", "政府広報", "首相官邸", "総務省", "文部科学省",
            "火山防災対策協議会", "東京都", "静岡県", "山梨県", "神奈川県")
# the narration estimate is checked again for real after the voice step (threed/plan.py refuses outside the rule)
MIN_SECONDS, LOW_SECONDS, HIGH_SECONDS = 60, 80, 160
LEAD, END_HOLD, TAIL = 0.3, 2.5, 1.0


def catalogue():
    return json.loads(CATALOGUE.read_text(encoding="utf-8"))


def default_look():
    return json.loads(LOOK.read_text(encoding="utf-8"))


def is_number(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool)


def line_text(line):
    """The text of a narration line: a string, or {"text": …, "say": …} (say: how the voice reads it, in kana)."""
    return line.get("text", "") if isinstance(line, dict) else line


def line_say(line):
    return line.get("say") or line.get("text", "") if isinstance(line, dict) else line


def narration(data):
    """Every narration line in order: (beat number, or "end" for the end card; line number; text; what is said)."""
    out = []
    for number, beat in enumerate(data.get("beats") or [], 1):
        for index, line in enumerate((beat or {}).get("lines") or [], 1):
            out.append((number, index, line_text(line), line_say(line)))
    for index, line in enumerate(((data.get("end") or {}).get("lines")) or [], 1):
        out.append(("end", index, line_text(line), line_say(line)))
    return out


def pace(data, channel):
    """The voice pace: the channel's, changed by the script's "voice"."""
    base = dict((channel or {}).get("pace") or {"speed": 1.0, "line_pause": 0.2, "beat_pause": 0.4})
    base.update({k: v for k, v in (data.get("voice") or {}).items() if k in VOICE_KEYS and is_number(v)})
    return base


def estimate(data, channel):
    """About how long the video will be, in seconds, before the voice is made (the voice step gives the truth)."""
    p = pace(data, channel)
    total = LEAD
    beats = data.get("beats") or []
    for beat in beats:
        lines = (beat or {}).get("lines") or []
        total += sum(estimate_seconds(line_say(line), p["speed"]) + p["line_pause"] for line in lines) + p["beat_pause"]
    end = data.get("end")
    if isinstance(end, dict):
        total += sum(estimate_seconds(line_say(line), p["speed"]) + p["line_pause"] for line in end.get("lines") or [])
        total += end.get("hold", END_HOLD) if is_number(end.get("hold", END_HOLD)) else END_HOLD
    else:
        total += TAIL
    return total


def is_trial(name, data):
    return bool(data.get("trial")) or SAMPLE.match(name) is not None


def merged_look(data, channel):
    look = default_look()
    for over in ((channel or {}).get("look") or {}, data.get("look") or {}):
        for key, value in over.items():
            if isinstance(look.get(key), dict) and isinstance(value, dict):
                look[key] = {**look[key], **value}
            else:
                look[key] = value
    return look


def look_problems(over, where):
    base = default_look()
    found = []
    if not isinstance(over, dict):
        return [f"{where}: \"look\" must be an object"]
    for key, value in over.items():
        if key not in base:
            found.append(f'{where}: unknown look key "{key}" (known: {", ".join(base)})')
        elif isinstance(base[key], dict):
            if not isinstance(value, dict):
                found.append(f'{where}: look "{key}" must be an object like {json.dumps(base[key], ensure_ascii=False)}')
            else:
                for sub in value:
                    if sub not in base[key]:
                        found.append(f'{where}: unknown look key "{key}.{sub}" (known: {", ".join(base[key])})')
    return found


class Checker:
    def __init__(self, name, data):
        self.name, self.data = name, data
        self.problems, self.warnings = [], []
        self.kit = catalogue()

    def bad(self, message):
        self.problems.append(message)

    def warn(self, message):
        self.warnings.append(message)

    # ---- pieces
    def on_screen(self, where, text, *, required=False):
        """Text shown on screen: Japanese, highlight marks {…} balanced."""
        if text is None or text == "":
            if required:
                self.bad(f"{where} is missing (on-screen text in Japanese)")
            return
        if not isinstance(text, str):
            self.bad(f"{where} must be text")
            return
        depth = 0
        for char in text:
            depth += {"{": 1, "}": -1}.get(char, 0)
            if depth not in (0, 1):
                break
        if depth != 0:
            self.bad(f"{where} {text!r}: the highlight marks {{…}} are not balanced")
        if not has_japanese(plain(text)):
            self.bad(f"{where} {text!r} is not in Japanese (iron rule 1: all on-screen text in Japanese)")
        if vietnamese_letters(text):
            self.bad(f"{where} {text!r} has Vietnamese letters {vietnamese_letters(text)} (iron rule 1)")

    def lines(self, where, lines, *, required=True):
        if lines is None and not required:
            return
        if not isinstance(lines, list) or (required and not lines):
            self.bad(f'{where} "lines" must be a list of the narration sentences (Japanese), at least one')
            return
        for index, line in enumerate(lines, 1):
            at = f"{where} line {index}"
            if isinstance(line, dict):
                unknown = set(line) - {"text", "say"}
                if unknown or not isinstance(line.get("text"), str):
                    self.bad(f'{at}: a line is a string, or {{"text": "…", "say": "reading in kana"}} (got {json.dumps(line, ensure_ascii=False)})')
                    continue
                if "say" in line and not (isinstance(line["say"], str) and line["say"].strip()):
                    self.bad(f'{at}: "say" must be the reading of the line in kana')
            elif not isinstance(line, str):
                self.bad(f"{at} must be text")
                continue
            text = line_text(line)
            if not text.strip():
                self.bad(f"{at} is empty")
                continue
            if "{" in text or "}" in text:
                self.bad(f"{at}: highlight marks {{…}} are for on-screen text only, not for the narration")
            if not has_japanese(text):
                self.bad(f"{at} {text!r} is not in Japanese (iron rule 1: the voice speaks Japanese only)")
            if vietnamese_letters(text):
                self.bad(f"{at} {text!r} has Vietnamese letters {vietnamese_letters(text)} (iron rule 1)")
            spoken = line_say(line)
            if latin_words(spoken):
                self.warn(f'{at}: Latin letters {latin_words(spoken)} are read oddly by the voice: write them in katakana '
                          f'or add "say" with the reading in kana')

    def when(self, where, event, beat):
        if "at" in event and "line" in event:
            self.bad(f'{where}: give "at" (share of the beat) or "line" (line of the beat), not both')
        if "at" in event and not (is_number(event["at"]) and 0 <= event["at"] <= 1):
            self.bad(f'{where}: "at" is the moment in the beat as a share from 0 (its start) to 1 (its end), got {event["at"]!r}')
        if "line" in event:
            count = len(beat.get("lines") or [])
            if not (isinstance(event["line"], int) and not isinstance(event["line"], bool) and 1 <= event["line"] <= max(1, count)):
                self.bad(f'{where}: "line" is the number of a line of this beat (1 to {count}), got {event["line"]!r}')
        if "for" in event and not (is_number(event["for"]) and 0 < event["for"] <= 60):
            self.bad(f'{where}: "for" is how many seconds it lasts (more than 0, at most 60), got {event["for"]!r}')

    def event(self, where, event, beat, scene):
        if not isinstance(event, dict):
            self.bad(f"{where} must be an object like {{\"do\": \"shake\", \"strength\": 0.6}}")
            return
        kind = event.get("do")
        if kind not in EVENTS:
            self.bad(f'{where}: "do" must be one of {", ".join(EVENTS)} (got {kind!r})')
            return
        unknown = set(event) - {"do"} - EVENTS[kind] - WHEN
        if unknown:
            self.bad(f'{where}: "{kind}" does not take {sorted(unknown)} (it takes: {", ".join(sorted(EVENTS[kind] | WHEN))})')
        self.when(where, event, beat)
        info = self.kit.get(scene) or {}
        if kind == "camera":
            if event.get("to") not in (info.get("shots") or {}):
                self.bad(f'{where}: camera "to" must be a shot of {scene}: {", ".join(info.get("shots") or {})} (got {event.get("to")!r})')
        elif kind == "shake":
            strength = event.get("strength", 0.6)
            if not (is_number(strength) and 0 < strength <= 2):
                self.bad(f'{where}: shake "strength" is from 0.1 (light) to 1 (very strong), at most 2 (got {strength!r})')
        elif kind in ("vanish", "appear"):
            if event.get("what") not in (info.get("things") or {}):
                self.bad(f'{where}: "{kind}" "what" must be a thing of {scene}: {", ".join(info.get("things") or {})} (got {event.get("what")!r})')
        elif kind == "move":
            if event.get("what") not in (info.get("movers") or {}):
                movers = ", ".join(f"{k} ({v})" for k, v in (info.get("movers") or {}).items()) or "none"
                self.bad(f'{where}: "move" "what" must be a mover of {scene}: {movers} (got {event.get("what")!r})')
            to = event.get("to", 1)
            if not (is_number(to) and 0 <= to <= 1):
                self.bad(f'{where}: "move" "to" is how far along its path, from 0 (start) to 1 (end), got {to!r}')
        elif kind == "level":
            dials = info.get("dials") or {}
            what = event.get("what")
            if what not in dials:
                self.bad(f'{where}: "level" "what" must be a dial of {scene}: {", ".join(dials) or "none"} (got {what!r})')
            elif not (is_number(event.get("to")) and dials[what]["min"] <= event["to"] <= dials[what]["max"]):
                self.bad(f'{where}: "level" "to" for {what} goes from {dials[what]["min"]} to {dials[what]["max"]} '
                         f'({dials[what]["about"]}), got {event.get("to")!r}')

    def timer(self, where, timer, keys):
        if timer is None:
            return
        if not isinstance(timer, dict):
            self.bad(f"{where} must be an object")
            return
        unknown = set(timer) - keys
        if unknown:
            self.bad(f"{where}: unknown keys {sorted(unknown)} (known: {', '.join(sorted(keys))})")
        if "mode" in timer and timer["mode"] not in ("up", "down"):
            self.bad(f'{where}: "mode" is "down" (counts down) or "up" (counts up), got {timer["mode"]!r}')
        if "format" in timer and timer["format"] not in FORMATS:
            self.bad(f'{where}: "format" must be one of {", ".join(FORMATS)} (got {timer["format"]!r})')
        for key in ("start", "end", "at", "to"):
            if key in timer and not (is_number(timer[key]) and timer[key] >= 0):
                self.bad(f'{where}: "{key}" is a number of seconds of the story, 0 or more (got {timer[key]!r})')
        if "slow" in timer and not (is_number(timer["slow"]) and timer["slow"] > 1):
            self.bad(f'{where}: "slow" is the slow-motion factor (17 shows ×1/17 スロー), more than 1 (got {timer["slow"]!r})')
        if "slow" in timer and "to" in timer:
            self.bad(f'{where}: give "slow" or "to", not both (with "slow" the timer runs at 1/slow of real time)')
        for key in ("label", "unit", "note"):
            if key in timer and not isinstance(timer[key], str):
                self.bad(f'{where}: "{key}" must be text')
            elif timer.get(key) and not has_japanese(timer[key]) and key == "label":
                self.bad(f'{where}: "label" {timer[key]!r} is not in Japanese (iron rule 1)')
        if "hide" in timer and not isinstance(timer["hide"], bool):
            self.bad(f'{where}: "hide" must be true or false')

    # ---- the whole script
    def run(self):
        data, name = self.data, self.name
        if not isinstance(data, dict):
            self.bad("the script must be a JSON object")
            return self
        unknown = set(data) - TOP_KEYS
        if unknown:
            self.bad(f"unknown keys {sorted(unknown)} (known: {', '.join(sorted(TOP_KEYS))})")
        named, sample = NAME.match(name), SAMPLE.match(name)
        channel_id = data.get("channel")
        channel = channel_files.get(channel_id)
        if channel is None:
            self.bad(f'"channel" must be one of {", ".join(channel_files.all_channels())} (got {channel_id!r})')
        if not named and not sample:
            self.bad(f"file name {name!r}: a script is named <channel>-<YYYY-MM-DD>-<short-name>.json in lowercase ASCII "
                     f"(e.g. k13-2026-11-20-tsunami.json); a sample is mau-<channel>.json")
        elif (named or sample)[1] != channel_id:
            self.bad(f'file name {name!r} starts with {(named or sample)[1]} but "channel" is {channel_id!r}')
        issue = data.get("issue")
        if sample and issue is not None:
            self.bad("a sample script (mau-…) has no issue")
        if not sample and not (isinstance(issue, int) and not isinstance(issue, bool) and issue > 0):
            self.bad('"issue" must be the number of its GitHub issue (a whole number), e.g. "issue": 12')
        if data.get("stage") not in STAGES:
            self.bad(f'"stage" must be "draft" (only checked) or "render" (voice and video), got {data.get("stage")!r}')
        if "trial" in data and not isinstance(data["trial"], bool):
            self.bad('"trial" must be true or false')
        self.on_screen('"title"', data.get("title"), required=True)
        if isinstance(data.get("voice"), dict):
            for key, value in data["voice"].items():
                if key not in VOICE_KEYS:
                    self.bad(f'"voice": unknown key {key!r} (known: {", ".join(sorted(VOICE_KEYS))}); the speaker is set per channel')
                elif not (is_number(value) and (0.5 <= value <= 2.0 if key == "speed" else 0 <= value <= 3)):
                    self.bad(f'"voice" "{key}" out of range: speed 0.5-2.0, pauses 0-3 seconds (got {value!r})')
        elif "voice" in data:
            self.bad('"voice" must be an object like {"speed": 1.1}')
        self.timer('"timer"', data.get("timer"), TIMER_KEYS)
        if "look" in data:
            for message in look_problems(data["look"], '"look"'):
                self.bad(message)
        beats = data.get("beats")
        if not isinstance(beats, list) or not beats:
            self.bad('"beats" must be a list of beats (the scenes of the video), at least one')
            beats = []
        timer_mode = ((data.get("timer") or {}).get("mode")) or ((channel or {}).get("timer") or {}).get("mode", "up")
        first_timer = beats[0].get("timer") if beats and isinstance(beats[0], dict) and isinstance(beats[0].get("timer"), dict) else {}
        if timer_mode == "down" and "start" not in (data.get("timer") or {}) and "at" not in first_timer and (first_timer.get("mode") in (None, "down")):
            self.bad('the timer counts down: give where it starts, "timer": {"start": 180} (story seconds), or "at" in the first beat\'s timer')
        look = merged_look(data, channel)
        for number, beat in enumerate(beats, 1):
            where = f"beat {number}"
            if not isinstance(beat, dict):
                self.bad(f"{where} must be an object")
                continue
            unknown = set(beat) - BEAT_KEYS
            if unknown:
                self.bad(f"{where}: unknown keys {sorted(unknown)} (known: {', '.join(sorted(BEAT_KEYS))})")
            scene = beat.get("scene")
            if scene not in self.kit:
                self.bad(f'{where}: "scene" must be one of {", ".join(self.kit)} (got {scene!r})')
            elif "shot" in beat and beat["shot"] not in self.kit[scene]["shots"]:
                self.bad(f'{where}: "shot" must be a shot of {scene}: {", ".join(self.kit[scene]["shots"])} (got {beat["shot"]!r})')
            if "hook" in beat and not isinstance(beat["hook"], bool):
                self.bad(f'{where}: "hook" must be true or false')
            if beat.get("hook") and number != 1:
                self.bad(f'{where}: only beat 1 can be a hook beat (the title shown large at the start)')
            self.lines(where, beat.get("lines"))
            if beat.get("hook"):
                if beat.get("caption"):
                    self.bad(f'{where}: a hook beat shows the title large; it has no "caption" (its "sub" goes under the title)')
            else:
                self.on_screen(f'{where} "caption"', beat.get("caption"), required=True)
            self.on_screen(f'{where} "sub"', beat.get("sub"))
            if "cut" in beat and beat["cut"] not in CUTS:
                self.bad(f'{where}: "cut" must be one of {", ".join(CUTS)} (got {beat["cut"]!r})')
            self.timer(f"{where} timer", beat.get("timer"), BEAT_TIMER_KEYS)
            events = beat.get("events", [])
            if not isinstance(events, list):
                self.bad(f'{where}: "events" must be a list')
                events = []
            if scene in self.kit:
                for index, event in enumerate(events, 1):
                    self.event(f"{where} event {index}", event, beat, scene)
            for key, size_key, room in (("caption", "caption", look["caption"]["width"]), ("sub", "sub", look["caption"]["width"])):
                text = beat.get(key)
                if isinstance(text, str) and text:
                    size = look[size_key]["size"]
                    drawn = fit_size(text, size, room)
                    if drawn < size * 0.7:
                        self.warn(f'{where} "{key}" {plain(text)!r} is long for one line: it will be drawn at {drawn} px instead '
                                  f'of {size} px (break it with \\n or shorten it to stay readable on a phone)')
        end = data.get("end")
        if end is not None:
            if not isinstance(end, dict):
                self.bad('"end" must be an object (the end card)')
            else:
                unknown = set(end) - END_KEYS
                if unknown:
                    self.bad(f'"end": unknown keys {sorted(unknown)} (known: {", ".join(sorted(END_KEYS))})')
                scene = end.get("scene")
                if scene is not None and scene not in self.kit:
                    self.bad(f'"end" "scene" must be one of {", ".join(self.kit)} (got {scene!r})')
                elif "shot" in end:
                    real = scene or (beats[-1].get("scene") if beats and isinstance(beats[-1], dict) else None)
                    if real in self.kit and end["shot"] not in self.kit[real]["shots"]:
                        self.bad(f'"end" "shot" must be a shot of {real}: {", ".join(self.kit[real]["shots"])}')
                self.lines('"end"', end.get("lines"), required=False)
                for key in ("fact", "headline", "ask", "source"):
                    self.on_screen(f'"end" "{key}"', end.get(key))
                if not any(end.get(k) for k in ("fact", "headline")):
                    self.bad('"end" needs a "fact" or a "headline" (what the end card shows)')
                if "hold" in end and not (is_number(end["hold"]) and 0.5 <= end["hold"] <= 10):
                    self.bad('"end" "hold": seconds the end card stays after the narration, 0.5 to 10')
        sources = data.get("sources")
        if sources is not None and not (isinstance(sources, list) and all(isinstance(s, str) and s.strip() for s in sources)):
            self.bad('"sources" must be a list of texts (name of the official page and its link)')
        elif (channel or {}).get("sources_required"):
            if not sources:
                self.bad(f'{channel_id}: "sources" is required: the official guidance the advice follows, e.g. '
                         '["気象庁「津波について」 https://www.jma.go.jp/…"]')
            elif not any(body in source for source in sources for body in OFFICIAL):
                self.bad(f'{channel_id}: no source names an official body ({", ".join(OFFICIAL)}): the advice must follow '
                         'official Japanese guidance')
        # length: an estimate here; threed/plan.py checks the real voice length
        seconds = estimate(data, channel)
        if not is_trial(name, data):
            if seconds < MIN_SECONDS:
                self.warn(f"the narration is estimated at about {seconds:.0f} s: under 60 s (iron rule 2) — write it longer "
                          f"(true facts, nothing invented) before the voice step")
            elif not LOW_SECONDS <= seconds <= HIGH_SECONDS:
                self.warn(f"the video is estimated at about {seconds:.0f} s: outside 80-160 s (iron rule 3)")
        return self


def load(path):
    """(data, problems): the JSON of a script file, or the problem that stops reading it."""
    path = Path(path)
    try:
        return json.loads(path.read_text(encoding="utf-8")), []
    except UnicodeDecodeError:
        return None, [f"{path}: not UTF-8"]
    except ValueError as error:
        return None, [f"{path}: not valid JSON ({error})"]
    except OSError as error:
        return None, [f"{path}: cannot be read ({error})"]


def check(path):
    """(problems, warnings, data) of a script file."""
    data, problems = load(path)
    if problems:
        return problems, [], None
    checker = Checker(Path(path).stem, data).run()
    return checker.problems, checker.warnings, data
