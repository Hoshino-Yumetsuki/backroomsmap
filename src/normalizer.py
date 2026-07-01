import re
from typing import Optional
from urllib.parse import unquote

LEVEL_ALIASES = {
    "the-lobby": "level-0",
    "threshold": "level-0",
    "habitable-zone": "level-1",
    "pipe-dreams": "level-2",
    "abandoned-utility-halls": "level-2",
    "electrical-station": "level-3",
    "empty-office": "level-4",
    "terror-hotel": "level-5",
    "lights-out": "level-6",
    "thalassophobia": "level-7",
    "cave-systems": "level-8",
    "the-suburbs": "level-9",
    "bumper-crop": "level-10",
    "the-city-that-never-sleeps": "level-11",
}

EXCLUDED_SLUGS = {
    "the-m-e-g", "the-backrooms-wiki", "licensing-guide",
    "basics-of-the-backrooms-a-guide", "backrooms-wiki",
    "b-n-t-g", "phenomene-1-fr",
    "archived-pages", "authors-pages-cn",
    "backrooms-entertainment-hub",
    "the-frontrooms", "the-metro", "blue-channel",
    "newsroom", "test", "enigmatic-series-cn",
    "level", "level-c",
    "componentsd-class",
}

# Prefixes checked BEFORE stripping non-alphanumeric chars (supports colons)
_RAW_REJECT_PREFIXES = [
    "fragment:", "component:", "theme:", "css:",
    "system:", "forum:", "nav:", "search:",
    "local--", "archived:",
]

# Prefixes checked AFTER stripping non-alphanumeric chars
NON_LEVEL_PREFIXES = [
    "entity-", "object-", "phenomenon-", "phenomene-",
    "group-", "author", "tale-",
    "contest", "sandbox",
    "guide-", "how-to-",
    "b-rooms-vol-",
    "bntg-",
    "c1-",
    "fragment", "component", "theme-",
]

_URL_ENCODED_SPACE_RE = re.compile(r"[a-z]20[a-z]")


def normalize_level_id(raw_id: str) -> Optional[str]:
    if not raw_id:
        return None

    if "%20" in raw_id or "%2520" in raw_id:
        return None

    raw_id = unquote(raw_id)
    raw_id = raw_id.replace(".", "-")

    clean = raw_id.split("/")[-1].split("?")[0].split("#")[0].strip()
    clean = clean.lower()

    while True:
        stripped = False
        for prefix in ("trimmed:", "old:", "archived:"):
            if clean.startswith(prefix):
                clean = clean[len(prefix):]
                stripped = True
        if not stripped:
            break

    for prefix in _RAW_REJECT_PREFIXES:
        if clean.startswith(prefix):
            return None

    clean = re.sub(r"[\s_]+", "-", clean)
    clean = re.sub(r"[^a-z0-9\-]", "", clean)
    clean = re.sub(r"-{2,}", "-", clean)
    clean = clean.strip("-")

    if not clean:
        return None

    if _URL_ENCODED_SPACE_RE.search(clean):
        return None

    if clean in EXCLUDED_SLUGS:
        return None

    for prefix in NON_LEVEL_PREFIXES:
        if clean.startswith(prefix):
            return None

    if clean in LEVEL_ALIASES:
        return LEVEL_ALIASES[clean]

    if clean.startswith("level-") or clean.startswith("sub-layer-"):
        return clean

    if re.match(r"^\d+$", clean):
        return f"level-{clean}"

    level_text = re.match(
        r"^level\s*-?\s*([a-z0-9.\-]+)$", clean
    )
    if level_text:
        num = level_text.group(1).strip("-")
        return f"level-{num}"

    if clean.startswith("unnumbered"):
        clean = re.sub(r"^unnumbered-?level-?", "", clean).strip("-")
        if clean:
            return f"unnumbered-{clean}"
        return None

    return clean


if __name__ == "__main__":
    test_cases = [
        ("Level 0", "level-0"),
        ("level-0-1", "level-0-1"),
        ("level-0.1", "level-0-1"),
        ("https://backrooms-wiki-cn.wikidot.com/level-1", "level-1"),
        ("/level-c-1", "level-c-1"),
        ("/level-c-11-bh", "level-c-11-bh"),
        ("/level-c-11-1", "level-c-11-1"),
        ("Unnumbered Level - Remords", "unnumbered-remords"),
        ("1", "level-1"),
        ("manila-room", "manila-room"),
        ("the-hub", "the-hub"),
        ("the-end", "the-end"),
        ("dolphin-swimming-pool", "dolphin-swimming-pool"),
        ("the-surveillance-room", "the-surveillance-room"),
        ("anzhitang", "anzhitang"),
        ("sub-layer-1-5", "sub-layer-1-5"),
        ("the-m-e-g", None),
        ("licensing-guide", None),
        ("trimmed:level-4-2", "level-4-2"),
        ("old:level-800", "level-800"),
        # Non-level slugs that should be filtered out
        ("entity-99", None),
        ("entity-1", None),
        ("object-47", None),
        ("phenomenon-32", None),
        ("author:someone", None),
        ("authorhaoqi403", None),
        ("tale-something", None),
        ("group-meg", None),
        ("c1-chuckler", None),
        # Double-prefixed old:old: should strip both
        ("old:old:level-61", "level-61"),
        # URL-encoded tale slugs should be rejected
        ("theme%20dark%20liminal%20legacy", None),
        ("the%20snake%20crawls%20part%202", None),
        ("a%20matter%20of%20time", None),
        # New excluded slugs
        ("the-frontrooms", None),
        ("the-metro", None),
        ("blue-channel", None),
        ("test", None),
        ("level", None),
        ("level-c", None),
        ("componentsd-class", None),
        # BNTG pages
        ("bntg-office-space-el3a", None),
        ("bntg-traders-vault", None),
        # component:/fragment: prefixes
        ("component:old-level-class", None),
        ("fragment:level-5-1", None),
    ]
    ok = 0
    for raw, expected in test_cases:
        result = normalize_level_id(raw)
        status = "OK" if result == expected else "FAIL"
        if status == "FAIL":
            print(f"  {status}: '{raw}' -> '{result}' (expected '{expected}')")
        else:
            ok += 1
    print(f"{ok}/{len(test_cases)} passed")
