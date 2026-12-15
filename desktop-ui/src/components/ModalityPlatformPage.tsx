/**
 * Patents VC desk — fortnight list, then indication pie with maps, modality /
 * technology bars, full-width project table and product deep dive.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { DeskPageScroll } from "./DeskPageScroll";
import { PlatformsNewHitsModal } from "./PlatformsNewHitsModal";
import { SessionOpeningList, type SessionOpeningRow } from "./SessionOpeningList";
import { IndicationAreaSession, type IndicationDeskItem } from "./IndicationAreaSession";
import { ClampHoverText } from "./HoverFullText";
import { ukItCountryChrome } from "../sheet/nextGenScoutMeta";
import {
  ackPlatformsNewHits,
  fetchPlatformsDesk,
  fetchPlatformsPaperMeta,
  fetchPlatformsPatentMeta,
  type PlatformsNewHit,
} from "../api/supernova";
import {
  claimBiweeklyAutoOpen,
  isFortnightNewHit,
  markHitsPresented,
  noticeFromHits,
  readBiweeklyNotice,
  unpresentedHits,
  writeBiweeklyNotice,
  type BiweeklyNotice,
} from "../sheet/platformsBiweeklyNotice";
import { isSameRomeDay } from "../sheet/catalystDeskNewLedger";
import { cliffRiskForArea, formatCliffRiskBn } from "../sheet/sessionCliffRisk";
import { consumePlatformDeskFocus } from "../sheet/platformDeskFocus";
import {
  STARTUP_ACTIVITY_LABEL,
  STARTUP_AREA_LABEL,
  STARTUP_AREA_PIE_LABEL,
  STARTUP_FORTNIGHT_DAYS,
  STARTUP_MODALITY_LABEL,
  STARTUP_MODALITY_ORDER,
  classifyActivityFromText,
  classifyAreaFromText,
  emptyActivityCounts,
  indicationAreaBucket,
  deskTreatmentModalitiesFromActivity,
  withDigitalHealthModality,
  isPlatformTechnologyText,
  incorporatedWithinDays,
  type StartupActivityKind,
  type StartupModalityId,
} from "../sheet/platformStartupVerticals";
import {
  PLATFORM_FAMILY_COLOR,
  PLATFORM_FAMILY_ORDER,
  PLATFORM_FAMILY_SHORT,
  PLATFORM_MODALITY_COLOR,
  PLATFORM_MODALITY_ORDER,
  PLATFORM_MODALITY_SHORT,
  PLATFORM_PATENT_ASOF,
  PLATFORM_UNIVERSITIES,
  PLATFORM_PROFILE_ASOF,
  applyPlatformsDeskOverlay,
  ensurePlatformsDeskOverlay,
  deskPeopleForFamily,
  deskPersonByName,
  indicationLabelForTable,
  modalitiesOfPaper,
  modalitiesOfPatent,
  modalitiesOfText,
  molecularTargetFromText,
  technologiesOfActivity,
  authorsListText,
  paperByHref,
  paperAuthorChips,
  paperFromHitLike,
  paperIsReview,
  patentAuthorChips,
  findDeskPatent,
  patentByNumber,
  patentInWindow,
  patentWorkKey,
  profileForInventor,
  spinoffsForPatent,
  type PlatformFamilyId,
  type PlatformInventorRow,
  type PlatformModalityId,
  type PlatformPaper,
  type PlatformPatent,
  type PlatformUniversity,
} from "../sheet/modalityPlatformPatentScreen";
import { DealflowMigrateButton } from "./DealflowMigrateButton";
import { draftFromPaper, draftFromPatent, draftFromPerson } from "../sheet/vcDealflow";

function textOf(value: { en: string; it: string } | undefined, lang: "en" | "it"): string {
  return (value?.[lang] || value?.en || "").trim();
}

/** Drop trailing ``...`` / ``…`` and stubs; close patent-card prose as a finished sentence. */
function finishProseDisplay(raw: string): string {
  let s = String(raw || "").replace(/\s+/g, " ").trim();
  if (!s) return "";
  const hadEllipsis = /(?:\.{3,}|…+)\s*$/u.test(s);
  s = s.replace(/(?:\s*\.{3,}|…+)\s*$/u, "").replace(/[ ,;:-]+$/u, "").trim();
  if (!s) return "";
  if (/[.!?]$/u.test(s)) return s;
  s = s
    .replace(
      /\s+(?:wher(?:e(?:in)?)?|antib(?:ody)?|directed|having|wherein|said|comprising|including|starting|generated|using|and|or|to|from|[a-z]{1,3})$/iu,
      "",
    )
    .replace(/[ ,;:-]+$/u, "")
    .trim();
  if (s.includes(",") && !/[.!?]$/u.test(s)) {
    const idx = s.lastIndexOf(",");
    const head = s.slice(0, idx).replace(/[ ,;:-]+$/u, "").trim();
    const tail = s.slice(idx + 1).trim();
    if (
      head &&
      tail &&
      (tail.length < 90 ||
        hadEllipsis ||
        /^(?:wherein|having|directed|starting|generated|using|said)\b/iu.test(tail))
    ) {
      s = head;
    }
  }
  const last = Math.max(s.lastIndexOf("."), s.lastIndexOf("!"), s.lastIndexOf("?"));
  if (last >= 24) {
    const tail = s.slice(last + 1).trim();
    if (hadEllipsis || (tail && tail.length < 80 && !/[.!?]$/u.test(tail))) {
      return s.slice(0, last + 1).trim();
    }
  }
  s = s.replace(/[ ,;:-]+$/u, "").trim();
  if (s && !/[.!?]$/u.test(s)) s = `${s}.`;
  return s;
}

function normalizeSearch(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function indicationQuality(text: string | null | undefined): number {
  const value = (text || "").trim();
  if (!value || value === "—") return 0;
  let score = Math.min(value.length, 90);
  if (/^[a-z]/.test(value)) score -= 40;
  if (value.length < 48 && /\b(using|said|same|thereof|comprising)\b/i.test(value)) score -= 25;
  if (value.includes("/")) score += 12;
  return score;
}

function unionIds(current: string[], extra: string[]): string[] {
  const out = [...current];
  for (const id of extra) {
    if (!out.includes(id)) out.push(id);
  }
  return out;
}

/** Keep one row when the same filing is published again (another country or a later year). */
function mergePatentReport(into: IndicationDeskItem, extra: IndicationDeskItem) {
  const extraNewer = (extra.year || 0) > (into.year || 0);
  const keepExtraIndication = indicationQuality(extra.indication) > indicationQuality(into.indication);
  if (extraNewer) {
    into.id = extra.id;
    into.year = extra.year;
    into.title = extra.title;
    into.city = extra.city;
    into.meta = extra.meta;
    into.country = extra.country;
    if (keepExtraIndication) into.area = extra.area;
  } else if (keepExtraIndication) {
    into.area = extra.area;
  }
  if (keepExtraIndication) into.indication = extra.indication;
  if (!into.molecularTarget && extra.molecularTarget) into.molecularTarget = extra.molecularTarget;
  into.modalities = unionIds(into.modalities, extra.modalities);
  into.technologies = unionIds(into.technologies, extra.technologies);
  const authors = [...(into.authors || [])];
  for (const author of extra.authors || []) {
    if (!authors.some((row) => row.id === author.id)) authors.push(author);
  }
  into.authors = authors;
}

function indicationMatchesQuery(item: IndicationDeskItem, qNorm: string): boolean {
  if (!qNorm) return true;
  const sourceBits =
    item.source === "review"
      ? ["review", "rassegna", "paper", "articolo"]
      : item.source === "paper"
        ? ["paper", "articolo"]
        : item.source === "patent"
          ? ["patent", "brevetto"]
          : item.source === "company"
            ? ["company", "societa", "società", "startup"]
            : [];
  const modalityBits = item.modalities.flatMap((id) => {
    if (!(STARTUP_MODALITY_ORDER as readonly string[]).includes(id)) return [id];
    const mid = id as StartupModalityId;
    return [id, STARTUP_MODALITY_LABEL[mid].en, STARTUP_MODALITY_LABEL[mid].it];
  });
  const techBits = item.technologies.flatMap((id) => {
    if (!(PLATFORM_FAMILY_ORDER as readonly string[]).includes(id)) return [id];
    const fid = id as PlatformFamilyId;
    return [id, PLATFORM_FAMILY_SHORT[fid].en, PLATFORM_FAMILY_SHORT[fid].it];
  });
  const areaBits = item.area
    ? [
        item.area,
        STARTUP_AREA_PIE_LABEL[item.area]?.en || "",
        STARTUP_AREA_PIE_LABEL[item.area]?.it || "",
      ]
    : ["uncategorized", STARTUP_AREA_PIE_LABEL.uncategorized.en, STARTUP_AREA_PIE_LABEL.uncategorized.it];
  const hay = normalizeSearch(
    [
      item.id,
      item.title,
      item.city,
      item.meta,
      item.source || "",
      item.year != null ? String(item.year) : "",
      item.indication || "",
      item.molecularTarget || "",
      ...sourceBits,
      ...modalityBits,
      ...techBits,
      ...areaBits,
    ]
      .filter(Boolean)
      .join(" "),
  );
  const toks = qNorm.split(/\s+/).filter(Boolean);
  // Traction “Patents (N)” hands off several pub numbers; treat that as OR.
  const patentLike = toks.length > 1 && toks.every((tok) => /\d/.test(tok) && tok.length >= 5);
  return patentLike ? toks.some((tok) => hay.includes(tok)) : toks.every((tok) => hay.includes(tok));
}

function openingMatchesQuery(row: SessionOpeningRow, qNorm: string): boolean {
  if (!qNorm) return true;
  const hay = normalizeSearch(
    [row.id, row.title, row.kind, row.areaOrIndication, row.modality, row.place, row.country]
      .filter(Boolean)
      .join(" "),
  );
  return qNorm.split(/\s+/).every((tok) => hay.includes(tok));
}

function realInventorNames(patent: PlatformPatent): string[] {
  const fromPatent = (patent.inventors || [])
    .map((row) => String(row || "").trim())
    .filter((name) => name && !/^screened\s+inventor$/i.test(name));
  if (fromPatent.length) return [...new Set(fromPatent)];
  return patentAuthorChips(patent.number)
    .map((row) => row.name)
    .filter((name) => name && !/^screened\s+inventor$/i.test(name));
}

function PatentCard({
  patent,
  it,
  lang,
  portfolio,
  onInventorOpen,
}: {
  patent: PlatformPatent;
  it: boolean;
  lang: "en" | "it";
  portfolio?: boolean;
  onInventorOpen?: (authorId: string, authorName: string) => void;
}) {
  const [liveInventors, setLiveInventors] = useState<string[] | null>(null);
  const [loadingInventors, setLoadingInventors] = useState(false);
  const technology = finishProseDisplay(textOf(patent.technology, lang));
  const indication = finishProseDisplay(textOf(patent.indication, lang));
  const valueProposition = finishProseDisplay(textOf(patent.valueProposition, lang));
  const claims = finishProseDisplay(textOf(patent.claims, lang));
  const note = finishProseDisplay(textOf(patent.note, lang));
  const filingYear = patent.filingYear || undefined;
  const ipLifeTo = patent.ipLifeTo || (filingYear ? filingYear + 20 : undefined);
  const owners = (patent.owners || []).map((row) => row.trim()).filter(Boolean);
  const spinoffs = spinoffsForPatent(patent);
  const filingLabel = patent.filingDate
    ? patent.filingDate
    : filingYear
      ? String(filingYear)
      : "";
  const inventors = liveInventors || realInventorNames(patent);

  useEffect(() => {
    let cancelled = false;
    if (realInventorNames(patent).length > 0) {
      setLiveInventors(null);
      setLoadingInventors(false);
      return;
    }
    const number = String(patent.number || "").trim();
    if (!number) return;
    setLoadingInventors(true);
    void (async () => {
      try {
        const res = await fetchPlatformsPatentMeta(number);
        if (cancelled) return;
        const names = (res?.inventors || [])
          .map((row) => String(row || "").trim())
          .filter((name) => name && !/^screened\s+inventor$/i.test(name));
        if (names.length) setLiveInventors(names);
      } catch {
        /* keep empty — Filing link still works */
      } finally {
        if (!cancelled) setLoadingInventors(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [patent.number, patent.inventors]);

  const inventorChips = patentAuthorChips(patent.number);
  return (
    <article className="rounded-[8px] border border-[rgb(var(--border))] bg-[rgb(var(--bg-deep))] px-3.5 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="m-0 min-w-0 flex-1 text-[13px] font-semibold leading-snug text-ink">
          <ClampHoverText text={patent.title} lines={6} />
        </h4>
        <span className="font-mono text-[11px] text-ink-muted">{patent.year}</span>
      </div>
      <p className="mb-0 mt-1 font-mono text-[11.5px] text-ink-muted">{patent.number}</p>
      {(filingLabel || ipLifeTo) && (
        <p className="mb-0 mt-1 text-[12px] leading-snug text-ink">
          <span className="font-semibold">{it ? "Filing. " : "Filing. "}</span>
          {filingLabel || "—"}
          {ipLifeTo ? (
            <span className="text-ink-muted">
              {it ? ` · vita IP stimata fino al ~${ipLifeTo}` : ` · est. IP life to ~${ipLifeTo}`}
            </span>
          ) : null}
        </p>
      )}
      {owners.length > 0 ? (
        <p className="mb-0 mt-1 text-[12px] leading-snug text-ink">
          <span className="font-semibold">{it ? "Titolari. " : "Owners. "}</span>
          {owners.join(" · ")}
        </p>
      ) : null}
      <p className="mb-0 mt-1 text-[12px] leading-snug text-ink">
        <span className="font-semibold">{it ? "Inventori. " : "Inventors. "}</span>
        {inventors.length > 0 ? (
          inventorChips.length > 0 && onInventorOpen ? (
            <span className="inline-flex flex-wrap gap-1 align-middle">
              {inventorChips.map((chip) => (
                <button
                  key={chip.id}
                  type="button"
                  className="rounded-full border border-black/10 bg-white px-2 py-0.5 text-[11.5px] font-medium text-[rgb(var(--accent))] hover:border-[rgb(var(--accent))]/40"
                  onClick={() => onInventorOpen(chip.id, chip.name)}
                >
                  {chip.name}
                  <span className="ml-1 font-mono text-[10px] text-ink-muted">
                    H {chip.hIndex == null ? "–" : chip.hIndex}
                  </span>
                </button>
              ))}
            </span>
          ) : (
            inventors.join(" · ")
          )
        ) : loadingInventors ? (
          <span className="text-ink-muted">
            {it ? "Lettura inventori da Google Patents…" : "Reading inventors from Google Patents…"}
          </span>
        ) : (
          "—"
        )}
      </p>
      {spinoffs.length > 0 ? (
        <p className="mb-0 mt-1 text-[12px] leading-snug text-ink">
          <span className="font-semibold">{it ? "Spin-off. " : "Spin-off. "}</span>
          {spinoffs.map((row, idx) => (
            <span key={row.id}>
              {idx > 0 ? " · " : null}
              {row.href ? (
                <a
                  href={row.href}
                  target="_blank"
                  rel="noreferrer"
                  className="font-medium text-[rgb(var(--accent))] hover:underline"
                >
                  {row.name}
                </a>
              ) : (
                row.name
              )}
            </span>
          ))}
        </p>
      ) : null}
      <div className="mt-1.5 flex flex-wrap gap-1">
        {spinoffs.map((row) => (
          <span
            key={`spin-${row.id}`}
            className="rounded-full px-2 py-0.5 text-[11px] font-medium"
            style={{ color: "#9a3412", background: "#9a341218" }}
          >
            {row.name}
          </span>
        ))}
        {modalitiesOfPatent(patent).map((modality) => {
          const color = PLATFORM_MODALITY_COLOR[modality];
          const label = PLATFORM_MODALITY_SHORT[modality]?.[lang];
          if (!label || !color) return null;
          return (
            <span
              key={modality}
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{ color, background: `${color}18` }}
            >
              {label}
            </span>
          );
        })}
        {(patent.families || []).map((family) => {
          const color = PLATFORM_FAMILY_COLOR[family];
          const label = PLATFORM_FAMILY_SHORT[family]?.[lang];
          if (!label || !color) return null;
          return (
            <span
              key={family}
              className="rounded-full px-2 py-0.5 text-[11px] font-medium"
              style={{ color, background: `${color}18` }}
            >
              {label}
            </span>
          );
        })}
      </div>
      {technology ? (
        <p className="mb-0 mt-1.5 text-[12.5px] leading-relaxed text-ink">
          <span className="font-semibold">{it ? "Tecnologia. " : "Technology. "}</span>
          {technology}
        </p>
      ) : null}
      {indication ? (
        <p className="mb-0 mt-1.5 text-[12.5px] leading-relaxed text-ink">
          <span className="font-semibold">{it ? "Indicazione. " : "Indication. "}</span>
          {indication}
        </p>
      ) : null}
      {claims ? (
        <p className="mb-0 mt-1.5 text-[12.5px] leading-relaxed text-ink">
          <span className="font-semibold">{it ? "Claim. " : "Claims. "}</span>
          {claims}
        </p>
      ) : null}
      {valueProposition ? (
        <p className="mb-0 mt-1.5 text-[12.5px] leading-relaxed text-ink">
          <span className="font-semibold">{it ? "Value proposition. " : "Value proposition. "}</span>
          {valueProposition}
        </p>
      ) : null}
      {note ? <p className="mb-0 mt-1.5 text-[12px] leading-relaxed text-ink-muted">{note}</p> : null}
      <a
        href={patent.href}
        target="_blank"
        rel="noreferrer"
        className="mt-2 inline-block text-[12px] font-medium text-[rgb(var(--accent))] hover:underline"
      >
        {portfolio
          ? it
            ? "Testo del brevetto"
            : "Patent text"
          : it
            ? "Scheda sul filing"
            : "Filing"}
      </a>
      <DealflowMigrateButton
        it={it}
        draft={draftFromPatent(patent, {
          lang,
          universityName:
            patentAuthorChips(patent.number)[0]?.person.university.name ||
            (patent.owners || []).find((o) => /univ|college|politecn|istitut/i.test(o)) ||
            "",
          founder: inventors[0] || "",
        })}
      />
    </article>
  );
}

function PaperRow({ paper, lang }: { paper: PlatformPaper; lang: "en" | "it" }) {
  const note = textOf(paper.note, lang);
  const authors =
    authorsListText(paper.authors) ||
    [paper.firstAuthor, paper.correspondingAuthor].filter(Boolean).join(" · ");
  return (
    <li className="rounded-[8px] border border-[rgb(var(--border))] px-3 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <a
          href={paper.href}
          target="_blank"
          rel="noreferrer"
          className="text-[13px] font-medium leading-snug text-ink hover:underline"
        >
          {paper.title}
        </a>
        <span className="font-mono text-[11px] text-ink-muted">{paper.year}</span>
      </div>
      <div className="mt-0.5 text-[11.5px] text-ink-muted">{paper.venue}</div>
      {authors ? (
        <p className="mb-0 mt-1 text-[12px] leading-snug text-ink">
          <span className="font-semibold">{lang === "it" ? "Autori. " : "Authors. "}</span>
          {authors}
        </p>
      ) : null}
      {note ? <p className="mb-0 mt-1 text-[12px] leading-relaxed text-ink-muted">{note}</p> : null}
    </li>
  );
}

function isStubPaperBlurb(value: string | undefined | null): boolean {
  const s = String(value || "").trim().toLowerCase();
  if (!s) return true;
  if (s.startsWith("auto-ingested") || s.startsWith("inserito automaticamente")) return true;
  if (s.includes("image: see text") && s.length < 40) return true;
  return false;
}

function paperNeedsLiveEnrich(paper: PlatformPaper): boolean {
  if (!paper.href || paper.href === "#") return false;
  if (isStubPaperBlurb(paper.abstract) && isStubPaperBlurb(paper.note?.en)) return true;
  if (!paper.firstAuthor || !paper.correspondingAuthor) return true;
  if (paper.citations == null) return true;
  if (!paper.venue || String(paper.venue).startsWith("10.")) return true;
  if (!paper.publishedDate) return true;
  // Pull PubMed PublicationType once so SOURCE can show Review.
  if (paper.isReview == null && !(paper.publicationTypes && paper.publicationTypes.length)) {
    return true;
  }
  return false;
}

function AuthorNameLink({
  name,
  role,
  universityName,
  it,
  onOpen,
}: {
  name: string;
  role: "first" | "corresponding";
  universityName?: string;
  it: boolean;
  onOpen?: (authorId: string, authorName: string) => void;
}) {
  const want = String(name || "").trim();
  if (!want || want === "—" || want === "…") {
    return <span>{name || "—"}</span>;
  }
  const person = deskPersonByName(want, { universityName }) || undefined;
  const hIndex = person ? profileForInventor(person.id)?.hIndex ?? null : null;
  const authorId = person?.id || `paper-author-${want.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  if (!onOpen) {
    return (
      <span>
        {want}
        <span className="ml-1 font-mono text-[10px] text-ink-muted">
          H {hIndex == null ? "–" : hIndex}
        </span>
      </span>
    );
  }
  return (
    <button
      type="button"
      className="rounded px-1 py-0.5 text-left font-medium text-[rgb(var(--accent))] hover:bg-black/[0.04] hover:underline"
      title={
        role === "corresponding"
          ? it
            ? "Corresponding author — apri deep dive"
            : "Corresponding author — open deep dive"
          : it
            ? "Primo autore — apri deep dive"
            : "First author — open deep dive"
      }
      onClick={(e) => {
        e.stopPropagation();
        onOpen(authorId, want);
      }}
    >
      {want}
      <span className="ml-1 font-mono text-[10px] font-normal text-ink-muted">
        H {hIndex == null ? "–" : hIndex}
      </span>
    </button>
  );
}

function PaperCard({
  paper,
  it,
  lang,
  universityName,
  onAuthorOpen,
}: {
  paper: PlatformPaper;
  it: boolean;
  lang: "en" | "it";
  universityName?: string;
  onAuthorOpen?: (authorId: string, authorName: string) => void;
}) {
  const [live, setLive] = useState<PlatformPaper | null>(null);
  const [loading, setLoading] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const view = live || paper;

  useEffect(() => {
    let cancelled = false;
    if (!paperNeedsLiveEnrich(paper)) {
      setLive(null);
      setFetchError(null);
      return;
    }
    setLoading(true);
    setFetchError(null);
    void (async () => {
      try {
        const res = await fetchPlatformsPaperMeta(paper.href);
        if (cancelled) return;
        if (!res?.ok || !res.paper) {
          setFetchError(res?.error || (it ? "Arricchimento non riuscito" : "Enrichment failed"));
          return;
        }
        const authors = Array.isArray(res.paper.authors)
          ? res.paper.authors
              .map((row) => (typeof row === "string" ? row : row?.name || ""))
              .filter(Boolean)
              .join(", ")
          : paper.authors;
        setLive({
          ...paper,
          title: res.paper.title || paper.title,
          venue: res.paper.venue || paper.venue,
          year: res.paper.year || paper.year,
          href: res.paper.href || paper.href,
          abstract: res.paper.abstract || "",
          firstAuthor: res.paper.firstAuthor || paper.firstAuthor,
          correspondingAuthor: res.paper.correspondingAuthor || paper.correspondingAuthor,
          authors: authors || paper.authors,
          publishedDate: res.paper.publishedDate || paper.publishedDate,
          citations: res.paper.citations ?? paper.citations ?? null,
          impactFactor: res.paper.impactFactor ?? paper.impactFactor ?? null,
          publicationTypes: res.paper.publicationTypes || paper.publicationTypes,
          isReview:
            res.paper.isReview === true ||
            paper.isReview === true ||
            paperIsReview(res.paper) ||
            paperIsReview(paper),
          note: {
            en: res.paper.note?.en || paper.note?.en || "",
            it: res.paper.note?.it || paper.note?.it || "",
          },
        });
      } catch (err) {
        if (!cancelled) {
          setFetchError(err instanceof Error ? err.message : String(err));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [paper.href, paper.title, paper.abstract, paper.firstAuthor, paper.citations, paper.venue, it]);

  const noteText = textOf(view.note, lang);
  const abstract =
    (!isStubPaperBlurb(view.abstract) ? String(view.abstract).trim() : "") ||
    (!isStubPaperBlurb(noteText) ? noteText : "") ||
    (loading
      ? it
        ? "Lettura abstract da PubMed/Crossref…"
        : "Reading abstract from PubMed/Crossref…"
      : it
        ? "Abstract non disponibile."
        : "Abstract not available.");
  const firstAuthor = (view.firstAuthor || "").trim() || (loading ? "…" : "—");
  const corresponding = (view.correspondingAuthor || "").trim() || (loading ? "…" : "—");
  const published =
    (view.publishedDate || "").trim() || (view.year ? String(view.year) : loading ? "…" : "—");
  const citations =
    view.citations == null || Number.isNaN(view.citations)
      ? loading
        ? "…"
        : "—"
      : String(view.citations);
  const impactFactor =
    view.impactFactor == null || Number.isNaN(view.impactFactor)
      ? loading
        ? "…"
        : "—"
      : view.impactFactor.toFixed(1);
  const venue =
    view.venue && !String(view.venue).startsWith("10.")
      ? view.venue
      : loading
        ? it
          ? "Ricerca rivista…"
          : "Looking up journal…"
        : it
          ? "Rivista non trovata"
          : "Journal not found";
  return (
    <article className="rounded-[8px] border border-[rgb(var(--border))] bg-[rgb(var(--bg-deep))] px-3.5 py-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="m-0 text-[13px] font-semibold leading-snug text-ink">{view.title}</h4>
        <span className="font-mono text-[11px] text-ink-muted">{published}</span>
      </div>
      <p className="mb-0 mt-1 text-[11.5px] text-ink-muted">{venue}</p>
      {loading ? (
        <p className="mb-0 mt-1 text-[11px] text-ink-muted">
          {it ? "Arricchimento live da PubMed / Crossref…" : "Live enrichment from PubMed / Crossref…"}
        </p>
      ) : null}
      {fetchError ? (
        <p className="mb-0 mt-1 text-[11px] text-rose-700">{fetchError}</p>
      ) : null}
      {(() => {
        const authors =
          authorsListText(view.authors) ||
          [firstAuthor !== "—" && firstAuthor !== "…" ? firstAuthor : "", corresponding !== "—" && corresponding !== "…" ? corresponding : ""]
            .filter(Boolean)
            .join(" · ");
        if (!authors) return null;
        return (
          <p className="mb-0 mt-2 text-[12px] leading-snug text-ink">
            <span className="font-semibold">{it ? "Autori. " : "Authors. "}</span>
            {authors}
          </p>
        );
      })()}
      <p className="mb-0 mt-2 text-[12px] leading-snug text-ink">
        <span className="font-semibold">{it ? "Primo autore. " : "First author. "}</span>
        <AuthorNameLink
          name={firstAuthor}
          role="first"
          universityName={universityName}
          it={it}
          onOpen={onAuthorOpen}
        />
      </p>
      <p className="mb-0 mt-1 text-[12px] leading-snug text-ink">
        <span className="font-semibold">
          {it ? "Corresponding author. " : "Corresponding author. "}
        </span>
        <AuthorNameLink
          name={corresponding}
          role="corresponding"
          universityName={universityName}
          it={it}
          onOpen={onAuthorOpen}
        />
      </p>
      <p className="mb-0 mt-1 text-[12px] leading-snug text-ink">
        <span className="font-semibold">{it ? "Data di pubblicazione. " : "Publication date. "}</span>
        {published}
      </p>
      <p className="mb-0 mt-1 text-[12px] leading-snug text-ink">
        <span className="font-semibold">{it ? "Citazioni. " : "Citations. "}</span>
        {citations}
        <span className="text-ink-muted">
          {it ? " · Impact factor giornale. " : " · Journal impact factor. "}
        </span>
        <span className="font-semibold text-ink">{impactFactor}</span>
      </p>
      <p className="mb-0 mt-2 text-[12px] leading-relaxed text-ink">
        <span className="font-semibold">{it ? "Abstract. " : "Abstract. "}</span>
        {abstract}
      </p>
      {view.href ? (
        <p className="mb-0 mt-2 text-[12px]">
          <a
            href={view.href}
            target="_blank"
            rel="noreferrer"
            className="font-medium text-[rgb(var(--accent))] hover:underline"
          >
            {it ? "Apri il paper" : "Open paper"}
          </a>
        </p>
      ) : null}
      <DealflowMigrateButton
        it={it}
        draft={draftFromPaper(view, {
          lang,
          universityName,
        })}
      />
    </article>
  );
}

function paperDiveFromItem(
  item: { id: string; title: string; meta: string },
  it: boolean,
  lang: "en" | "it",
  onAuthorOpen?: (authorId: string, authorName: string) => void,
): ReactNode {
  const href = item.id.startsWith("paper:") ? item.id.slice("paper:".length) : "";
  const paper =
    (href ? paperByHref(href) : undefined) ||
    paperFromHitLike({
      title: item.title,
      paperHref: href,
      universityName: item.meta,
    });
  return (
    <PaperCard
      paper={paper}
      it={it}
      lang={lang}
      universityName={item.meta}
      onAuthorOpen={onAuthorOpen}
    />
  );
}

function ProfileMetric({ label, value }: { label: string; value: number | null }) {
  return (
    <span className="inline-flex min-w-[3.5rem] flex-col items-center rounded-md border border-[rgb(var(--border))]/70 bg-[rgb(var(--bg-deep))]/35 px-2.5 py-1.5">
      <span className="text-[9.5px] font-semibold uppercase leading-none tracking-wide text-ink-muted">{label}</span>
      <span className="mt-1 text-[15px] font-semibold tabular-nums leading-tight text-ink">
        {value == null ? "–" : value}
      </span>
    </span>
  );
}

function ResearcherProfile({
  person,
  it,
  lang,
}: {
  person: PlatformInventorRow;
  it: boolean;
  lang: "en" | "it";
}) {
  const profile = profileForInventor(person.id);
  const linked = person.patents.length;
  const cards = person.patents.filter((patent) => patentInWindow(patent)).length;
  const startups = profile?.startups ?? [];
  const fallbackBio = it
    ? `${person.name} compare sul desk Platforms presso ${person.university.name}. Profilo OpenAlex non ancora risolto per questo inventore/autore dallo screening.`
    : `${person.name} appears on the Platforms desk at ${person.university.name}. OpenAlex profile not yet resolved for this screened inventor/author.`;
  const bioText = profile ? textOf(profile.bio, lang) : fallbackBio;
  return (
    <section className="rounded-xl border border-[rgb(var(--border))]/70 border-l-4 border-l-[rgb(var(--accent))] bg-[rgb(var(--panel-lab-card-bg))] px-3.5 py-3.5">
      <p className="m-0 mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
        {it ? "A · Profilo ricercatore" : "A · Researcher profile"}
      </p>
      <h4 className="m-0 text-[16px] font-semibold leading-snug text-ink">{person.name}</h4>
      <p className="mb-0 mt-0.5 text-[12px] text-ink-muted">
        {person.university.name} · {textOf(person.role, lang)}
      </p>
      {profile?.email ? (
        <a
          href={`mailto:${profile.email}`}
          className="mt-1 inline-flex break-all text-[12px] font-medium text-[rgb(var(--accent))] hover:underline"
        >
          {profile.email}
        </a>
      ) : null}
      {bioText ? (
        <p className="mb-0 mt-2 text-[12.5px] leading-relaxed text-ink">{bioText}</p>
      ) : null}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        <ProfileMetric label="H-index" value={profile?.hIndex ?? null} />
        <ProfileMetric label={it ? "Lavori" : "Works"} value={profile?.works ?? null} />
        <ProfileMetric label={it ? "Brevetti in scheda" : "Patents on card"} value={linked} />
        <ProfileMetric label={it ? "Schede prodotto" : "Product cards"} value={cards} />
        <ProfileMetric label={it ? "Start-up" : "Start-ups"} value={startups.length} />
      </div>
      <p className="mb-0 mt-2 text-[11px] leading-snug text-ink-muted">
        {it
          ? `H-index e lavori da OpenAlex al ${PLATFORM_PROFILE_ASOF}. I brevetti nel riquadro sono i filing numerati di questo screening, non l’intero portafoglio.`
          : `H-index and works from OpenAlex on ${PLATFORM_PROFILE_ASOF}. Patents in the tile are the numbered filings in this screen, not the full portfolio.`}
      </p>
      {startups.length ? (
        <div className="mt-2.5">
          <div className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
            {it ? "Spin-off / start-up collegate" : "Linked spin-offs / start-ups"}
          </div>
          <ul className="m-0 flex list-none flex-col gap-1 p-0">
            {startups.map((startup) => (
              <li key={startup.name} className="flex flex-wrap items-baseline gap-2 text-[12px] leading-snug">
                <span
                  className="inline-flex shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                  style={{
                    background: startup.founder ? "#c2410c18" : "#2a78d618",
                    color: startup.founder ? "#c2410c" : "#2a78d6",
                  }}
                >
                  {startup.founder
                    ? it
                      ? "Fondatore"
                      : "Founder"
                    : textOf(startup.role, lang)}
                </span>
                {startup.href ? (
                  <a
                    href={startup.href}
                    target="_blank"
                    rel="noreferrer"
                    className="font-medium text-[rgb(var(--accent))] hover:underline"
                  >
                    {startup.name}
                  </a>
                ) : (
                  <span className="font-medium text-ink">{startup.name}</span>
                )}
                {startup.note ? (
                  <span className="text-[11px] text-ink-muted">— {textOf(startup.note, lang)}</span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="mb-0 mt-2 text-[11.5px] text-ink-muted">
          {it
            ? "Nessuna start-up nominata: non risulta fondatore né un incarico con il nome della società."
            : "No named start-up: no founder role and no appointment with a company name."}
        </p>
      )}
      <DealflowMigrateButton it={it} draft={draftFromPerson(person, lang)} />
    </section>
  );
}

function ResearcherDive({ person, it, lang }: { person: PlatformInventorRow; it: boolean; lang: "en" | "it" }) {
  const cards = person.patents.filter((patent) => patentInWindow(patent));
  const older = person.patents.filter((patent) => !patentInWindow(patent));
  const paperOnly = person.patents.length === 0;
  return (
    <div className="mt-3 flex flex-col gap-4 border-t border-[rgb(var(--border))] pt-3">
      <div>
        <h3 className="m-0 text-[13px] font-semibold text-ink">
          {it ? "Schede prodotto · brevetti" : "Product cards · patents"}
        </h3>
        <p className="mb-0 mt-1 text-[12px] leading-relaxed text-ink-muted">
          {it
            ? "Una scheda prodotto per filing pubblico numerato degli ultimi 5 anni. I paper non aprono una scheda prodotto."
            : "One product card per numbered public filing from the last 5 years. Papers do not open a product card."}
        </p>
        {cards.length ? (
          <div className="mt-2.5 flex flex-col gap-2.5">
            {cards.map((patent) => (
              <PatentCard key={patent.number} patent={patent} it={it} lang={lang} />
            ))}
          </div>
        ) : (
          <p className="mb-0 mt-1.5 text-[12px] text-ink-muted">
            {paperOnly
              ? it
                ? "Nessun brevetto numerato in questa selezione: solo paper in screening. Nessuna scheda prodotto."
                : "No numbered patent in this selection: screened papers only. No product card."
              : it
                ? "Nessun filing pubblico degli ultimi 5 anni. I brevetti più vecchi restano nel portafoglio."
                : "No public filing from the last 5 years. Older patents stay in the portfolio."}
          </p>
        )}
      </div>

      {older.length ? (
        <div>
          <h3 className="m-0 text-[13px] font-semibold text-ink">
            {it ? "Portafoglio, fuori dalla finestra di 5 anni" : "Portfolio, outside the 5-year window"}
          </h3>
          <div className="mt-2.5 flex flex-col gap-2.5">
            {older.map((patent) => (
              <PatentCard key={patent.number} patent={patent} it={it} lang={lang} portfolio />
            ))}
          </div>
        </div>
      ) : null}

      <div>
        <h3 className="m-0 text-[13px] font-semibold text-ink">
          {it ? "Paper collegati · ≤2 anni" : "Linked papers · ≤2 years"}
        </h3>
        {person.papers.length ? (
          <ul className="mb-0 mt-2 flex list-none flex-col gap-2 p-0">
            {person.papers.map((paper) => (
              <PaperRow key={`${paper.year}-${paper.title}`} paper={paper} lang={lang} />
            ))}
          </ul>
        ) : (
          <p className="mb-0 mt-1.5 text-[12px] text-ink-muted">
            {it
              ? "Nessuna pubblicazione degli ultimi 2 anni collegata a questo ricercatore."
              : "No publication from the last 2 years linked to this researcher."}
          </p>
        )}
      </div>
    </div>
  );
}

const FAMILY_MODALITY: Record<string, PlatformModalityId> = {
  conjugate: "protein",
  linker: "protein",
  payload: "small_mol",
  carrier: "oligo",
  barrier: "protein",
  half_life: "protein",
};

type OpeningFocus = {
  axis: "family" | "modality";
  sliceId: string;
  universityId: string;
  openId: string;
};

function modalityLabelForHit(
  title: string,
  sliceId: string | undefined,
  lang: "en" | "it",
): string {
  const fromText = modalitiesOfText(title);
  const fromSlice =
    sliceId && (PLATFORM_MODALITY_ORDER as readonly string[]).includes(sliceId)
      ? [sliceId as PlatformModalityId]
      : sliceId && FAMILY_MODALITY[sliceId]
        ? [FAMILY_MODALITY[sliceId]]
        : [];
  const ids = fromText.length ? fromText : fromSlice;
  if (!ids.length) return lang === "it" ? "Non classificata" : "Not classified";
  return [...new Set(ids)].map((id) => PLATFORM_MODALITY_SHORT[id][lang]).join(" · ");
}

function cliffFields(blob: string, indication: string, lang: "en" | "it") {
  const text = `${blob}\n${indication}`;
  const area = classifyAreaFromText(text);
  const areaLabel = area ? STARTUP_AREA_LABEL[area][lang] : "";
  const platformLabel = isPlatformTechnologyText(text)
    ? STARTUP_AREA_PIE_LABEL.platform[lang]
    : "";
  const specific = indication.trim();
  // Skip generic auto-ingest “no named disease…” blurbs — they are not a real indication.
  const specificOk =
    specific &&
    !/^no named disease/i.test(specific) &&
    !/^nessuna malattia nominata/i.test(specific)
      ? specific
      : "";
  const areaOrIndication =
    specificOk && areaLabel && specificOk.toLowerCase() !== areaLabel.toLowerCase()
      ? `${specificOk} · ${areaLabel}`
      : specificOk || areaLabel || platformLabel || (lang === "it" ? "Non classificata" : "Not classified");
  const cliff = cliffRiskForArea(area);
  return {
    areaOrIndication,
    inCliff: cliff.inCliff,
    cliffHint: cliff.inCliff
      ? lang === "it"
        ? `LOE a rischio dell'area ${cliff.cliffArea}`
        : `LOE revenue at risk for ${cliff.cliffArea}`
      : "",
    riskLabel: formatCliffRiskBn(cliff.riskMn),
  };
}

function placeForUniversity(universityId: string | undefined, universityName: string | undefined) {
  const name = String(universityName || "").trim();
  const uni =
    (universityId ? PLATFORM_UNIVERSITIES.find((row) => row.id === universityId) : undefined) ||
    (name
      ? PLATFORM_UNIVERSITIES.find((row) => row.name.toLowerCase() === name.toLowerCase())
      : undefined);
  const city = uni?.place || "";
  const label = name || uni?.name || "";
  let country: "it" | "uk" = uni?.country === "it" ? "it" : uni?.country === "uk" ? "uk" : "uk";
  if (!uni) {
    if (/\b(oxford|cambridge|imperial|ucl|edinburgh|manchester|king'?s college)\b/i.test(label)) {
      country = "uk";
    } else if (/\b(universit[aà]|milano|roma|siena|padova|torino|bologna|napoli)\b/i.test(label)) {
      country = "it";
    }
  }
  return {
    country,
    place: [city, label].filter(Boolean).join(" · ") || "—",
  };
}

type ActivityFilter = StartupActivityKind | "all";

/** Patents desk screens therapeutics by design — no Dx / device / lab chips. */
const PATENT_ACTIVITY_CHIPS = ["therapeutics", "other"] as const satisfies readonly StartupActivityKind[];

/** Title/abstract-style fields only — never append family ids (payload/conjugate),
 *  or every filing without a disease cue is mis-tagged as platform technology. */
function patentActivityText(patent: PlatformPatent): string {
  return [
    patent.title,
    patent.short?.en || "",
    patent.technology?.en || "",
    patent.indication?.en || "",
    patent.valueProposition?.en || "",
    patent.note?.en || "",
  ].join("\n");
}

function paperActivityText(paper: PlatformPaper): string {
  return [paper.title, paper.abstract || "", paper.venue, paper.note?.en || ""].join("\n");
}

function filterPersonByActivity(
  person: PlatformInventorRow,
  activity: ActivityFilter,
): PlatformInventorRow | null {
  if (activity === "all") return person;
  const patents = person.patents.filter(
    (patent) => classifyActivityFromText(patentActivityText(patent)) === activity,
  );
  const papers = person.papers.filter(
    (paper) => classifyActivityFromText(paperActivityText(paper)) === activity,
  );
  if (!patents.length && !papers.length) return null;
  return {
    ...person,
    patents,
    papers,
    patentNumbers: patents.map((patent) => patent.number),
  };
}

function universitiesOf(people: PlatformInventorRow[]): PlatformUniversity[] {
  const byId = new Map<string, PlatformUniversity>();
  for (const person of people) byId.set(person.university.id, person.university);
  return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
}

function openingRowId(hit: PlatformsNewHit): string {
  if (hit.kind === "paper" || (!hit.patentNumber && hit.paperHref)) {
    return `paper:${hit.paperHref || hit.id || hit.title || "unknown"}`;
  }
  if (hit.patentNumber) return hit.patentNumber;
  return hit.id || String(hit.title || "unknown");
}

function rowFromHit(hit: PlatformsNewHit, lang: "en" | "it"): { row: SessionOpeningRow; focus: OpeningFocus | null } {
  const title = String(hit.title || hit.patentNumber || hit.paperHref || "—");
  const located = placeForUniversity(hit.universityId, hit.universityName);
  // Prefer institute geography over a wrong hit.country tag (e.g. Oxford marked IT).
  const country: "it" | "uk" = located.country;
  const fields = cliffFields(title, "", lang);
  const axis = hit.axis === "modality" ? "modality" : "family";
  const sliceId = String(hit.sliceId || "");
  const focus =
    hit.universityId && hit.personId && sliceId
      ? { axis, sliceId, universityId: hit.universityId, openId: hit.personId }
      : null;
  const isPaper = hit.kind === "paper" || (!hit.patentNumber && Boolean(hit.paperHref));
  return {
    focus,
    row: {
      id: openingRowId(hit),
      when: String(hit.detectedAt || "").slice(0, 10),
      title,
      kind: isPaper ? "Paper" : lang === "it" ? "Brevetto" : "Patent",
      modality: modalityLabelForHit(title, sliceId, lang),
      country,
      place: located.place,
      activity: classifyActivityFromText(title),
      newToday: isSameRomeDay(String(hit.detectedAt || "")),
      ...fields,
    },
  };
}

function openingDiveFromId(
  id: string,
  rows: SessionOpeningRow[],
  it: boolean,
  lang: "en" | "it",
): ReactNode {
  const row = rows.find((item) => item.id === id);
  if (id.startsWith("paper:") || row?.kind === "Paper") {
    return paperDiveFromItem(
      { id, title: row?.title || id, meta: row?.place || "" },
      it,
      lang,
    );
  }
  const number = id.startsWith("filing-") ? id.slice("filing-".length) : id;
  const patent = findDeskPatent({ number, title: row?.title });
  if (patent) return <PatentCard patent={patent} it={it} lang={lang} />;
  return (
    <article className="rounded-[8px] border border-amber-200/80 bg-amber-50/90 px-3.5 py-3">
      <h4 className="m-0 text-[13px] font-semibold leading-snug text-ink">{row?.title || number}</h4>
      <p className="mb-0 mt-1 font-mono text-[11.5px] text-ink-muted">{number}</p>
      <p className="mb-0 mt-2 text-[12.5px] leading-relaxed text-ink">
        {it
          ? "Scheda completa non ancora in cache sul desk — riprova tra un attimo o apri il filing su Google Patents."
          : "Full product card is not in the desk cache yet — retry in a moment, or open the filing on Google Patents."}
      </p>
      {number && number !== "unknown" ? (
        <a
          href={`https://patents.google.com/patent/${encodeURIComponent(number)}`}
          target="_blank"
          rel="noreferrer"
          className="mt-2 inline-block text-[12px] font-medium text-[rgb(var(--accent))] hover:underline"
        >
          Google Patents
        </a>
      ) : null}
    </article>
  );
}

function rowsFromRecentFilings(lang: "en" | "it"): SessionOpeningRow[] {
  const seen = new Set<string>();
  const rows: SessionOpeningRow[] = [];
  // Overlay universities (UK/IT institute screen), not only the curated TS seed.
  for (const person of deskPeopleForFamily("all")) {
    for (const patent of person.patents) {
      if (seen.has(patent.number)) continue;
      // Day-precise only — never invent YYYY-01-01 from a year.
      const when =
        String(patent.publishedDate || "").slice(0, 10) ||
        String(patent.filingDate || "").slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(when)) continue;
      if (!incorporatedWithinDays(when, STARTUP_FORTNIGHT_DAYS)) continue;
      seen.add(patent.number);
      const fields = cliffFields(
        [patent.title, patent.technology?.en || "", patent.indication?.en || ""].join("\n"),
        textOf(patent.indication, lang),
        lang,
      );
      const mods = modalitiesOfPatent(patent);
      const uni = person.university;
      rows.push({
        id: patent.number,
        when: when || "—",
        title: patent.title,
        kind: lang === "it" ? "Brevetto" : "Patent",
        modality: mods.length
          ? mods.map((id) => PLATFORM_MODALITY_SHORT[id][lang]).join(" · ")
          : lang === "it"
            ? "Non classificata"
            : "Not classified",
        country: uni.country === "it" ? "it" : "uk",
        place: [uni.place, uni.name].filter(Boolean).join(" · ") || "—",
        activity: classifyActivityFromText(patentActivityText(patent)),
        ...fields,
      });
    }
  }
  return rows;
}

export function ModalityPlatformPage({ it = false }: { it?: boolean }) {
  const lang = it ? "it" : "en";
  const [deskRevision, setDeskRevision] = useState(0);
  const [notice, setNotice] = useState<BiweeklyNotice | null>(() => readBiweeklyNotice());
  const [newHitsOpen, setNewHitsOpen] = useState(false);
  /** Auto-popup payload = only never-shown hits; null = manual reopen of full notice. */
  const [autoPopupHits, setAutoPopupHits] = useState<PlatformsNewHit[] | null>(null);
  /** Same activity session as Start-ups. Default keeps diagnostics and lab tools off the LOE view. */
  const [activityFilter, setActivityFilter] = useState<ActivityFilter>("therapeutics");
  const [deskQuery, setDeskQuery] = useState("");
  const [searchOpenId, setSearchOpenId] = useState<string | null>(null);
  const [openingExpandId, setOpeningExpandId] = useState<string | null>(null);
  /** Researcher deep dive opened from an author/inventor chip in the indication table. */
  const [authorDiveId, setAuthorDiveId] = useState<string | null>(null);
  const [authorDiveName, setAuthorDiveName] = useState<string | null>(null);
  const [mapCountry, setMapCountry] = useState<"it" | "uk" | null>(null);
  const onMapCountry = useCallback((country: "it" | "uk" | null) => {
    setMapCountry(country);
  }, []);
  /** Survives Vite HMR of the sheet module so All does not collapse to curated-only. */
  const deskOverlayRef = useRef<Parameters<typeof applyPlatformsDeskOverlay>[0] | null>(null);

  const openAuthorDive = (authorId: string, authorName?: string) => {
    setAuthorDiveId(authorId);
    setAuthorDiveName(authorName || null);
  };

  useEffect(() => {
    setAuthorDiveId(null);
    setAuthorDiveName(null);
  }, [activityFilter, deskQuery]);

  // Deep-link from Traction interest map (search patent / paper by title).
  useEffect(() => {
    const focus = consumePlatformDeskFocus("modalityPlatforms");
    if (!focus) return;
    if (focus.query) setDeskQuery(focus.query);
    if (focus.id) setSearchOpenId(focus.id);
  }, [deskRevision]);

  const [deskLoadError, setDeskLoadError] = useState<string | null>(null);
  const [deskCorpus, setDeskCorpus] = useState<{ patents: number; papers: number } | null>(null);
  const [deskLoading, setDeskLoading] = useState(true);

  useEffect(() => {
    let alive = true;
    let attempt = 0;
    const load = async () => {
      attempt += 1;
      if (alive) setDeskLoading(true);
      try {
        // Skip companies (thousands of rows) — Patents only needs institute patents/papers.
        const desk = await fetchPlatformsDesk({
          include:
            "patents,papers,universities,profiles,spinoffs,newHits,biweeklyNotice",
          timeoutMs: 120_000,
        });
        const overlay = {
          patents: (desk.patents || []) as PlatformPatent[],
          universities: (desk.universities || []) as PlatformUniversity[],
          profiles: (desk.profiles || {}) as NonNullable<
            Parameters<typeof applyPlatformsDeskOverlay>[0]
          >["profiles"],
          spinoffs: (desk.spinoffs || []) as NonNullable<
            Parameters<typeof applyPlatformsDeskOverlay>[0]
          >["spinoffs"],
          papers: (desk.papers || []) as NonNullable<
            Parameters<typeof applyPlatformsDeskOverlay>[0]
          >["papers"],
          ukItCorpus: desk.ukItCorpus || null,
        };
        // Always materialize successful payload — even if this effect was cleaned up
        // by Strict Mode, the module overlay must keep the UK/IT corpus.
        deskOverlayRef.current = overlay;
        try {
          applyPlatformsDeskOverlay(overlay);
        } catch (applyErr) {
          if (alive) {
            setDeskLoadError(
              applyErr instanceof Error ? applyErr.message : String(applyErr || "overlay_apply_failed"),
            );
            setDeskLoading(false);
          }
          return;
        }
        if (!alive) return;
        setDeskRevision((n) => n + 1);
        setDeskLoadError(null);
        setDeskCorpus({
          patents: overlay.patents.length,
          papers: overlay.papers?.length || 0,
        });
        setDeskLoading(false);
        const unread = desk.newHits || [];
        if (unread.length) {
          const next = noticeFromHits(unread);
          writeBiweeklyNotice(next);
          setNotice(next);
          const fresh = claimBiweeklyAutoOpen(unread);
          if (fresh.length) {
            setAutoPopupHits(fresh);
            setNewHitsOpen(true);
          }
          return;
        }
        const saved = desk.biweeklyNotice;
        const research = saved?.research || [];
        const startupCount = Number(saved?.startupCount) || 0;
        if (!research.length && startupCount <= 0) return;
        const next: BiweeklyNotice = {
          batchId: String(saved?.batchId || ""),
          research,
          startupCount,
        };
        writeBiweeklyNotice(next);
        setNotice(next);
      } catch (err) {
        if (!alive) return;
        if (attempt < 3) {
          window.setTimeout(() => {
            if (alive) void load();
          }, 1000 * attempt);
          return;
        }
        setDeskLoading(false);
        setDeskLoadError(err instanceof Error ? err.message : String(err || "desk_load_failed"));
      }
    };
    void load();
    return () => {
      alive = false;
    };
  }, []);

  const dismissNewHits = async () => {
    const shown =
      autoPopupHits ||
      (notice?.research || []).filter(isFortnightNewHit);
    const ids = shown.map((h) => String(h.id || "").trim()).filter(Boolean);
    markHitsPresented(ids);
    setNewHitsOpen(false);
    setAutoPopupHits(null);
    try {
      if (ids.length) {
        await ackPlatformsNewHits({ ids, all: false });
      } else {
        await ackPlatformsNewHits({ all: true });
      }
    } catch {
      /* local presented set already blocks re-auto-open */
    }
  };

  const restoreDeskOverlay = () => {
    if (deskOverlayRef.current) applyPlatformsDeskOverlay(deskOverlayRef.current);
    else ensurePlatformsDeskOverlay();
  };

  const activityCounts = useMemo(() => {
    restoreDeskOverlay();
    const counts = emptyActivityCounts();
    const seen = new Set<string>();
    for (const person of deskPeopleForFamily("all")) {
      for (const patent of person.patents) {
        if (seen.has(`p:${patent.number}`)) continue;
        seen.add(`p:${patent.number}`);
        counts[classifyActivityFromText(patentActivityText(patent))] += 1;
      }
      for (const paper of person.papers) {
        const key = `a:${paper.href || paper.title}`;
        if (seen.has(key)) continue;
        seen.add(key);
        counts[classifyActivityFromText(paperActivityText(paper))] += 1;
      }
    }
    return { counts, total: seen.size };
  }, [deskRevision]);

  const filteredPeople = useMemo(() => {
    restoreDeskOverlay();
    return deskPeopleForFamily("all")
      .map((person) => filterPersonByActivity(person, activityFilter))
      .filter((person): person is PlatformInventorRow => Boolean(person));
  }, [deskRevision, activityFilter]);
  const researcherCount = filteredPeople.length;
  const countWindowPatents = (people: PlatformInventorRow[]) => {
    const seenNumbers = new Set<string>();
    const keys = new Set<string>();
    for (const person of people) {
      for (const patent of person.patents) {
        if (!patentInWindow(patent) || seenNumbers.has(patent.number)) continue;
        seenNumbers.add(patent.number);
        keys.add(patentWorkKey(patent.title, person.university.name) || patent.number);
      }
    }
    return keys.size;
  };
  const countPapers = (people: PlatformInventorRow[]) =>
    new Set(people.flatMap((person) => person.papers.map((paper) => paper.href || paper.title))).size;
  const countryPeople = mapCountry
    ? filteredPeople.filter((person) => person.university.country === mapCountry)
    : filteredPeople;
  const uniAll = universitiesOf(filteredPeople).length;
  const uniPart = universitiesOf(countryPeople).length;
  const researcherPart = countryPeople.length;
  const patentAll = countWindowPatents(filteredPeople);
  const patentPart = countWindowPatents(countryPeople);
  const paperAll = countPapers(filteredPeople);
  const paperPart = countPapers(countryPeople);
  const countShown = (part: number, whole: number) => String(mapCountry ? part : whole);

  const buildIndicationItems = (people: PlatformInventorRow[]): IndicationDeskItem[] => {
    const seen = new Set<string>();
    const workIndex = new Map<string, number>();
    const items: IndicationDeskItem[] = [];
    for (const person of people) {
      for (const patent of person.patents) {
        if (seen.has(patent.number)) continue;
        seen.add(patent.number);
        const patentText = patentActivityText(patent);
        const patentArea = classifyAreaFromText(patentText);
        // Reclassify only — never drop. Families alone are not a platform cue
        // (almost every screened patent is tagged payload/conjugate).
        const platformCue = isPlatformTechnologyText(patentText);
        const patentAreaBucket = indicationAreaBucket(patentArea, platformCue);
        const item: IndicationDeskItem = {
          id: patent.number,
          title: patent.title,
          area: patentAreaBucket,
          country: person.university.country,
          city: person.university.place,
          meta: person.university.name,
          modalities: withDigitalHealthModality(
            deskTreatmentModalitiesFromActivity(
              patentText,
              modalitiesOfPatent(patent),
              patentAreaBucket,
            ),
            patentText,
          ),
          technologies: technologiesOfActivity(patent.families, patentText),
          source: "patent",
          year: patent.year || patent.filingYear || null,
          indication: indicationLabelForTable(patent.indication, lang) || null,
          molecularTarget: molecularTargetFromText(patentText),
          authors: patentAuthorChips(patent.number).map((row) => ({
            id: row.id,
            name: row.name,
            hIndex: row.hIndex,
            role: "inventor" as const,
          })),
        };
        const workKey = patentWorkKey(patent.title, person.university.name);
        const prior = workKey ? workIndex.get(workKey) : undefined;
        if (prior != null) {
          mergePatentReport(items[prior], item);
          continue;
        }
        if (workKey) workIndex.set(workKey, items.length);
        items.push(item);
      }
      for (const paper of person.papers) {
        const key = paper.href || paper.title;
        if (seen.has(`paper:${key}`)) continue;
        seen.add(`paper:${key}`);
        const paperText = paperActivityText(paper);
        const paperArea = classifyAreaFromText(paperText);
        const paperAreaBucket = indicationAreaBucket(
          paperArea,
          isPlatformTechnologyText(paperText),
        );
        const pubYear = paper.year
          ? paper.year
          : (() => {
              const m = String(paper.publishedDate || "").match(/^(\d{4})/);
              return m ? Number(m[1]) : null;
            })();
        items.push({
          id: `paper:${key}`,
          title: paper.title,
          area: paperAreaBucket,
          country: person.university.country,
          city: person.university.place,
          meta: person.university.name,
          modalities: withDigitalHealthModality(
            deskTreatmentModalitiesFromActivity(
              paperText,
              modalitiesOfPaper(paper),
              paperAreaBucket,
            ),
            paperText,
          ),
          technologies: technologiesOfActivity(undefined, paperText),
          source: paperIsReview(paper) ? "review" : "paper",
          year: pubYear,
          citations: paper.citations ?? null,
          indication: indicationLabelForTable(
            (paper as { indication?: { en?: string; it?: string } }).indication ||
              paper.note ||
              null,
            lang,
          ) || null,
          molecularTarget: molecularTargetFromText(
            [paper.title, paper.abstract || "", paper.note?.en || ""].join("\n"),
          ),
          authors: paperAuthorChips(paper, person.university.name).map((row) => ({
            id: row.id,
            name: row.name,
            hIndex: row.hIndex,
            role: row.role,
          })),
        });
      }
    }
    return items;
  };

  const indicationItems = useMemo(
    () => buildIndicationItems(filteredPeople),
    [filteredPeople, lang],
  );

  const allIndicationItems = useMemo(() => {
    restoreDeskOverlay();
    return buildIndicationItems(deskPeopleForFamily("all"));
  }, [deskRevision, lang]);

  const queryNorm = normalizeSearch(deskQuery);
  const searchActive = queryNorm.length >= 2;

  const searchHits = useMemo(() => {
    if (!searchActive) return [];
    const hits = allIndicationItems.filter((item) => indicationMatchesQuery(item, queryNorm));
    hits.sort((a, b) => {
      const an = normalizeSearch(a.title);
      const bn = normalizeSearch(b.title);
      const aStarts = an.startsWith(queryNorm) ? 0 : 1;
      const bStarts = bn.startsWith(queryNorm) ? 0 : 1;
      if (aStarts !== bStarts) return aStarts - bStarts;
      return an.localeCompare(bn);
    });
    return hits.slice(0, 100);
  }, [allIndicationItems, queryNorm, searchActive]);

  const visibleIndicationItems = useMemo(
    () =>
      searchActive
        ? indicationItems.filter((item) => indicationMatchesQuery(item, queryNorm))
        : indicationItems,
    [indicationItems, searchActive, queryNorm],
  );

  const opening = useMemo(() => {
    const research = (notice?.research || []).filter(
      (hit) => hit.kind !== "company" && isFortnightNewHit(hit),
    );
    const windowed = research;
    const todayIds = new Set(
      windowed
        .filter((hit) => isSameRomeDay(String(hit.detectedAt || "")))
        .flatMap((hit) => {
          const id = openingRowId(hit);
          return hit.patentNumber ? [id, hit.patentNumber] : [id];
        }),
    );
    const focusById = new Map<string, OpeningFocus>();
    const rows: SessionOpeningRow[] = [];
    const seen = new Set<string>();
    for (const hit of windowed) {
      const built = rowFromHit(hit, lang);
      if (seen.has(built.row.id)) continue;
      seen.add(built.row.id);
      if (hit.patentNumber) seen.add(hit.patentNumber);
      rows.push(built.row);
      if (built.focus) focusById.set(built.row.id, built.focus);
    }
    for (const row of rowsFromRecentFilings(lang)) {
      if (seen.has(row.id)) continue;
      rows.push({
        ...row,
        newToday: todayIds.has(row.id),
      });
    }
    rows.sort((a, b) => String(b.when).localeCompare(String(a.when)));
    const visible = rows.filter(
      (row) => activityFilter === "all" || row.activity === activityFilter,
    );
    return { rows: visible, focusById };
  }, [notice, deskRevision, lang, activityFilter]);

  const visibleOpeningRows = useMemo(
    () =>
      searchActive
        ? opening.rows.filter((row) => openingMatchesQuery(row, queryNorm))
        : opening.rows,
    [opening.rows, searchActive, queryNorm],
  );

  return (
    <DeskPageScroll data-page="modalityPlatforms" className="bg-[rgb(var(--bg-deep))]">
      <PlatformsNewHitsModal
        open={
          newHitsOpen &&
          Boolean(
            (autoPopupHits && autoPopupHits.length > 0) ||
              (notice &&
                (notice.research.filter(isFortnightNewHit).length > 0 ||
                  notice.startupCount > 0)),
          )
        }
        hits={
          autoPopupHits
            ? autoPopupHits.filter((h) => h.kind !== "company")
            : (notice?.research || []).filter(isFortnightNewHit)
        }
        startupCount={
          autoPopupHits
            ? autoPopupHits.filter((h) => h.kind === "company").length
            : notice?.startupCount || 0
        }
        it={it}
        onClose={() => {
          void dismissNewHits();
        }}
        onOpenDeepDive={(hit) => {
          setOpeningExpandId(openingRowId(hit));
        }}
        renderPatentDive={(patent) => <PatentCard patent={patent} it={it} lang={lang} />}
        renderPaperDive={(paper) => <PaperCard paper={paper} it={it} lang={lang} />}
      />
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-5 px-4 py-5 pb-12 sm:px-5">
        <header>
          <div className="flex items-start justify-between gap-3">
            <h1 className="m-0 flex flex-wrap items-baseline gap-2 text-[clamp(22px,2.8vw,32px)] font-semibold tracking-tight text-ink">
              <span>University</span>
            </h1>
            {notice &&
            (notice.research.filter(isFortnightNewHit).length > 0 ||
              (notice.startupCount > 0 && notice.startupCount <= 50)) ? (
              <button
                type="button"
                className="mt-1 shrink-0 rounded-full border border-[rgb(var(--border))] px-3 py-1 text-[12px] font-semibold text-ink hover:bg-[rgb(var(--accent))]/10"
                onClick={() => {
                  setAutoPopupHits(null);
                  setNewHitsOpen(true);
                }}
              >
                {it
                  ? `Screening biweekly · ${notice.research.filter(isFortnightNewHit).length}`
                  : `Biweekly screen · ${notice.research.filter(isFortnightNewHit).length}`}
              </button>
            ) : null}
          </div>
          <p className="ui-subtitle-clamp mb-0 mt-1.5 max-w-[90ch] text-[13px] leading-relaxed text-ink-muted">
            {it
              ? "Università UK/IT: brevetti (ultimi 5 anni) e paper (ultimi 2 anni), focus terapeutici. Lista in alto = ultime 2 settimane. Sotto: indicazioni → modality/tecnologia, poi clinical trials con sponsor = università."
              : "UK/IT universities: patents (last 5 years) and papers (last 2 years), therapeutics focus. Opening list = last 2 weeks. Below: indications → modality/technology, then clinical trials with university sponsors."}{" "}
            <span className="text-ink-muted/80">
              {it ? `Screening ${PLATFORM_PATENT_ASOF}.` : `Screened ${PLATFORM_PATENT_ASOF}.`}
            </span>
          </p>
          <div
            className={`mt-2 rounded-md border px-2.5 py-1.5 text-[12px] ${
              deskLoadError
                ? "border-red-300 bg-red-50 text-red-900"
                : deskCorpus
                  ? "border-emerald-300 bg-emerald-50 text-emerald-950"
                  : "border-amber-300 bg-amber-50 text-amber-950"
            }`}
          >
            {deskLoadError
              ? it
                ? `Desk UK/IT non caricato — resto sul set curato (~28). Errore: ${deskLoadError}`
                : `UK/IT desk failed to load — showing curated set (~28). Error: ${deskLoadError}`
              : deskCorpus
                ? it
                  ? `Desk UK/IT caricato: ${deskCorpus.patents} brevetti · ${deskCorpus.papers} paper (istituti in screening).`
                  : `UK/IT desk loaded: ${deskCorpus.patents} patents · ${deskCorpus.papers} papers (screened institutes).`
                : deskLoading
                  ? it
                    ? "Carico il corpus istituti UK/IT (brevetti 5y + paper 2y)…"
                    : "Loading UK/IT institute corpus (patents 5y + papers 2y)…"
                  : it
                    ? "In attesa del corpus desk…"
                    : "Waiting for desk corpus…"}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
              {it ? "Attività" : "Activity"}
            </span>
            {(
              [
                ...PATENT_ACTIVITY_CHIPS.map(
                  (id) => [id, STARTUP_ACTIVITY_LABEL[id][lang], activityCounts.counts[id]] as const,
                ),
                ["all", it ? "Tutte" : "All", activityCounts.total] as const,
              ]
            ).map(([id, label, n]) => (
              <button
                key={id}
                type="button"
                className={`rounded-md border px-2 py-1 text-[11px] ${
                  activityFilter === id
                    ? "border-black/30 bg-black/[0.06] font-semibold text-black"
                    : "border-black/10 text-black/70 hover:bg-black/[0.03]"
                }`}
                onClick={() => setActivityFilter(id)}
              >
                {label} ({n})
              </button>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="patent-desk-search">
              {it ? "Cerca brevetto, paper o modality" : "Search patent, paper or modality"}
            </label>
            <input
              id="patent-desk-search"
              type="search"
              value={deskQuery}
              onChange={(e) => {
                setDeskQuery(e.target.value);
                setSearchOpenId(null);
              }}
              placeholder={
                it
                  ? "Cerca brevetto, paper, modality o istituto…"
                  : "Search patent, paper, modality or institute…"
              }
              className="min-w-[min(100%,320px)] flex-1 rounded-md border border-[rgb(var(--border))] bg-white px-3 py-2 text-[13px] text-ink outline-none ring-[rgb(var(--accent))]/30 placeholder:text-ink-muted focus:ring-2"
              autoComplete="off"
              spellCheck={false}
            />
            {deskQuery ? (
              <button
                type="button"
                className="rounded-md border border-black/10 px-2.5 py-2 text-[12px] text-ink-muted hover:bg-black/5"
                onClick={() => {
                  setDeskQuery("");
                  setSearchOpenId(null);
                }}
              >
                {it ? "Pulisci" : "Clear"}
              </button>
            ) : null}
          </div>
        </header>

        <SessionOpeningList
          it={it}
          title={
            it
              ? `Ultime 2 settimane · ${visibleOpeningRows.length} brevetti / paper`
              : `Last 2 weeks · ${visibleOpeningRows.length} patents / papers`
          }
          blurb={
            it
              ? "Solo opportunità pubblicate (o depositate) nelle ultime 2 settimane. Area o indicazione, se l'area è sul patent cliff, revenue LOE a rischio di quell'area, modality, paese, città o istituto. Il dollaro è il LOE dell'area. Clicca una riga per aprire la scheda deep dive."
              : "Only opportunities published (or filed) in the last 2 weeks. Area or indication, whether that area sits on the patent cliff, that area's LOE revenue at risk, modality, country, city or institute. The dollar figure is the area LOE. Click a row to open the deep-dive sheet."
          }
          rows={visibleOpeningRows}
          empty={
            searchActive
              ? it
                ? "Nessun brevetto o paper nelle ultime 2 settimane per questa ricerca."
                : "No patents or papers in the last 2 weeks for this search."
              : it
                ? "Nessun brevetto o paper nelle ultime 2 settimane."
                : "No patents or papers in the last 2 weeks."
          }
          renderDetail={(id) => {
            restoreDeskOverlay();
            return openingDiveFromId(id, visibleOpeningRows, it, lang);
          }}
          expandId={openingExpandId}
        />

        {searchActive ? (
          <section className="rounded-lg border border-[rgb(var(--border))]/60 bg-white px-3 py-3">
            <div className="mb-2">
              <p className="m-0 text-[11px] font-semibold uppercase tracking-wide text-black/60">
                {it ? "Ricerca brevetti / paper / modality (desk intero)" : "Patent / paper / modality search (full desk)"}
              </p>
              <p className="m-0 mt-0.5 text-[11.5px] leading-snug text-black/70">
                {it
                  ? `${searchHits.length}${searchHits.length >= 100 ? "+" : ""} risultati per «${deskQuery.trim()}» · titolo, numero, modality, tecnologia, istituto`
                  : `${searchHits.length}${searchHits.length >= 100 ? "+" : ""} results for “${deskQuery.trim()}” · title, number, modality, technology, institute`}
              </p>
            </div>
            <ul className="m-0 max-h-[420px] list-none space-y-1.5 overflow-auto p-0">
              {searchHits.map((item) => {
                const chrome = ukItCountryChrome(item.country);
                const open = searchOpenId === item.id;
                const areaLabel = item.area
                  ? STARTUP_AREA_PIE_LABEL[item.area][lang]
                  : STARTUP_AREA_PIE_LABEL.uncategorized[lang];
                return (
                  <li key={`search-${item.id}`}>
                    <button
                      type="button"
                      className={`w-full rounded-md border px-2.5 py-2 text-left text-black ${chrome.card} ${
                        open ? chrome.headerOpen : chrome.header
                      }`}
                      onClick={() => setSearchOpenId(open ? null : item.id)}
                      aria-expanded={open}
                    >
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className={`inline-block rounded px-1.5 py-0 text-[10px] font-semibold ${chrome.badge}`}>
                          {item.country.toUpperCase()}
                        </span>
                        <span className="rounded border border-black/15 bg-white/80 px-1 text-[10px] font-medium text-black/75">
                          {item.id.startsWith("paper:") ? "Paper" : "Patent"}
                        </span>
                        <span className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80">
                          {areaLabel}
                        </span>
                        {item.modalities.map((m) => (
                          <span
                            key={m}
                            className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80"
                          >
                            {(PLATFORM_MODALITY_ORDER as readonly string[]).includes(m)
                              ? PLATFORM_MODALITY_SHORT[m as PlatformModalityId][lang]
                              : (STARTUP_MODALITY_ORDER as readonly string[]).includes(m)
                                ? STARTUP_MODALITY_LABEL[m as StartupModalityId][lang]
                                : m}
                          </span>
                        ))}
                        {item.technologies.map((t) => (
                          <span
                            key={t}
                            className="rounded border border-black/10 bg-white/70 px-1 text-[10px] text-black/80"
                          >
                            {(PLATFORM_FAMILY_ORDER as readonly string[]).includes(t)
                              ? PLATFORM_FAMILY_SHORT[t as PlatformFamilyId][lang]
                              : t}
                          </span>
                        ))}
                      </div>
                      <p className="mb-0 mt-0.5 text-[13px] font-semibold leading-snug text-black">
                        {item.title}
                      </p>
                      <p className="mb-0 mt-0.5 text-[11px] text-black/65">
                        {[item.city, item.meta].filter(Boolean).join(" · ") || "—"}
                        {!item.id.startsWith("paper:") ? ` · ${item.id}` : ""}
                      </p>
                      {open ? (
                        <div className="session-opening-sheet mt-2 rounded-md border border-slate-200 px-3 py-2">
                          {item.id.startsWith("paper:") ? (
                            paperDiveFromItem(item, it, lang)
                          ) : (
                            (() => {
                              const patent = patentByNumber(item.id);
                              return patent ? (
                                <PatentCard patent={patent} it={it} lang={lang} />
                              ) : (
                                <p className="m-0 text-[12px] text-slate-700">{item.title}</p>
                              );
                            })()
                          )}
                        </div>
                      ) : null}
                    </button>
                  </li>
                );
              })}
              {!searchHits.length ? (
                <li className="px-1 py-3 text-[12.5px] text-ink-muted">
                  {it
                    ? "Nessun brevetto o paper sul desk. Prova un titolo, un numero o una modality (es. protein, oligo)."
                    : "No patent or paper on the desk. Try a title, a number, or a modality (e.g. protein, oligo)."}
                </li>
              ) : null}
            </ul>
          </section>
        ) : null}

        <section
          className="grid grid-cols-2 gap-px overflow-hidden rounded-[10px] border border-[rgb(var(--border))] bg-[rgb(var(--border))] sm:grid-cols-4"
          aria-label={it ? "Conteggi" : "Counts"}
        >
          {[
            [countShown(uniPart, uniAll), it ? "Università con hit" : "Universities with a hit"],
            [countShown(researcherPart, researcherCount), it ? "Ricercatori sul desk" : "Researchers on desk"],
            [countShown(patentPart, patentAll), it ? "Brevetti ≤5 anni" : "Patents ≤5 years"],
            [countShown(paperPart, paperAll), it ? "Paper ≤2 anni" : "Papers ≤2 years"],
          ].map(([n, countLabel]) => (
            <div key={countLabel} className="flex flex-col gap-0.5 bg-[rgb(var(--panel-lab-card-bg))] px-4 py-3">
              <b className="font-mono text-[22px] font-medium tabular-nums text-ink">{n}</b>
              <span className="text-[12px] leading-snug text-ink-muted">{countLabel}</span>
            </div>
          ))}
        </section>

        <IndicationAreaSession
          key={`${activityFilter}-${searchActive ? queryNorm : "all"}`}
          it={it}
          lang={lang}
          title={
            it
              ? "Indicazioni · Top 5 LOE + Alzheimer, poi le altre aree"
              : "Indications · Top 5 LOE + Alzheimer, then the other areas"
          }
          blurb={
            it
              ? "Colori vivaci = Top 5 + Alzheimer, poi le altre aree. Platform = CoM/enabling senza disease cue. Not yet enriched = testo senza area mappabile (metodo/tooling o indicazione ancora generica) — non è Indication vuoto."
              : "Vivid colors = Top 5 + Alzheimer, then the other areas. Platform = CoM/enabling with no disease cue. Not yet enriched = text with no mappable area (method/tooling or still-generic indication) — not a blank Indication field."
          }
          items={visibleIndicationItems}
          onCountryChange={onMapCountry}
          noun={{
            singular: { en: "patent or paper", it: "brevetto o paper" },
            plural: { en: "patents or papers", it: "brevetti o paper" },
          }}
          onAuthorOpen={(authorId, item) => {
            const name = item.authors?.find((a) => a.id === authorId)?.name;
            openAuthorDive(authorId, name);
          }}
          onDiveOpen={() => {
            setAuthorDiveId(null);
            setAuthorDiveName(null);
          }}
          renderDive={(item) => {
            if (authorDiveId) {
              const person =
                deskPeopleForFamily("all").find((row) => row.id === authorDiveId) ||
                deskPersonByName(authorDiveName || "", { universityName: item.meta }) ||
                deskPersonByName(
                  item.authors?.find((a) => a.id === authorDiveId)?.name || "",
                  { universityName: item.meta },
                );
              if (person) {
                return (
                  <div className="flex flex-col gap-3">
                    <button
                      type="button"
                      className="w-fit rounded-md border border-black/15 bg-white px-2.5 py-1 text-[11.5px] font-semibold text-ink hover:bg-black/[0.03]"
                      onClick={() => {
                        setAuthorDiveId(null);
                        setAuthorDiveName(null);
                      }}
                    >
                      {it ? "← Torna alla scheda prodotto" : "← Back to product sheet"}
                    </button>
                    <ResearcherProfile person={person} it={it} lang={lang} />
                    <ResearcherDive person={person} it={it} lang={lang} />
                  </div>
                );
              }
            }
            if (item.id.startsWith("paper:")) {
              return paperDiveFromItem(item, it, lang, openAuthorDive);
            }
            const patent = patentByNumber(item.id);
            if (!patent) return null;
            return (
              <PatentCard
                patent={patent}
                it={it}
                lang={lang}
                onInventorOpen={openAuthorDive}
              />
            );
          }}
        />

      </div>
    </DeskPageScroll>
  );
}

