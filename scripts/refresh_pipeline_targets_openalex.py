#!/usr/bin/env python3
"""
Replace thin in_development targets with OpenAlex-backed promising pipeline targets:
  - concise pathway + research summary (from top UK/IT papers)
  - UK/IT researcher deskLinks (name, institute, focus paper)
  - inject people into scout lanes for deep-dive

Keeps status=used targets; enriches them with deskLinks too.

Usage:
  py -u scripts/refresh_pipeline_targets_openalex.py --indication "Multiple sclerosis"
  py -u scripts/refresh_pipeline_targets_openalex.py
"""
from __future__ import annotations

import argparse
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SHEET = ROOT / "desktop-ui" / "src" / "sheet"
TARGET_MAP = SHEET / "top5IndicationTargetMap.json"
SCOUT = SHEET / "nextGenScoutDataset.json"
LANE_MAP = SHEET / "top5IndicationLaneMap.json"

UA = "SuperNovaDesk/1.0 (mailto:supernova-desk@proton.me)"

# Promising pipeline / next-gen targets per LOE indication (desk seeds → OpenAlex enrich)
PIPELINE: dict[str, list[dict]] = {
    "Multiple sclerosis": [
        {
            "id": "btk-cns",
            "name": "BTK (CNS-penetrant)",
            "pathway": "B-cell and microglial signalling inside the CNS",
            "keywords": ["btk", "fenebrutinib", "tolebrutinib", "bruton", "microglia", "multiple sclerosis"],
            "stage": "clinical_human",
        },
        {
            "id": "cd40l-ms",
            "name": "CD40 / CD40L",
            "pathway": "Co-stimulation axis driving autoimmune B–T collaboration",
            "keywords": ["cd40", "cd40l", "frexalimab", "multiple sclerosis"],
            "stage": "clinical_human",
        },
        {
            "id": "remyelination",
            "name": "Remyelination / OPC repair",
            "pathway": "Oligodendrocyte precursor differentiation → myelin repair",
            "keywords": ["remyelination", "oligodendrocyte", "opc", "lingo", "clemastine", "multiple sclerosis"],
            "stage": "clinical_human",
        },
        {
            "id": "tyk2-ms",
            "name": "TYK2 / JAK–STAT (MS)",
            "pathway": "Cytokine signalling modulating adaptive immunity in MS",
            "keywords": ["tyk2", "jak", "deucravacitinib", "multiple sclerosis"],
            "stage": "in_vivo",
        },
    ],
    "Alzheimer's disease": [
        {
            "id": "brainshuttle-abeta",
            "name": "Brainshuttle / TfR-shuttled anti-amyloid",
            "pathway": "BBB shuttle → deeper amyloid clearance at lower peripheral dose",
            "keywords": ["brainshuttle", "transferrin", "trontinemab", "amyloid", "alzheimer"],
            "stage": "clinical_human",
        },
        {
            "id": "anti-tau",
            "name": "Anti-tau (mAb / ASO)",
            "pathway": "Pathological tau spread and synaptic toxicity",
            "keywords": ["tau", "mapt", "antisense", "alzheimer", "neurofibrillary"],
            "stage": "clinical_human",
        },
        {
            "id": "trem2-microglia",
            "name": "TREM2 / microglia modulators",
            "pathway": "Microglial activation state → amyloid / tau handling",
            "keywords": ["trem2", "microglia", "alzheimer"],
            "stage": "clinical_human",
        },
    ],
    "Parkinson's / synucleinopathies": [
        {
            "id": "asyn",
            "name": "α-synuclein",
            "pathway": "Pathogenic synuclein aggregation and spread",
            "keywords": ["synuclein", "alpha-synuclein", "parkinson", "lewy"],
            "stage": "clinical_human",
        },
        {
            "id": "lrrk2",
            "name": "LRRK2",
            "pathway": "Kinase signalling in genetic and idiopathic PD",
            "keywords": ["lrrk2", "parkinson"],
            "stage": "clinical_human",
        },
        {
            "id": "gba",
            "name": "GBA / GCase",
            "pathway": "Lysosomal glucocerebrosidase → synuclein clearance",
            "keywords": ["gba", "glucocerebrosidase", "parkinson"],
            "stage": "clinical_human",
        },
    ],
    "Other neurodegeneration": [
        {
            "id": "sod1-c9",
            "name": "SOD1 / C9orf72 (ALS)",
            "pathway": "Genetic ALS drivers — ASO / gene-targeted approaches",
            "keywords": ["sod1", "c9orf72", "als", "antisense"],
            "stage": "clinical_human",
        },
        {
            "id": "htt",
            "name": "HTT lowering",
            "pathway": "Huntingtin knockdown / splicing modulation",
            "keywords": ["huntingtin", "htt", "huntington"],
            "stage": "clinical_human",
        },
    ],
    "Schizophrenia and bipolar": [
        {
            "id": "m1m4",
            "name": "M1/M4 muscarinic (xanomeline-type)",
            "pathway": "Non-dopaminergic psychosis control via muscarinic agonism",
            "keywords": ["muscarinic", "xanomeline", "cobenfy", "schizophrenia", "m1", "m4"],
            "stage": "clinical_human",
        },
        {
            "id": "taar1",
            "name": "TAAR1",
            "pathway": "Trace-amine receptor modulation of monoamine circuits",
            "keywords": ["taar1", "schizophrenia", "ulotaront"],
            "stage": "clinical_human",
        },
    ],
    "Major depression": [
        {
            "id": "nmda-rapid",
            "name": "NMDA / rapid-acting antidepressants",
            "pathway": "Glutamatergic rapid antidepressant mechanisms",
            "keywords": ["ketamine", "esketamine", "nmda", "depression", "rapid"],
            "stage": "clinical_human",
        },
        {
            "id": "orexin-mdd",
            "name": "Orexin / novel monoamine paths",
            "pathway": "Adjunct / novel pathways beyond SERT",
            "keywords": ["orexin", "depression", "antidepressant", "novel"],
            "stage": "clinical_human",
        },
    ],
    "Immuno-oncology (PD-1/PD-L1)": [
        {
            "id": "vegf-pd1",
            "name": "PD-1 × VEGF bispecific",
            "pathway": "Dual checkpoint + anti-angiogenic in one molecule",
            "keywords": ["ivonescimab", "bispecific", "pd-1", "vegf", "nsclc"],
            "stage": "clinical_human",
        },
        {
            "id": "pd1-adc",
            "name": "ADC + IO combinations",
            "pathway": "Payload cytotoxicity with checkpoint synergy",
            "keywords": ["adc", "trop2", "pd-1", "immunotherapy"],
            "stage": "clinical_human",
        },
    ],
    "EGFR-mutant NSCLC": [
        {
            "id": "egfr-c797s",
            "name": "4th-gen EGFR / C797S",
            "pathway": "Resistance mutations beyond T790M",
            "keywords": ["egfr", "c797s", "osimertinib", "resistance", "nsclc"],
            "stage": "clinical_human",
        },
        {
            "id": "met-egfr",
            "name": "MET / EGFR bispecific & ADCs",
            "pathway": "Bypass resistance and HER3/TROP2 payload strategies",
            "keywords": ["met", "amivantamab", "her3", "trop2", "egfr", "nsclc"],
            "stage": "clinical_human",
        },
    ],
    "Multiple myeloma": [
        {
            "id": "bcma",
            "name": "BCMA CAR-T / bispecifics",
            "pathway": "BCMA-directed cellular and T-cell engagers",
            "keywords": ["bcma", "car-t", "teclistamab", "ciltacabtagene", "myeloma"],
            "stage": "clinical_human",
        },
        {
            "id": "gprc5d",
            "name": "GPRC5D",
            "pathway": "Alternative myeloma surface antigen post-BCMA",
            "keywords": ["gprc5d", "talquetamab", "myeloma"],
            "stage": "clinical_human",
        },
    ],
    "HR+ breast cancer": [
        {
            "id": "oral-serd",
            "name": "Oral SERD / CERAN / PROTAC ER",
            "pathway": "Next-gen ER degradation beyond fulvestrant",
            "keywords": ["serd", "elacestrant", "camizestrant", "estrogen receptor", "breast"],
            "stage": "clinical_human",
        },
        {
            "id": "pi3k-akt",
            "name": "PI3K / AKT / CDK2",
            "pathway": "Resistance nodes after CDK4/6",
            "keywords": ["pi3k", "akt", "capivasertib", "cdk2", "breast cancer"],
            "stage": "clinical_human",
        },
    ],
    "Atopic dermatitis, asthma, COPD": [
        {
            "id": "ox40",
            "name": "OX40 / OX40L",
            "pathway": "T-cell co-stimulation in type-2 and broader AD",
            "keywords": ["ox40", "ox40l", "amlitelimab", "rocatinlimab", "atopic"],
            "stage": "clinical_human",
        },
        {
            "id": "il31-tslp",
            "name": "IL-31R / TSLP",
            "pathway": "Itch and epithelial alarmin pathways",
            "keywords": ["il-31", "nemolizumab", "tslp", "tezepelumab", "atopic", "asthma"],
            "stage": "clinical_human",
        },
    ],
    "Psoriasis and psoriatic arthritis": [
        {
            "id": "il23-oral",
            "name": "Oral IL-23 pathway (TYK2 / peptide)",
            "pathway": "Oral alternatives to injectable IL-23/17 biologics",
            "keywords": ["tyk2", "deucravacitinib", "icotrokinra", "il-23", "psoriasis"],
            "stage": "clinical_human",
        },
        {
            "id": "il17af",
            "name": "IL-17A/F dual",
            "pathway": "Broader IL-17 axis blockade (bimekizumab class)",
            "keywords": ["bimekizumab", "il-17", "psoriasis"],
            "stage": "clinical_human",
        },
    ],
    "Lupus": [
        {
            "id": "ifnar",
            "name": "Type I IFN receptor",
            "pathway": "IFN signature blockade in SLE",
            "keywords": ["anifrolumab", "interferon", "sle", "lupus"],
            "stage": "clinical_human",
        },
        {
            "id": "cd19-car-sle",
            "name": "CD19 CAR-T / deep B-cell depletion",
            "pathway": "Immune reset in refractory SLE / LN",
            "keywords": ["cd19", "car-t", "lupus", "sle", "b-cell"],
            "stage": "clinical_human",
        },
    ],
    "Rheumatoid arthritis": [
        {
            "id": "jak-next",
            "name": "Next-gen JAK / TYK2 selective",
            "pathway": "Narrower cytokine signalling with improved safety",
            "keywords": ["jak", "tyk2", "rheumatoid", "arthritis"],
            "stage": "clinical_human",
        },
        {
            "id": "gmcsf-ra",
            "name": "GM-CSF / novel biologics",
            "pathway": "Alternative cytokine nodes beyond TNF/IL-6",
            "keywords": ["gm-csf", "otilimab", "rheumatoid"],
            "stage": "clinical_human",
        },
    ],
    "Atrial fibrillation and VTE": [
        {
            "id": "fxia",
            "name": "Factor XIa",
            "pathway": "Anticoagulation with lower bleed vs FXa (class still contested)",
            "keywords": ["factor xi", "fxia", "asundexian", "milvexian", "anticoagulant"],
            "stage": "clinical_human",
        },
    ],
    "Diabetes, heart failure, kidney (SGLT2)": [
        {
            "id": "incretin-hf",
            "name": "Incretin dual/triple in cardio-renal",
            "pathway": "GLP-1 / GIP / glucagon beyond pure SGLT2 cardiorenal",
            "keywords": ["glp-1", "tirzepatide", "heart failure", "ckd", "incretin"],
            "stage": "clinical_human",
        },
        {
            "id": "mr-finerenone",
            "name": "Non-steroidal MRA",
            "pathway": "Cardiorenal protection with distinct AE profile",
            "keywords": ["finerenone", "mineralocorticoid", "ckd", "heart failure"],
            "stage": "clinical_human",
        },
    ],
    "ATTR amyloidosis": [
        {
            "id": "ttr-silencer-next",
            "name": "Next TTR silencers / gene edit",
            "pathway": "Deeper / earlier TTR knockdown including CRISPR paths",
            "keywords": ["transthyretin", "ttr", "vutrisiran", "eplontersen", "crispr", "attr"],
            "stage": "clinical_human",
        },
        {
            "id": "ttr-depleter",
            "name": "TTR amyloid depleters (mAb)",
            "pathway": "Clear deposited ATTR fibrils",
            "keywords": ["attr", "amyloid", "depleter", "coramitug", "ni006"],
            "stage": "clinical_human",
        },
    ],
    "Hypercholesterolaemia": [
        {
            "id": "angptl3",
            "name": "ANGPTL3",
            "pathway": "Triglyceride and LDL pathway orthogonal to PCSK9",
            "keywords": ["angptl3", "evinacumab", "hypercholesterolaemia"],
            "stage": "clinical_human",
        },
        {
            "id": "lp-a",
            "name": "Lp(a) lowering (ASO / siRNA)",
            "pathway": "Residual CV risk from lipoprotein(a)",
            "keywords": ["lipoprotein(a)", "lp(a)", "pelacarsen", "olpasiran"],
            "stage": "clinical_human",
        },
    ],
    "Pulmonary hypertension": [
        {
            "id": "activin-pah",
            "name": "Activin / ActRII (sotatercept axis)",
            "pathway": "Remodelling path beyond vasodilators",
            "keywords": ["sotatercept", "activin", "pah", "pulmonary hypertension"],
            "stage": "clinical_human",
        },
    ],
    "Type 2 diabetes": [
        {
            "id": "oral-glp1",
            "name": "Oral small-molecule GLP-1",
            "pathway": "Non-peptide GLP-1R agonists (orforglipron class)",
            "keywords": ["orforglipron", "oral glp", "diabetes", "glp-1"],
            "stage": "clinical_human",
        },
        {
            "id": "dual-triple",
            "name": "GIP/GLP-1 / triple agonists",
            "pathway": "Multi-incretin agonism for glycaemic + weight endpoints",
            "keywords": ["tirzepatide", "retatrutide", "gip", "glp-1", "diabetes"],
            "stage": "clinical_human",
        },
    ],
    "Obesity": [
        {
            "id": "triple-agonist",
            "name": "Triple agonists (GLP/GIP/GCG)",
            "pathway": "Maximal incretin + glucagon for weight loss",
            "keywords": ["retatrutide", "triple agonist", "obesity"],
            "stage": "clinical_human",
        },
        {
            "id": "amylin",
            "name": "Amylin / CagriSema-type",
            "pathway": "Satiety pathway combinations with GLP-1",
            "keywords": ["amylin", "cagrilintide", "obesity", "maritide"],
            "stage": "clinical_human",
        },
    ],
}

OA_TO_DESK: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"university college london|ucl\b", re.I), "UCL Queen Square · UK DRI"),
    (re.compile(r"university of oxford|oxford university", re.I), "University of Oxford · Nuffield NDCN"),
    (re.compile(r"university of cambridge|cambridge university", re.I), "University of Cambridge · Clinical Neurosciences"),
    (re.compile(r"king.?s college london", re.I), "King's College London · IoPPN"),
    (re.compile(r"university of edinburgh|edinburgh university", re.I), "University of Edinburgh · MS Centre"),
    (re.compile(r"italiano di tecnologia|\biit\b", re.I), "IIT, Genova e Rovereto"),
    (re.compile(r"university of milan|universit[aà] degli studi di milano|statale di milano", re.I), "Università degli Studi di Milano"),
    (re.compile(r"san raffaele", re.I), "San Raffaele, Milano"),
    (re.compile(r"mario negri", re.I), "Mario Negri, Milano e Bergamo"),
    (re.compile(r"university of padua|universit[aà] (degli studi )?di padova", re.I), "Università di Padova"),
    (re.compile(r"university of pisa|universit[aà] (degli studi )?di pisa", re.I), "Università di Pisa"),
    (re.compile(r"imperial college", re.I), "Imperial College · NHLI"),
    (re.compile(r"francis crick", re.I), "Francis Crick Institute"),
    (re.compile(r"university of manchester", re.I), "University of Manchester"),
    (re.compile(r"university of birmingham", re.I), "University of Birmingham"),
    (re.compile(r"queen mary|bart.?s", re.I), "Queen Mary University of London"),
    (re.compile(r"university of glasgow", re.I), "University of Glasgow"),
    (re.compile(r"sapienza|universit[aà] di roma", re.I), "Sapienza Università di Roma"),
    (re.compile(r"universit[aà] di torino|university of turin", re.I), "Università di Torino"),
    (re.compile(r"universit[aà] di bologna|university of bologna", re.I), "Università di Bologna"),
    (re.compile(r"humanitas", re.I), "Humanitas University / IRCCS"),
    (re.compile(r"istituto superiore di sanit|iss\b", re.I), "Istituto Superiore di Sanità"),
    (re.compile(r"newcastle university", re.I), "Newcastle University"),
    (re.compile(r"university of southampton", re.I), "University of Southampton"),
]

COUNTRY = {"GB": "uk", "IT": "it"}


def log(msg: str) -> None:
    try:
        print(msg, flush=True)
    except UnicodeEncodeError:
        print(msg.encode("ascii", "replace").decode("ascii"), flush=True)


def http_get(url: str, retries: int = 8) -> dict | list | None:
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=45) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as e:
            if e.code == 429:
                wait = min(90, 5 * (2**attempt))
                log(f"  429 backoff {wait}s")
                time.sleep(wait)
                continue
            log(f"  HTTP {e.code}")
            return None
        except Exception as e:
            log(f"  err {e}")
            time.sleep(2)
    return None


def map_inst(oa_name: str) -> str | None:
    for rx, desk in OA_TO_DESK:
        if rx.search(oa_name or ""):
            return desk
    return None


def invert_abstract(inv: dict | None) -> str:
    if not inv:
        return ""
    try:
        # OpenAlex inverted index: {word: [positions]}
        size = max((max(pos) for pos in inv.values() if pos), default=-1) + 1
        if size <= 0:
            return ""
        words = [""] * size
        for w, positions in inv.items():
            for p in positions:
                if 0 <= p < size:
                    words[p] = w
        return " ".join(words)
    except Exception:
        return ""


def query_works(indication: str, keywords: list[str], per_page: int = 35) -> list[dict]:
    q_bits = [indication.split("(")[0].strip()]
    for k in keywords[:5]:
        if len(k) >= 3:
            q_bits.append(k)
    q = " ".join(dict.fromkeys(q_bits))
    filt = "institutions.country_code:GB|IT,from_publication_date:2018-01-01,type:article|review"
    url = (
        "https://api.openalex.org/works?"
        + urllib.parse.urlencode(
            {
                "search": q,
                "filter": filt,
                "per_page": str(per_page),
                "sort": "cited_by_count:desc",
            }
        )
    )
    data = http_get(url)
    time.sleep(0.3)
    if not isinstance(data, dict):
        return []
    return list(data.get("results") or [])


def build_summary(works: list[dict], target_name: str, pathway: str, max_papers: int = 4) -> str:
    """Desk-style summary from top OpenAlex titles + abstract snippets."""
    bits: list[str] = []
    if pathway:
        bits.append(pathway.rstrip(".") + ".")
    used = 0
    for w in works:
        title = (w.get("title") or "").strip()
        if not title:
            continue
        abs_txt = invert_abstract(w.get("abstract_inverted_index"))
        snip = ""
        if abs_txt:
            # first sentence-ish
            snip = re.split(r"(?<=[.!?])\s+", abs_txt.strip())[0][:220]
        cites = w.get("cited_by_count") or 0
        year = ""
        try:
            year = str((w.get("publication_year") or ""))
        except Exception:
            pass
        line = f"{title}"
        if year:
            line += f" ({year}"
            if cites:
                line += f", {cites} cit"
            line += ")"
        elif cites:
            line += f" ({cites} cit)"
        if snip and snip.lower() not in title.lower():
            line += f" — {snip}"
        bits.append(line)
        used += 1
        if used >= max_papers:
            break
    if used == 0:
        return (
            f"{pathway.rstrip('.')}. OpenAlex UK/IT literature sparse for «{target_name}» "
            f"— treat as early / under-published in GB+IT academic set."
        )
    return " ".join(bits)[:900]


def authors_from_works(works: list[dict], keywords: list[str], limit: int = 10) -> list[dict]:
    scores: dict[str, dict] = {}
    for w in works:
        title = (w.get("title") or "").lower()
        kw_hit = any(k.lower() in title for k in keywords if len(k) >= 3)
        for auth in w.get("authorships") or []:
            author = auth.get("author") or {}
            name = (author.get("display_name") or "").strip()
            if not name or len(name) < 4:
                continue
            desk = None
            country = None
            for inst in auth.get("institutions") or []:
                cc = (inst.get("country_code") or "").upper()
                if cc not in COUNTRY:
                    continue
                mapped = map_inst(inst.get("display_name") or "")
                if mapped:
                    desk = mapped
                    country = COUNTRY[cc]
                    break
                # fallback: keep unmapped GB/IT institute display name
                if not desk and cc in COUNTRY:
                    raw = (inst.get("display_name") or "").strip()
                    if raw and len(raw) > 4:
                        desk = raw[:80]
                        country = COUNTRY[cc]
            if not desk:
                continue
            key = f"{name.lower()}::{desk.lower()}"
            row = scores.get(key)
            if not row:
                row = {
                    "name": name,
                    "institute": desk,
                    "country": country,
                    "openalexId": author.get("id") or "",
                    "works": 0,
                    "cited": 0,
                    "focus": "",
                    "kwHits": 0,
                }
                scores[key] = row
            row["works"] += 1
            row["cited"] += int(w.get("cited_by_count") or 0)
            if kw_hit:
                row["kwHits"] += 1
            if not row["focus"] and w.get("title"):
                row["focus"] = (w.get("title") or "")[:140]
    ranked = sorted(
        scores.values(),
        key=lambda r: (r["kwHits"], r["works"], r["cited"]),
        reverse=True,
    )
    return ranked[:limit]


def ensure_lane_person(lane: dict, link: dict, target: dict, indication: str) -> None:
    inst_name = link["institute"]
    supply = lane.setdefault("supply", [])
    node = next((n for n in supply if n.get("institute") == inst_name), None)
    if not node:
        node = {
            "institute": inst_name,
            "country": link.get("country") or "uk",
            "why": {
                "en": f"OpenAlex activity on {indication} pipeline targets.",
                "it": f"Attivita OpenAlex su target pipeline di {indication}.",
            },
            "platforms": ["protein_eng"],
            "groups": [],
            "evidence": {
                "protein_eng": {
                    "people": [],
                    "papers": [],
                    "licenses": [],
                    "patents": [],
                }
            },
        }
        supply.append(node)
    evid = node.setdefault("evidence", {})
    pe = evid.setdefault(
        "protein_eng",
        {"people": [], "papers": [], "licenses": [], "patents": []},
    )
    pe.setdefault("papers", [])
    pe.setdefault("licenses", [])
    pe.setdefault("patents", [])
    people = pe.setdefault("people", [])
    for p in people:
        if (p.get("name") or "").lower() == link["name"].lower():
            focus = p.get("focus") or ""
            tname = target.get("name") or ""
            if tname and tname.lower() not in focus.lower():
                p["focus"] = f"{focus}; {tname}".strip("; ")
            return
    # Do NOT clone the target pathway as a fake "X programme" product for every
    # author — that produces identical empty deep-dive cards. Inject a thin
    # person stub; enrich_thin_openalex_stubs / enrich_openalex_deepdive fills
    # papers, H-index and real products later.
    paper_title = (link.get("focus") or "").strip()
    kw = ", ".join((target.get("keywords") or [])[:6])
    focus = f"{target.get('name')}: {kw}".strip(": ")
    if paper_title:
        focus = f"{focus}. {paper_title}"[:220]
    people.append(
        {
            "name": link["name"],
            "role": "Researcher (OpenAlex)",
            "focus": focus,
            "products": [],
            "correspondingPapers": (
                [{"title": paper_title[:200], "authorRole": "corresponding"}]
                if paper_title
                else []
            ),
            "inventorPatents": [],
            "cvSummary": {
                "en": f"OpenAlex UK/IT author linked to {target.get('name')} on {indication} — dossier pending enrich.",
                "it": f"Autore OpenAlex UK/IT collegato a {target.get('name')} su {indication} — dossier in arricchimento.",
            },
            "openalexId": link.get("openalexId") or "",
        }
    )


def enrich_target(seed: dict, indication: str, per_target: int) -> dict:
    kws = list(seed.get("keywords") or [])
    works = query_works(indication, kws)
    summary = build_summary(works, seed.get("name") or "", seed.get("pathway") or "")
    links = authors_from_works(works, kws, limit=per_target)
    return {
        "id": seed["id"],
        "name": seed["name"],
        "pathway": seed.get("pathway") or "",
        "stage": seed.get("stage") or "clinical_human",
        "status": "in_development",
        "note": summary[:500],
        "summary": summary,
        "source": "openalex",
        "keywords": kws[:16],
        "deskLinks": [
            {
                "name": r["name"],
                "institute": r["institute"],
                "country": r["country"],
                "openalexId": r.get("openalexId") or "",
                "focus": r.get("focus") or "",
                "works": r.get("works") or 0,
            }
            for r in links
        ],
    }


def enrich_used(target: dict, indication: str, per_target: int) -> dict:
    """Keep used target; refresh deskLinks + note from OpenAlex."""
    kws = list(target.get("keywords") or [])
    for tok in re.split(r"[^a-zA-Z0-9]+", target.get("name") or ""):
        if len(tok) >= 3 and tok.lower() not in {x.lower() for x in kws}:
            kws.append(tok.lower())
    works = query_works(indication, kws + [indication.split()[0]])
    summary = build_summary(works, target.get("name") or "", target.get("pathway") or "", max_papers=3)
    links = authors_from_works(works, kws, limit=per_target)
    out = dict(target)
    out["keywords"] = kws[:16]
    if summary and not (out.get("note") or "").startswith("OpenAlex"):
        out["note"] = (out.get("note") or summary[:280])[:500]
    out["summary"] = summary
    out["deskLinks"] = [
        {
            "name": r["name"],
            "institute": r["institute"],
            "country": r["country"],
            "openalexId": r.get("openalexId") or "",
            "focus": r.get("focus") or "",
            "works": r.get("works") or 0,
        }
        for r in links
    ]
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--indication", default="", help="Only this indication")
    ap.add_argument("--per-target", type=int, default=8)
    ap.add_argument("--skip-used", action="store_true", help="Only replace in_development")
    args = ap.parse_args()

    tmap = json.loads(TARGET_MAP.read_text(encoding="utf-8"))
    scout = json.loads(SCOUT.read_text(encoding="utf-8"))
    lane_map = json.loads(LANE_MAP.read_text(encoding="utf-8"))
    lanes_by = {l["id"]: l for l in scout.get("lanes") or []}

    # Update disclaimer
    tmap["disclaimer"] = {
        "en": (
            "Used targets: labelled SoC. In-development targets: OpenAlex UK/IT literature synthesis "
            "(titles/abstracts + affiliated researchers) — research desk, not exhaustive pipeline diligence. "
            "Stage = highest validation level observed for the target class on this indication."
        ),
        "it": (
            "Target in uso: SoC labelled. Target in sviluppo: sintesi letteratura OpenAlex UK/IT "
            "(titoli/abstract + ricercatori affiliati) — research desk, non diligence pipeline esaustiva. "
            "Stage = massimo livello di validazione osservato per la classe di target su questa indicazione."
        ),
    }

    inds = list((tmap.get("byIndication") or {}).keys())
    if args.indication:
        inds = [i for i in inds if i == args.indication]
        if not inds:
            raise SystemExit(f"indication not found: {args.indication}")

    for ind in inds:
        block = tmap["byIndication"][ind]
        used = [t for t in (block.get("targets") or []) if t.get("status") == "used"]
        lane_ids = lane_map.get(ind) or []
        log(f"\n=== {ind} used={len(used)} pipeline_seeds={len(PIPELINE.get(ind) or [])}")

        new_targets: list[dict] = []

        if not args.skip_used:
            for t in used:
                log(f"  used: {t.get('name')}")
                enriched = enrich_used(t, ind, args.per_target)
                new_targets.append(enriched)
                log(f"    links={len(enriched.get('deskLinks') or [])}")
                for lid in lane_ids:
                    lane = lanes_by.get(lid)
                    if not lane:
                        continue
                    for r in enriched.get("deskLinks") or []:
                        ensure_lane_person(lane, r, enriched, ind)
        else:
            new_targets.extend(used)

        seeds = PIPELINE.get(ind) or []
        if not seeds:
            # keep existing in_development but enrich if present
            for t in block.get("targets") or []:
                if t.get("status") != "in_development":
                    continue
                log(f"  keep-enrich dev: {t.get('name')}")
                seed = {
                    "id": t.get("id") or re.sub(r"[^a-z0-9]+", "-", (t.get("name") or "").lower())[:40],
                    "name": t.get("name"),
                    "pathway": t.get("pathway") or "",
                    "keywords": t.get("keywords") or [],
                    "stage": t.get("stage") or "clinical_human",
                }
                enriched = enrich_target(seed, ind, args.per_target)
                new_targets.append(enriched)
                log(f"    links={len(enriched.get('deskLinks') or [])}")
                for lid in lane_ids:
                    lane = lanes_by.get(lid)
                    if not lane:
                        continue
                    for r in enriched.get("deskLinks") or []:
                        ensure_lane_person(lane, r, enriched, ind)
        else:
            for seed in seeds:
                log(f"  pipeline: {seed.get('name')}")
                enriched = enrich_target(seed, ind, args.per_target)
                new_targets.append(enriched)
                log(f"    links={len(enriched.get('deskLinks') or [])} summary={len(enriched.get('summary') or '')}c")
                for lid in lane_ids:
                    lane = lanes_by.get(lid)
                    if not lane:
                        continue
                    for r in enriched.get("deskLinks") or []:
                        ensure_lane_person(lane, r, enriched, ind)

        block["targets"] = new_targets

    TARGET_MAP.write_text(json.dumps(tmap, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    SCOUT.write_text(json.dumps(scout, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    log("\nWrote target map + scout lanes")


if __name__ == "__main__":
    main()
