"""Single vocabulary for the six Platforms families.

Source of truth for patent/paper screening scripts. Labels match the VC desk
taxonomy; every phrase below is used to classify hits. Compact API seed queries
(Espacenet / OpenAlex) may use a subset — classification still uses this list.

Also holds classic modality synonyms and composition-of-matter language used to
tag hits and soft-filter method-of-use / process filings.
"""
from __future__ import annotations

import re

FAMILY_ORDER = (
    "conjugate",
    "linker",
    "payload",
    "carrier",
    "barrier",
    "half_life",
)

FAMILY_LABEL = {
    "conjugate": {
        "en": "Conjugation & molecular targeting platforms (ligand/antibody-mediated)",
        "it": "Piattaforme di coniugazione e targeting molecolare (ligand/antibody-mediated)",
    },
    "linker": {
        "en": "Advanced linker chemistry (cleavable & stimuli-responsive)",
        "it": "Chimica avanzata dei linker (cleavable & stimuli-responsive)",
    },
    "payload": {
        "en": "Payload engineering (novel & next-gen payloads)",
        "it": "Ingegneria del payload (novel & next-gen payloads)",
    },
    "carrier": {
        "en": "Synthetic envelope & intracellular delivery (formulation & nanotechnology)",
        "it": "Sistemi di involucro sintetico e rilascio intracellulare (formulation & nanotechnology)",
    },
    "barrier": {
        "en": "Biological shuttles for anatomical barriers (barrier-crossing)",
        "it": "Navette biologiche per barriere anatomiche (barrier-crossing)",
    },
    "half_life": {
        "en": "Persistence & systemic recycling modulators (pharmacokinetic enhancers)",
        "it": "Modulatori di persistenza e riciclo sistemico (pharmacokinetic enhancers)",
    },
}

# Full search vocabulary from the Platforms taxonomy.
FAMILIES: dict[str, list[str]] = {
    "conjugate": [
        "antibody-drug conjugate",
        "ADC platform",
        "bioconjugation",
        "bioconjugate",
        "peptide-drug conjugate",
        "PDC",
        "small molecule-drug conjugate",
        "SMDC",
        "ligand-targeted delivery",
        "targeted moiety",
        "homing peptide",
        "targeting vector",
        "immunoconjugate",
        "antibody-affinity platform",
        "site-specific conjugate",
        "probod-drug conjugate",
        "masked antibody",
        "conditionally-activated antibody",
        "bispecific ADC",
        "dual-targeting ADC",
        "probodies",
        "probody",
        "affibody-conjugate",
        "DARPin-conjugate",
        "anticalin-conjugate",
        "nanobody-conjugate",
        "VHH-conjugate",
        "single-domain antibody conjugate",
        "GalNAc-conjugated",
        "N-acetylgalactosamine",
        "ASGPR targeting",
        "asialoglycoprotein receptor",
        "multivalent ligand",
        "glycoconjugate",
        "tri-antennary GalNAc",
        "cluster GalNAc",
        "mannose-conjugate",
        "mannose receptor targeting",
        "glycan-mediated targeting",
        "fucose-directed",
        "sialic acid targeting",
        "tumor-associated antigen",
        "antigen-specific delivery",
        "HER2-targeted",
        "PSMA-targeted",
        "folate-conjugate",
        "folate receptor alpha",
        "FR-alpha",
        "transferrin-conjugate",
        "EGFR-targeted",
        "receptor-mediated endocytosis",
        "internalizing antibody",
        "clathrin-mediated endocytosis",
        "caveolae-mediated",
        "integrin-targeted",
        "RGD peptide",
        "alphavbeta3 integrin",
        "somatostatin receptor targeting",
        "SST2-targeted",
        "mesothelin-targeted",
        "trop2-targeted",
        "affibody",
        "DARPin",
        "anticalin",
        "nanobody",
    ],
    "linker": [
        "cleavable linker",
        "non-cleavable linker",
        "linker stability",
        "premature release",
        "payload release kinetics",
        "controlled release mechanism",
        "stable in circulation",
        "plasma stability",
        "triggered release",
        "site-specific release",
        "cathepsin-cleavable",
        "cathepsin B",
        "enzyme-cleavable linker",
        "valine-citrulline",
        "Val-Cit",
        "valine-alanine",
        "Val-Ala",
        "glucuronide linker",
        "beta-glucuronidase-responsive",
        "peptide linker",
        "protease-sensitive",
        "matrix metalloproteinase-responsive",
        "MMP-cleavable",
        "legumain-cleavable",
        "elastase-cleavable",
        "pH-sensitive linker",
        "acid-labile linker",
        "hydrazone linker",
        "glutathione-responsive",
        "disulfide-linked",
        "disulfide exchange",
        "reduction-cleavable",
        "thiol-responsive",
        "hypoxia-activated linker",
        "nitroreductase-cleavable",
        "ROS-responsive",
        "hydrogen peroxide-sensitive",
        "esterase-cleavable",
        "self-immolative spacer",
        "PABC spacer",
        "p-aminobenzylcarbamate",
        "p-aminobenzyl alcohol",
        "PABO",
        "maleimide linker",
        "succinimidyl",
        "thiol-maleimide conjugate",
        "click chemistry linker",
        "copper-free click chemistry",
        "strain-promoted azide-alkyne cycloaddition",
        "SPAAC",
        "DBCO linker",
        "tetrazine ligation",
        "trans-cyclooctene",
        "TCO",
        "oxime ligation",
        "triazole linkage",
        "hydrolytically stable",
    ],
    "payload": [
        "cytotoxic payload",
        "warhead",
        "topoisomerase I inhibitor",
        "exatecan derivative",
        "DXd payload",
        "SN-38",
        "camptothecin analogue",
        "irinotecan derivative",
        "auristatin",
        "MMAE",
        "monomethyl auristatin E",
        "MMAF",
        "monomethyl auristatin F",
        "maytansinoid",
        "DM1",
        "DM4",
        "ansamitocin derivative",
        "pyrrolobenzodiazepine",
        "PBD dimer",
        "duocarmycin",
        "cc-1065 analogue",
        "calicheamicin",
        "ozogamicin",
        "tubulysin",
        "amanitin",
        "alpha-amanitin",
        "rna polymerase II inhibitor",
        "antibody-oligonucleotide conjugate",
        "AOC",
        "siRNA payload",
        "ASO payload",
        "antisense oligonucleotide payload",
        "miRNA-conjugate",
        "aptamer-payload",
        "splice-switching oligonucleotide payload",
        "SSO payload",
        "pmorpholino payload",
        "PMO",
        "PROTAC conjugate",
        "degrader conjugate",
        "targeted protein degradation payload",
        "TPD payload",
        "E3 ligase recruiter",
        "cereblon ligand",
        "CRBN binder",
        "VHL ligand",
        "von Hippel-Lindau binder",
        "IAP antagonist",
        "MDM2 inhibitor payload",
        "LYTAC-conjugate",
        "lysosomal degradation payload",
        "bystander effect",
        "bystander killing",
        "membrane-permeable payload",
        "payload potency",
        "drug-to-antibody ratio",
        "DAR",
        "high-DAR conjugate",
        "homogenous DAR",
        "site-specific drug loading",
    ],
    "carrier": [
        "lipid nanoparticle",
        "LNP",
        "ionizable lipid",
        "cationic lipid",
        "helper lipid",
        "PEGylated lipid",
        "liposome formulation",
        "solid lipid nanoparticle",
        "SLN",
        "lipoplex",
        "multivalent lipid",
        "pH-responsive lipid",
        "biodegradable lipid",
        "phospholipid bilayer",
        "endosomal escape",
        "endosomolytic",
        "proton-sponge effect",
        "membrane disruption",
        "lysosomal escape",
        "intracellular trafficking",
        "endosomal destabilization",
        "fusogenic peptide",
        "HA2 peptide",
        "TAT peptide",
        "polyhistidine-mediated escape",
        "polymeric micelle",
        "block copolymer",
        "polymeric nanoparticle",
        "PLGA nanoparticle",
        "stimuli-responsive nanoparticle",
        "smart polymers",
        "hydrogel delivery system",
        "dendrimer-based delivery",
        "PAMAM dendrimer",
        "polyethyleneimine derivative",
        "PEI conjugate",
        "chitosan nanoparticle",
        "cyclodextrin polymer",
        "extrahepatic delivery",
        "SORT LNP",
        "selective organ targeting",
        "tissue-specific accumulation",
        "pulmonary delivery LNP",
        "splenic targeting LNP",
        "endothelial targeting",
        "liposome",
    ],
    "barrier": [
        "blood-brain barrier shuttle",
        "BBB shuttle",
        "brain-penetrating vector",
        "central nervous system delivery",
        "trans-BBB",
        "neuro-delivery platform",
        "brain-targeted carrier",
        "intrathecal mimetic system",
        "receptor-mediated transcytosis",
        "RMT platform",
        "absorptive-mediated transcytosis",
        "AMT",
        "carrier-mediated transport",
        "CMT",
        "paracellular transport modulator",
        "transferrin receptor-binding",
        "TfR-binding",
        "anti-TfR antibody",
        "LRP1-targeted",
        "low-density lipoprotein receptor-related protein 1",
        "insulin receptor shuttle",
        "anti-insulin receptor antibody",
        "glut1 transporter targeting",
        "amino acid transporter targeting",
        "LAT1-mediated",
        "engineered extracellular vesicles",
        "exosome-mediated delivery",
        "synthetic exosomes",
        "cell-derived vesicles",
        "erythrocyte membrane-camouflaged",
        "platelet-derived nanovesicles",
        "leukocyte-membrane coated",
        "biomimetic nanocarrier",
        "blood-brain barrier",
        "exosome",
    ],
    "half_life": [
        "Fc-engineering",
        "FcRn affinity",
        "neonatal Fc receptor binding",
        "extended half-life",
        "half-life extension",
        "YTE mutation",
        "M252Y/S254T/T256E",
        "LS mutation",
        "M428L/N434S",
        "FcRn-mediated recycling",
        "silenced Fc domain",
        "albumin-binding domain",
        "ABD",
        "albumin fusion protein",
        "albumin conjugation",
        "reversible albumin binding",
        "fatty acid conjugation",
        "palmitoylation-mediated half-life",
        "albuferon-like technology",
        "PEGylation alternative",
        "PASylation",
        "proline-alanine-serine polymer",
        "XTEN technology",
        "polypeptide fusion",
        "recombinant PEG mimetic",
        "hyaluronic acid conjugation",
        "polysialic acid conjugation",
        "hydroxyethyl starch conjugation",
        "HESylation",
        "FcRn",
        "PEGylation",
        "XTEN",
    ],
}

# Compact Espacenet / OpenAlex seed queries — not the full classifier vocabulary.
API_SEED_QUERIES: dict[str, list[str]] = {
    "conjugate": [
        "antibody-drug conjugate",
        "peptide-drug conjugate",
        "nanobody conjugate",
        "GalNAc",
        "site-specific conjugate",
        "bispecific antibody",
        "fusion protein",
    ],
    "linker": [
        "cleavable linker",
        "valine-citrulline",
        "self-immolative spacer",
        "click chemistry linker",
        "maleimide linker",
    ],
    "payload": [
        "auristatin",
        "exatecan",
        "maytansinoid",
        "PROTAC conjugate",
        "pyrrolobenzodiazepine",
        "antisense oligonucleotide",
        "siRNA",
        "molecular glue",
        "proteolysis targeting chimera",
    ],
    "carrier": [
        "lipid nanoparticle",
        "ionizable lipid",
        "endosomal escape",
        "liposome formulation",
        "polymeric nanoparticle",
        "mRNA lipid nanoparticle",
    ],
    "barrier": [
        "blood-brain barrier shuttle",
        "receptor-mediated transcytosis",
        "transferrin receptor brain",
        "exosome delivery",
    ],
    "half_life": [
        "FcRn",
        "half-life extension",
        "albumin-binding domain",
        "PASylation",
        "XTEN",
    ],
}

# ---------------------------------------------------------------------------
# Classic modality synonyms — nature of the payload / therapeutic entity.
# Used to tag hits and to expand payload/conjugate discovery seeds.
# ---------------------------------------------------------------------------
MODALITY_KEYWORDS: dict[str, list[str]] = {
    "oligo": [
        "antisense oligonucleotide",
        "ASO",
        "short interfering RNA",
        "siRNA",
        "microRNA",
        "miRNA",
        "small activating RNA",
        "saRNA",
        "messenger RNA",
        "mRNA",
        "small nuclear RNA",
        "snRNA",
        "aptamer",
        "ribozyme",
        "phosphorothioate oligonucleotide",
        "morpholino oligomer",
        "PMO",
        "peptide nucleic acid",
        "PNA",
        "locked nucleic acid",
        "LNA",
        "double-stranded RNA",
        "dsRNA",
        "single-stranded RNA",
        "ssRNA",
        "synthetic oligonucleotide",
        "gapmer",
        "mixmer",
    ],
    "protein": [
        "monoclonal antibody",
        "mAb",
        "immunoglobulin",
        "IgG",
        "bispecific antibody",
        "bsAb",
        "multispecific antibody",
        "antibody fragment",
        "Fab fragment",
        "F(ab')2",
        "single-chain variable fragment",
        "scFv",
        "nanobody",
        "VHH domain",
        "single-domain antibody",
        "sdAb",
        "fusion protein",
        "recombinant protein",
        "therapeutic enzyme",
        "peptide",
        "synthetic peptide",
        "cyclic peptide",
        "macrocyclic peptide",
        "peptidomimetic",
        "stapled peptide",
    ],
    "small_mol": [
        "small molecule",
        "low molecular weight compound",
        "synthetic compound",
        "chemical entity",
        "heterocyclic compound",
        "PROTAC",
        "proteolysis targeting chimera",
        "molecular glue",
        "protein degrader",
        "monovalent degrader",
        "small molecule inhibitor",
        "small molecule agonist",
    ],
}

# ---------------------------------------------------------------------------
# Composition-of-matter language — prefer CoM filings over method-of-use /
# process-of-manufacture abstracts when classifying screen hits.
# ---------------------------------------------------------------------------
COMPOSITION_OF_MATTER_KEYWORDS: dict[str, list[str]] = {
    "structure": [
        "composition of matter",
        "novel compound",
        "compound of formula",
        "chemical compound",
        "structural formula",
        "Markush formula",
        "Markush structure",
        "derivative thereof",
        "analog thereof",
        "substituent",
    ],
    "salt_form": [
        "pharmaceutically acceptable salt",
        "acid addition salt",
        "hydrate",
        "solvate",
        "polymorph",
        "crystalline form",
        "amorphous form",
        "cocrystal",
        "prodrug",
        "enantiomer",
        "diastereomer",
        "stereoisomer",
        "racemate",
        "isotopic variant",
        "deuterated derivative",
    ],
    "formulation": [
        "pharmaceutical composition",
        "pharmaceutical formulation",
        "dosage form",
        "therapeutic composition",
        "medicinal composition",
        "admixture",
        "excipient matrix",
        "stable composition",
        "lyophilized composition",
    ],
}

_METHOD_OF_USE = re.compile(
    r"\b("
    r"method of (treating|using|administering|preventing)|"
    r"use of .{0,80} for (the )?(treat|prevent|diagnos)|"
    r"process for (the )?(prepar|produc|manufactur|synthes)"
    r")\b",
    re.I,
)

_MODALITY_COMPILED = {
    kind: [
        (phrase, re.compile(r"(?<!\w)" + re.escape(phrase) + r"s?(?!\w)", re.I))
        for phrase in phrases
        if len(phrase) >= 3
    ]
    for kind, phrases in MODALITY_KEYWORDS.items()
}


def composition_of_matter_hits(blob: str) -> list[str]:
    """CoM phrases found in title/abstract (empty → no CoM language)."""
    text = blob or ""
    found: list[str] = []
    for phrases in COMPOSITION_OF_MATTER_KEYWORDS.values():
        for phrase in phrases:
            if len(phrase) < 4:
                continue
            if re.search(r"(?<!\w)" + re.escape(phrase) + r"s?(?!\w)", text, re.I):
                found.append(phrase)
                if len(found) >= 8:
                    return found
    return found


def has_composition_of_matter(blob: str) -> bool:
    return bool(composition_of_matter_hits(blob))


def match_modalities(blob: str) -> dict[str, list[str]]:
    """Return modality bucket → matched phrases."""
    text = blob or ""
    out: dict[str, list[str]] = {}
    for kind, regs in _MODALITY_COMPILED.items():
        hits = [phrase for phrase, reg in regs if reg.search(text)]
        if hits:
            out[kind] = hits[:8]
    return out


def keep_for_com_screen(title: str, abstract: str = "") -> bool:
    """Soft CoM gate: drop obvious method/process titles with no CoM language.

    Delivery-platform filings without classic CoM wording are kept.
    """
    blob = f"{title or ''}\n{abstract or ''}"
    if has_composition_of_matter(blob):
        return True
    if _METHOD_OF_USE.search(title or "") and not has_composition_of_matter(blob):
        return False
    return True


# Fold high-signal modality synonyms into the six family classifiers
# (does not add new pie slices — only enriches matching).
FAMILIES["payload"] = list(
    dict.fromkeys(
        FAMILIES["payload"]
        + MODALITY_KEYWORDS["oligo"]
        + [
            "PROTAC",
            "proteolysis targeting chimera",
            "molecular glue",
            "protein degrader",
            "monovalent degrader",
            "small molecule inhibitor",
        ]
    )
)
FAMILIES["conjugate"] = list(
    dict.fromkeys(
        FAMILIES["conjugate"]
        + [
            "monoclonal antibody",
            "bispecific antibody",
            "multispecific antibody",
            "antibody fragment",
            "Fab fragment",
            "scFv",
            "single-domain antibody",
            "fusion protein",
            "cyclic peptide",
            "macrocyclic peptide",
            "stapled peptide",
        ]
    )
)
