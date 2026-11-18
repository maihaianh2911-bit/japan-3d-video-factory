"""A tour of the whole scene kit: every shot of every scene, to look at the kit and at a change to it.

python -m threed.kit <work dir>      writes <work dir>/plan.json (1.6 s per shot, the scene and shot written on it)
                                     then: node tools/render.mjs stills <work dir>/plan.json <work dir>/stills
                                           python -m threed.sheet <work dir>/stills <work dir>/kit.jpg

Each scene is shown with its things in view and a few dials turned (the tsunami wave in, the bear out, the ash
falling, the Earth cut open), so that the parts that are hidden in a calm scene are drawn too.
"""
import json
from pathlib import Path
import sys

from .script import catalogue, default_look

SHOT = 1.6
SHOWCASE = {   # dial changes over each scene's tour (start, end as shares of the scene's time)
    "beach-town": [("wave", 0.6, 0.0, 0.5), ("go:you", 0.6, 0.2, 0.9), ("go:people", 0.7, 0.1, 0.9)],
    "city-street": [("lean", 0.6, 0.6, 0.9), ("dust", 0.5, 0.6, 0.9), ("go:people", 0.4, 0.2, 0.9)],
    "mountain-trail": [("show:bear", 1, 0.0, 0.1), ("show:cub", 1, 0.0, 0.1), ("go:bear", 0.8, 0.1, 0.8), ("go:cub", 0.7, 0.1, 0.8)],
    "ash-city": [("plume", 0.9, 0.0, 0.4), ("ash", 0.7, 0.2, 0.7), ("dark", 0.45, 0.2, 0.7), ("go:train", 0.6, 0.0, 1.0)],
    "sky": [("wind", 0.5, 0.0, 0.5), ("go:plane", 0.3, 0.0, 1.0)],
    "earth": [("cut", 1.0, 0.45, 0.6), ("spin", 1.0, 0.0, 0.1)],
}


def tour():
    kit = catalogue()
    beats, dials, camera = [], {}, {}
    t = 0.0
    for scene, info in kit.items():
        shots = list(info["shots"])
        start, length = t, SHOT * len(shots)
        for shot in shots:
            beats.append({"n": len(beats) + 1, "s": round(t, 3), "e": round(t + SHOT, 3), "scene": scene, "hook": False,
                          "caption": f"{scene}\n{shot}", "sub": info["shots"][shot]["about"], "captionAt": round(t, 3),
                          "subAt": round(t, 3), "cut": "hard", "timer": None})
            camera.setdefault(scene, []).append({"s": round(t, 3), "e": round(t, 3), "to": shot})
            t += SHOT
        for key, to, a, b in SHOWCASE.get(scene, []):
            dials.setdefault(scene, {}).setdefault(key, []).append(
                {"s": round(start + a * length, 3), "e": round(start + max(b * length, a * length + 0.01), 3), "to": to})
    look = default_look()
    look["caption"] = {**look["caption"], "size": 64, "center": 1300}
    return {"version": 1, "name": "kit", "channel": "kit", "duration": round(t, 3), "title": "キット一覧（3D）",
            "credit": "VOICEVOX:青山龍星", "look": look, "beats": beats, "end": None, "dials": dials, "camera": camera,
            "shakes": [], "subtitles": []}


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: python -m threed.kit <work dir>")
    out = Path(sys.argv[1])
    out.mkdir(parents=True, exist_ok=True)
    plan = tour()
    (out / "plan.json").write_text(json.dumps(plan, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    times = ",".join(f"{(beat['s'] + beat['e']) / 2 + 0.3:.2f}" for beat in plan["beats"])
    (out / "times.txt").write_text(times + "\n", encoding="utf-8")
    print(f"kit tour: {len(plan['beats'])} shots, {plan['duration']:.1f} s -> {out / 'plan.json'} (still times in times.txt)")


if __name__ == "__main__":
    main()
