"""Discover company websites and extract indication / vertical cues from HTML."""
from __future__ import annotations

import html as html_lib
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any

UA = (
    "Mozilla/5.0 (compatible; SuperNovaDesk/1.0; +https://example.local; "
    "research desk website enrich)"
)

# Mirror desktop-ui/src/sheet/platformStartupVerticals.ts
VERTICAL_RE: list[tuple[str, re.Pattern[str]]] = [
    (
        "alzheimer",
        re.compile(
            r"\b(alzheimer|neurodegener|amyloid|tau|p-?tau|synuclein|parkinson|lewy|"
            r"huntington|als\b|mnd\b|motor neuron|sma\b|neuromuscular|dementia|mci\b|"
            r"trem2|apoe|lecanemab|donanemab|brainshuttle|ftld|ftd\b|psp\b|duchenne|"
            r"myotonic|facioscapulohumeral|fshd)\b",
            re.I,
        ),
    ),
    (
        "oncology",
        re.compile(
            r"\b(cancer|oncolog|tumou?r|haem|heme|myeloma|leukemia|lymphoma|melanoma|"
            r"car-?t|adc\b|immuno-?onc|solid tumou?r|neoplasm|chemotherap|radiotherap)\b",
            re.I,
        ),
    ),
    (
        "cardio_renal",
        re.compile(
            r"\b(cardio|heart|renal|kidney|ckd|vascular|atrial|thrombo|pah|"
            r"cholesterol|sglt|hypertension|athero|heart failure|myocardial)\b",
            re.I,
        ),
    ),
    (
        "immuno_derm",
        re.compile(
            r"\b(immun\w*|derm\w*|inflam\w*|lupus|psoria\w*|atopic|asthma|copd|allergy|autoimmun\w*|"
            r"rheum\w*|cytokine|tnf|il-\d|ibd\b|crohn|colitis)\b",
            re.I,
        ),
    ),
    (
        "diabetes_obesity",
        re.compile(
            r"\b(diabetes|obesit|glp|incretin|metabolic|endocrin|insulin|"
            r"glycaem|glycemic|weight\s*loss|nash|masld|mash)\b",
            re.I,
        ),
    ),
    (
        "neuroscience",
        re.compile(
            r"\b(neuro\w*|psychiatr\w*|ms\b|multiple sclerosis|depression|schizophren\w*|"
            r"bipolar|cns|epilep\w*|stroke|ischemic brain)\b",
            re.I,
        ),
    ),
]

# Positive platform cues only — never a silent fallback to "platform".
# Keep in sync with PLATFORM_STRONG_KEYWORDS (+ enabling delivery cues) in
# desktop-ui/src/sheet/platformStartupVerticals.ts.
PLATFORM_POSITIVE_CUES: tuple[str, ...] = (
    "platform technology",
    "platform designation",
    "delivery platform",
    "delivery system",
    "nanoparticle delivery",
    "conjugation platform",
    "formulation platform",
    "linker platform",
    "linker-payload platform",
    "payload platform",
    "mrna platform",
    "gene therapy platform",
    "vector platform",
    "screening platform",
    "enabling technology",
    "plug and play",
    "plug-and-play",
    "modular platform",
    "modular linker",
    "modular scaffold",
    "reusable scaffold",
    "reusable linker",
    "site-specific conjugation",
    "site-specific conjugation platform",
    "drug delivery",
    "gene delivery",
    "rna delivery",
    "targeted delivery",
    "lipid nanoparticle",
    "linker-payload",
    "viral vector",
    "aav vector",
    "across multiple drugs",
    "across multiple products",
    "more than one drug",
    "multiple candidates",
    "common structural elements",
)
PLATFORM_RE = re.compile(
    r"(?:"
    + "|".join(re.escape(c).replace(r"\ ", r"\s+") for c in PLATFORM_POSITIVE_CUES)
    + r"|\blnp\b|\bexosome(?:s)?\b)",
    re.I,
)

# Navigation / chrome boilerplate — never persist as technology or VP.
PROFILE_BOILERPLATE_RE = re.compile(
    r"salta al contenuto|skip to content|cookie|privacy policy|privacy|"
    r"\bmenu\b|press room|contact us|newsletter|accetta|"
    r"all rights reserved|torna su|learn more|javascript|"
    r"the problem|why now",
    re.I,
)

# Rough verb cue — English + Italian common stems in company copy.
_SENTENCE_VERB_RE = re.compile(
    r"\b("
    r"is|are|was|were|be|been|being|has|have|had|do|does|did|can|will|"
    r"develop(?:s|ed|ing)?|discover(?:s|ed|ing)?|build(?:s|ing)?|built|"
    r"advance(?:s|d|ing)?|provid(?:e|es|ed|ing)|enabl(?:e|es|ed|ing)|"
    r"focus(?:es|ed|ing)?|dedicat(?:e|es|ed|ing)|transform(?:s|ed|ing)?|"
    r"deliver(?:s|ed|ing)?|design(?:s|ed|ing)?|creat(?:e|es|ed|ing)|"
    r"offer(?:s|ed|ing)?|support(?:s|ed|ing)?|aim(?:s|ed|ing)?|"
    r"aid(?:s|ed|ing)?|help(?:s|ed|ing)?|improv(?:e|es|ed|ing)|"
    r"restor(?:e|es|ed|ing)|work(?:s|ed|ing)?|use(?:s|d|ing)?|"
    r"mak(?:e|es|ing)|made|allow(?:s|ed|ing)?|combin(?:e|es|ed|ing)|"
    r"target(?:s|ed|ing)?|treat(?:s|ed|ing)?|engineer(?:s|ed|ing)?|"
    r"operat(?:e|es|ed|ing)|speciali[sz](?:e|es|ed|ing)|"
    r"è|sono|siamo|ha|hanno|svilupp\w*|fornisce|offre|consente|"
    r"permette|dedicat[aoi]|focalizzat[aoi]|mira|aiuta|migliora|"
    r"utilizza|realizza|progetta"
    r")\b",
    re.I,
)

LEGAL_INACTIVE_NAME_RE = re.compile(
    r"IN\s+LIQUIDAZIONE|IN\s+SCIOGLIMENTO|\bCANCELLATA\b|\bFALLIMENTO\b|"
    r"IN\s+CONCORDATO",
    re.I,
)

# Life-science ATECO (IT, 6-digit) / SIC (UK, 5-digit). Anything else with a
# concrete code → sectorFlag out_of_scope. Empty codes → no flag.
ATECO_LIFE_SCIENCE = frozenset({
    "721010",  # R&S biotecnologie
    "211000",  # fabbricazione prodotti farmaceutici di base
    "212000",  # fabbricazione medicinali
    "266000",  # apparecchiature per irradiazione / elettromedicali
    "325000",  # strumenti e forniture mediche e dentistiche
})
SIC_LIFE_SCIENCE = frozenset({
    "72110",  # research and experimental development on biotechnology
    "21100",  # manufacture of basic pharmaceutical products
    "21200",  # manufacture of pharmaceutical preparations
    "26600",  # manufacture of irradiation / electromedical equipment
    "32500",  # manufacture of medical and dental instruments
})
# Related R&D — in-scope only with a biotech-ish name cue.
SIC_RELATED_RD = frozenset({"72190"})
ATECO_RELATED_RD = frozenset({"721090", "721020"})  # never 721029 (X-NANO case)
_BIO_NAME_RE = re.compile(
    r"\b(bio|pharma|therapeut|medic|clinic|genom|oncolog|diagnost|"
    r"vaccin|peptide|antibody|cell\s*therap|gene\s*therap|rna)\b",
    re.I,
)


def status_from_legal_name(name: str) -> tuple[str | None, str | None]:
    """If legal name encodes cessation → ('inactive', 'legal_name')."""
    if LEGAL_INACTIVE_NAME_RE.search(name or ""):
        return "inactive", "legal_name"
    return None, None


def classify_sector_flag(
    sic_codes: list[Any] | None,
    *,
    name: str = "",
    country: str = "",
) -> str | None:
    """Return ``out_of_scope`` when codes are present and not life-science.

    Returns None when codes are empty (unknown) or at least one code is in-scope.
    """
    raw = [re.sub(r"\D", "", str(c or "")) for c in (sic_codes or [])]
    codes = [c for c in raw if c]
    if not codes:
        return None

    def _in_scope(code: str) -> bool:
        if code in ATECO_LIFE_SCIENCE or code in SIC_LIFE_SCIENCE:
            return True
        if len(code) >= 5 and code[:5] in SIC_LIFE_SCIENCE:
            return True
        if code in ATECO_RELATED_RD or code in SIC_RELATED_RD or code[:5] in SIC_RELATED_RD:
            return bool(_BIO_NAME_RE.search(name or ""))
        return False

    if any(_in_scope(c) for c in codes):
        return None
    return "out_of_scope"

NOISE_LEGAL = re.compile(
    r"\b(limited|ltd\.?|plc|llp|inc\.?|corp\.?|corporation|company|co\.?|"
    r"holdings?|group|uk|the)\b",
    re.I,
)


def stem_company_name(name: str) -> str:
    n = NOISE_LEGAL.sub(" ", name or "")
    n = re.sub(r"[^a-zA-Z0-9]+", " ", n)
    return re.sub(r"\s+", " ", n).strip().lower()


# Desk is UK/IT only — reject website pages whose HQ contact is clearly elsewhere.
_HQ_COUNTRY_RE: list[tuple[str, re.Pattern[str]]] = [
    (
        "es",
        re.compile(
            r"\b(spain|españa|espanola|santiago\s+de\s+compostela|a\s+coru[nñ]a|"
            r"barcelona|madrid|valencia|bilbao|sevilla|galicia)\b",
            re.I,
        ),
    ),
    (
        "fr",
        re.compile(
            r"\b(france|paris|lyon|marseille|toulouse|bordeaux|ile[\s-]de[\s-]france)\b",
            re.I,
        ),
    ),
    (
        "de",
        re.compile(
            r"\b(germany|deutschland|berlin|munich|m[uü]nchen|hamburg|frankfurt|"
            r"heidelberg|t[uü]bingen)\b",
            re.I,
        ),
    ),
    (
        "ch",
        re.compile(r"\b(switzerland|schweiz|suisse|zurich|z[uü]rich|basel|geneva|gen[eè]ve)\b", re.I),
    ),
    (
        "nl",
        re.compile(r"\b(netherlands|holland|amsterdam|utrecht|leiden|rotterdam)\b", re.I),
    ),
    (
        "dk",
        re.compile(r"\b(denmark|danmark|copenhagen|k[oø]benhavn|aarhus|odense)\b", re.I),
    ),
    (
        "be",
        re.compile(r"\b(belgium|belgique|belgi[eë]|brussels|bruxelles|ghent|gent|leuven)\b", re.I),
    ),
    (
        "us",
        re.compile(
            r"\b(united\s+states|usa\b|u\.s\.a\.|cambridge,\s*ma|boston,\s*ma|"
            r"san\s+francisco|south\s+san\s+francisco|new\s+york,\s*ny|larchmont|"
            r"gaithersburg|frederick,\s*md|maryland|massachusetts)\b",
            re.I,
        ),
    ),
    (
        "uk",
        re.compile(
            r"\b(united\s+kingdom|\buk\b|england|scotland|wales|"
            r"london|cambridge|oxford|edinburgh|manchester|bristol)\b",
            re.I,
        ),
    ),
    (
        "it",
        re.compile(
            r"\b(italy|italia|milan[o]?|rome|roma|turin|torino|bologna|padova|padua|"
            r"florence|firenze|genova|genoa|napoli|naples|l['’]?aquila)\b",
            re.I,
        ),
    ),
]


def infer_website_hq_country(text: str) -> str | None:
    """Best-effort HQ country from contact / address copy on a company site."""
    blob = text or ""
    # Prefer explicit contact blocks (Spain)/(Italy) near address lines.
    explicit = re.search(
        r"(?:europe|headquarters?|hq|registered\s+office|address|contact)"
        r".{0,160}?\(([A-Za-z][A-Za-z\s]{2,20})\)",
        blob,
        re.I | re.S,
    )
    if explicit:
        label = explicit.group(1).strip().lower()
        alias = {
            "spain": "es",
            "españa": "es",
            "italy": "it",
            "italia": "it",
            "united kingdom": "uk",
            "uk": "uk",
            "france": "fr",
            "germany": "de",
            "switzerland": "ch",
            "usa": "us",
            "united states": "us",
            "u.s.a.": "us",
            "u.s.": "us",
        }
        if label in alias:
            return alias[label]
    scores: dict[str, int] = {}
    for code, pat in _HQ_COUNTRY_RE:
        hits = pat.findall(blob)
        if hits:
            scores[code] = scores.get(code, 0) + len(hits)
    if not scores:
        return None
    # Strong Spain address with USA satellite still counts as ES HQ.
    return max(scores.items(), key=lambda kv: kv[1])[0]


def website_matches_desk_country(desk_country: str | None, text: str) -> bool:
    """False when the page HQ is clearly outside the desk company country."""
    desk = str(desk_country or "").strip().lower()
    if desk not in {"it", "uk", "fr", "dk", "nl", "de", "us"}:
        return True
    hq = infer_website_hq_country(text)
    if not hq:
        return True
    if hq == desk:
        return True
    # UK page mentioning US office is OK; mismatched EU HQ is not.
    if hq == "us" and desk == "uk":
        return True
    return False


def guess_domains(name: str) -> list[str]:
    stem = stem_company_name(name)
    if len(stem) < 3:
        return []
    tokens = [t for t in stem.split() if t not in {"bio", "biotech", "pharma", "therapeutics", "therapeutic", "pharmaceuticals", "pharmaceutical", "sciences", "science", "labs", "lab", "health", "healthcare", "research"}]
    compact = stem.replace(" ", "")
    dashed = stem.replace(" ", "-")
    first = tokens[0] if tokens else ""
    # Prefer brand+tx / brand-bio before bare brand (avoids pure.com / nyon.com collisions).
    bases: list[str] = []
    for b in (
        f"{first}tx" if first else "",
        f"{first}-tx" if first else "",
        f"{first}bio" if first else "",
        f"{first}therapeutics" if first else "",
        first,
        dashed,
        compact,
    ):
        if b and len(b) >= 3 and b not in bases:
            bases.append(b)
    # Drop ultra-generic tokens as sole stem
    if compact in {"bio", "biotech", "pharma", "therapeutics", "labs", "lab", "health"}:
        return []
    out: list[str] = []
    for b in bases:
        for tld in (".com", ".co.uk", ".io", ".bio"):
            for host in (f"www.{b}{tld}", f"{b}{tld}"):
                if host not in out:
                    out.append(host)
    return out[:24]


def classify_vertical(text: str) -> str:
    """Backward-compatible wrapper — prefer classify_vertical_decision."""
    return classify_vertical_decision(text)[0]


def classify_vertical_decision(text: str) -> tuple[str, str]:
    """Return (vertical, verticalSource).

    verticalSource: disease_cue | platform_cue | none
    ``platform`` only with an explicit positive cue; otherwise ``unknown``.
    """
    blob = text or ""
    for vid, pat in VERTICAL_RE:
        if pat.search(blob):
            return vid, "disease_cue"
    if PLATFORM_RE.search(blob):
        return "platform", "platform_cue"
    return "unknown", "none"


def _http_get(url: str, *, timeout: float = 18.0) -> tuple[int, str, str]:
    req = urllib.request.Request(
        url,
        headers={
            "User-Agent": UA,
            "Accept": "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-GB,en;q=0.8",
        },
        method="GET",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read()
            ctype = (resp.headers.get("Content-Type") or "").lower()
            final = str(resp.geturl() or url)
            charset = "utf-8"
            m = re.search(r"charset=([\w-]+)", ctype)
            if m:
                charset = m.group(1)
            try:
                body = raw.decode(charset, errors="replace")
            except LookupError:
                body = raw.decode("utf-8", errors="replace")
            return int(getattr(resp, "status", 200) or 200), final, body
    except urllib.error.HTTPError as exc:
        try:
            body = exc.read().decode("utf-8", errors="replace")
        except Exception:
            body = ""
        return int(exc.code), url, body
    except Exception:
        return 0, url, ""


def _html_to_text_fallback(doc: str) -> str:
    """Legacy regex strip — used only when trafilatura returns empty."""
    if not doc:
        return ""
    cleaned = re.sub(r"(?is)<(script|style|noscript|svg)[^>]*>.*?</\1>", " ", doc)
    metas: list[str] = []
    for m in re.finditer(
        r'(?is)<meta[^>]+name=["\']description["\'][^>]+content=["\']([^"\']+)["\']',
        cleaned,
    ):
        metas.append(html_lib.unescape(m.group(1)))
    for m in re.finditer(
        r'(?is)<meta[^>]+content=["\']([^"\']+)["\'][^>]+name=["\']description["\']',
        cleaned,
    ):
        metas.append(html_lib.unescape(m.group(1)))
    for m in re.finditer(
        r'(?is)<meta[^>]+property=["\']og:description["\'][^>]+content=["\']([^"\']+)["\']',
        cleaned,
    ):
        metas.append(html_lib.unescape(m.group(1)))
    title = ""
    tm = re.search(r"(?is)<title[^>]*>(.*?)</title>", cleaned)
    if tm:
        title = html_lib.unescape(re.sub(r"\s+", " ", tm.group(1))).strip()
    text = re.sub(r"(?is)<[^>]+>", " ", cleaned)
    text = html_lib.unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    parts = [p for p in (title, *metas, text[:6000]) if p]
    return " · ".join(parts)[:8000]


def html_to_text(doc: str) -> str:
    """Main-content extract: trafilatura first, regex fallback if empty."""
    if not doc:
        return ""
    try:
        import trafilatura

        extracted = trafilatura.extract(
            doc,
            include_comments=False,
            include_tables=False,
            favor_precision=True,
            no_fallback=False,
        )
        if extracted and len(extracted.strip()) >= 40:
            return re.sub(r"\s+", " ", extracted).strip()[:8000]
    except Exception:
        pass
    return _html_to_text_fallback(doc)


def indication_from_text(text: str) -> str:
    """Pick a short indication-ish sentence from meta/body."""
    blob = text or ""
    # Prefer meta-ish first chunk before body dump
    chunks = [c.strip() for c in blob.split(" · ") if c.strip()]
    candidates = chunks[:6] + re.split(r"(?<=[.!?])\s+", blob)
    scored: list[tuple[int, str]] = []
    disease = re.compile(
        r"\b(cancer|oncolog|tumou?r|cancro|tumoral[ei]|neoplas\w*|alzheimer|parkinson|"
        r"diabetes|obesit|cardio|renal|kidney|immun|inflam|psoria|lupus|asthma|"
        r"sclerosis|depression|epilep|duchenne|neuromuscular|fibros|nash|masld|"
        r"amyloid|leukemia|lymphoma|myeloma|crohn|colitis|athero|stroke)\b",
        re.I,
    )
    nav = re.compile(
        r"cookie|privacy|sign in|log in|javascript|careers?|culture|commitment to people|"
        r"read their stories|subscribe|newsletter|all rights reserved|"
        r"homepage|vai ai contenuti|chi sono|pubblicazioni|contatti|about us|menu\b|"
        r"learn more|contact us|the problem|why now|click here|get in touch",
        re.I,
    )
    for c in candidates:
        c = re.sub(r"\s+", " ", c).strip()
        if len(c) < 40 or len(c) > 280:
            continue
        if nav.search(c):
            continue
        if looks_like_person_bio(c):
            continue
        if len(nav.findall(c)) >= 1 and re.search(r"\b\d{6,}\b", c):
            continue
        score = 2 if disease.search(c) else 0
        if re.search(
            r"\b(treat|therap|patient|disease|indicat|pipeline|"
            r"preven\w*|rischio|profilazione|esposomic)\b",
            c,
            re.I,
        ):
            score += 1
        # "clinical" alone often marks a CV ("clinical development manager").
        if re.search(r"\bclinical\b", c, re.I) and disease.search(c):
            score += 1
        # Prefer English copy when both languages appear on the page.
        if re.search(r"\b(the|and|for|with|platform|patients?)\b", c, re.I):
            score += 1
        if score:
            scored.append((score, c))
    if not scored:
        return ""
    scored.sort(key=lambda x: (-x[0], len(x[1])))
    return scored[0][1][:240]


def ddg_first_website(name: str) -> str | None:
    """Best-effort DuckDuckGo HTML search for an official site."""
    stem = stem_company_name(name)
    if len(stem) < 3:
        return None
    q = f'"{name}" biotech OR therapeutics OR pharma official site'
    url = "https://html.duckduckgo.com/html/?" + urllib.parse.urlencode({"q": q})
    code, _final, body = _http_get(url, timeout=20.0)
    if code != 200 or not body:
        return None
    # result links look like //duckduckgo.com/l/?uddg=<urlencoded>
    found: list[str] = []
    for m in re.finditer(r'uddg=([^&"]+)', body):
        try:
            link = urllib.parse.unquote(m.group(1))
        except Exception:
            continue
        if not link.startswith("http"):
            continue
        host = urllib.parse.urlparse(link).netloc.lower()
        if any(x in host for x in ("duckduckgo.", "google.", "bing.", "facebook.", "linkedin.", "twitter.", "youtube.", "companieshouse", "find-and-update")):
            continue
        # Prefer hosts that echo the company stem
        compact = stem.replace(" ", "")
        score = 2 if compact and compact[:6] in host.replace("-", "") else 0
        if "bio" in host or "pharma" in host or "therap" in host:
            score += 1
        found.append((score, link.split("#")[0].rstrip("/")))
    if not found:
        return None
    found.sort(key=lambda x: -x[0])
    return found[0][1]


_BLOCK_HOST = re.compile(
    r"(salesforce|cloudflareaccess|facebook|linkedin|twitter|youtube|wikipedia|"
    r"companieshouse|find-and-update|github\.com|amazon\.|microsoft\.|google\.)",
    re.I,
)

# Affiliate / gambling / SEO spam that DDG sometimes returns for Italian newcos.
_SPAM_HOST = re.compile(
    r"(qnapclub|casino|betting|bookmaker|odds|poker|slots?|gambling|"
    r"sportr?betting|tipster|lotto|bingo)",
    re.I,
)
_SPAM_TEXT = re.compile(
    r"\b("
    r"casino|casinon|casinò|gambling|bookmaker|betting\s+odds|sportsbook|"
    r"välkomstbonus|utländska\s+casinon|casino\s+utan\s+svensk|"
    r"snabba\s+uttag|mobilspel|slots?\s+bonus|free\s+spins|"
    r"online\s+casino|poker\s+online|scommesse\s+sportive"
    r")\b",
    re.I,
)


def page_looks_like_spam(url: str, text: str) -> bool:
    """True for gambling / casino / betting SEO farms (never a biotech HQ site)."""
    host = urllib.parse.urlparse(url or "").netloc.lower()
    if _SPAM_HOST.search(host):
        return True
    blob = text or ""
    if _SPAM_TEXT.search(blob):
        # Require multiple spam cues or a spam host so a lone "casino" metaphor
        # in a biotech paper does not nuke a real company page.
        hits = len(_SPAM_TEXT.findall(blob))
        if hits >= 2 or _SPAM_HOST.search(host):
            return True
    return False


def page_is_relevant(name: str, url: str, text: str) -> bool:
    """Reject parking pages / unrelated brand collisions."""
    host = urllib.parse.urlparse(url).netloc.lower()
    if _BLOCK_HOST.search(host):
        return False
    if page_looks_like_spam(url, text):
        return False
    blob = (text or "").lower()
    if len(blob) < 80:
        return False
    if re.search(r"domain is for sale|buy this domain|parked free|coming soon", blob):
        return False
    stem = stem_company_name(name)
    tokens = [
        t
        for t in stem.split()
        if len(t) >= 4
        and t
        not in {
            "limited",
            "therapeutics",
            "therapeutic",
            "biotech",
            "pharma",
            "pharmaceuticals",
            "holdings",
            "group",
            "company",
            "sciences",
            "research",
        }
    ]
    if not tokens:
        tokens = [t for t in stem.split() if len(t) >= 3][:1]
    # Host or body must echo a distinctive name token
    host_flat = re.sub(r"[^a-z0-9]", "", host)
    name_hit = any(t in host_flat or t in blob for t in tokens)
    if not name_hit:
        return False
    bio_hit = bool(
        re.search(
            r"\b(biotech|therapeut|pharma|clinical|patient|pipeline|oncolog|immun|"
            r"antibody|peptide|oligonucleotide|vaccine|disease|drug|molecule)\b",
            blob,
            re.I,
        )
    )
    return bio_hit


_STAGE_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    ("approved", re.compile(r"\b(approved|marketed|commercial(ly)?\s+available|fda\s+approv)\b", re.I)),
    ("phase3", re.compile(r"\b(phase\s*(iii|3)|pivotal\s+trial)\b", re.I)),
    ("phase2", re.compile(r"\b(phase\s*(ii|2))\b", re.I)),
    ("phase1", re.compile(r"\b(phase\s*(i|1)|first[- ]in[- ]human|fiH)\b", re.I)),
    ("clinical", re.compile(r"\b(clinical[- ]stage|in\s+clinic|clinical\s+development|IND\s+(open|cleared)|CTA)\b", re.I)),
    ("preclinical", re.compile(r"\b(pre[- ]?clinical|in\s+vivo|in\s+vitro|lead\s+optim)\b", re.I)),
    ("discovery", re.compile(r"\b(discovery|early[- ]stage|platform\s+stage|research[- ]stage)\b", re.I)),
]

_INDICATION_LABELS: list[tuple[str, re.Pattern[str]]] = [
    ("Alzheimer's disease", re.compile(r"\balzheimer", re.I)),
    ("Parkinson's disease", re.compile(r"\bparkinson", re.I)),
    ("solid tumors", re.compile(r"\bsolid tumou?rs?\b", re.I)),
    ("hematologic malignancies", re.compile(r"\b(leukemia|lymphoma|myeloma|haematolog|hematolog)\b", re.I)),
    ("oncology", re.compile(r"\b(cancer|oncolog|tumou?r)\b", re.I)),
    ("type 2 diabetes", re.compile(r"\b(type\s*2\s*diabetes|t2d)\b", re.I)),
    ("obesity", re.compile(r"\bobesit", re.I)),
    ("heart failure", re.compile(r"\bheart\s+failure\b", re.I)),
    ("CKD", re.compile(r"\b(chronic\s+kidney|ckd)\b", re.I)),
    ("IBD", re.compile(r"\b(ibd|crohn|ulcerative\s+colitis)\b", re.I)),
    ("psoriasis", re.compile(r"\bpsoria", re.I)),
    ("atopic dermatitis", re.compile(r"\batopic\s+dermat", re.I)),
    ("multiple sclerosis", re.compile(r"\bmultiple\s+sclerosis|\bms\b", re.I)),
    ("NASH/MASH", re.compile(r"\b(nash|mash|masld)\b", re.I)),
]

_PERSON_NAME = r"([A-Z][a-z]+(?:\s+[A-Z][a-z.\-]+){0,3})"
_ROLE_TITLE = (
    r"(?:Co-?Founder|Founder|CEO|Chief Executive Officer|CSO|Chief Scientific Officer|"
    r"CTO|Chief Technology Officer|CMO|Chief Medical Officer|COO|Chief Operating Officer|"
    r"Technology Officer|Clinical Development(?:\s*&\s*Business)?\s*Manager|"
    r"Business Manager|Senior Researcher|Medical specialist|"
    r"Chairman|Chair|President|Managing Director|Scientific Advisor)"
)

_PERSON_BIO = re.compile(
    r"(?:"
    # "Francesca Pischedda Technology Officer …"
    r"^[A-ZÀ-ÖØ-Ý][\w'`.-]+\s+[A-ZÀ-ÖØ-Ý][\w'`.-]+(?:\s+[A-ZÀ-ÖØ-Ý][\w'`.-]+)?\s+"
    r"(?:Technology Officer|Clinical Development|Business Manager|Senior Researcher|"
    r"Medical specialist|Chief (?:Executive|Scientific|Technology|Medical|Operating) Officer|"
    r"Managing Director|Scientific Advisor)\b"
    r"|"
    r"\b(?:Technology Officer|Clinical Development(?:\s*&\s*Business)?\s*Manager|"
    r"Business Manager|Senior Researcher|Medical specialist|"
    r"Chief (?:Executive|Scientific|Technology|Medical|Operating) Officer)\b"
    r")",
    re.I,
)


def looks_like_person_bio(text: str) -> bool:
    """True when a scrape sentence is a team/CV blurb, not disease/tech copy."""
    t = re.sub(r"\s+", " ", text or "").strip()
    if len(t) < 12:
        return False
    return bool(_PERSON_BIO.search(t))


def _clean_sentence(s: str, *, max_len: int = 320) -> str:
    s = re.sub(r"\s+", " ", (s or "")).strip(" ·|-")
    if len(s) > max_len:
        s = s[: max_len - 1].rstrip() + "…"
    return s


def _is_legal_name_echo(sentence: str, company_name: str = "") -> bool:
    """True when the sentence is (basically) the legal company name."""
    if not company_name or not sentence:
        return False
    a = re.sub(r"[^a-z0-9]+", " ", sentence.casefold()).strip()
    b = re.sub(r"[^a-z0-9]+", " ", company_name.casefold()).strip()
    if not a or not b:
        return False
    if a == b or a.startswith(b) or b.startswith(a):
        return True
    # Stemmed equality (drop Ltd / S.r.l. noise)
    return stem_company_name(sentence) == stem_company_name(company_name) and bool(
        stem_company_name(company_name)
    )


def _sentence_is_usable(sentence: str, *, company_name: str = "") -> bool:
    """Gate 1.5 — reject legal-name echoes, nav chrome, short / verbless scraps."""
    s = _clean_sentence(sentence, max_len=400)
    if len(s) < 40:
        return False
    if PROFILE_BOILERPLATE_RE.search(s):
        return False
    if _is_legal_name_echo(s, company_name):
        return False
    if not _SENTENCE_VERB_RE.search(s):
        return False
    return True


def _pick_sentence(
    blob: str,
    pattern: re.Pattern[str],
    *,
    max_len: int = 320,
    company_name: str = "",
) -> str | None:
    """Return a usable matching sentence, or None (never legal name / first chunk)."""
    chunks = re.split(r"(?<=[.!?])\s+| · ", blob or "")
    scored: list[tuple[int, str]] = []
    for c in chunks:
        c = _clean_sentence(c, max_len=max_len)
        if len(c) < 40 or len(c) > max_len:
            continue
        if not _sentence_is_usable(c, company_name=company_name):
            continue
        if looks_like_person_bio(c):
            continue
        # Job-title "Technology Officer" must not count as product technology.
        if re.search(r"\btechnology\s+officer\b", c, re.I) and not re.search(
            r"\b(platform|modality|hydrogel|matrix|matrices|nanoparticle|delivery|"
            r"antibody|oligonucleotide|gene\s+therap|cell\s+therap|alginate)\b",
            c,
            re.I,
        ):
            continue
        if not pattern.search(c):
            continue
        # Prefer product-science sentences over problem/marketing copy.
        bonus = 0
        if re.search(
            r"\b(hydrogels?|idrogel|matrices|matrici|\bmatrix\b|alginate|alginati|"
            r"nanoparticle|platform|conjugate|oligonucleotide|antibody|delivery|"
            r"engineered|xeno-?free|biocompatib)\b",
            c,
            re.I,
        ):
            bonus -= 80
        if re.search(r"\b(fail to|the problem|why now|learn more|cell-matrix interactions)\b", c, re.I):
            bonus += 120
        scored.append((len(c) + bonus, c))
    if not scored:
        return None
    scored.sort(key=lambda x: x[0])
    return scored[0][1]


def detect_development_stage(text: str) -> str:
    blob = text or ""
    for stage, pat in _STAGE_PATTERNS:
        if pat.search(blob):
            return stage
    return "unknown"


def extract_indications_list(text: str, *, limit: int = 6) -> list[str]:
    blob = text or ""
    out: list[str] = []
    for label, pat in _INDICATION_LABELS:
        if pat.search(blob) and label not in out:
            out.append(label)
        if len(out) >= limit:
            break
    return out


def extract_people(text: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Return (founders, team) with light role parsing from About/Team copy."""
    blob = text or ""
    founders: list[dict[str, Any]] = []
    team: list[dict[str, Any]] = []
    seen: set[str] = set()

    def add(person: dict[str, Any], *, founder: bool) -> None:
        name = re.sub(r"\s+", " ", str(person.get("name") or "")).strip(" ,;")
        if len(name) < 4 or len(name) > 60:
            return
        if re.search(r"\b(Limited|Ltd|Inc|Corp|Company|Therapeutics|Biotech)\b", name):
            return
        key = name.casefold()
        if key in seen:
            return
        seen.add(key)
        person = {**person, "name": name, "founder": bool(founder or person.get("founder"))}
        if person["founder"]:
            founders.append(person)
        team.append(person)

    # "Jane Doe, CEO" / "CEO Jane Doe"
    for m in re.finditer(
        rf"(?P<name>{_PERSON_NAME})\s*[,–—-]\s*(?P<role>{_ROLE_TITLE})",
        blob,
    ):
        role = m.group("role")
        add({"name": m.group("name"), "role": role}, founder=bool(re.search(r"founder", role, re.I)))
    for m in re.finditer(
        rf"(?P<role>{_ROLE_TITLE})\s+(?P<name>{_PERSON_NAME})",
        blob,
    ):
        role = m.group("role")
        add({"name": m.group("name"), "role": role}, founder=bool(re.search(r"founder", role, re.I)))
    for m in re.finditer(
        rf"(?:co-?founded|founded)\s+by\s+{_PERSON_NAME}(?:\s+and\s+{_PERSON_NAME})?",
        blob,
        re.I,
    ):
        for g in m.groups():
            if g:
                add({"name": g, "role": "Founder", "founder": True}, founder=True)

    return founders[:8], team[:12]


def extract_investments(text: str) -> tuple[list[dict[str, Any]], list[str], str]:
    """Return (rounds, flat investors, totalRaised hint)."""
    blob = text or ""
    rounds: list[dict[str, Any]] = []
    investors: list[str] = []

    for m in re.finditer(
        r"(?:raised|raising|closes?|secured|announced)\s+"
        r"(?:a\s+)?"
        r"(?P<amount>(?:US\$|\$|€|£)\s?[\d.,]+\s*(?:million|billion|m|bn|M|B)?|"
        r"[\d.,]+\s*(?:million|billion)\s*(?:USD|EUR|GBP|dollars|euros)?)"
        r"(?:\s+(?:in|via|through)\s+(?:a\s+)?(?P<round>seed|pre-?seed|series\s*[A-D]|extension|bridge))?",
        blob,
        re.I,
    ):
        rounds.append(
            {
                "amount": _clean_sentence(m.group("amount"), max_len=40),
                "round": _clean_sentence(m.group("round") or "", max_len=24) or None,
                "investors": [],
            }
        )

    for m in re.finditer(
        r"(?:backed by|investors?(?:\s+include)?|led by|with participation from)\s+"
        r"([A-Z][\w.&'\-]+(?:\s+[A-Z][\w.&'\-]+){0,4}(?:\s*(?:,|and|&)\s*[A-Z][\w.&'\-]+(?:\s+[A-Z][\w.&'\-]+){0,3}){0,4})",
        blob,
    ):
        chunk = m.group(1)
        parts = re.split(r"\s*(?:,| and | & )\s*", chunk)
        for p in parts:
            p = _clean_sentence(p, max_len=48)
            if len(p) < 3 or p.casefold() in {x.casefold() for x in investors}:
                continue
            if re.search(r"\b(Ltd|Limited|Inc|Company|Therapeutics)\b", p):
                # company name collision — skip
                continue
            investors.append(p)
            if len(investors) >= 12:
                break

    if rounds and investors and not rounds[0].get("investors"):
        rounds[0]["investors"] = investors[:6]

    total = rounds[0]["amount"] if rounds else ""
    return rounds[:6], investors[:12], total


def extract_company_profile(
    text: str,
    *,
    vertical: str = "",
    indication_en: str = "",
    company_name: str = "",
) -> dict[str, Any]:
    """Heuristic structured profile from homepage / about text.

    technology / valueProposition are None when no valid sentence is found —
    never the legal name, never the first document chunk, never nav chrome.
    """
    blob = text or ""
    stage = detect_development_stage(blob)
    indications = extract_indications_list(blob)
    if indication_en and indication_en not in indications:
        # Keep short disease cue as first indication when list empty-ish
        short = indication_en if len(indication_en) < 80 else ""
        if short and not indications:
            indications = [short]

    tech = _pick_sentence(
        blob,
        re.compile(
            r"\b(platform|modality|antibody|ADC|oligonucleotide|mRNA|siRNA|"
            r"LNP|lipid|conjugate|gene\s+therap|cell\s+therap|nanoparticle|PROTAC|"
            r"delivery|engineered|proprietary|hydrogels?|idrogel|"
            r"\bmatrices\b|\bmatrici\b|\bmatrix\b(?!\s+interactions)|alginate|alginati|"
            r"extracellular\s+matric|"
            # bare "technology" only when not a job title
            r"(?<!officer\s)(?<!chief\s)technology(?!\s+officer))\b",
            re.I,
        ),
        company_name=company_name,
    )
    if tech and (looks_like_person_bio(tech) or PROFILE_BOILERPLATE_RE.search(tech)):
        tech = None
    value_prop = _pick_sentence(
        blob,
        re.compile(
            r"\b(mission|we\s+(?:are|develop|discover|build|advance)|dedicated to|"
            r"focused on|our\s+(?:approach|goal|vision)|transform|patients?\s+with)\b",
            re.I,
        ),
        company_name=company_name,
    )
    # No first-chunk / legal-name fallback — leave empty when no valid sentence.

    ip_summary = _pick_sentence(
        blob,
        re.compile(
            r"\b(patent|IP\b|intellectual\s+property|proprietary|freedom\s+to\s+operate|"
            r"patent\s+portfolio|exclusive\s+licen[cs]e)\b",
            re.I,
        ),
        company_name=company_name,
    )

    founders, team = extract_people(blob)
    rounds, investors, total_raised = extract_investments(blob)
    ta = vertical if vertical and vertical not in ("platform", "unknown") else ""

    return {
        "developmentStage": stage,
        "therapeuticArea": ta,
        "indications": indications,
        "valueProposition": {"en": value_prop, "it": value_prop} if value_prop else None,
        "technology": {"en": tech, "it": tech} if tech else None,
        "ipSummary": {"en": ip_summary, "it": ip_summary} if ip_summary else None,
        "founders": founders,
        "team": team,
        "investments": rounds,
        "investors": investors,
        "totalRaised": total_raised or None,
    }


def _hit_from_text(name: str, text: str, *, website: str | None, discovery: str, tried: list[str]) -> dict[str, Any]:
    vertical, vertical_source = classify_vertical_decision(f"{name} {text}")
    ind = indication_from_text(text)
    profile = extract_company_profile(
        text, vertical=vertical, indication_en=ind, company_name=name
    )
    return {
        "website": website,
        "webText": (text or "")[:4000],
        "vertical": vertical,
        "verticalSource": vertical_source,
        "indicationEn": ind,
        "discovery": discovery,
        "tried": tried[:8],
        "profile": profile,
    }


def probe_website(
    name: str,
    known_url: str | None = None,
    *,
    desk_country: str | None = None,
) -> dict[str, Any]:
    """Return website URL + page text + vertical/indication + structured profile.

    When ``desk_country`` is ``it``/``uk``, pages whose contact HQ is clearly in
    another country (e.g. Spain for an Italian registry newco) are rejected so
    we do not attach foreign biotech brands to the wrong desk row.
    """
    tried: list[str] = []
    rejected: dict[str, Any] | None = None

    def _reject_payload(website: str | None, hq: str | None) -> dict[str, Any]:
        vert, vsrc = classify_vertical_decision(name)
        return {
            "website": None,
            "webText": "",
            "vertical": vert,
            "verticalSource": vsrc,
            "indicationEn": "",
            "discovery": f"rejected_hq:{hq or 'other'}",
            "tried": tried[:8],
            "rejectedWebsite": website,
            "rejectedHqCountry": hq,
            "profile": extract_company_profile(
                name, vertical=vert, company_name=name
            ),
        }

    def _accept(text: str, website: str | None, discovery: str) -> dict[str, Any] | None:
        nonlocal rejected
        if website and page_looks_like_spam(website, text or ""):
            vert, vsrc = classify_vertical_decision(name)
            rejected = {
                "website": None,
                "webText": "",
                "vertical": vert,
                "verticalSource": vsrc,
                "indicationEn": "",
                "discovery": "rejected_spam",
                "tried": tried[:8],
                "rejectedWebsite": website,
                "rejectedHqCountry": None,
                "profile": extract_company_profile(
                    name, vertical=vert, company_name=name
                ),
            }
            return None
        if desk_country and text and not website_matches_desk_country(desk_country, text):
            rejected = _reject_payload(website, infer_website_hq_country(text))
            return None
        return _hit_from_text(name, text, website=website, discovery=discovery, tried=tried)

    # 0) Known URL from registry CSV (startup innovative «sito internet»)
    if known_url:
        url = known_url.strip()
        if url and not re.match(r"^https?://", url, re.I):
            url = "https://" + url.lstrip("/")
        tried.append(url)
        code, final, body = _http_get(url)
        if code and 200 <= code < 400 and body and len(body) > 200:
            text = html_to_text(body)
            accepted = _accept(text, final or url, "known_url")
            if accepted is not None:
                return accepted

    # 1) Domain guesses
    for host in guess_domains(name):
        for scheme in ("https://", "http://"):
            url = scheme + host
            tried.append(url)
            code, final, body = _http_get(url)
            if code and 200 <= code < 400 and body and len(body) > 400:
                text = html_to_text(body)
                if not page_is_relevant(name, final or url, text):
                    continue
                accepted = _accept(text, final or url, "domain_guess")
                if accepted is not None:
                    return accepted
            time.sleep(0.12)

    # 2) DuckDuckGo
    link = ddg_first_website(name)
    if link:
        tried.append(link)
        code, final, body = _http_get(link)
        if code and 200 <= code < 400 and body:
            text = html_to_text(body)
            if page_is_relevant(name, final or link, text):
                accepted = _accept(text, final or link, "duckduckgo")
                if accepted is not None:
                    return accepted

    if rejected is not None:
        rejected["tried"] = tried[:8]
        return rejected

    vert, vsrc = classify_vertical_decision(name)
    return {
        "website": None,
        "webText": "",
        "vertical": vert,
        "verticalSource": vsrc,
        "indicationEn": "",
        "discovery": "none",
        "tried": tried[:8],
        "profile": extract_company_profile(name, vertical=vert, company_name=name),
    }
