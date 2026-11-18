"""Japanese text helpers: how long a line takes to say, subtitle cues, language checks."""
import re

PAUSES = "、，。．！？!?…"
SMALL_KANA = "ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ"
VIETNAMESE = set("ăâđêôơưáàảãạắằẳẵặấầẩẫậéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵ"
                 "ĂÂĐÊÔƠƯÁÀẢÃẠẮẰẲẴẶẤẦẨẪẬÉÈẺẼẸẾỀỂỄỆÍÌỈĨỊÓÒỎÕỌỐỒỔỖỘỚỜỞỠỢÚÙỦŨỤỨỪỬỮỰÝỲỶỸỴ")
MORAE_PER_SECOND = 6.5   # VOICEVOX 青山龍星 at speed 1.0, about (japan-news-video-factory's measure)


def plain(text):
    """On-screen text without its highlight marks: {鉄} -> 鉄."""
    return text.replace("{", "").replace("}", "")


def is_kana(char):
    return "ぁ" <= char <= "ゖ" or "ァ" <= char <= "ヺ" or char == "ー"


def is_kanji(char):
    return "一" <= char <= "鿿" or char == "々"


def has_japanese(text):
    return any(is_kana(char) or is_kanji(char) for char in text)


def vietnamese_letters(text):
    return sorted({char for char in text if char in VIETNAMESE})


def latin_words(text):
    """Words in Latin letters (VOICEVOX reads them letter by letter or oddly: write them in katakana or add "say")."""
    return re.findall(r"[A-Za-z]{2,}", text)


def reading_weight(char):
    """About how long a character takes to say, in morae: a kanji about two, a digit more, a comma a short pause."""
    if char in "「」『』（）()・ 　{}":
        return 0.0
    if char in "、，":
        return 1.6
    if char in "。．！？!?…":
        return 0.8
    if char.isdigit():
        return 2.6
    if is_kanji(char):
        return 2.0
    if char in "ゃゅょっぁぃぅぇぉャュョッァィゥェォ":
        return 0.4
    return 1.0


def sounds_of(char):
    """How many sounds (morae) a character is: exactly known for kana, None for kanji, digits and letters."""
    if char in SMALL_KANA:
        return 0.0
    if is_kana(char):
        return 1.0
    return None


def estimate_seconds(text, speed=1.0):
    """About how long VOICEVOX takes to say `text` at `speed` (without pauses between lines)."""
    return sum(map(reading_weight, text)) / (MORAE_PER_SECOND * speed) + 0.19


def width(text):
    """About how wide a line of on-screen text is, in font sizes (full-width 1, Latin letters and digits 0.6)."""
    return sum(0.6 if ord(char) < 0x100 else 1.0 for char in plain(text))


def fit_size(text, size, room):
    """The font size the renderer uses for `text` (src/overlays.tsx fitSize): at most `size`, every line in `room` px."""
    return min(size, int(room / max(1.0, *(width(line) for line in text.split("\n")))))


# --- subtitle cues: a spoken line becomes one cue of up to two rows, or several cues when it is long
ROW = 16
PUNCT, PARTICLES = "、。」？！", "をにへはがでとものやて"


def _breaks(text):
    out = []
    for k in range(2, len(text) - 1):
        if text[k - 1] in PUNCT and text[k] not in PUNCT:
            out.append((k, 0))
        elif text[k - 1] in PARTICLES and not is_kana(text[k]) and text[k] not in PUNCT:
            out.append((k, 3.0 if text[k - 1] in "のや" else 2.5))
    return out


def _two_rows(text):
    best = min(_breaks(text) or [(len(text) // 2, 6)], key=lambda b: max(b[0], len(text) - b[0]) + b[1])
    return [text[:best[0]], text[best[0]:]]


def cues(text):
    """The subtitle cues of one spoken line: a list of cues, each a list of 1 or 2 rows."""
    if len(text) <= ROW - 4 or (len(text) <= ROW and not _breaks(text)):
        return [[text]]
    rows = _two_rows(text)
    if max(map(len, rows)) <= ROW + 1:
        return [rows]
    candidates = [b for b in _breaks(text) if b[1] == 0] or _breaks(text) or [(len(text) // 2, 0)]
    cut = min(candidates, key=lambda b: abs(b[0] - len(text) / 2))[0]
    return cues(text[:cut]) + cues(text[cut:])
