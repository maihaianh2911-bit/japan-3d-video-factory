"""The final video: the rendered pictures (tools/render.mjs, no sound) with the narration under them.

python -m threed.encode <pictures.mp4> <voice.wav> <video.mp4> [--loudness -16]

H.264 (yuv420p, 1080x1920, 30 fps) and AAC 48 kHz, the voice normalised to a loudness of -16 LUFS and padded with
silence to the length of the pictures. GitHub refuses files over 100 MB on the renders branch: a video over 88 MB
is encoded again at the bitrate that lands it near 85 MB.
"""
import json
import subprocess
import sys
from pathlib import Path

LIMIT_MB, TARGET_MB = 88, 85


def seconds_of(path):
    probe = subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(path)],
                           capture_output=True, text=True, check=True)
    return float(json.loads(probe.stdout)["format"]["duration"])


def encode(pictures, voice, out, loudness=-16.0, rate=("-crf", "21")):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(pictures), "-i", str(voice), "-map", "0:v:0", "-map", "1:a:0",
                    "-c:v", "libx264", "-preset", "medium", *rate, "-pix_fmt", "yuv420p", "-r", "30",
                    "-af", f"loudnorm=I={loudness:.1f}:TP=-1.5:LRA=11,apad", "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
                    "-shortest", "-movflags", "+faststart", str(out)], check=True)


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--loudness")]
    loudness = next((float(a.split("=", 1)[1]) for a in sys.argv[1:] if a.startswith("--loudness=")), -16.0)
    if len(args) != 3:
        sys.exit("usage: python -m threed.encode <pictures.mp4> <voice.wav> <video.mp4> [--loudness=-16]")
    pictures, voice, out = map(Path, args)
    encode(pictures, voice, out, loudness)
    mb = out.stat().st_size / 1e6
    if mb > LIMIT_MB:
        length = seconds_of(out)
        kbps = int(TARGET_MB * 8000 / length) - 170
        print(f"video {mb:.1f} MB > {LIMIT_MB} MB: encoding again at {kbps} kbit/s")
        encode(pictures, voice, out, loudness, ("-b:v", f"{kbps}k", "-maxrate", f"{int(kbps * 1.3)}k", "-bufsize", f"{2 * kbps}k"))
        mb = out.stat().st_size / 1e6
        if mb > 98:
            sys.exit(f"video still {mb:.1f} MB: too large for GitHub (100 MB)")
    print(f"video: {out} ({mb:.1f} MB, {seconds_of(out):.1f} s)")


if __name__ == "__main__":
    main()
