/**
 * UK & IT indication desk — two charts:
 * 1. On-topic researchers (UK vs IT) with LOE revenue at risk on the label.
 * 2. Active Ph1–3 CT.gov sample split by sponsor: big pharma, small biotech, university.
 */
import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import cliffRaw from "../sheet/patentCliffDataset.json";
import type { PatentCliffDataset } from "../sheet/patentCliffMeta";
import { fetchLoeIndicationTrials, type LoeIndicationTrial } from "../api/supernova";

const UK_FILL = "#38bdf8";
const IT_FILL = "#34d399";
const BIG_FILL = "#1d4ed8";
const BIO_FILL = "#eb6834";
const UNI_FILL = "#7c6cf3";
const OTHER_FILL = "#94a3b8";

/** Desk lane → CT.gov indication search already curated in loe_indication_trials. */
const TRIAL_QUERIES: Record<string, readonly string[]> = {
  "io-pd1": ["Immuno-oncology (PD-1/PD-L1)"],
  "obesity-glp1": ["Obesity"],
  "pso-ibd": ["Psoriasis and psoriatic arthritis"],
  "type2-inflam": ["Atopic dermatitis, asthma, COPD"],
  "breast-adc": ["HR+ breast cancer"],
  myeloma: ["Multiple myeloma"],
  "cardio-renal": ["Diabetes, heart failure, kidney (SGLT2)"],
  "precision-onc": ["EGFR-mutant NSCLC"],
  "ms-neuro": ["Multiple sclerosis"],
  psychiatry: ["Schizophrenia and bipolar", "Major depression"],
  "af-vte": ["Atrial fibrillation and VTE"],
  attr: ["ATTR amyloidosis"],
  lipids: ["Hypercholesterolaemia"],
  pah: ["Pulmonary hypertension"],
  lupus: ["Lupus"],
  ra: ["Rheumatoid arthritis"],
  "alz-neuro": ["Alzheimer's disease"],
};

export type IndicationChartRow = {
  id: string;
  label: string;
  loeLabel: string;
  uk: number;
  itCount: number;
  ukInstitutes: string[];
  itInstitutes: string[];
};

type ResearchPoint = IndicationChartRow & { tick: string; total: number };

type MixPoint = {
  id: string;
  tick: string;
  big: number | null;
  biotech: number | null;
  uni: number | null;
  other: number | null;
};

const CLIFF = cliffRaw as PatentCliffDataset;

function normOrg(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function companyAliases(name: string): string[] {
  const base = name.split("(")[0]?.split("/")[0]?.trim() || name;
  const n = normOrg(base);
  const out = new Set<string>();
  if (n.length >= 5) out.add(n);
  const head = n.split(" and ")[0]?.trim() ?? "";
  if (head.length >= 6 && head !== "johnson") out.add(head);
  const extra: Record<string, string[]> = {
    "johnson and johnson": ["janssen", "janssen research"],
    "merck and co": ["merck sharp", "msd", "merck"],
    "bristol myers squibb": ["bristol myers", "celgene"],
    glaxosmithkline: ["gsk", "glaxo"],
    astrazeneca: ["astra zeneca"],
    "eli lilly": ["lilly"],
    roche: ["genentech", "hoffmann la roche"],
    novartis: ["sandoz"],
    "novo nordisk": ["novo nordisk"],
    "daiichi sankyo": ["daiichi"],
    "boehringer ingelheim": ["boehringer"],
  };
  for (const [key, aliases] of Object.entries(extra)) {
    if (n === key || n.startsWith(key)) {
      for (const a of aliases) out.add(a);
    }
  }
  return [...out];
}

function buildBigPharmaAliases(): string[] {
  const keys = new Set<string>();
  for (const co of CLIFF.co) {
    const rev = Number(co.rev) || 0;
    if (rev < 1000 && co.seg !== "big" && co.seg !== "large") continue;
    for (const alias of companyAliases(co.name)) keys.add(alias);
  }
  return [...keys].sort((a, b) => b.length - a.length);
}

const BIG_ALIASES = buildBigPharmaAliases();

function isAcademicSponsor(name: string): boolean {
  return /\b(universit\w*|university|universita|college|medical school|school of medicine|irccs|nhs|ospedale|policlinico|hopital|hopitaux|klinikum|charite|faculty of medicine|academic health)\b/i.test(
    name,
  );
}

function isGovSponsor(name: string, cls: string): boolean {
  const c = cls.toUpperCase();
  if (c === "NIH" || c === "FED" || c === "OTHER_GOV") return true;
  return /\b(national institutes of health|national cancer institute|inserm|cnrs|medical research council|nih clinical)\b/i.test(
    name,
  );
}

function aliasHit(name: string, alias: string): boolean {
  if (!alias || alias.length < 3) return false;
  const n = normOrg(name);
  if (n === alias) return true;
  return n.startsWith(`${alias} `) || n.endsWith(` ${alias}`) || n.includes(` ${alias} `);
}

export type SponsorBucket = "big" | "biotech" | "uni" | "other";

export function sponsorBucket(name: string, cls = ""): SponsorBucket {
  const sponsor = name.trim();
  if (!sponsor) return "other";
  if (isAcademicSponsor(sponsor)) return "uni";
  if (isGovSponsor(sponsor, cls)) return "other";
  if (BIG_ALIASES.some((alias) => aliasHit(sponsor, alias))) return "big";
  const c = cls.toUpperCase();
  if (c === "INDUSTRY") return "biotech";
  if (/\b(hospital|medical cent(er|re)|clinic|institute)\b/i.test(sponsor)) return "uni";
  return "other";
}

function listInstitutes(names: string[], it: boolean, country: "UK" | "IT"): string {
  if (!names.length) return it ? `Nessun istituto ${country}` : `No ${country} institutes`;
  const head = names.slice(0, 6).join(", ");
  const more = names.length > 6 ? ` +${names.length - 6}` : "";
  return `${country} ${names.length}: ${head}${more}`;
}

function ResearchTick({
  x = 0,
  y = 0,
  payload,
}: {
  x?: number;
  y?: number;
  payload?: { value?: string };
}) {
  const raw = String(payload?.value ?? "");
  const [name, loe] = raw.split("\t");
  const short = name.length > 26 ? `${name.slice(0, 24)}…` : name;
  return (
    <g transform={`translate(${x},${y})`}>
      <text textAnchor="end" fontSize={11} fill="#1e293b" dy={-1}>
        {short}
      </text>
      <text textAnchor="end" fontSize={10} fill="#64748b" dy={11}>
        {loe}
      </text>
    </g>
  );
}

function ResearchTooltip({
  active,
  payload,
  it,
}: {
  active?: boolean;
  payload?: Array<{ payload?: ResearchPoint }>;
  it: boolean;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <div className="max-w-[280px] rounded-md border border-[rgb(var(--border))] bg-white px-2.5 py-2 text-[11px] leading-snug text-ink shadow-sm">
      <p className="m-0 font-semibold">{row.label}</p>
      <p className="m-0 mt-1">
        {it ? "Revenue at risk" : "Revenue at risk"} {row.loeLabel}
      </p>
      <p className="m-0">
        UK {row.uk} · IT {row.itCount} · {it ? "totale" : "total"} {row.total}
      </p>
      <p className="m-0 mt-1 text-ink-muted">{listInstitutes(row.ukInstitutes, it, "UK")}</p>
      <p className="m-0 text-ink-muted">{listInstitutes(row.itInstitutes, it, "IT")}</p>
    </div>
  );
}

function MixTooltip({
  active,
  payload,
  it,
}: {
  active?: boolean;
  payload?: Array<{ payload?: MixPoint }>;
  it: boolean;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row || row.big == null) return null;
  const total = (row.big || 0) + (row.biotech || 0) + (row.uni || 0) + (row.other || 0);
  const line = (n: number, label: string) =>
    `${label} ${n}${total ? ` (${Math.round((n / total) * 100)}%)` : ""}`;
  return (
    <div className="max-w-[260px] rounded-md border border-[rgb(var(--border))] bg-white px-2.5 py-2 text-[11px] leading-snug text-ink shadow-sm">
      <p className="m-0 font-semibold">{row.tick}</p>
      <p className="m-0 mt-1">{line(row.big || 0, it ? "Big pharma" : "Big pharma")}</p>
      <p className="m-0">{line(row.biotech || 0, it ? "Small biotech" : "Small biotech")}</p>
      <p className="m-0">{line(row.uni || 0, it ? "Università" : "Universities")}</p>
      {(row.other || 0) > 0 ? (
        <p className="m-0">{line(row.other || 0, it ? "Altri sponsor" : "Other sponsors")}</p>
      ) : null}
    </div>
  );
}

export function IndicationResearchersChart({
  rows,
  selectedId,
  onSelect,
  it,
}: {
  rows: IndicationChartRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  it: boolean;
}) {
  const data: ResearchPoint[] = rows.map((row) => ({
    ...row,
    tick: `${row.label.split("(")[0]?.trim() || row.label}\t${row.loeLabel}`,
    total: row.uk + row.itCount,
  }));
  const height = Math.max(320, data.length * 36 + 24);

  const pick = (state: { id?: string; payload?: { id?: string } }) => {
    const id = state?.id || state?.payload?.id;
    if (id) onSelect(id);
  };

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h3 className="m-0 text-[13px] font-semibold text-ink">
            {it ? "Ricercatori per indicazione" : "Researchers by indication"}
          </h3>
          <p className="mb-0 mt-0.5 text-[11.5px] text-ink-muted">
            {it
              ? "Barre = ricercatori on-topic. In etichetta, la revenue at risk dell’area (LOE). Passa sopra per gli istituti UK e IT."
              : "Bars = on-topic researchers. The label shows that area’s LOE revenue at risk. Hover for the UK and IT institutes."}
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: UK_FILL }} />
            UK
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: IT_FILL }} />
            IT
          </span>
        </div>
      </div>
      <div className="w-full" style={{ height }}>
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            layout="vertical"
            margin={{ top: 4, right: 28, left: 8, bottom: 4 }}
            barCategoryGap={4}
          >
            <CartesianGrid horizontal={false} stroke="rgba(15,23,42,0.08)" />
            <XAxis
              type="number"
              allowDecimals={false}
              tick={{ fontSize: 10, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              type="category"
              dataKey="tick"
              width={188}
              tick={ResearchTick}
              axisLine={false}
              tickLine={false}
              interval={0}
            />
            <Tooltip content={<ResearchTooltip it={it} />} cursor={{ fill: "rgba(15,23,42,0.04)" }} />
            <Bar dataKey="uk" name="UK" stackId="people" fill={UK_FILL} onClick={pick} cursor="pointer" maxBarSize={16}>
              {data.map((row) => (
                <Cell
                  key={`${row.id}-uk`}
                  fill={UK_FILL}
                  fillOpacity={!selectedId || selectedId === row.id ? 1 : 0.35}
                />
              ))}
            </Bar>
            <Bar
              dataKey="itCount"
              name="IT"
              stackId="people"
              fill={IT_FILL}
              radius={[0, 3, 3, 0]}
              onClick={pick}
              cursor="pointer"
              maxBarSize={16}
            >
              {data.map((row) => (
                <Cell
                  key={`${row.id}-it`}
                  fill={IT_FILL}
                  fillOpacity={!selectedId || selectedId === row.id ? 1 : 0.35}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

function tally(trials: LoeIndicationTrial[]): Omit<MixPoint, "id" | "tick"> {
  const mix = { big: 0, biotech: 0, uni: 0, other: 0 };
  const seen = new Set<string>();
  for (const trial of trials) {
    const id = trial.nctId;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    mix[sponsorBucket(trial.leadSponsor || "", trial.leadSponsorClass || "")] += 1;
  }
  return mix;
}

export function IndicationClinicalChart({
  rows,
  it,
}: {
  rows: IndicationChartRow[];
  it: boolean;
}) {
  const queried = rows.filter((row) => (TRIAL_QUERIES[row.id] ?? []).length > 0);
  const [byQuery, setByQuery] = useState<Record<string, { ok: boolean; trials: LoeIndicationTrial[] }>>(
    {},
  );
  const [pending, setPending] = useState(queried.length > 0);

  const queryKey = queried.map((row) => row.id).join("|");

  useEffect(() => {
    const queries = [...new Set(queried.flatMap((row) => [...(TRIAL_QUERIES[row.id] ?? [])]))];
    if (!queries.length) {
      setPending(false);
      return;
    }
    let cancel = false;
    setPending(true);
    setByQuery({});
    let cursor = 0;
    const worker = async () => {
      while (cursor < queries.length) {
        const q = queries[cursor];
        cursor += 1;
        try {
          const res = await fetchLoeIndicationTrials(q, false);
          if (cancel) return;
          setByQuery((prev) => ({ ...prev, [q]: { ok: !res.error, trials: res.trials || [] } }));
        } catch {
          if (cancel) return;
          setByQuery((prev) => ({ ...prev, [q]: { ok: false, trials: [] } }));
        }
      }
    };
    void Promise.all([worker(), worker(), worker()]).finally(() => {
      if (!cancel) setPending(false);
    });
    return () => {
      cancel = true;
    };
    // queryKey captures the lane set; queried is rebuilt each render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queryKey]);

  const data: MixPoint[] = useMemo(() => {
    return queried.map((row) => {
      const queries = TRIAL_QUERIES[row.id] ?? [];
      const ready = queries.every((q) => byQuery[q]);
      if (!ready) {
        return { id: row.id, tick: row.label.split("(")[0]?.trim() || row.label, big: null, biotech: null, uni: null, other: null };
      }
      const trials = queries.flatMap((q) => (byQuery[q]?.ok ? byQuery[q].trials : []));
      const anyOk = queries.some((q) => byQuery[q]?.ok);
      if (!anyOk) {
        return { id: row.id, tick: row.label.split("(")[0]?.trim() || row.label, big: null, biotech: null, uni: null, other: null };
      }
      return { id: row.id, tick: row.label.split("(")[0]?.trim() || row.label, ...tally(trials) };
    });
  }, [queried, byQuery]);

  const anyOk = Object.values(byQuery).some((row) => row.ok);
  const allFailed = !pending && Object.keys(byQuery).length > 0 && !anyOk;
  const height = Math.max(240, data.length * 28 + 28);

  return (
    <div className="mt-5">
      <div className="mb-1 flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <h3 className="m-0 text-[13px] font-semibold text-ink">
            {it ? "Studi clinici per tipo di sponsor" : "Clinical studies by sponsor"}
          </h3>
          <p className="mb-0 mt-0.5 max-w-[90ch] text-[11.5px] leading-relaxed text-ink-muted">
            {it
              ? "Studi attivi di fase 1–3 su CT.gov per l’indicazione (campione fino a 80). Big pharma = lead sponsor con ricavi di almeno 1 miliardo. Small biotech = altri sponsor industry. Università = sponsor accademici e ospedalieri."
              : "Active phase 1–3 studies on CT.gov for the indication (sample of up to 80). Big pharma = lead sponsor with at least $1bn revenue. Small biotech = other industry sponsors. Universities = academic and hospital sponsors."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-ink-muted">
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: BIG_FILL }} />
            Big pharma
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: BIO_FILL }} />
            {it ? "Small biotech" : "Small biotech"}
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: UNI_FILL }} />
            {it ? "Università" : "Universities"}
          </span>
        </div>
      </div>
      {allFailed ? (
        <p className="m-0 py-6 text-[12px] text-ink-muted">
          {it
            ? "CT.gov non risponde da qui. Il grafico dei ricercatori resta disponibile."
            : "CT.gov is not reachable from here. The researcher chart above still stands."}
        </p>
      ) : (
        <div className="w-full" style={{ height }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={data}
              layout="vertical"
              margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
              barCategoryGap={4}
            >
              <CartesianGrid horizontal={false} stroke="rgba(15,23,42,0.08)" />
              <XAxis
                type="number"
                allowDecimals={false}
                tick={{ fontSize: 10, fill: "#64748b" }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                type="category"
                dataKey="tick"
                width={168}
                tick={{ fontSize: 10, fill: "#334155" }}
                axisLine={false}
                tickLine={false}
                interval={0}
              />
              <Tooltip content={<MixTooltip it={it} />} cursor={{ fill: "rgba(15,23,42,0.04)" }} />
              <Bar dataKey="big" stackId="mix" fill={BIG_FILL} maxBarSize={16} />
              <Bar dataKey="biotech" stackId="mix" fill={BIO_FILL} maxBarSize={16} />
              <Bar dataKey="uni" stackId="mix" fill={UNI_FILL} maxBarSize={16} />
              <Bar dataKey="other" stackId="mix" fill={OTHER_FILL} radius={[0, 3, 3, 0]} maxBarSize={16} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
      {pending ? (
        <p className="m-0 mt-1 text-[11px] text-ink-muted">
          {it ? "Lettura degli studi su CT.gov…" : "Reading studies on CT.gov…"}
        </p>
      ) : null}
    </div>
  );
}
