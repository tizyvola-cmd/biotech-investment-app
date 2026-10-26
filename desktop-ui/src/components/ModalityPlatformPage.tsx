/**
 * VC desk — proposal screen for institutes that engineer therapeutic modalities.
 */
import { useMemo, useState } from "react";
import { DeskPageScroll } from "./DeskPageScroll";
import {
  MODALITY_AXIS_COLOR,
  MODALITY_AXIS_LABEL,
  MODALITY_AXIS_ORDER,
  MODALITY_INSTITUTES,
  MODALITY_SCREEN_ASOF,
  type ModalityAxisId,
  type ModalityLane,
} from "../sheet/modalityPlatformScreen";

const RULES: { en: string; it: string }[] = [
  {
    en: "A platform, not a single asset. They engineer a class of molecules other groups can reuse.",
    it: "Una piattaforma, non un singolo asset. Ingegnerizzano una classe di molecole che altri gruppi possono riusare.",
  },
  {
    en: "At least one axis: proteins, antibodies, bi/trispecific linkers, payload, small molecules, PK-PD, or a brain shuttle.",
    it: "Almeno un asse: proteine, anticorpi, linker bi/trispecifici, payload, small molecule, PK-PD, o un brain shuttle.",
  },
  {
    en: "A brain shuttle is a carrier, not a modality. The same platform can ferry an antibody, a protein, a bispecific, a payload, or a small molecule into the brain.",
    it: "Il brain shuttle è un vettore, non una modality. La stessa piattaforma può portare nel cervello un anticorpo, una proteina, un bispecifico, un payload o una small molecule.",
  },
  {
    en: "A named unit or long-running programme. One paper is not enough.",
    it: "Un’unità con un nome, o un programma lungo. Un paper non basta.",
  },
  {
    en: "UK & IT is the call list. The other institutes are the bar, not the first meeting.",
    it: "UK & IT è la lista da chiamare. Gli altri istituti sono la barra di confronto, non il primo incontro.",
  },
];

export function ModalityPlatformPage({ it = false }: { it?: boolean }) {
  const lang = it ? "it" : "en";
  const [axes, setAxes] = useState<ModalityAxisId[]>([]);
  const [lane, setLane] = useState<ModalityLane | "all">("all");

  const rows = useMemo(() => {
    return MODALITY_INSTITUTES.filter((row) => {
      if (lane !== "all" && row.lane !== lane) return false;
      if (axes.length === 0) return true;
      return row.axes.some((a) => axes.includes(a.id));
    }).sort((a, b) => {
      if (a.lane !== b.lane) return a.lane === "desk" ? -1 : 1;
      return b.axes.filter((x) => x.fit === "core").length - a.axes.filter((x) => x.fit === "core").length;
    });
  }, [axes, lane]);

  const deskCount = MODALITY_INSTITUTES.filter((r) => r.lane === "desk").length;
  const refCount = MODALITY_INSTITUTES.length - deskCount;

  const toggleAxis = (id: ModalityAxisId) => {
    setAxes((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <DeskPageScroll data-page="modalityPlatforms" className="bg-[rgb(var(--bg-deep))]">
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4 px-4 py-5 pb-12 sm:px-5">
        <header>
          <h1 className="m-0 text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight text-ink">
            {it ? "Piattaforme di modality" : "Modality platforms"}
          </h1>
          <p className="mb-0 mt-1.5 max-w-[78ch] text-[13px] leading-relaxed text-ink-muted">
            {it
              ? "Proposta di screening. Istituti che sviluppano piattaforme per migliorare la molecola terapeutica: proteine, anticorpi, small molecule, linker per bi- e trispecifici, payload, PK-PD, e brain shuttle come vettore per tutte queste modality. Non è una classifica e non assegna punteggi."
              : "Screening proposal. Institutes that run platforms to improve the therapeutic molecule: proteins, antibodies, small molecules, linkers for bi- and trispecifics, payload, PK-PD, and a brain shuttle as a carrier for any of those modalities. Not a ranking, and no scores."}{" "}
            <span className="text-ink-muted/80">
              {it ? `Prima lista ${MODALITY_SCREEN_ASOF}.` : `First list ${MODALITY_SCREEN_ASOF}.`}
            </span>
          </p>
        </header>

        <section
          className="grid grid-cols-3 gap-px overflow-hidden rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--border))]"
          aria-label={it ? "Conteggi" : "Counts"}
        >
          {[
            [String(MODALITY_INSTITUTES.length), it ? "Istituti in lista" : "Institutes on the list"],
            [String(deskCount), it ? "Da chiamare · UK & IT" : "Call list · UK & IT"],
            [String(refCount), it ? "Barra di riferimento" : "Reference bar"],
          ].map(([n, label]) => (
            <div key={label} className="flex flex-col gap-0.5 bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3">
              <b className="font-mono text-[22px] font-medium tabular-nums text-ink">{n}</b>
              <span className="text-[12px] leading-snug text-ink-muted">{label}</span>
            </div>
          ))}
        </section>

        <section className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3.5">
          <h2 className="m-0 text-[14px] font-semibold text-ink">
            {it ? "Come entra un istituto" : "How an institute gets in"}
          </h2>
          <ul className="mb-0 mt-2 flex list-disc flex-col gap-1.5 pl-4 text-[13px] leading-relaxed text-ink-muted">
            {RULES.map((rule) => (
              <li key={rule.en}>{rule[lang]}</li>
            ))}
          </ul>
        </section>

        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={it ? "Assi" : "Axes"}>
            {MODALITY_AXIS_ORDER.map((id) => {
              const on = axes.includes(id);
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleAxis(id)}
                  className="cursor-pointer rounded-full border px-2.5 py-1 text-[12px] font-medium"
                  style={{
                    borderColor: MODALITY_AXIS_COLOR[id],
                    color: on ? "#fff" : MODALITY_AXIS_COLOR[id],
                    background: on ? MODALITY_AXIS_COLOR[id] : "transparent",
                  }}
                >
                  {MODALITY_AXIS_LABEL[id][lang]}
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={it ? "Lista" : "List"}>
            {(
              [
                ["all", it ? "Tutti" : "All"],
                ["desk", "UK & IT"],
                ["reference", it ? "Riferimento" : "Reference"],
              ] as const
            ).map(([id, label]) => {
              const on = lane === id;
              return (
                <button
                  key={id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setLane(id)}
                  className={`cursor-pointer rounded-full px-2.5 py-1 text-[12px] font-medium ${
                    on
                      ? "bg-[rgb(var(--ink))] text-[rgb(var(--bg-deep))]"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <ul className="m-0 flex list-none flex-col gap-2.5 p-0">
          {rows.map((row) => (
            <li
              key={row.id}
              className="rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3.5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="m-0 text-[15px] font-semibold text-ink">{row.name}</h2>
                <span className="text-[12px] text-ink-muted">
                  {row.place}
                  {" · "}
                  {row.lane === "desk"
                    ? "UK & IT"
                    : it
                      ? "Riferimento"
                      : "Reference"}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {row.axes.map((axis) => (
                  <span
                    key={axis.id}
                    className="rounded-full px-2 py-0.5 text-[11px] font-medium"
                    style={{
                      color: MODALITY_AXIS_COLOR[axis.id],
                      background: `${MODALITY_AXIS_COLOR[axis.id]}18`,
                    }}
                    title={axis.fit === "core" ? (it ? "Asse centrale" : "Core axis") : it ? "Adiacente" : "Adjacent"}
                  >
                    {MODALITY_AXIS_LABEL[axis.id][lang]}
                    {axis.fit === "adjacent" ? (it ? " · adiacente" : " · adjacent") : ""}
                  </span>
                ))}
              </div>
              <p className="mb-0 mt-2 text-[13px] leading-relaxed text-ink">{row.why[lang]}</p>
              <p className="mb-0 mt-1.5 text-[12px] leading-relaxed text-ink-muted">
                <span className="font-semibold text-ink">
                  {it ? "Prossimo controllo. " : "Next check. "}
                </span>
                {row.next[lang]}
              </p>
              <a
                href={row.href}
                target="_blank"
                rel="noreferrer"
                className="mt-2 inline-block text-[12px] font-medium text-[rgb(var(--accent))] hover:underline"
              >
                {it ? "Sito dell’istituto" : "Institute site"}
              </a>
            </li>
          ))}
        </ul>
        {rows.length === 0 ? (
          <p className="text-[13px] text-ink-muted">
            {it ? "Nessun istituto con questi filtri." : "No institute matches these filters."}
          </p>
        ) : null}
      </div>
    </DeskPageScroll>
  );
}
