"""Keep possible climbs through import even without distance or GPS."""

import re
import unicodedata

# Deliberately broad. The UI classifies indoor, outdoor and bouldering records.
_CLIMB = re.compile(
    r"攀岩|攀巖|野攀|抱石|攀石|攀登|岩[馆館]|高壁|climb|boulder|mountaineering|pitches"
    r"|climate(?:[\s_‐‑–—-]*mode|模式)?$",
    re.IGNORECASE,
)


def is_climbing_activity(*fields):
    return any(
        _CLIMB.search(unicodedata.normalize("NFKC", field).strip())
        for field in fields
        if field
    )
