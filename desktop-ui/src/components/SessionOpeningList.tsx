/**
 * Shared opening list for Start-ups and Patents.
 * Last 2 weeks, one row per item: area or indication, patent-cliff
 * membership, LOE revenue at risk, modality, country, city and/or institute.
 */
import { Fragment, useMemo, useState, type ReactNode } from "react";
import { ukItCountryChrome } from "../sheet/nextGenScoutMeta";
import type { StartupActivityKind } from "../sheet/platformStartupVerticals";

export type SessionOpeningRow = {
  id: string;
  when: string;
  title: string;
  kind?: string;
  areaOrIndication: string;
  inCliff: boolean;
  /** Cliff area the revenue figure belongs to. Shown as a tooltip on the dollar. */
  cliffHint: string;
  riskLabel: string;
  modality: string;
  country: "it" | "uk";
  place: string;
  /** Therapeutics / diagnostics / lab tools / other. Used by the activity filter. */
  activity?: StartupActivityKind;
};

type CountryFilter = "all" | "it" | "uk";

export function SessionOpeningList({
  it,
  title,
  blurb,
  rows,
  empty,
  renderDetail,
  onOpen,
}: {
  it: boolean;
  title: string;
  blurb: string;
  rows: SessionOpeningRow[];
  empty: string;
  renderDetail?: (id: string) => ReactNode;
  onOpen?: (row: SessionOpeningRow) => void;
}) {
  const [country, setCountry] = useState<CountryFilter>("all");
  const [openId, setOpenId] = useState<string | null>(null);

  const shown = useMemo(
    () => (country === "all" ? rows : rows.filter((row) => row.country === country)),
    [rows, country],
  );
  const itN = rows.filter((row) => row.country === "it").length;
  const ukN = rows.filter((row) => row.country === "uk").length;

  const headers = it
    ? ["Data", "Nome", "Area / indicazione", "Patent cliff", "Revenue a rischio", "Modality", "Paese", "Città / istituto"]
    : ["Date", "Name", "Area / indication", "Patent cliff", "Revenue at risk", "Modality", "Country", "City / institute"];

  return (
    <section className="rounded-lg border border-[rgb(var(--border))]/60 bg-white px-3 py-3">
      <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
        <div className="min-w-0">
          <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-black/60">{title}</p>
          <p className="m-0 mt-0.5 max-w-[90ch] text-[11.5px] leading-snug text-black/70" title={blurb}>
            {blurb}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {(
            [
              ["it", it ? `Italia (${itN})` : `Italy (${itN})`],
              ["uk", `UK (${ukN})`],
              ["all", it ? `Tutte (${rows.length})` : `All (${rows.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={`rounded-md border px-2 py-1 text-[11px] ${
                country === id
                  ? "border-black/30 bg-black/[0.06] font-semibold text-black"
                  : "border-black/10 text-black/70 hover:bg-black/[0.03]"
              }`}
              onClick={() => {
                setCountry(id);
                setOpenId(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-[min(42vh,440px)] overflow-auto">
        <table className="w-full min-w-[980px] border-collapse text-left">
          <thead className="sticky top-0 z-[1] bg-white">
            <tr className="border-b border-black/10 text-[10px] font-semibold uppercase tracking-wide text-black/50">
              {headers.map((label) => (
                <th key={label} className="px-2 py-1.5 font-semibold">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {shown.map((row) => {
              const chrome = ukItCountryChrome(row.country);
              const open = openId === row.id;
              const interactive = Boolean(renderDetail || onOpen);
              const activate = () => {
                if (renderDetail) setOpenId(open ? null : row.id);
                onOpen?.(row);
              };
              return (
                <Fragment key={row.id}>
                  <tr
                    className={`border-b border-black/5 align-top text-black ${chrome.card} ${
                      open ? chrome.headerOpen : ""
                    } ${interactive ? "cursor-pointer" : ""}`}
                    role={interactive ? "button" : undefined}
                    tabIndex={interactive ? 0 : undefined}
                    onClick={interactive ? activate : undefined}
                    onKeyDown={
                      interactive
                        ? (event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              activate();
                            }
                          }
                        : undefined
                    }
                  >
                    <td className="px-2 py-1.5 font-mono text-[11px] text-black/70">{row.when || "—"}</td>
                    <td className="px-2 py-1.5">
                      {row.kind ? (
                        <span className="mb-0.5 block text-[10px] font-semibold uppercase tracking-wide text-black/45">
                          {row.kind}
                        </span>
                      ) : null}
                      <span className="block text-[12.5px] font-semibold leading-snug">{row.title}</span>
                    </td>
                    <td className="px-2 py-1.5 text-[12px] leading-snug text-black/80">{row.areaOrIndication}</td>
                    <td className="px-2 py-1.5 text-[12px] font-medium text-black/80">
                      {row.inCliff ? (it ? "Sì" : "Yes") : "No"}
                    </td>
                    <td className="px-2 py-1.5 font-mono text-[12px] tabular-nums" title={row.cliffHint || undefined}>
                      {row.riskLabel}
                    </td>
                    <td className="px-2 py-1.5 text-[12px] leading-snug text-black/80">{row.modality}</td>
                    <td className="px-2 py-1.5">
                      <span className={`inline-block rounded px-1.5 py-0 text-[10px] font-semibold ${chrome.badge}`}>
                        {row.country.toUpperCase()}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-[12px] leading-snug text-black/80">{row.place}</td>
                  </tr>
                  {open && renderDetail ? (
                    <tr key={`${row.id}-detail`} className="border-b border-black/5">
                      <td colSpan={8} className="session-opening-sheet px-3 py-2">
                        {renderDetail(row.id)}
                      </td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {!shown.length ? <p className="mb-0 px-2 py-3 text-[12.5px] text-ink-muted">{empty}</p> : null}
      </div>
    </section>
  );
}
