"""Check video scripts and list every problem in plain words.

python -m threed.check scripts/<name>.json [more scripts]    problems (exit 1) and warnings, the estimated length
python -m threed.check --text scripts/<name>.json            also prints the narration, all lines in order

A problem stops the machine (the workflow runs this first); a warning is worth a look but the machine goes on.
"""
import sys
from pathlib import Path

from . import channels as channel_files
from .script import check, estimate, narration


def report(path, show_text=False):
    problems, warnings, data = check(path)
    name = Path(path).name
    if data is not None and not problems:
        seconds = estimate(data, channel_files.get(data.get("channel")))
        lines = narration(data)
        print(f"{name}: OK ({len(data['beats'])} beats, {len(lines)} lines, about {seconds:.0f} s before the voice step)")
    else:
        print(f"{name}: {len(problems)} problem(s)")
    for problem in problems:
        print(f"  - problem: {problem}")
    for warning in warnings:
        print(f"  - warning: {warning}")
    if show_text and data is not None:
        print("".join(text for _, _, text, _ in narration(data)))
    return not problems


def main(argv=None):
    args = list(sys.argv[1:] if argv is None else argv)
    show_text = "--text" in args
    paths = [arg for arg in args if arg != "--text"]
    if not paths:
        sys.exit("usage: python -m threed.check [--text] scripts/<name>.json [...]")
    results = [report(path, show_text) for path in paths]
    if not all(results):
        sys.exit(1)


if __name__ == "__main__":
    main()
