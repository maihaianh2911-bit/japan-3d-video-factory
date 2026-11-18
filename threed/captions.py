"""The posting caption of a video: captions/<script name>.txt, published as <name>/caption.txt beside video.mp4.

python -m threed.captions captions/<name>.txt     checks one caption (the channel comes from the name: k13-…, mau-k13)

Format (UTF-8, Japanese, at most 2000 characters), three blocks separated by one blank line:
    block 1   line 1: a hook title (at most 80 characters), then 2 to 4 short sentences on the video
    block 2   one line of 5 to 8 hashtags, with every hashtag of the channel (channels/<id>.json: #防災 #サバイバル
              for k13, #もしも #科学 for k14, and #shorts)
    block 3   the credit lines: the voice credit VOICEVOX:<speaker> (required by VOICEVOX's terms), and for k13 a line
              starting with 参考 or 出典 that names the official sources of the advice
"""
from pathlib import Path
import re
import sys

from . import channels as channel_files
from .script import NAME, OFFICIAL, SAMPLE
from .text import has_japanese

LIMIT, TITLE_LIMIT = 2000, 80
HASHTAG = re.compile(r"^#[^\s#]+$")


def problems(text, channel):
    found = []
    if len(text) > LIMIT:
        found.append(f"the caption has {len(text)} characters, at most {LIMIT}")
    blocks = [block.strip("\n") for block in re.split(r"\n[ \t　]*\n", text.strip("\n"))]
    if len(blocks) != 3:
        return found + [f"the caption is 3 blocks separated by one blank line (title and sentences / hashtags / "
                        f"credits), found {len(blocks)}"]
    head, tags, credits = blocks
    lines = head.split("\n")
    title, sentences = lines[0].strip(), [line for line in lines[1:] if line.strip()]
    if not title:
        found.append("line 1 (the title) is empty")
    elif len(title) > TITLE_LIMIT:
        found.append(f"line 1 (the title) has {len(title)} characters, at most {TITLE_LIMIT}")
    if not has_japanese(head):
        found.append("the title and sentences must be in Japanese")
    if not 2 <= len(sentences) <= 4:
        found.append(f"after the title come 2 to 4 short sentences (one per line), found {len(sentences)}")
    words = tags.split()
    if "\n" in tags.strip() or not all(HASHTAG.match(word) for word in words):
        found.append(f"the hashtags are one line of #words separated by spaces, got {tags!r}")
    else:
        if not 5 <= len(words) <= 8:
            found.append(f"5 to 8 hashtags, found {len(words)}")
        if len(set(words)) != len(words):
            found.append("a hashtag appears twice")
        missing = [tag for tag in channel.get("hashtags", []) if tag not in words]
        if missing:
            found.append(f"the hashtags of the channel are missing: {' '.join(missing)}")
    credit_lines = [line.strip() for line in credits.split("\n") if line.strip()]
    voice = f"VOICEVOX:{channel['voice']['speaker']}"
    if not any(voice in line for line in credit_lines):
        found.append(f"the credits must name the voice: {voice}")
    if channel.get("sources_required"):
        sources = [line for line in credit_lines if line.startswith(("参考", "出典"))]
        if not sources:
            found.append("a line starting with 参考 or 出典 lists the official sources of the advice")
        elif not any(body in line for line in sources for body in OFFICIAL):
            found.append(f"the 参考/出典 line must name an official source ({', '.join(OFFICIAL[:4])}…)")
    return found


def check(path):
    path = Path(path)
    match = NAME.match(path.stem) or SAMPLE.match(path.stem)
    channel = channel_files.get(match[1]) if match else None
    if channel is None:
        return [f"{path}: the file name must be the script's name (k13-2026-11-20-tsunami.txt, mau-k14.txt)"]
    try:
        text = path.read_text(encoding="utf-8")
    except UnicodeDecodeError:
        return [f"{path}: not UTF-8"]
    return [f"{path}: {problem}" for problem in problems(text, channel)]


def main():
    if len(sys.argv) != 2:
        sys.exit("usage: python -m threed.captions captions/<name>.txt")
    found = check(sys.argv[1])
    if found:
        sys.exit("error: " + "\n  - ".join([f"{len(found)} caption problem(s):"] + found))
    print(f"{sys.argv[1]}: OK")


if __name__ == "__main__":
    main()
