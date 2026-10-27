"""UK/IT universities used by the Platforms patent screen.

Run 1 (keyword-first) matches assignee/applicant text against NEEDLES.
Run 2 (university deep search) queries each row's OPS / Google assignee CQL.
Desk names already curated in the UI are PLATFORM_DESK_NAMES.
"""
from __future__ import annotations

# country, city, desk name, OPS applicant CQL, match needles (lowercase)
OPS_ASSIGNEES: list[tuple[str, str, str, str, list[str]]] = [
    ("uk", "Cambridge", "University of Cambridge", '(pa all "cambridge enterprise" or pa all "university cambridge")', ["cambridge entpr", "cambridge enterprise", "university of cambridge", "univ cambridge"]),
    ("uk", "Oxford", "University of Oxford", '(pa all "oxford university innovation" or pa all "university oxford")', ["oxford"]),
    ("uk", "London", "Imperial College London", 'pa all "imperial college"', ["imperial college", "imperial innovations"]),
    ("uk", "London", "University College London", '(pa all "ucl business" or pa all "university college london")', ["ucl business", "university college london"]),
    ("uk", "London", "King's College London", 'pa all "kings college london"', ["king's college", "kings college"]),
    ("uk", "Manchester", "University of Manchester", 'pa all "university manchester"', ["university of manchester", "univ manchester"]),
    ("uk", "Edinburgh", "University of Edinburgh", 'pa all "university edinburgh"', ["university of edinburgh", "univ edinburgh"]),
    ("uk", "Glasgow", "University of Glasgow", 'pa all "university glasgow"', ["university of glasgow", "univ glasgow"]),
    ("uk", "London", "Institute of Cancer Research", 'pa all "institute cancer research"', ["institute of cancer research", "inst of cancer research"]),
    ("uk", "London", "Queen Mary University of London", 'pa all "queen mary"', ["queen mary"]),
    ("uk", "Dundee", "University of Dundee", 'pa all "university dundee"', ["university of dundee", "univ dundee"]),
    ("uk", "Nottingham", "University of Nottingham", 'pa all "university nottingham"', ["university of nottingham", "univ nottingham"]),
    ("uk", "Birmingham", "University of Birmingham", 'pa all "university birmingham"', ["university of birmingham", "univ birmingham"]),
    ("uk", "Bristol", "University of Bristol", 'pa all "university bristol"', ["university of bristol", "univ bristol"]),
    ("uk", "Newcastle", "Newcastle University", '(pa all "newcastle university" or pa all "university newcastle")', ["newcastle"]),
    ("uk", "Southampton", "University of Southampton", 'pa all "university southampton"', ["university of southampton", "univ southampton"]),
    ("uk", "Cardiff", "Cardiff University", '(pa all "cardiff university" or pa all "university cardiff")', ["cardiff"]),
    ("uk", "London", "Francis Crick Institute", 'pa all "francis crick"', ["francis crick", "crick institute"]),
    ("uk", "Liverpool", "University of Liverpool", 'pa all "university liverpool"', ["university of liverpool", "univ liverpool", "liverpool"]),
    ("it", "Padova", "Università degli Studi di Padova", 'pa all "universita padova"', ["padova", "padua"]),
    ("it", "Bologna", "Università di Bologna", 'pa all "universita bologna"', ["bologna"]),
    ("it", "Milano", "Università degli Studi di Milano", 'pa all "universita milano"', ["milano", "milan"]),
    ("it", "Torino", "Università di Torino", 'pa all "universita torino"', ["torino", "turin"]),
    ("it", "Siena", "Università di Siena", 'pa all "universita siena"', ["siena"]),
    ("it", "Pisa", "Università di Pisa", 'pa all "universita pisa"', ["pisa"]),
    ("it", "Roma", "Sapienza Università di Roma", 'pa all "sapienza"', ["sapienza"]),
    ("it", "Napoli", "Università Federico II", 'pa all "federico ii"', ["federico"]),
    ("it", "Firenze", "Università di Firenze", 'pa all "universita firenze"', ["firenze", "florence"]),
    ("it", "Genova", "Università di Genova", 'pa all "universita genova"', ["genova", "genoa"]),
    ("it", "Genova", "Istituto Italiano di Tecnologia", 'pa all "istituto italiano tecnologia"', ["istituto italiano di tecnologia", "istituto italiano tecnologia"]),
    ("it", "Chieti", "Università G. d'Annunzio Chieti–Pescara", '(pa all "annunzio" or pa all "universita chieti")', ["annunzio", "chieti"]),
    ("it", "Catanzaro", "Università Magna Graecia di Catanzaro", '(pa all "magna graecia" or pa all "universita catanzaro")', ["graecia", "catanzaro"]),
    ("it", "L'Aquila", "Università degli Studi dell'Aquila", 'pa all "universita aquila"', ["aquila"]),
    ("it", "Pavia", "Università di Pavia", 'pa all "universita pavia"', ["pavia"]),
    ("it", "Parma", "Università di Parma", 'pa all "universita parma"', ["parma"]),
    ("it", "Verona", "Università di Verona", 'pa all "universita verona"', ["verona"]),
    ("it", "Milano", "Università Vita-Salute San Raffaele", 'pa all "san raffaele"', ["raffaele"]),
]

# Google Patents assignee needles (one query string per row).
GOOGLE_ASSIGNEES: list[tuple[str, str, str, str]] = [
    ("uk", "London", "Imperial College London", "Imperial College"),
    ("uk", "Oxford", "University of Oxford", "Oxford University Innovation"),
    ("uk", "Oxford", "University of Oxford", "University of Oxford"),
    ("uk", "Cambridge", "University of Cambridge", "Cambridge Enterprise"),
    ("uk", "Cambridge", "University of Cambridge", "University of Cambridge"),
    ("uk", "London", "University College London", "UCL Business"),
    ("uk", "London", "King's College London", "King's College London"),
    ("uk", "Manchester", "University of Manchester", "University of Manchester"),
    ("uk", "Edinburgh", "University of Edinburgh", "University of Edinburgh"),
    ("uk", "Glasgow", "University of Glasgow", "University of Glasgow"),
    ("uk", "London", "Institute of Cancer Research", "Institute of Cancer Research"),
    ("uk", "Liverpool", "University of Liverpool", "University of Liverpool"),
    ("uk", "Birmingham", "University of Birmingham", "University of Birmingham"),
    ("uk", "Manchester", "University of Manchester", "University of Manchester"),
    ("uk", "Glasgow", "University of Glasgow", "University of Glasgow"),
    ("uk", "Dundee", "University of Dundee", "University of Dundee"),
    ("uk", "Nottingham", "University of Nottingham", "University of Nottingham"),
    ("uk", "Bristol", "University of Bristol", "University of Bristol"),
    ("uk", "Newcastle", "Newcastle University", "Newcastle University"),
    ("uk", "Southampton", "University of Southampton", "University of Southampton"),
    ("uk", "Cardiff", "Cardiff University", "Cardiff University"),
    ("uk", "London", "Francis Crick Institute", "Francis Crick"),
    ("uk", "London", "King's College London", "King's College London"),
    ("it", "Padova", "Università degli Studi di Padova", "Padova"),
    ("it", "Bologna", "Università di Bologna", "Università di Bologna"),
    ("it", "Milano", "Università degli Studi di Milano", "Università degli Studi di Milano"),
    ("it", "Torino", "Università di Torino", "Università di Torino"),
    ("it", "Siena", "Università di Siena", "Università di Siena"),
    ("it", "Pisa", "Università di Pisa", "Università di Pisa"),
    ("it", "Roma", "Sapienza Università di Roma", "Sapienza"),
    ("it", "Napoli", "Università Federico II", "Federico II"),
    ("it", "Firenze", "Università di Firenze", "Università di Firenze"),
    ("it", "Genova", "Università di Genova", "Università di Genova"),
    ("it", "Milano", "IRCCS San Raffaele", "San Raffaele"),
    ("it", "Milano", "Università Vita-Salute San Raffaele", "Vita-Salute San Raffaele"),
    ("it", "Genova", "Istituto Italiano di Tecnologia", "Istituto Italiano di Tecnologia"),
    ("it", "Chieti", "Università G. d'Annunzio Chieti–Pescara", "Annunzio"),
    ("it", "Catanzaro", "Università Magna Graecia di Catanzaro", "Magna Graecia"),
    ("it", "L'Aquila", "Università degli Studi dell'Aquila", "L'Aquila"),
    ("it", "Pavia", "Università di Pavia", "Università di Pavia"),
    ("it", "Parma", "Università di Parma", "Università di Parma"),
    ("it", "Verona", "Università di Verona", "Università di Verona"),
]

# Curated UI desk names (modalityPlatformPatentScreen.ts) — kept for docs / diffs.
PLATFORM_DESK_CURATED_NAMES = {
    "Università degli Studi di Padova",
    "Università G. d’Annunzio Chieti–Pescara",
    "Università G. d'Annunzio Chieti–Pescara",
    "Università Magna Graecia di Catanzaro",
    "Università degli Studi dell’Aquila",
    "Università degli Studi dell'Aquila",
    "Università di Siena",
    "Università di Torino",
    "Imperial College London",
    "University of Oxford",
    "University of Liverpool",
    "University of Cambridge",
    "University of Edinburgh",
    "University College London",
    "Queen Mary University of London",
    "Sapienza Università di Roma",
}

# Full IT/UK screen set = every OPS assignee row (Run2 --platform-unis).
PLATFORM_DESK_NAMES = {row[2] for row in OPS_ASSIGNEES} | PLATFORM_DESK_CURATED_NAMES
PLATFORM_SCREEN_NAMES = PLATFORM_DESK_NAMES


def match_university(assignee_blob: str) -> tuple[str, str, str] | None:
    """Return (country, city, desk_name) if assignee text matches a UK/IT university."""
    blob = (assignee_blob or "").lower()
    if not blob:
        return None
    for country, city, desk, _cql, needles in OPS_ASSIGNEES:
        if any(needle in blob for needle in needles):
            return country, city, desk
    return None


def ops_rows_for_desk_names(names: set[str]) -> list[tuple[str, str, str, str, list[str]]]:
    """OPS assignee rows whose desk name is in the given set."""
    wanted = {n.casefold() for n in names}
    return [row for row in OPS_ASSIGNEES if row[2].casefold() in wanted]
