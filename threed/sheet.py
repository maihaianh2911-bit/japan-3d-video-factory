"""A stills sheet: many small pictures of a video side by side, to check it at a glance.

python -m threed.sheet <video.mp4> <sheet.jpg> [--every=3]     a picture every 3 seconds, its time on it
python -m threed.sheet <stills folder> <sheet.jpg>             the JPEG stills of tools/render.mjs stills, in order
"""
import math
import subprocess
import sys
from pathlib import Path

COLUMNS = 6


def from_video(video, out, every):
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(video)],
                           capture_output=True, text=True, check=True)
    count = max(1, math.ceil(float(probe.stdout.strip()) / every))
    rows = math.ceil(count / COLUMNS)
    stamp = "drawtext=text='%{pts\\:hms}':x=6:y=6:fontsize=22:fontcolor=yellow:box=1:boxcolor=black@0.7:boxborderw=4"
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(video), "-vf",
                    f"fps=1/{every},scale=270:480,{stamp},tile={COLUMNS}x{rows}:padding=4:color=white",
                    "-frames:v", "1", "-q:v", "3", str(out)], check=True)
    return count


def from_stills(folder, out):
    stills = sorted(Path(folder).glob("*.jpg"))
    if not stills:
        sys.exit(f"no .jpg stills in {folder}")
    rows = math.ceil(len(stills) / COLUMNS)
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-pattern_type", "glob", "-i", str(Path(folder) / "*.jpg"), "-vf",
                    f"scale=360:640,tile={COLUMNS}x{rows}:padding=4:color=white", "-frames:v", "1", "-q:v", "3", str(out)],
                   check=True)
    return len(stills)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--every")]
    every = next((float(a.split("=", 1)[1]) for a in sys.argv[1:] if a.startswith("--every=")), 3.0)
    if len(args) != 2:
        sys.exit("usage: python -m threed.sheet <video.mp4 | stills folder> <sheet.jpg> [--every=3]")
    source, out = Path(args[0]), Path(args[1])
    count = from_stills(source, out) if source.is_dir() else from_video(source, out, every)
    print(f"sheet: {out} ({count} pictures)")


if __name__ == "__main__":
    main()
