/**
 * Nasdaq · BlackFriday — product search → Italian deal opportunities.
 * Benchmark = lowest non-discounted price today; each offer shows € / % savings vs that.
 * Wishlist = saved product searches (localStorage).
 */
import { Fragment, useCallback, useEffect, useState } from "react";
import {
  searchBlackFriday,
  type BlackFridayCategoryProduct,
  type BlackFridayExpertArticle,
  type BlackFridayOffer,
  type BlackFridayReviewSource,
  type BlackFridaySearchResult,
} from "../api/supernova";
import {
  isOnBlackFridayWishlist,
  listBlackFridayWishlist,
  removeBlackFridayWishlistItem,
  subscribeBlackFridayWishlist,
  upsertBlackFridayWishlistItem,
  type BlackFridayWishlistItem,
} from "../sheet/blackFridayWishlist";
import { DeskPageScroll } from "./DeskPageScroll";

function fmtEurOrNa(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "n/a";
  return new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
  }).format(n);
}

function discountLabel(pct: number | null | undefined): string {
  if (pct == null || !Number.isFinite(pct)) return "n/a";
  const sign = pct > 0 ? "−" : pct < 0 ? "+" : "";
  return `${sign}${Math.abs(pct).toFixed(1)}%`;
}

function savingsLabel(eur: number | null | undefined, pct: number | null | undefined): string {
  if (eur == null || !Number.isFinite(eur)) return "n/a";
  const money = new Intl.NumberFormat("it-IT", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
  }).format(Math.abs(eur));
  const sign = eur > 0 ? "−" : eur < 0 ? "+" : "";
  const pctPart = pct != null && Number.isFinite(pct) ? ` (${discountLabel(pct)})` : "";
  return `${sign}${money}${pctPart}`;
}

function reviewLabel(row: Pick<BlackFridayOffer, "rating" | "reviewCount">): string {
  if (row.rating == null && row.reviewCount == null) return "n/a";
  const bits: string[] = [];
  if (row.rating != null) bits.push(`${row.rating.toFixed(1)}/5`);
  if (row.reviewCount != null) bits.push(`(${row.reviewCount})`);
  return bits.join(" ");
}

function benchmarkSourceLabel(src: string | null | undefined, it: boolean): string {
  if (src === "min_list_today") {
    return it ? "listino più basso di oggi" : "lowest list price today";
  }
  if (src === "max_offer_today") {
    return it ? "proxy: offerta più alta di oggi" : "proxy: highest offer today";
  }
  return "";
}

function reviewSourceLabel(row: BlackFridayReviewSource | null | undefined): string {
  if (!row) return "n/a";
  const bits: string[] = [];
  if (row.rating != null) bits.push(`${row.rating.toFixed(1)}/5`);
  if (row.reviewCount != null) bits.push(`(${row.reviewCount})`);
  return bits.length ? bits.join(" ") : "n/a";
}

function snapshotFromResult(payload: BlackFridaySearchResult): {
  title: string | null;
  bestPrice: number | null;
  benchmarkPrice: number | null;
  bestSavingsEur: number | null;
  offerCount: number;
} {
  const offers = payload.offers ?? [];
  const priced = offers
    .map((o) => o.price)
    .filter((p): p is number => typeof p === "number" && Number.isFinite(p));
  const savings = offers
    .map((o) => o.savingsEur)
    .filter((p): p is number => typeof p === "number" && Number.isFinite(p));
  return {
    title: payload.product?.title || payload.query || null,
    bestPrice: priced.length ? Math.min(...priced) : null,
    benchmarkPrice:
      typeof payload.benchmarkPrice === "number" ? payload.benchmarkPrice : null,
    bestSavingsEur: savings.length ? Math.max(...savings) : null,
    offerCount: offers.length,
  };
}

type BlackFridayHistoryEntry = {
  query: string;
  mode: "auto" | "product" | "category";
  result: BlackFridaySearchResult;
};

export function BlackFridayPage({ it = false }: { it?: boolean }) {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"auto" | "product" | "category">("auto");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BlackFridaySearchResult | null>(null);
  const [expandedProduct, setExpandedProduct] = useState<string | null>(null);
  const [history, setHistory] = useState<BlackFridayHistoryEntry[]>([]);
  const [wishlist, setWishlist] = useState<BlackFridayWishlistItem[]>(() =>
    listBlackFridayWishlist(),
  );

  useEffect(() => subscribeBlackFridayWishlist(() => setWishlist(listBlackFridayWishlist())), []);

  const goBack = useCallback(() => {
    setHistory((prev) => {
      if (!prev.length) return prev;
      const next = prev.slice(0, -1);
      const last = prev[prev.length - 1];
      setQuery(last.query);
      setMode(last.mode);
      setResult(last.result);
      setError(null);
      setExpandedProduct(null);
      return next;
    });
  }, []);

  const runSearch = useCallback(
    async (raw?: string, modeOverride?: "auto" | "product" | "category") => {
      const q = (raw ?? query).trim();
      if (q.length < 2) {
        setError(it ? "Inserisci almeno 2 caratteri." : "Enter at least 2 characters.");
        return;
      }
      const searchMode = modeOverride ?? mode;
      // Drill-down from category → product: keep category result for ← back.
      if (
        result?.mode === "category" &&
        searchMode === "product" &&
        result.query
      ) {
        setHistory((prev) => [
          ...prev,
          {
            query: result.query || query,
            mode: "category",
            result,
          },
        ]);
      } else if (!modeOverride || modeOverride === mode) {
        // Fresh search from the form: clear navigation stack.
        setHistory([]);
      }
      setQuery(q);
      setBusy(true);
      setError(null);
      setExpandedProduct(null);
      try {
        const payload = await searchBlackFriday(q, { mode: searchMode, maxProducts: 6 });
        setResult(payload);
        if (!payload.ok && payload.error) {
          setError(payload.error);
        }
        // Refresh snapshot if already on wishlist (product mode).
        if (isOnBlackFridayWishlist(q) && payload.ok && payload.mode !== "category") {
          const snap = snapshotFromResult(payload);
          upsertBlackFridayWishlistItem({
            query: q,
            ...snap,
            lastCheckedAt: new Date().toISOString(),
            keepSavedAt: true,
          });
        }
      } catch (exc) {
        setResult(null);
        setError(exc instanceof Error ? exc.message : String(exc));
      } finally {
        setBusy(false);
      }
    },
    [query, it, mode, result],
  );

  const onWishlist = isOnBlackFridayWishlist(query);
  const canSave = query.trim().length >= 2;

  const toggleWishlist = useCallback(() => {
    const q = query.trim();
    if (q.length < 2) return;
    if (isOnBlackFridayWishlist(q)) {
      removeBlackFridayWishlistItem(q);
      return;
    }
    const snap =
      result?.query?.toLowerCase() === q.toLowerCase()
        ? snapshotFromResult(result)
        : {
            title: q,
            bestPrice: null,
            benchmarkPrice: null,
            bestSavingsEur: null,
            offerCount: 0,
          };
    upsertBlackFridayWishlistItem({
      query: q,
      ...snap,
      lastCheckedAt:
        result?.query?.toLowerCase() === q.toLowerCase()
          ? new Date().toISOString()
          : null,
    });
  }, [query, result]);

  const offers: BlackFridayOffer[] = result?.offers ?? [];
  const deep = result?.shopDeepLinks ?? [];
  const benchmark = result?.benchmarkPrice ?? null;
  const reviews = result?.reviews;
  const expertArticles: BlackFridayExpertArticle[] = result?.expertArticles ?? [];
  const categoryProducts: BlackFridayCategoryProduct[] = result?.products ?? [];
  const isCategory = result?.mode === "category";

  return (
    <DeskPageScroll data-page="black-friday" className="px-3 pt-2 pb-3 gap-3">
      <header className="shrink-0 rounded-xl border border-[#F3C451]/25 bg-[rgb(var(--surface))] px-3 py-2.5">
        <div className="flex flex-wrap items-center gap-2">
          {history.length ? (
            <button
              type="button"
              onClick={goBack}
              disabled={busy}
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-white/15 bg-black/30 text-[16px] leading-none text-[#C5CDDC] hover:border-[#F3C451]/50 hover:text-[#F3C451] disabled:opacity-50"
              title={
                it
                  ? `Torna a: ${history[history.length - 1]?.result.category || history[history.length - 1]?.query || "indietro"}`
                  : `Back to: ${history[history.length - 1]?.result.category || history[history.length - 1]?.query || "previous"}`
              }
              aria-label={it ? "Indietro" : "Back"}
            >
              ←
            </button>
          ) : null}
          <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-[#F3C451]">
            BlackFriday
          </p>
          {history.length ? (
            <p className="m-0 truncate text-[11px] text-ink-faint">
              {it ? "da" : "from"}{" "}
              <span className="text-ink-muted">
                {history[history.length - 1]?.result.category ||
                  history[history.length - 1]?.query}
              </span>
            </p>
          ) : null}
        </div>
        <p className="m-0 mt-1 text-[12px] leading-snug text-[#C5CDDC]">
          {it
            ? "Query in italiano o inglese. Prodotto o categoria (es. «robot per piscine» / «pool robots»): Gemini elenca i modelli, poi prezzi/sconti/recensioni."
            : "Italian or English queries. Product or category (e.g. “robot per piscine” / “pool robots”): Gemini lists models, then prices/discounts/reviews."}
        </p>
        <form
          className="mt-2.5 flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setHistory([]);
            void runSearch();
          }}
        >
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              it
                ? "IT/EN — es. robot per piscine · pool robots · Beatbot AquaSense 2…"
                : "IT/EN — e.g. pool robots · robot per piscine · Beatbot AquaSense 2…"
            }
            className="min-w-[16rem] flex-1 rounded-md border border-white/15 bg-black/30 px-3 py-1.5 text-[13px] text-ink outline-none focus:border-[#F3C451]/60"
            disabled={busy}
          />
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value as "auto" | "product" | "category")}
            disabled={busy}
            className="rounded-md border border-white/15 bg-black/30 px-2 py-1.5 text-[12px] text-ink outline-none focus:border-[#F3C451]/60"
            title={it ? "Tipo di ricerca" : "Search type"}
          >
            <option value="auto">{it ? "Auto" : "Auto"}</option>
            <option value="category">{it ? "Categoria" : "Category"}</option>
            <option value="product">{it ? "Prodotto" : "Product"}</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            className="rounded-md bg-[#F3C451] px-3 py-1.5 text-[12px] font-bold uppercase tracking-wide text-black disabled:opacity-50"
          >
            {busy
              ? mode === "category" || mode === "auto"
                ? it
                  ? "Espando…"
                  : "Expanding…"
                : it
                  ? "Cerco…"
                  : "Searching…"
              : it
                ? "Cerca"
                : "Search"}
          </button>
          <button
            type="button"
            disabled={!canSave || busy}
            onClick={toggleWishlist}
            className={`rounded-md border px-3 py-1.5 text-[12px] font-semibold uppercase tracking-wide disabled:opacity-50 ${
              onWishlist
                ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-300"
                : "border-white/20 bg-black/30 text-[#C5CDDC] hover:border-[#F3C451]/50 hover:text-[#F3C451]"
            }`}
            title={
              onWishlist
                ? it
                  ? "Rimuovi dalla wishlist"
                  : "Remove from wishlist"
                : it
                  ? "Salva questa ricerca nella wishlist"
                  : "Save this search to the wishlist"
            }
          >
            {onWishlist
              ? it
                ? "In wishlist ✓"
                : "On wishlist ✓"
              : it
                ? "+ Wishlist"
                : "+ Wishlist"}
          </button>
        </form>
        {error ? <p className="m-0 mt-2 text-[12px] text-rose-300">{error}</p> : null}
        {result?.note ? (
          <p className="m-0 mt-2 text-[11px] leading-snug text-ink-muted">{result.note}</p>
        ) : null}
      </header>

      {wishlist.length ? (
        <section className="shrink-0 rounded-xl border border-white/[0.08] bg-[rgb(var(--surface))] px-3 py-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="m-0 text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
              {it ? "Wishlist prodotti" : "Product wishlist"}
              <span className="ml-2 font-mono text-ink-muted normal-case tracking-normal">
                ({wishlist.length})
              </span>
            </p>
            <p className="m-0 text-[10px] text-ink-faint">
              {it
                ? "Salvata nel browser · clic = nuova ricerca"
                : "Saved in browser · click = re-search"}
            </p>
          </div>
          <ul className="m-0 mt-2 list-none space-y-1.5 p-0">
            {wishlist.map((item) => (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-2 rounded-md border border-white/[0.06] bg-black/20 px-2.5 py-1.5"
              >
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runSearch(item.query)}
                  className="min-w-0 flex-1 text-left disabled:opacity-50"
                >
                  <span className="block truncate text-[13px] font-medium text-ink hover:text-[#F3C451]">
                    {item.title || item.query}
                  </span>
                  <span className="mt-0.5 block font-mono text-[11px] text-ink-muted">
                    {item.query !== item.title ? `${item.query} · ` : ""}
                    {it ? "best" : "best"} {fmtEurOrNa(item.bestPrice)}
                    {typeof item.packLiters === "number" && item.packLiters > 0
                      ? ` (${item.packLiters}L)`
                      : ""}
                    {" · "}
                    {it ? "bench" : "bench"} {fmtEurOrNa(item.benchmarkPrice)}
                    {item.bestSavingsEur != null && item.bestSavingsEur > 0
                      ? ` · ${it ? "risparmio" : "save"} ${fmtEurOrNa(item.bestSavingsEur)}`
                      : ""}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void runSearch(item.query)}
                  className="rounded border border-white/15 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[#C5CDDC] hover:border-[#F3C451]/50 hover:text-[#F3C451] disabled:opacity-50"
                >
                  {it ? "Aggiorna" : "Refresh"}
                </button>
                <button
                  type="button"
                  onClick={() => removeBlackFridayWishlistItem(item.id)}
                  className="rounded border border-rose-400/30 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-rose-300/90 hover:bg-rose-500/10"
                  title={it ? "Rimuovi dalla wishlist" : "Remove from wishlist"}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        <p className="m-0 shrink-0 px-1 text-[11px] text-ink-faint">
          {it
            ? "Wishlist vuota — cerca un prodotto e premi “+ Wishlist”."
            : "Wishlist empty — search a product and press “+ Wishlist”."}
        </p>
      )}

      {isCategory ? (
        <section className="shrink-0 rounded-xl border border-white/[0.08] bg-[rgb(var(--surface))] px-3 py-2.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="m-0 text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
                {it ? "Categoria" : "Category"}
              </p>
              <p className="m-0 mt-0.5 text-[14px] font-medium text-ink">
                {result?.category || result?.query}
              </p>
            </div>
            <p className="m-0 font-mono text-[12px] text-ink-muted">
              {categoryProducts.length} {it ? "prodotti" : "products"}
            </p>
          </div>
          {categoryProducts.length ? (
            <div className="mt-2 overflow-auto">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead className="text-[10px] uppercase tracking-wide text-ink-faint">
                  <tr>
                    <th className="px-2 py-1.5 font-semibold">{it ? "Prodotto" : "Product"}</th>
                    <th className="px-2 py-1.5 font-semibold tabular-nums">
                      {it ? "Best price" : "Best price"}
                    </th>
                    <th className="px-2 py-1.5 font-semibold tabular-nums">Benchmark</th>
                    <th className="px-2 py-1.5 font-semibold tabular-nums">
                      {it ? "Risparmio" : "Savings"}
                    </th>
                    <th className="px-2 py-1.5 font-semibold">Amazon</th>
                    <th className="px-2 py-1.5 font-semibold">Google</th>
                    <th className="px-2 py-1.5 font-semibold" />
                  </tr>
                </thead>
                <tbody>
                  {categoryProducts.map((row) => {
                    const open = expandedProduct === row.name;
                    return (
                      <Fragment key={row.name}>
                        <tr className="border-t border-white/[0.06] hover:bg-white/[0.03]">
                          <td className="px-2 py-2 align-top">
                            <button
                              type="button"
                              className="text-left font-medium text-ink hover:text-[#F3C451]"
                              onClick={() =>
                                setExpandedProduct(open ? null : row.name)
                              }
                            >
                              {row.name}
                            </button>
                          </td>
                          <td className="px-2 py-2 align-top font-mono tabular-nums text-ink">
                            {fmtEurOrNa(row.bestPrice)}
                            {typeof row.packLiters === "number" && row.packLiters > 0 ? (
                              <span className="ml-1 text-[10px] text-ink-muted">
                                / {row.packLiters}L
                              </span>
                            ) : null}
                          </td>
                          <td className="px-2 py-2 align-top font-mono tabular-nums text-ink-muted">
                            {fmtEurOrNa(row.benchmarkPrice)}
                          </td>
                          <td
                            className={`px-2 py-2 align-top font-mono tabular-nums ${
                              (row.bestSavingsEur ?? 0) > 0
                                ? "text-emerald-400"
                                : "text-ink-muted"
                            }`}
                          >
                            {savingsLabel(row.bestSavingsEur, row.discountPct)}
                          </td>
                          <td className="px-2 py-2 align-top font-mono text-ink-muted">
                            {reviewSourceLabel(row.reviews?.amazon)}
                          </td>
                          <td className="px-2 py-2 align-top font-mono text-ink-muted">
                            {reviewSourceLabel(row.reviews?.google)}
                          </td>
                          <td className="px-2 py-2 align-top">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void runSearch(row.name, "product")}
                              className="rounded border border-white/15 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[#C5CDDC] hover:border-[#F3C451]/50 hover:text-[#F3C451] disabled:opacity-50"
                            >
                              {it ? "Dettaglio" : "Detail"}
                            </button>
                          </td>
                        </tr>
                        {open && (row.topOffers?.length || 0) > 0 ? (
                          <tr className="bg-black/20">
                            <td colSpan={7} className="px-3 py-2">
                              <p className="m-0 mb-1 text-[10px] uppercase tracking-wide text-ink-faint">
                                {it ? "Top offerte" : "Top offers"}
                              </p>
                              <ul className="m-0 list-none space-y-1 p-0">
                                {(row.topOffers || []).map((o, i) => (
                                  <li
                                    key={`${o.url}-${i}`}
                                    className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[11px]"
                                  >
                                    <span className="font-medium text-ink">
                                      {o.merchant || "n/a"}
                                    </span>
                                    <span className="font-mono text-ink">
                                      {fmtEurOrNa(o.price)}
                                      {typeof o.packLiters === "number" && o.packLiters > 0
                                        ? ` / ${o.packLiters}L`
                                        : ""}
                                    </span>
                                    {typeof o.pricePerLiter === "number" ? (
                                      <span className="font-mono text-ink-muted">
                                        {fmtEurOrNa(o.pricePerLiter)}/L
                                      </span>
                                    ) : null}
                                    <span className="font-mono text-ink-muted">
                                      {savingsLabel(o.savingsEur, o.discountPct)}
                                    </span>
                                    <a
                                      href={o.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="truncate text-[rgb(var(--accent))] hover:underline"
                                    >
                                      {(o.title || o.url).slice(0, 70)}
                                    </a>
                                  </li>
                                ))}
                              </ul>
                            </td>
                          </tr>
                        ) : null}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="m-0 mt-2 text-[12px] text-ink-muted">
              {it
                ? "Nessun prodotto trovato per la categoria."
                : "No products found for this category."}
            </p>
          )}
        </section>
      ) : null}

      {result && !isCategory ? (
        <section className="shrink-0 rounded-xl border border-white/[0.08] bg-[rgb(var(--surface))] px-3 py-2.5">
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <p className="m-0 text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
                {it ? "Prodotto" : "Product"}
              </p>
              <p className="m-0 mt-0.5 text-[13px] font-medium text-ink">
                {result.product?.title || result.query}
              </p>
            </div>
            <div>
              <p className="m-0 text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
                {it ? "Benchmark (senza sconto)" : "Benchmark (no discount)"}
              </p>
              <p className="m-0 mt-0.5 font-mono text-[15px] font-semibold text-[#F3C451]">
                {fmtEurOrNa(benchmark)}
              </p>
              <p className="m-0 text-[10px] text-ink-faint">
                {benchmarkSourceLabel(result.benchmarkSource, it) || "n/a"}
              </p>
            </div>
            <div>
              <p className="m-0 text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
                Amazon
              </p>
              <p className="m-0 mt-0.5 font-mono text-[13px] text-ink">
                {reviews?.amazon?.url ? (
                  <a
                    href={reviews.amazon.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[rgb(var(--accent))] hover:underline"
                  >
                    {reviewSourceLabel(reviews.amazon)}
                  </a>
                ) : (
                  reviewSourceLabel(reviews?.amazon)
                )}
              </p>
            </div>
            <div>
              <p className="m-0 text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
                Google
              </p>
              <p className="m-0 mt-0.5 font-mono text-[13px] text-ink">
                {reviews?.google?.url ? (
                  <a
                    href={reviews.google.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-[rgb(var(--accent))] hover:underline"
                  >
                    {reviewSourceLabel(reviews.google)}
                  </a>
                ) : (
                  reviewSourceLabel(reviews?.google)
                )}
              </p>
            </div>
            <div>
              <p className="m-0 text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
                {it ? "Offerte" : "Offers"}
              </p>
              <p className="m-0 mt-0.5 font-mono text-[13px] text-ink">{offers.length}</p>
            </div>
          </div>
          {(reviews?.amazon?.summary || reviews?.google?.summary) && (
            <div className="mt-2 space-y-1 text-[11px] leading-snug text-ink-muted">
              {reviews.amazon?.summary ? (
                <p className="m-0">
                  <span className="text-ink-faint">Amazon: </span>
                  {reviews.amazon.summary}
                </p>
              ) : null}
              {reviews.google?.summary ? (
                <p className="m-0">
                  <span className="text-ink-faint">Google: </span>
                  {reviews.google.summary}
                </p>
              ) : null}
            </div>
          )}
          {result.geminiIntel && !result.geminiIntel.ok && result.geminiIntel.error ? (
            <p className="m-0 mt-2 text-[11px] text-ink-faint">
              Gemini: {result.geminiIntel.error}
            </p>
          ) : null}
        </section>
      ) : null}

      {/* Offers first — flex-1 was collapsing the table under tall Gemini reviews. */}
      {!isCategory && offers.length ? (
        <section className="shrink-0 rounded-xl border border-white/[0.08] bg-[rgb(var(--surface))]">
          <div className="flex items-baseline justify-between gap-2 border-b border-white/[0.06] px-3 py-2">
            <p className="m-0 text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
              {it ? "Lista offerte" : "Offer list"}
            </p>
            <p className="m-0 font-mono text-[11px] text-ink-muted">
              {offers.length} {it ? "risultati" : "results"}
            </p>
          </div>
          <div className="max-h-[min(28rem,55vh)] overflow-auto">
            <table className="w-full border-collapse text-left text-[12px]">
              <thead className="sticky top-0 z-10 bg-[#121729] text-[10px] uppercase tracking-wide text-ink-faint">
                <tr>
                  <th className="px-3 py-2 font-semibold">Shop</th>
                  <th className="px-3 py-2 font-semibold">
                    {it ? "Prodotto / link" : "Product / link"}
                  </th>
                  <th className="px-3 py-2 font-semibold tabular-nums">
                    {it ? "Prezzo offerto" : "Offer price"}
                  </th>
                  <th className="px-3 py-2 font-semibold tabular-nums">
                    {it ? "Prezzo non scontato" : "Non-discounted"}
                  </th>
                  <th className="px-3 py-2 font-semibold tabular-nums">
                    {it ? "Risparmio vs benchmark" : "Savings vs benchmark"}
                  </th>
                  <th className="px-3 py-2 font-semibold">{it ? "Recensione" : "Reviews"}</th>
                </tr>
              </thead>
              <tbody>
                {offers.map((row, idx) => {
                  const save = row.savingsEur;
                  return (
                    <tr
                      key={`${row.url}-${idx}`}
                      className="border-t border-white/[0.06] hover:bg-white/[0.03]"
                    >
                      <td className="px-3 py-2 align-top font-medium text-ink">
                        {row.merchant || "n/a"}
                      </td>
                      <td className="px-3 py-2 align-top">
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[rgb(var(--accent))] hover:underline"
                          title={row.snippet || row.title}
                        >
                          {(row.title || row.url).slice(0, 90)}
                          {(row.title || "").length > 90 ? "…" : ""}
                        </a>
                      </td>
                      <td className="px-3 py-2 align-top font-mono tabular-nums text-ink">
                        {fmtEurOrNa(row.price)}
                      </td>
                      <td className="px-3 py-2 align-top font-mono tabular-nums text-ink-muted">
                        {fmtEurOrNa(row.listPrice)}
                      </td>
                      <td
                        className={`px-3 py-2 align-top font-mono tabular-nums ${
                          (save ?? 0) > 0
                            ? "text-emerald-400"
                            : (save ?? 0) < 0
                              ? "text-rose-300"
                              : "text-ink-muted"
                        }`}
                      >
                        {savingsLabel(row.savingsEur, row.discountPct)}
                      </td>
                      <td className="px-3 py-2 align-top font-mono text-ink-muted">
                        {reviewLabel(row)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      ) : result && !busy && !isCategory ? (
        <p className="m-0 shrink-0 px-1 text-[12px] text-ink-muted">
          {it
            ? "Nessuna offerta scrapata — usa i link shop sotto."
            : "No scraped offers — use the shop links below."}
        </p>
      ) : null}

      {expertArticles.length ? (
        <section className="shrink-0 rounded-xl border border-white/[0.08] bg-[rgb(var(--surface))] px-3 py-2.5">
          <p className="m-0 text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
            {it ? "Confronti esperti (Gemini)" : "Expert comparisons (Gemini)"}
          </p>
          {result?.techNotes ? (
            <p className="m-0 mt-1.5 text-[12px] leading-snug text-[#C5CDDC]">{result.techNotes}</p>
          ) : null}
          <ul className="m-0 mt-2 list-none space-y-2 p-0">
            {expertArticles.map((art) => (
              <li key={art.url} className="border-t border-white/[0.06] pt-2 first:border-0 first:pt-0">
                <a
                  href={art.url}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[13px] font-medium text-[rgb(var(--accent))] hover:underline"
                >
                  {art.title}
                </a>
                <p className="m-0 mt-0.5 text-[11px] text-ink-faint">
                  {[art.outlet, art.verdict].filter(Boolean).join(" · ") || "—"}
                </p>
                {art.summary ? (
                  <p className="m-0 mt-0.5 text-[11px] leading-snug text-ink-muted">{art.summary}</p>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {deep.length ? (
        <section className="shrink-0 rounded-xl border border-white/[0.08] bg-[rgb(var(--surface))] px-3 py-2.5">
          <p className="m-0 text-[10px] font-semibold uppercase tracking-wide text-ink-faint">
            {it ? "Cerca direttamente sugli shop IT" : "Search directly on IT shops"}
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {deep.map((link) => (
              <a
                key={link.merchant + link.url}
                href={link.url}
                target="_blank"
                rel="noreferrer"
                className="rounded-md border border-white/15 bg-black/25 px-2 py-1 text-[11px] font-medium text-[#C5CDDC] hover:border-[#F3C451]/50 hover:text-[#F3C451]"
              >
                {link.merchant}
              </a>
            ))}
          </div>
        </section>
      ) : null}
    </DeskPageScroll>
  );
}
