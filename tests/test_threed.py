"""Unit tests of the Python side (no VOICEVOX, no network, no Node): python -m unittest discover -s tests"""
import copy
import json
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from threed import captions, channels, kit, plan, script, voice  # noqa: E402
from threed.text import cues, fit_size  # noqa: E402

SAMPLES = {name: json.loads((ROOT / "scripts" / f"{name}.json").read_text(encoding="utf-8")) for name in ("mau-k13", "mau-k14")}


def problems_of(data, name="k13-2026-11-20-test"):
    checker = script.Checker(name, data).run()
    return checker.problems, checker.warnings


def real(sample="mau-k13", **changes):
    """A sample turned into a real script (an issue, the name of a real script), with changes."""
    data = copy.deepcopy(SAMPLES[sample])
    data["issue"] = 7
    data.update(changes)
    return data


class CheckTests(unittest.TestCase):
    def test_samples_have_no_problems(self):
        for name in SAMPLES:
            problems, warnings, _ = script.check(ROOT / "scripts" / f"{name}.json")
            self.assertEqual(problems, [], name)

    def test_a_real_script_needs_an_issue_and_a_good_name(self):
        data = copy.deepcopy(SAMPLES["mau-k13"])
        problems, _ = problems_of(data)
        self.assertTrue(any('"issue"' in p for p in problems))
        problems, _ = problems_of(real(), name="k14-2026-11-20-test")
        self.assertTrue(any("starts with k14" in p for p in problems))
        problems, _ = problems_of(real(), name="tsunami")
        self.assertTrue(any("file name" in p for p in problems))

    def test_kit_names_are_checked(self):
        data = real()
        data["beats"][1]["scene"] = "moon-base"
        data["beats"][2]["shot"] = "drone"
        data["beats"][3]["events"] = [{"do": "level", "what": "water", "to": 99}, {"do": "fly", "what": "people"},
                                      {"do": "move", "what": "bear"}, {"do": "vanish", "what": "tower", "line": 9}]
        problems, _ = problems_of(data)
        text = "\n".join(problems)
        for expected in ('"scene" must be one of', '"shot" must be a shot of beach-town', 'for water goes from -4 to 12',
                         '"do" must be one of', '"move" "what" must be a mover', '"vanish" "what" must be a thing',
                         '"line" is the number of a line'):
            self.assertIn(expected, text)

    def test_language_rule(self):
        data = real()
        data["beats"][1]["lines"][0] = "Sóng thần đang tới."
        data["beats"][1]["caption"] = "Tsunami!"
        problems, _ = problems_of(data)
        self.assertTrue(any("not in Japanese" in p and "line 1" in p for p in problems))
        self.assertTrue(any("Vietnamese letters" in p for p in problems))
        self.assertTrue(any('"caption"' in p and "not in Japanese" in p for p in problems))

    def test_highlights_and_hook(self):
        data = real()
        data["title"] = "津波まで、{あと3分"
        data["beats"][2]["hook"] = True
        data["beats"][0]["caption"] = "もう一つ"
        problems, _ = problems_of(data)
        self.assertTrue(any("not balanced" in p for p in problems))
        self.assertTrue(any("only beat 1 can be a hook beat" in p for p in problems))
        self.assertTrue(any("a hook beat shows the title large" in p for p in problems))

    def test_k13_needs_official_sources(self):
        problems, _ = problems_of(real(sources=[]))
        self.assertTrue(any('"sources" is required' in p for p in problems))
        problems, _ = problems_of(real(sources=["ブログ記事"]))
        self.assertTrue(any("official body" in p for p in problems))
        problems, _ = problems_of(real("mau-k14", sources=[]), name="k14-2026-11-20-test")
        self.assertFalse(any("sources" in p for p in problems))

    def test_unknown_keys_and_look(self):
        data = real(photos=[], look={"caption": {"size": 80, "colour": "red"}, "glow": 1})
        problems, _ = problems_of(data)
        self.assertTrue(any("unknown keys ['photos']" in p for p in problems))
        self.assertTrue(any('"caption.colour"' in p for p in problems))
        self.assertTrue(any('"glow"' in p for p in problems))

    def test_length_estimate_warns(self):
        data = real()
        data["beats"] = data["beats"][:2]
        _, warnings = problems_of(data)
        self.assertTrue(any("under 60 s" in w for w in warnings))

    def test_long_caption_warns(self):
        data = real()
        data["beats"][1]["caption"] = "とても長い見出しなので一行に入りきらないかもしれない"
        _, warnings = problems_of(data)
        self.assertTrue(any("long for one line" in w for w in warnings))


class PlanTests(unittest.TestCase):
    def plan_of(self, data, name):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / f"{name}.json"
            path.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
            timing = voice.synthesize(path, Path(folder) / "work", silent=True)
            return plan.build(path, timing)

    def test_k13_sample_plan(self):
        result, subtitles = self.plan_of(SAMPLES["mau-k13"], "mau-k13")
        beats = result["beats"]
        self.assertEqual(beats[0]["s"], 0.0)
        self.assertEqual(beats[0]["timer"]["from"], 180.0)
        self.assertEqual(beats[5]["timer"]["to"], 0.0)          # "to": 0 at the end of beat 6
        for a, b in zip(beats, beats[1:]):
            self.assertAlmostEqual(a["e"], b["s"])
            if b["n"] < 7:   # beat 7 starts a new count ("at": 0)
                self.assertAlmostEqual(a["timer"]["to"], b["timer"]["from"])
        self.assertEqual(beats[6]["timer"]["label"], "津波到達から")
        self.assertEqual(beats[6]["timer"]["mode"], "up")
        self.assertEqual(result["credit"], "VOICEVOX:青山龍星")
        self.assertIn("go:you", result["dials"]["beach-town"])
        self.assertTrue(result["end"]["s"] >= beats[-1]["e"] - 1e-6)
        self.assertTrue(subtitles and all(cue["e"] > cue["s"] for cue in subtitles))

    def test_k14_slow_motion(self):
        result, _ = self.plan_of(SAMPLES["mau-k14"], "mau-k14")
        beat = result["beats"][2]
        self.assertEqual(beat["timer"]["note"], "×1/20 スロー")
        self.assertAlmostEqual(beat["timer"]["to"] - beat["timer"]["from"], (beat["e"] - beat["s"]) / 20, places=3)
        self.assertIsNone(result["beats"][6]["timer"])           # "hide": true
        self.assertEqual(result["beats"][1]["timer"]["to"], 0.0)

    def test_short_real_video_is_refused(self):
        data = real()
        data["beats"] = data["beats"][:2]
        data["end"] = None
        with self.assertRaises(plan.LengthError):
            self.plan_of(data, "k13-2026-11-20-short")
        data["trial"] = True                                      # a trial may be short
        result, _ = self.plan_of(data, "k13-2026-11-20-short")
        self.assertLess(result["duration"], 60)

    def test_srt(self):
        text = plan.srt([{"s": 0.3, "e": 2.25, "text": "津波は、\n走るより速い"}])
        self.assertEqual(text, "1\n00:00:00,300 --> 00:00:02,250\n津波は、\n走るより速い\n\n")


class TextAndVoiceTests(unittest.TestCase):
    def test_cues_keep_every_character(self):
        line = "陸に近づいて遅くなっても、水深10メートルで時速約36キロ。短距離走の選手と同じくらいの速さです。"
        groups = cues(line)
        self.assertEqual("".join("".join(rows) for rows in groups), line)
        self.assertTrue(all(len(rows) <= 2 for rows in groups))

    def test_fit_size_matches_the_renderer(self):
        self.assertEqual(fit_size("短い", 96, 980), 96)
        self.assertEqual(fit_size("{とても}長い見出しなので一行に入らない", 96, 980), 980 // 18)

    def test_spoken_times_on_a_made_up_answer(self):
        query = {"accent_phrases": [{"moras": [{"consonant_length": 0.05, "vowel_length": 0.1}] * 3, "pause_mora": {"vowel_length": 0.3}},
                                    {"moras": [{"consonant_length": 0.05, "vowel_length": 0.1}] * 2, "pause_mora": None}],
                 "prePhonemeLength": 0.1, "postPhonemeLength": 0.1, "pauseLengthScale": 1.0}
        times = voice.spoken_times("さくら、うみ", query, 1.5)
        self.assertEqual(len(times), 6)
        self.assertLess(times[0][0], times[4][0])
        cue = voice.line_cues("さくら、うみ", 2.0, 1.5, times)
        self.assertEqual(cue[0]["s"], 2.0)
        self.assertEqual(cue[-1]["e"], 3.5)


class CaptionAndKitTests(unittest.TestCase):
    def test_sample_captions(self):
        for name in SAMPLES:
            self.assertEqual(captions.check(ROOT / "captions" / f"{name}.txt"), [], name)

    def test_caption_problems(self):
        channel = json.loads((ROOT / "channels" / "k13.json").read_text(encoding="utf-8"))
        text = "津波まで、あと3分\n一つ目の文です。\n二つ目の文です。\n\n#防災 #津波 #避難 #地震 #shorts\n\n音声：VOICEVOX:青山龍星\n"
        found = captions.problems(text, channel)
        self.assertTrue(any("#サバイバル" in p for p in found))
        self.assertTrue(any("参考 or 出典" in p for p in found))
        text = text.replace("#防災 #津波", "#防災 #サバイバル").replace("音声：VOICEVOX:青山龍星", "参考：気象庁\nVOICEVOX:青山龍星")
        self.assertEqual(captions.problems(text, channel), [])

    def test_one_voice_for_every_channel(self):
        for path in sorted((ROOT / "channels").glob("*.json")):
            data = json.loads(path.read_text(encoding="utf-8"))
            self.assertEqual(data["voice"], {"speaker": "青山龍星", "style": "ノーマル"}, path.name)
            self.assertEqual(channels.problems(path.stem, data), [], path.name)
            other = dict(data, voice={"speaker": "もち子さん", "style": "ノーマル"})
            self.assertTrue(any('"voice" must be' in p for p in channels.problems(path.stem, other)), path.name)

    def test_kit_tour_covers_every_shot(self):
        tour = kit.tour()
        catalogue = script.catalogue()
        shown = {(beat["scene"], beat["caption"].split("\n")[1]) for beat in tour["beats"]}
        self.assertEqual(shown, {(scene, shot) for scene, info in catalogue.items() for shot in info["shots"]})


if __name__ == "__main__":
    unittest.main()
