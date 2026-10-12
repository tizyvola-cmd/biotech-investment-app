/**
 * Soft Rec decision narrative — criterion for BUY/SELL + distance to Soft BUY gates.
 * Catalyst desk prints are optional context, not the recommendation itself.
 */
import type { OperationalSuggestedAction } from "./operationalRecommendation";
import {
  SOFT_BUY_GATE_LABEL,
  type SoftBuyGateFlag,
  type SoftBuyGateStrength,
} from "./softBuyGateStrength";
import {
  SOFT_BUY_G1_PPLAN_MIN,
  SOFT_BUY_G1_SDS_MIN,
} from "./softSignalGrades";

export type SoftRecGateRow = {
  id: string;
  label: string;
  hint: string;
  pass: boolean;
};

export type SoftRecDecisionExplain = {
  /** One-line verdict tied to current Rec. */
  verdict: string;
  /** What Soft BUY requires. */
  buyCriterion: string;
  /** What Soft SELL requires. */
  sellCriterion: string;
  /** Soft BUY gate checklist (progress toward BUY). */
  gates: SoftRecGateRow[];
  ticks: number;
  maxTicks: number;
  /** How far from Soft BUY (human). */
  buyDistance: string;
  /** Soft SELL status vs criterion. */
  sellStatus: string;
  /** Optional 1–3 Catalyst desk hints (context only). */
  catalystHints: string[];
};

export function buildSoftRecDecisionExplain(opts: {
  action: OperationalSuggestedAction;
  label: string;
  it: boolean;
  hasPosition: boolean;
  gateStrength?: SoftBuyGateStrength | null;
  sellTag?: string | null;
  /** Short Catalyst desk context lines (already localized), max ~3 used. */
  catalystHints?: string[];
}): SoftRecDecisionExplain {
  const it = opts.it;
  const gate = opts.gateStrength ?? null;
  const ticks = gate?.ticks ?? 0;
  const maxTicks = gate?.maxTicks ?? 5;
  const gates: SoftRecGateRow[] = (gate?.gates ?? []).map((g: SoftBuyGateFlag) => {
    const meta = SOFT_BUY_GATE_LABEL[g.id];
    return {
      id: g.id,
      label: it ? meta.it : meta.en,
      hint: it ? meta.hintIt : meta.hintEn,
      pass: g.pass,
    };
  });

  const buyCriterion = it
    ? `Soft BUY se i gate qualità passano (SDS≥${SOFT_BUY_G1_SDS_MIN} · P(plan)≥${SOFT_BUY_G1_PPLAN_MIN} · tape pulito · ↑≥2 sessioni). Percorsi alternativi: High Vol (T_double≤30′) o day-1 catalyst (Vol surge + news Σ>0).`
    : `Soft BUY when quality gates pass (SDS≥${SOFT_BUY_G1_SDS_MIN} · P(plan)≥${SOFT_BUY_G1_PPLAN_MIN} · clean tape · ↑≥2 sessions). Alternate paths: High Vol (T_double≤30′) or day-1 catalyst (Vol surge + news Σ>0).`;

  const sellCriterion = it
    ? "Soft SELL su posizione aperta in perdita (G1: P&L≤−2.5% + rischio/reg/P deboli, oppure giveback dal picco). Urgent SELL G2 se il budget day-loss del book è sforato."
    : "Soft SELL on an open underwater book (G1: P&L≤−2.5% + weak risk/reg/P, or giveback from peak). Urgent SELL G2 if the book day-loss budget is breached.";

  const missing = maxTicks - ticks;
  let buyDistance: string;
  if (opts.action === "buy") {
    buyDistance = it
      ? `Criterio Soft BUY soddisfatto · gate ${ticks}/${maxTicks} (${gate?.tier ?? "—"})`
      : `Soft BUY criterion met · gates ${ticks}/${maxTicks} (${gate?.tier ?? "—"})`;
  } else if (ticks <= 0) {
    buyDistance = it
      ? `Lontani da Soft BUY · 0/${maxTicks} gate — nessuno dei criteri qualità è verde`
      : `Far from Soft BUY · 0/${maxTicks} gates — none of the quality criteria are green`;
  } else if (missing <= 1) {
    buyDistance = it
      ? `Vicini a Soft BUY · ${ticks}/${maxTicks} gate — manca ${missing} criterio`
      : `Close to Soft BUY · ${ticks}/${maxTicks} gates — ${missing} criterion left`;
  } else if (missing <= 2) {
    buyDistance = it
      ? `A metà strada verso Soft BUY · ${ticks}/${maxTicks} gate`
      : `Halfway to Soft BUY · ${ticks}/${maxTicks} gates`;
  } else {
    buyDistance = it
      ? `Ancora lontani da Soft BUY · ${ticks}/${maxTicks} gate (ne mancano ${missing})`
      : `Still far from Soft BUY · ${ticks}/${maxTicks} gates (${missing} left)`;
  }

  let sellStatus: string;
  if (opts.action === "sell") {
    sellStatus =
      opts.sellTag === "G2"
        ? it
          ? "Criterio Soft SELL G2 attivo — budget day-loss sforato"
          : "Soft SELL G2 criterion active — day-loss budget breached"
        : it
          ? "Criterio Soft SELL attivo — uscita operativa sul book aperto"
          : "Soft SELL criterion active — operational exit on open book";
  } else if (!opts.hasPosition) {
    sellStatus = it
      ? "Soft SELL non applicabile — nessuna posizione aperta su questo ticker"
      : "Soft SELL not applicable — no open position on this ticker";
  } else {
    sellStatus = it
      ? "Posizione aperta ma Soft SELL non scatta — P&L/rischio sotto le soglie di uscita"
      : "Open position but Soft SELL not firing — P&L/risk below exit thresholds";
  }

  let verdict: string;
  if (opts.action === "buy") {
    verdict = it
      ? `Rec = BUY perché Soft BUY è attivo (${ticks}/${maxTicks} gate).`
      : `Rec = BUY because Soft BUY is active (${ticks}/${maxTicks} gates).`;
  } else if (opts.action === "sell") {
    verdict = it
      ? `Rec = SELL perché Soft SELL${opts.sellTag === "G2" ? " G2" : ""} è attivo.`
      : `Rec = SELL because Soft SELL${opts.sellTag === "G2" ? " G2" : ""} is active.`;
  } else if (opts.action === "hold") {
    verdict = it
      ? `Rec = ${opts.label} — Soft BUY non attivo (${buyDistance.toLowerCase()}); ${sellStatus.toLowerCase()}.`
      : `Rec = ${opts.label} — Soft BUY not active (${buyDistance.toLowerCase()}); ${sellStatus.toLowerCase()}.`;
  } else {
    verdict = it
      ? `Rec = ${opts.label} — né Soft BUY né Soft SELL soddisfano i criteri ora.`
      : `Rec = ${opts.label} — neither Soft BUY nor Soft SELL meets criteria now.`;
  }

  const catalystHints = (opts.catalystHints ?? [])
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 3);

  return {
    verdict,
    buyCriterion,
    sellCriterion,
    gates,
    ticks,
    maxTicks,
    buyDistance,
    sellStatus,
    catalystHints,
  };
}
