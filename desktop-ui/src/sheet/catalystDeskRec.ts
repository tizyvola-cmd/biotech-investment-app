/**
 * Catalyst Days Rec — BUY/SELL/HOLD from desk heat gates (Momentum / Vol / vs XBI / Δ24h / P-V),
 * not Soft BUY SDS/Top2. Soft SELL on open book remains an override when the ops engine fires.
 */
import type { OperationalSuggestedAction } from "./operationalRecommendation";
import {
  computeBiasScore,
  priceVolKindFromLabel,
  type BiasInput,
} from "./catalystBiasDisplay";
import { formatPriceVolDivergence } from "./volumeVsPrevSession";
import { formatGovFlagCell } from "./catalystAccumulationDisplay";
import { formatPreMktConvictionCell } from "./preMktConvictionDisplay";
import { dailyChangePctFromRow } from "./simulationPosition";
import { resolveDeskDelta24hPct } from "./volumeVsPrevSession";
import type { SoftRecCatalystDeskSnap } from "./softRecCatalystExplain";

/** Volume vs prior session — heat threshold (%). */
export const CATALYST_REC_VOL_HEAT_MIN = 120;
/** Soft BUY when this many of 5 desk gates are green (Momentum required). */
export const CATALYST_REC_BUY_MIN_TICKS = 4;

export type CatalystDeskGateId =
  | "momentum"
  | "price_vol"
  | "volume"
  | "vs_xbi"
  | "delta24";

export type CatalystDeskGateFlag = {
  id: CatalystDeskGateId;
  pass: boolean;
  label: string;
  hint: string;
};

export type CatalystDeskRecResult = {
  action: OperationalSuggestedAction;
  gates: CatalystDeskGateFlag[];
  ticks: number;
  maxTicks: number;
  /** Exec Exit officer departure blocks BUY. */
  execVeto: boolean;
  /** Momentum BiasScore label when known. */
  biasLabel: "bullish_build" | "fear_hedge" | "mixed" | null;
  biasScore: number | null;
  verdict: string;
  buyCriterion: string;
  sellCriterion: string;
  buyDistance: string;
  sellStatus: string;
};

export const CATALYST_DESK_GATE_ORDER: CatalystDeskGateId[] = [
  "momentum",
  "price_vol",
  "volume",
  "vs_xbi",
  "delta24",
];

export const CATALYST_DESK_GATE_LABEL: Record<
  CatalystDeskGateId,
  { it: string; en: string; hintIt: string; hintEn: string }
> = {
  momentum: {
    it: "Momentum",
    en: "Momentum",
    hintIt: "BiasScore > +0.3 (Build rialzista: RR · P/V · Insider · vs XBI)",
    hintEn: "BiasScore > +0.3 (Bullish build: RR · P/V · Insider · vs XBI)",
  },
  price_vol: {
    it: "Prezzo/Vol",
    en: "Price/Vol",
    hintIt: "Together ↑ — prezzo e volume d'accordo al rialzo",
    hintEn: "Together ↑ — price and volume agree to the upside",
  },
  volume: {
    it: "Volume",
    en: "Volume",
    hintIt: `Vol vs ieri ≥ ${CATALYST_REC_VOL_HEAT_MIN}%`,
    hintEn: `Vol vs prior ≥ ${CATALYST_REC_VOL_HEAT_MIN}%`,
  },
  vs_xbi: {
    it: "vs XBI",
    en: "vs XBI",
    hintIt: "Outperformance vs settore (relative move > 0)",
    hintEn: "Outperformance vs sector (relative move > 0)",
  },
  delta24: {
    it: "Δ24h / Last Order",
    en: "Δ24h / Last Order",
    hintIt: "Sessione ≥0% oppure Last Order ▲",
    hintEn: "Session ≥0% or Last Order ▲",
  },
};

function biasInputFromSnap(snap: SoftRecCatalystDeskSnap): BiasInput {
  const diverge = formatPriceVolDivergence(snap.vol ?? undefined, false);
  return {
    rr10: snap.eventVol?.rr10 ?? null,
    priceVolKind: priceVolKindFromLabel(diverge.label),
    insiderNetBuy30d: snap.accum?.insider_net_buy_30d ?? null,
    relativeMove: snap.vsXbi?.relative_move ?? null,
  };
}

function resolveDelta24(snap: SoftRecCatalystDeskSnap): number | null {
  const tk = snap.ticker.trim().toUpperCase();
  const sheetDay = snap.simRow ? dailyChangePctFromRow(snap.simRow) : null;
  return resolveDeskDelta24hPct({
    ticker: tk,
    simDailyPct: sheetDay,
    priorSessionPct: snap.priorSessionPct ?? null,
    volRow: snap.vol ?? null,
  });
}

/**
 * Evaluate Catalyst Days Rec from desk prints.
 * Soft SELL override (book) wins when softSellActive.
 */
export function evaluateCatalystDeskRec(
  snap: SoftRecCatalystDeskSnap,
  opts: {
    it: boolean;
    hasPosition: boolean;
    softSellActive?: boolean;
    softSellTag?: string | null;
  },
): CatalystDeskRecResult {
  const it = opts.it;
  const maxTicks = CATALYST_DESK_GATE_ORDER.length;
  const biasIn = biasInputFromSnap(snap);
  const { score: biasScore, label: biasLabel } = computeBiasScore(biasIn);
  const diverge = formatPriceVolDivergence(snap.vol ?? undefined, it);
  const pvKind = priceVolKindFromLabel(diverge.label);
  const volPct = snap.vol?.pct_of_prev;
  const rel = snap.vsXbi?.relative_move;
  const d24 = resolveDelta24(snap);
  const last = formatPreMktConvictionCell(snap.preMkt ?? undefined, it, false);
  const lastUp = last.tone === "up";
  const gov = formatGovFlagCell(snap.accum ?? undefined, it, false);
  const execVeto = Boolean(snap.accum?.officer_departure) || gov.tone === "down";

  const passById: Record<CatalystDeskGateId, boolean> = {
    momentum: biasLabel === "bullish_build",
    price_vol: pvKind === "together_up",
    volume:
      volPct != null && Number.isFinite(volPct) && volPct >= CATALYST_REC_VOL_HEAT_MIN,
    vs_xbi: rel != null && Number.isFinite(rel) && rel > 0,
    delta24:
      (d24 != null && Number.isFinite(d24) && d24 >= 0) || lastUp,
  };

  const gates: CatalystDeskGateFlag[] = CATALYST_DESK_GATE_ORDER.map((id) => {
    const meta = CATALYST_DESK_GATE_LABEL[id];
    return {
      id,
      pass: passById[id],
      label: it ? meta.it : meta.en,
      hint: it ? meta.hintIt : meta.hintEn,
    };
  });
  const ticks = gates.filter((g) => g.pass).length;
  const momentumOk = passById.momentum;
  const buyReady =
    !execVeto &&
    momentumOk &&
    ticks >= CATALYST_REC_BUY_MIN_TICKS &&
    !opts.hasPosition;

  const cooling =
    biasLabel === "fear_hedge" &&
    (pvKind === "together_down" || (d24 != null && d24 < 0));

  let action: OperationalSuggestedAction;
  if (opts.softSellActive && opts.hasPosition) {
    action = "sell";
  } else if (opts.hasPosition && cooling) {
    action = "sell";
  } else if (buyReady) {
    action = "buy";
  } else if (opts.hasPosition) {
    action = "hold";
  } else {
    action = "hold";
  }

  const buyCriterion = it
    ? `BUY Catalyst se Momentum è Build rialzista e almeno ${CATALYST_REC_BUY_MIN_TICKS}/${maxTicks} gate desk sono verdi (Prezzo/Vol Together ↑ · Vol≥${CATALYST_REC_VOL_HEAT_MIN}% · vs XBI>0 · Δ24h≥0 o Last Order ▲). Exec Exit (uscita officer) blocca il BUY.`
    : `Catalyst BUY when Momentum is Bullish build and at least ${CATALYST_REC_BUY_MIN_TICKS}/${maxTicks} desk gates are green (Price/Vol Together ↑ · Vol≥${CATALYST_REC_VOL_HEAT_MIN}% · vs XBI>0 · Δ24h≥0 or Last Order ▲). Exec Exit (officer departure) blocks BUY.`;

  const sellCriterion = it
    ? "SELL su book aperto: Soft SELL operativo (G1/G2), oppure raffreddamento desk (Momentum Paura/hedge + Prezzo/Vol Together ↓ o Δ24h<0)."
    : "SELL on open book: operational Soft SELL (G1/G2), or desk cooling (Momentum Fear/hedge + Price/Vol Together ↓ or Δ24h<0).";

  const missing = maxTicks - ticks;
  let buyDistance: string;
  if (action === "buy") {
    buyDistance = it
      ? `Criterio BUY Catalyst soddisfatto · ${ticks}/${maxTicks} gate`
      : `Catalyst BUY criterion met · ${ticks}/${maxTicks} gates`;
  } else if (execVeto) {
    buyDistance = it
      ? `BUY bloccato — Exec Exit (uscita officer). Gate desk ${ticks}/${maxTicks}`
      : `BUY blocked — Exec Exit (officer departure). Desk gates ${ticks}/${maxTicks}`;
  } else if (opts.hasPosition) {
    buyDistance = it
      ? `BUY non applicabile — posizione già aperta · heat ${ticks}/${maxTicks}`
      : `BUY N/A — position already open · heat ${ticks}/${maxTicks}`;
  } else if (!momentumOk) {
    buyDistance = it
      ? `Lontani da BUY — Momentum non è Build rialzista · ${ticks}/${maxTicks} gate`
      : `Far from BUY — Momentum is not Bullish build · ${ticks}/${maxTicks} gates`;
  } else if (missing <= 1) {
    buyDistance = it
      ? `Vicini a BUY · ${ticks}/${maxTicks} gate — manca ${missing} criterio`
      : `Close to BUY · ${ticks}/${maxTicks} gates — ${missing} criterion left`;
  } else {
    buyDistance = it
      ? `Ancora lontani da BUY · ${ticks}/${maxTicks} gate (ne mancano ${missing})`
      : `Still far from BUY · ${ticks}/${maxTicks} gates (${missing} left)`;
  }

  let sellStatus: string;
  if (action === "sell" && opts.softSellActive) {
    sellStatus =
      opts.softSellTag === "G2"
        ? it
          ? "Soft SELL G2 attivo — budget day-loss sforato"
          : "Soft SELL G2 active — day-loss budget breached"
        : it
          ? "Soft SELL operativo attivo sul book"
          : "Operational Soft SELL active on the book";
  } else if (action === "sell") {
    sellStatus = it
      ? "SELL da raffreddamento desk (Momentum + tape)"
      : "SELL from desk cooling (Momentum + tape)";
  } else if (!opts.hasPosition) {
    sellStatus = it
      ? "SELL non applicabile — nessuna posizione aperta"
      : "SELL not applicable — no open position";
  } else {
    sellStatus = it
      ? "Posizione aperta ma SELL non scatta — né Soft SELL né raffreddamento desk"
      : "Open position but SELL not firing — neither Soft SELL nor desk cooling";
  }

  let verdict: string;
  if (action === "buy") {
    verdict = it
      ? `Rec = BUY — heat Catalyst ${ticks}/${maxTicks} (Momentum + gate desk)`
      : `Rec = BUY — Catalyst heat ${ticks}/${maxTicks} (Momentum + desk gates)`;
  } else if (action === "sell") {
    verdict = it
      ? `Rec = SELL — ${opts.softSellActive ? "Soft SELL book" : "raffreddamento desk"}`
      : `Rec = SELL — ${opts.softSellActive ? "book Soft SELL" : "desk cooling"}`;
  } else {
    verdict = it
      ? `Rec = HOLD — BUY Catalyst non attivo (${buyDistance.split(" · ")[0] ?? `${ticks}/${maxTicks}`}); ${sellStatus}`
      : `Rec = HOLD — Catalyst BUY not active (${buyDistance.split(" · ")[0] ?? `${ticks}/${maxTicks}`}); ${sellStatus}`;
  }

  return {
    action,
    gates,
    ticks,
    maxTicks,
    execVeto,
    biasLabel,
    biasScore,
    verdict,
    buyCriterion,
    sellCriterion,
    buyDistance,
    sellStatus,
  };
}

/** Map Catalyst result → SoftRecDecisionExplain shape for the modal. */
export function catalystDeskRecToDecision(
  rec: CatalystDeskRecResult,
): {
  verdict: string;
  buyCriterion: string;
  sellCriterion: string;
  gates: { id: string; label: string; hint: string; pass: boolean }[];
  ticks: number;
  maxTicks: number;
  buyDistance: string;
  sellStatus: string;
  catalystHints: string[];
} {
  return {
    verdict: rec.verdict,
    buyCriterion: rec.buyCriterion,
    sellCriterion: rec.sellCriterion,
    gates: rec.gates.map((g) => ({
      id: g.id,
      label: g.label,
      hint: g.hint,
      pass: g.pass,
    })),
    ticks: rec.ticks,
    maxTicks: rec.maxTicks,
    buyDistance: rec.buyDistance,
    sellStatus: rec.sellStatus,
    catalystHints: rec.execVeto
      ? [
          rec.biasScore != null
            ? `Exec Exit veto · BiasScore ${rec.biasScore.toFixed(2)}`
            : "Exec Exit veto",
        ]
      : [],
  };
}
