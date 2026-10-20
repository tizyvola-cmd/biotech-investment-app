/** Labels / bucket order for Patent Cliff dashboard (Vi26 modality). */
export const PATENT_CLIFF_BUCKET_ORDER = ["exp", "b1", "b2", "b3", "na"] as const;
export type PatentCliffBucket = (typeof PATENT_CLIFF_BUCKET_ORDER)[number];

export const PATENT_CLIFF_BUCKET_LABEL: Record<PatentCliffBucket, { en: string; it: string }> = {
  exp: { en: "Already in LOE (≤2025)", it: "Già in LOE (≤2025)" },
  b1: { en: "LOE 2026-2028", it: "LOE 2026-2028" },
  b2: { en: "LOE 2029-2031", it: "LOE 2029-2031" },
  b3: { en: "LOE 2032+", it: "LOE 2032+" },
  na: { en: "No LOE / n/a", it: "Nessun LOE / n.d." },
};

/** Solid fills for SVG / pills (Vi26 light theme). */
export const PATENT_CLIFF_BUCKET_COLOR: Record<PatentCliffBucket, string> = {
  exp: "#8a94a3",
  b1: "#c2410c",
  b2: "#c98a0b",
  b3: "#2f7d57",
  na: "#c9cfd8",
};

export const PATENT_CLIFF_GROUP_ORDER = ["onc", "cm", "imm", "oth"] as const;
export type PatentCliffGroup = (typeof PATENT_CLIFF_GROUP_ORDER)[number];

export const PATENT_CLIFF_GROUP_LABEL: Record<PatentCliffGroup, { en: string; it: string }> = {
  onc: { en: "Oncology & haematology", it: "Oncologia ed ematologia" },
  cm: { en: "Cardiometabolic & renal", it: "Cardiometabolico e renale" },
  imm: {
    en: "Immunology, inflammation & respiratory",
    it: "Immunologia, infiammazione e respiratorio",
  },
  oth: {
    en: "Other areas (neuro, infectious, rare, other)",
    it: "Altre aree (neuro, infettive, rare, altro)",
  },
};

export const PATENT_CLIFF_GROUP_COLOR: Record<PatentCliffGroup, string> = {
  onc: "#2a78d6",
  cm: "#eb6834",
  imm: "#1baf7a",
  oth: "#a3a8b0",
};

export const PATENT_CLIFF_SEG_ORDER = ["big", "large", "biotech", "mid"] as const;
export type PatentCliffSeg = (typeof PATENT_CLIFF_SEG_ORDER)[number];

export const PATENT_CLIFF_SEG_LABEL: Record<PatentCliffSeg, { en: string; it: string }> = {
  big: { en: "Big Pharma", it: "Big Pharma" },
  large: { en: "Other large pharma", it: "Altre grandi pharma" },
  biotech: { en: "Large biotech", it: "Grandi biotech" },
  mid: { en: "Mid / specialty", it: "Mid / specialty" },
};

export type PatentCliffCompany = {
  rk: number;
  name: string;
  ctry: string;
  t: string;
  mcap: number;
  fy: string;
  rev: number;
  lab: string;
  pipe: string;
  src: string;
  /** Roster segment: big | large | biotech | mid */
  seg?: PatentCliffSeg;
};

export type PatentCliffProduct = {
  co: string;
  p: string;
  m: string;
  ta: string;
  ind: string;
  cur: string;
  n: (number | null)[];
  u: (number | null)[];
  lus: string;
  leu: string;
  ly: number | null;
  bk: PatentCliffBucket;
  cf: string;
  note: string;
  cl: string;
  mk: string;
};

export type PatentCliffVcMol = {
  n: string;
  v: number;
  ly: number | null;
  co: string;
};

export type PatentCliffVcArea = {
  k: string;
  u0: number;
  u2: number;
  risk: number;
  n: number;
  bb: number;
  mols: PatentCliffVcMol[];
  next: string;
  ta?: string;
  g?: PatentCliffGroup;
};

export type PatentCliffDataset = {
  asof: string;
  co: PatentCliffCompany[];
  pr: PatentCliffProduct[];
  vc: { ta: PatentCliffVcArea[]; cl: PatentCliffVcArea[] };
};
