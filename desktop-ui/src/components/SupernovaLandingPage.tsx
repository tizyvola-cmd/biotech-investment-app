/**
 * Public SuperNova door.
 * Explains the investor platform, then Nasdaq vs VC.
 * Sign up / log in on a session opens that session directly.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { StoredTester } from "../sheet/testerSession";
import { consumeLandingPanelPreference } from "../shared/premiumAccess";
import { joinPremiumWaitlist, submitContactMessage } from "../api/testerFeedback";
import { useLang } from "../shared/i18n";
import { armWorkspaceEntry, type WorkspaceAccessScope } from "../shared/workspaceAccess";

type LandingPanel = "main" | "request" | "signin" | "pending" | "contact";
type LandingSession = "nasdaq" | "vc";

export type AccessRequestPayload = {
  email: string;
  displayName: string;
  firstName: string;
  lastName: string;
  birthYear: number;
  edition: "biotech" | "tech" | "both" | "vc";
  otherSpaces: string;
};

type Props = {
  mode: "loading" | "register" | "pending" | "revoked";
  tester: StoredTester | null;
  authBusy: boolean;
  authErr: string | null;
  onRequestAccess: (payload: AccessRequestPayload) => void;
  onSignIn: (email: string) => void;
  onRefresh: () => void;
  onSignOut: () => void;
  canEnter?: boolean;
  accessScope?: WorkspaceAccessScope;
  onEnter?: () => void;
  onEnterSession?: (ws: LandingSession) => void;
};

const NASDAQ_SPACES = "Crossover and Nasdaq";
const VC_SPACES =
  "VC · Opportunity scouting, seed to Series B (patent cliff, institutes, platforms)";

const COPY = {
  en: {
    langLabel: "Language",
    contact: "Contact",
    signOut: "Sign out",
    eyebrow: "Platform for investors",
    title: "Identify and monitor investment opportunities",
    lead: "SuperNova is built for investors. One session covers venture capital, from early and seed through Series B. The other covers crossover investments and Nasdaq.",
    howEyebrow: "How it works",
    howTitle: "Public data, read and kept current",
    howLead:
      "SuperNova pulls public sources, processes them, and uses AI to surface opportunities and keep each company file current.",
    steps: [
      {
        n: "01",
        t: "Public data",
        d: "Access and processing of public sources: press, filings, trial registries, patents and literature.",
      },
      {
        n: "02",
        t: "Opportunities",
        d: "AI reads that material and flags the opportunities that matter for the session you chose.",
      },
      {
        n: "03",
        t: "Updated files",
        d: "Each name stays on a file enriched with current information, so monitoring continues from the same card.",
      },
    ],
    sessionsEyebrow: "Two sessions",
    sessionsTitle: "Choose Nasdaq or venture capital",
    sessionsLead:
      "They are separate sessions, each with its own desk. Sign up or log in on the one you want: after approval you open that session directly.",
    nasdaqKicker: "Crossover and Nasdaq",
    nasdaqTitle: "Listed names and the path onto the market",
    nasdaqBody:
      "For crossover investments and Nasdaq names. The session follows catalysts, news and the company file on the days the market can reprice the stock.",
    nasdaqPoints: [
      "Catalyst calendar and inflection points",
      "Processed news on the company",
      "Updated file: pipeline, filings and market context",
    ],
    vcKicker: "Venture capital · seed to Series B",
    vcTitle: "Early opportunities, before the listing",
    vcBody:
      "For early-stage investing, from seed through Series B. The session maps patent cliffs, institutes in the UK and Italy, founders and next-generation platforms.",
    vcPoints: [
      "Early, seed and rounds through Series B",
      "Institutes, founders and platforms",
      "A desk dedicated to this session",
    ],
    signUp: "Sign up",
    logIn: "Log in",
    enterNasdaq: "Enter Nasdaq",
    enterVc: "Enter VC",
    vcAccountOnly: "This account opens the VC session.",
    nasdaqAccountHint: "Approved accounts open this session directly.",
    back: "Back",
    backHome: "Back to SuperNova",
    requestTitle: "Request access",
    requestVcTitle: "Request VC access",
    requestNasdaqBadge: "Nasdaq · crossover · Basic",
    requestVcBadge: "VC · seed to Series B",
    requestNasdaqBody:
      "Submit your details for the Nasdaq and crossover session. Access stays pending until it is approved — then sign in with the same email and you open this session.",
    requestVcBody:
      "Submit your details for the venture capital session, from seed through Series B. After approval you open this session.",
    email: "Email",
    firstName: "First name",
    lastName: "Last name",
    birthYear: "Year of birth",
    spaces: "Investment focus",
    requestBtn: "Request access",
    requestVcBtn: "Request VC access",
    required: "Every field is required.",
    vcScopeNote: "This request is for the VC session: seed through Series B.",
    signInKicker: "Members",
    signInTitle: "Log in",
    signInNasdaq: "Log in to the Nasdaq and crossover session.",
    signInVc: "Log in to the venture capital session, from seed through Series B.",
    signInBody: "Use the email that was approved for this session.",
    continue: "Continue",
    needAccess: "Need access? Sign up",
    pendingKicker: "Access requested",
    pendingTitle: "Waiting for approval",
    pendingBody:
      "The request is pending. The desk stays closed until it is approved. You will get an email — then log in with the same address and you open the session you chose.",
    checkAgain: "Check again",
    otherEmail: "Use another email",
    revokedTitle: "Access revoked",
    revokedBody: "This account can no longer open SuperNova. Contact the operator to request access again.",
    contactKicker: "Contact",
    contactTitle: "Write to SuperNova",
    contactBody: "A short note is enough. Email, name and message each have their own field.",
    message: "Message",
    send: "Send message",
    sent: "Message sent. We will reply to the email you entered.",
    sendAnother: "Send another",
    cancel: "Cancel",
    premiumKicker: "Premium",
    premiumTitle: "A longer horizon, when it opens",
    premiumBody:
      "Premium is in development. Basic stays available. Leave an email to test Premium first, at no cost, when it opens.",
    premiumBtn: "Join the early-access list",
    premiumOk: "You are on the list. The request is visible for approval.",
    disclaimer:
      "SuperNova organizes public information for research. Decisions and risk stay with you. This is not investment advice.",
    loading: "Loading…",
    footer: "© 2026 SuperNova",
    errOwner: "This email cannot register here.",
    errInvite: "Invite code required.",
    errNetwork: "Could not reach SuperNova. Refresh and try again.",
    errEmail: "Enter a valid email",
    errName: "First name and last name are required",
    errMessage: "Please write a short message",
    errSend: "Could not send. Try again.",
    errWaitlist: "Could not join the list. Try again.",
  },
  it: {
    langLabel: "Lingua",
    contact: "Contatto",
    signOut: "Esci",
    eyebrow: "Piattaforma per investitori",
    title: "Identificare e monitorare le opportunità",
    lead: "SuperNova è una piattaforma per investitori. Una sessione copre il venture capital, dall’early e dal seed fino alla Series B. L’altra copre gli investimenti crossover e il Nasdaq.",
    howEyebrow: "Come funziona",
    howTitle: "Dati pubblici, letti e tenuti aggiornati",
    howLead:
      "SuperNova accede a fonti pubbliche, le elabora e usa l’AI per individuare le opportunità e arricchire le schede con informazioni aggiornate.",
    steps: [
      {
        n: "01",
        t: "Dati pubblici",
        d: "Accesso ed elaborazione di fonti pubbliche: comunicati, filing, registri di trial, brevetti e letteratura.",
      },
      {
        n: "02",
        t: "Opportunità",
        d: "L’AI legge quel materiale e segnala le opportunità rilevanti per la sessione scelta.",
      },
      {
        n: "03",
        t: "Schede aggiornate",
        d: "Ogni nome resta su una scheda arricchita con informazioni aggiornate, così il monitoraggio continua dallo stesso fascicolo.",
      },
    ],
    sessionsEyebrow: "Due sessioni",
    sessionsTitle: "Nasdaq oppure venture capital",
    sessionsLead:
      "Sono sessioni distinte, ciascuna con il proprio desk. Da qui ti iscrivi o accedi a quella che ti interessa: dopo l’approvazione entri direttamente in quella sessione.",
    nasdaqKicker: "Crossover e Nasdaq",
    nasdaqTitle: "Società quotate e passaggio al listino",
    nasdaqBody:
      "Per investimenti crossover e titoli Nasdaq. La sessione segue catalyst, news e la scheda della società nei giorni in cui il mercato può riprezzare il titolo.",
    nasdaqPoints: [
      "Calendario catalyst e punti di svolta",
      "News elaborate sulla società",
      "Scheda aggiornata: pipeline, filing e contesto di mercato",
    ],
    vcKicker: "Venture capital · dal seed alla Series B",
    vcTitle: "Opportunità early, prima della quotazione",
    vcBody:
      "Per il venture capital early-stage, dal seed alla Series B. La sessione mappa patent cliff, istituti in UK e Italia, founder e piattaforme next-gen.",
    vcPoints: [
      "Early, seed e round fino alla Series B",
      "Istituti, founder e piattaforme",
      "Desk dedicato a questa sessione",
    ],
    signUp: "Iscriviti",
    logIn: "Accedi",
    enterNasdaq: "Entra in Nasdaq",
    enterVc: "Entra in VC",
    vcAccountOnly: "Questo account apre la sessione VC.",
    nasdaqAccountHint: "Gli account approvati aprono direttamente questa sessione.",
    back: "Indietro",
    backHome: "Torna a SuperNova",
    requestTitle: "Richiedi accesso",
    requestVcTitle: "Richiedi accesso VC",
    requestNasdaqBadge: "Nasdaq · crossover · Basic",
    requestVcBadge: "VC · dal seed alla Series B",
    requestNasdaqBody:
      "Invia i dati per la sessione Nasdaq e crossover. L’accesso resta in attesa di approvazione — poi accedi con la stessa email e ti trovi in questa sessione.",
    requestVcBody:
      "Invia i dati per la sessione venture capital, dal seed alla Series B. Dopo l’approvazione entri in questa sessione.",
    email: "Email",
    firstName: "Nome",
    lastName: "Cognome",
    birthYear: "Anno di nascita",
    spaces: "Focus di investimento",
    requestBtn: "Richiedi accesso",
    requestVcBtn: "Richiedi accesso VC",
    required: "Tutti i campi sono obbligatori.",
    vcScopeNote: "La richiesta vale per la sessione VC: dal seed alla Series B.",
    signInKicker: "Già iscritti",
    signInTitle: "Accedi",
    signInNasdaq: "Accesso alla sessione Nasdaq e crossover.",
    signInVc: "Accesso alla sessione venture capital, dal seed alla Series B.",
    signInBody: "Usa l’email approvata per questa sessione.",
    continue: "Continua",
    needAccess: "Non hai accesso? Iscriviti",
    pendingKicker: "Richiesta inviata",
    pendingTitle: "In attesa di approvazione",
    pendingBody:
      "La richiesta è in attesa. Il desk resta chiuso fino all’approvazione. Arriva un’email — poi accedi con lo stesso indirizzo e ti trovi nella sessione che hai scelto.",
    checkAgain: "Controlla di nuovo",
    otherEmail: "Usa un’altra email",
    revokedTitle: "Accesso revocato",
    revokedBody:
      "Questo account non può più aprire SuperNova. Contatta l’operatore per richiedere di nuovo l’accesso.",
    contactKicker: "Contatto",
    contactTitle: "Scrivi a SuperNova",
    contactBody: "Basta una nota breve. Email, nome e messaggio hanno ciascuno il proprio campo.",
    message: "Messaggio",
    send: "Invia messaggio",
    sent: "Messaggio inviato. Rispondiamo all’email che hai indicato.",
    sendAnother: "Invia un altro",
    cancel: "Annulla",
    premiumKicker: "Premium",
    premiumTitle: "Un orizzonte più lungo, quando apre",
    premiumBody:
      "Premium è in sviluppo. Basic resta disponibile. Lascia un’email per provare Premium per primo, senza costo, appena apre.",
    premiumBtn: "Lista di accesso anticipato",
    premiumOk: "Sei in lista. La richiesta è visibile per l’approvazione.",
    disclaimer:
      "SuperNova organizza informazioni pubbliche per la ricerca. Decisioni e rischio restano tuoi. Non è consulenza di investimento.",
    loading: "Caricamento…",
    footer: "© 2026 SuperNova",
    errOwner: "Questa email non può registrarsi qui.",
    errInvite: "Serve un codice invito.",
    errNetwork: "SuperNova non risponde. Aggiorna e riprova.",
    errEmail: "Inserisci un’email valida",
    errName: "Nome e cognome sono obbligatori",
    errMessage: "Scrivi un messaggio breve",
    errSend: "Invio non riuscito. Riprova.",
    errWaitlist: "Iscrizione alla lista non riuscita. Riprova.",
  },
} as const;

function StarField() {
  const dots = useMemo(() => {
    const out: Array<{ left: string; top: string; size: number; opacity: number }> = [];
    for (let i = 0; i < 80; i += 1) {
      const seed = (i * 97) % 1000;
      out.push({
        left: `${(seed * 7) % 100}%`,
        top: `${(seed * 13) % 100}%`,
        size: 1 + (seed % 3),
        opacity: 0.15 + (seed % 40) / 100,
      });
    }
    return out;
  }, []);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      {dots.map((d, i) => (
        <span
          key={i}
          className="absolute rounded-full bg-white sn-landing-twinkle"
          style={{
            left: d.left,
            top: d.top,
            width: d.size,
            height: d.size,
            opacity: d.opacity,
            animationDelay: `${(i % 12) * 0.35}s`,
          }}
        />
      ))}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_70%_50%_at_70%_18%,rgba(243,196,81,0.14),transparent_58%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_55%_42%_at_18%_78%,rgba(124,108,243,0.22),transparent_60%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_40%_32%_at_88%_70%,rgba(235,104,52,0.12),transparent_55%)]" />
    </div>
  );
}

function BrandMark({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className={`shrink-0 text-[#F3C451] ${className}`}>
      <path
        fill="currentColor"
        d="M12 2l1.2 5.4 4.8-2.8-2.2 5.1 5.4.6-4.6 2.7 3.2 4.4-5.2-1.5-.6 5.4-2.8-4.7-2.8 4.7-.6-5.4-5.2 1.5 3.2-4.4L2.8 10.3l5.4-.6L6 4.6l4.8 2.8L12 2z"
      />
    </svg>
  );
}

function FieldShell({ children }: { children: ReactNode }) {
  return <div className="sn-landing-field-shell">{children}</div>;
}

export function SupernovaLandingPage({
  mode,
  tester,
  authBusy,
  authErr,
  onRequestAccess,
  onSignIn,
  onRefresh,
  onSignOut,
  canEnter = false,
  accessScope = "full",
  onEnter,
  onEnterSession,
}: Props) {
  const { lang, setLang } = useLang();
  const copy = COPY[lang];
  const preferRequestRef = useRef(false);
  const premiumRef = useRef<HTMLElement | null>(null);
  const openPremiumRef = useRef(false);
  const [panel, setPanel] = useState<LandingPanel>(() => {
    const pref = consumeLandingPanelPreference();
    if (pref === "request") {
      preferRequestRef.current = true;
      return "request";
    }
    if (pref === "premium") {
      openPremiumRef.current = true;
      return "main";
    }
    if (mode === "pending") return "pending";
    return "main";
  });
  const [session, setSession] = useState<LandingSession>("nasdaq");
  const [email, setEmail] = useState(tester?.email ?? "");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [birthYear, setBirthYear] = useState("");
  const [interestSpaces, setInterestSpaces] = useState(NASDAQ_SPACES);
  const [signInEmail, setSignInEmail] = useState(tester?.email ?? "");
  const [waitlistEmail, setWaitlistEmail] = useState(tester?.email ?? "");
  const [waitlistBusy, setWaitlistBusy] = useState(false);
  const [waitlistErr, setWaitlistErr] = useState<string | null>(null);
  const [waitlistOk, setWaitlistOk] = useState(false);
  const [contactEmail, setContactEmail] = useState(tester?.email ?? "");
  const [contactFirst, setContactFirst] = useState("");
  const [contactLast, setContactLast] = useState("");
  const [contactMessage, setContactMessage] = useState("");
  const [contactBusy, setContactBusy] = useState(false);
  const [contactErr, setContactErr] = useState<string | null>(null);
  const [contactOk, setContactOk] = useState(false);

  useEffect(() => {
    if (mode !== "pending") preferRequestRef.current = false;
  }, [mode]);

  useEffect(() => {
    if (!openPremiumRef.current) return;
    openPremiumRef.current = false;
    const id = window.setTimeout(() => {
      premiumRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
    return () => window.clearTimeout(id);
  }, []);

  useEffect(() => {
    if (mode === "loading") {
      setPanel("main");
      return;
    }
    if (mode === "pending") {
      if (preferRequestRef.current) {
        preferRequestRef.current = false;
        setPanel("request");
        return;
      }
      setPanel("pending");
    }
  }, [mode]);

  useEffect(() => {
    if (tester?.email) {
      setEmail(tester.email);
      setSignInEmail(tester.email);
      setWaitlistEmail((prev) => prev || tester.email);
      setContactEmail((prev) => prev || tester.email);
    }
  }, [tester?.email]);

  const errLabel =
    authErr === "OWNER_ONLY"
      ? copy.errOwner
      : authErr === "INVITE_REQUIRED"
        ? copy.errInvite
        : authErr === "NETWORK" ||
            (authErr != null &&
              /failed to fetch|networkerror|load failed|fetch failed|aborterror|aborted|timed?\s*out/i.test(
                authErr,
              ))
          ? copy.errNetwork
          : authErr;

  const showMain = panel === "main" && mode !== "pending" && mode !== "revoked" && mode !== "loading";
  const showRequest = panel === "request" && mode !== "pending" && mode !== "revoked" && mode !== "loading";
  const showSignIn = panel === "signin" && mode !== "pending" && mode !== "revoked" && mode !== "loading";
  const showContact = panel === "contact" && mode !== "pending" && mode !== "revoked" && mode !== "loading";
  const hideChrome = showRequest;
  const vcLocked = canEnter && accessScope === "vc";

  const openAuth = (ws: LandingSession, next: "request" | "signin") => {
    setSession(ws);
    setInterestSpaces(ws === "vc" ? VC_SPACES : NASDAQ_SPACES);
    setPanel(next);
  };

  const enterSession = (ws: LandingSession) => {
    if (ws === "nasdaq" && vcLocked) return;
    armWorkspaceEntry(ws);
    if (onEnterSession) onEnterSession(ws);
    else onEnter?.();
  };

  const submitRequest = () => {
    const em = email.trim();
    const fn = firstName.trim();
    const ln = lastName.trim();
    const year = Number.parseInt(birthYear.trim(), 10);
    const yMax = new Date().getFullYear() - 16;
    const yMin = 1920;
    if (!em.includes("@") || !fn || !ln || !Number.isFinite(year) || year < yMin || year > yMax) {
      return;
    }
    const spaces = session === "vc" ? VC_SPACES : interestSpaces.trim();
    if (session === "nasdaq" && spaces.length < 2) return;
    armWorkspaceEntry(session);
    onRequestAccess({
      email: em,
      displayName: `${fn} ${ln}`,
      firstName: fn,
      lastName: ln,
      birthYear: year,
      edition: session === "vc" ? "vc" : "biotech",
      otherSpaces: spaces,
    });
  };

  const sendContact = () => {
    const em = contactEmail.trim();
    const fn = contactFirst.trim();
    const ln = contactLast.trim();
    const msg = contactMessage.trim();
    if (!em.includes("@") || em.length < 6) {
      setContactErr(copy.errEmail);
      return;
    }
    if (!fn || !ln) {
      setContactErr(copy.errName);
      return;
    }
    if (msg.length < 3) {
      setContactErr(copy.errMessage);
      return;
    }
    setContactBusy(true);
    setContactErr(null);
    void submitContactMessage({
      email: em,
      first_name: fn,
      last_name: ln,
      message: msg,
    })
      .then(() => {
        setContactOk(true);
        setContactMessage("");
      })
      .catch((e) => {
        setContactErr(e instanceof Error ? e.message.slice(0, 160) : copy.errSend);
      })
      .finally(() => setContactBusy(false));
  };

  const joinWaitlist = () => {
    const em = waitlistEmail.trim();
    if (!em.includes("@")) return;
    setWaitlistBusy(true);
    setWaitlistErr(null);
    void joinPremiumWaitlist(em)
      .then(() => setWaitlistOk(true))
      .catch((e) => {
        setWaitlistErr(e instanceof Error ? e.message.slice(0, 160) : copy.errWaitlist);
      })
      .finally(() => setWaitlistBusy(false));
  };

  const birthYearNum = Number.parseInt(birthYear.trim(), 10);
  const birthYearOk =
    Number.isFinite(birthYearNum) &&
    birthYearNum >= 1920 &&
    birthYearNum <= new Date().getFullYear() - 16;
  const requestReady =
    email.trim().includes("@") &&
    firstName.trim().length > 0 &&
    lastName.trim().length > 0 &&
    birthYearOk &&
    (session === "vc" || interestSpaces.trim().length >= 2);

  return (
    <div className="sn-landing relative min-h-screen bg-[#07080F] text-[#F3F5FA]">
      <StarField />
      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-5xl flex-col px-5 pb-12 pt-5 sm:px-8">
        {hideChrome ? (
          <header className="sn-landing-bar relative z-20 flex items-center">
            <button
              type="button"
              className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-white/[0.06] text-[#F3F5FA] transition-colors hover:border-white/30 hover:bg-white/10"
              onClick={() => setPanel("main")}
              aria-label={copy.backHome}
            >
              <svg aria-hidden viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.1">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.5 5.5 8.5 12l7 6.5" />
              </svg>
            </button>
          </header>
        ) : (
          <header className="sn-landing-bar flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              className="flex items-center gap-2.5"
              onClick={() => setPanel("main")}
            >
              <BrandMark className="h-[18px] w-[18px] sn-landing-brand-pulse" />
              <span className="text-[13px] font-bold tracking-[0.22em] uppercase text-white">
                SUPERNOVA
              </span>
            </button>
            <nav className="flex items-center gap-3 text-[13px] sm:gap-4">
              <div className="flex items-center gap-1 text-[11px] font-semibold tracking-wide" aria-label={copy.langLabel}>
                <button
                  type="button"
                  className={lang === "it" ? "text-white" : "text-white/45 hover:text-white/80"}
                  onClick={() => setLang("it")}
                >
                  IT
                </button>
                <span className="text-white/25">/</span>
                <button
                  type="button"
                  className={lang === "en" ? "text-white" : "text-white/45 hover:text-white/80"}
                  onClick={() => setLang("en")}
                >
                  EN
                </button>
              </div>
              {mode !== "pending" && mode !== "revoked" && mode !== "loading" ? (
                <button
                  type="button"
                  className={`transition-colors ${showContact ? "text-white" : "text-white/70 hover:text-white"}`}
                  onClick={() => {
                    setContactOk(false);
                    setContactErr(null);
                    setPanel("contact");
                  }}
                >
                  {copy.contact}
                </button>
              ) : null}
              {tester && canEnter ? (
                <button
                  type="button"
                  className="text-white/70 transition-colors hover:text-white"
                  onClick={onSignOut}
                >
                  {copy.signOut}
                </button>
              ) : null}
            </nav>
          </header>
        )}

        <main className={`flex flex-1 flex-col ${hideChrome ? "mt-2" : "mt-10 sm:mt-14"}`}>
          {mode === "loading" ? <p className="text-sm text-white/60">{copy.loading}</p> : null}

          {(panel === "pending" || mode === "pending") && mode !== "revoked" ? (
            <section className="mx-auto max-w-lg space-y-4">
              <p className="text-[11px] font-semibold tracking-[0.22em] uppercase text-[#A79AFF]">
                {copy.pendingKicker}
              </p>
              <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{copy.pendingTitle}</h1>
              <p className="text-[15px] leading-relaxed text-white/70">
                {tester?.email ? (
                  <>
                    <span className="font-medium text-white">{tester.email}</span>
                    {" — "}
                  </>
                ) : null}
                {copy.pendingBody}
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <button
                  type="button"
                  disabled={authBusy}
                  className="rounded-lg border border-white/20 px-5 py-2.5 text-sm font-semibold text-white/90 hover:bg-white/5 disabled:opacity-50"
                  onClick={onRefresh}
                >
                  {copy.checkAgain}
                </button>
                <button
                  type="button"
                  className="rounded-lg border border-white/20 px-5 py-2.5 text-sm text-white/80 hover:bg-white/5"
                  onClick={() => {
                    onSignOut();
                    setPanel("main");
                  }}
                >
                  {copy.otherEmail}
                </button>
              </div>
            </section>
          ) : null}

          {mode === "revoked" ? (
            <section className="mx-auto max-w-lg space-y-4">
              <h1 className="text-3xl font-semibold tracking-tight">{copy.revokedTitle}</h1>
              <p className="text-[15px] text-white/70">{copy.revokedBody}</p>
              <button
                type="button"
                className="rounded-lg border border-white/20 px-5 py-2.5 text-sm"
                onClick={onSignOut}
              >
                {copy.back}
              </button>
            </section>
          ) : null}

          {showMain ? (
            <div className="space-y-16 sm:space-y-20">
              <section className="max-w-3xl space-y-5 sn-landing-fade-up">
                <p className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] uppercase text-[#C4B8FF]">
                  <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#F3C451] shadow-[0_0_8px_#F3C451]" />
                  {copy.eyebrow}
                </p>
                <h1 className="text-[2.15rem] font-semibold leading-[1.08] tracking-tight sm:text-[2.85rem]">
                  {copy.title}
                </h1>
                <p className="max-w-2xl text-[16px] leading-relaxed text-[#C5CDDC] sm:text-[17px]">
                  {copy.lead}
                </p>
              </section>

              <section className="space-y-6 sn-landing-fade-up">
                <div className="max-w-2xl space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#5B6580]">
                    {copy.howEyebrow}
                  </p>
                  <h2 className="text-[1.65rem] font-semibold tracking-tight text-white sm:text-[1.9rem]">
                    {copy.howTitle}
                  </h2>
                  <p className="text-[14px] leading-relaxed text-[#97A2BA]">{copy.howLead}</p>
                </div>
                <div className="grid gap-4 md:grid-cols-3">
                  {copy.steps.map((step) => (
                    <article
                      key={step.n}
                      className="rounded-2xl border border-white/[0.08] bg-[#121729]/80 px-5 py-5"
                    >
                      <p className="text-[11px] font-bold tracking-[0.16em] text-[#A79AFF]">{step.n}</p>
                      <h3 className="mt-2 text-[15px] font-semibold text-white">{step.t}</h3>
                      <p className="mt-2 text-[13px] leading-relaxed text-[#97A2BA]">{step.d}</p>
                    </article>
                  ))}
                </div>
              </section>

              <section className="space-y-6 sn-landing-fade-up">
                <div className="max-w-2xl space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#5B6580]">
                    {copy.sessionsEyebrow}
                  </p>
                  <h2 className="text-[1.65rem] font-semibold tracking-tight text-white sm:text-[1.9rem]">
                    {copy.sessionsTitle}
                  </h2>
                  <p className="text-[14px] leading-relaxed text-[#97A2BA]">{copy.sessionsLead}</p>
                </div>
                <div className="grid gap-4 lg:grid-cols-2">
                  <SessionCard
                    tone="nasdaq"
                    kicker={copy.nasdaqKicker}
                    title={copy.nasdaqTitle}
                    body={copy.nasdaqBody}
                    points={copy.nasdaqPoints}
                    primaryLabel={canEnter && !vcLocked ? copy.enterNasdaq : copy.signUp}
                    secondaryLabel={canEnter ? undefined : copy.logIn}
                    note={vcLocked ? copy.vcAccountOnly : canEnter ? copy.nasdaqAccountHint : undefined}
                    disabled={vcLocked}
                    onPrimary={() => (canEnter ? enterSession("nasdaq") : openAuth("nasdaq", "request"))}
                    onSecondary={canEnter ? undefined : () => openAuth("nasdaq", "signin")}
                  />
                  <SessionCard
                    tone="vc"
                    kicker={copy.vcKicker}
                    title={copy.vcTitle}
                    body={copy.vcBody}
                    points={copy.vcPoints}
                    primaryLabel={canEnter ? copy.enterVc : copy.signUp}
                    secondaryLabel={canEnter ? undefined : copy.logIn}
                    onPrimary={() => (canEnter ? enterSession("vc") : openAuth("vc", "request"))}
                    onSecondary={canEnter ? undefined : () => openAuth("vc", "signin")}
                  />
                </div>
              </section>

              <section ref={premiumRef} id="premium" className="scroll-mt-24 sn-landing-fade-up">
                <div className="sn-landing-premium-card max-w-xl">
                  <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F3C451]">
                    {copy.premiumKicker}
                  </p>
                  <h2 className="mt-2 text-[1.15rem] font-semibold text-white">{copy.premiumTitle}</h2>
                  <p className="mt-2 text-[13px] leading-relaxed text-[#97A2BA]">{copy.premiumBody}</p>
                  {waitlistOk ? (
                    <p className="mt-4 text-[13px] text-[#34D399]">{copy.premiumOk}</p>
                  ) : (
                    <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                      <FieldShell>
                        <input
                          type="email"
                          className="sn-landing-field"
                          value={waitlistEmail}
                          onChange={(e) => setWaitlistEmail(e.target.value)}
                          placeholder="you@email.com"
                          aria-label={copy.email}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") joinWaitlist();
                          }}
                        />
                      </FieldShell>
                      <button
                        type="button"
                        disabled={waitlistBusy || !waitlistEmail.trim().includes("@")}
                        className="shrink-0 rounded-xl bg-[#F3C451] px-4 py-2.5 text-[13px] font-bold text-[#1A1406] disabled:opacity-45"
                        onClick={joinWaitlist}
                      >
                        {waitlistBusy ? "…" : copy.premiumBtn}
                      </button>
                    </div>
                  )}
                  {waitlistErr ? <p className="mt-2 text-[12px] text-[#F87185]">{waitlistErr}</p> : null}
                </div>
              </section>
            </div>
          ) : null}

          {showContact ? (
            <section className="mx-auto w-full max-w-lg space-y-5">
              <div className="space-y-2">
                <p className="text-[11px] font-semibold tracking-[0.22em] uppercase text-[#A79AFF]">
                  {copy.contactKicker}
                </p>
                <h1 className="text-3xl font-semibold tracking-tight">{copy.contactTitle}</h1>
                <p className="text-[15px] leading-relaxed text-white/70">{copy.contactBody}</p>
              </div>
              {contactOk ? (
                <div className="space-y-4 rounded-xl border border-[#9B8CFF]/35 bg-[#9B8CFF]/10 px-4 py-4">
                  <p className="text-[14px] leading-snug text-[#C4B8FF]">{copy.sent}</p>
                  <button
                    type="button"
                    className="rounded-lg bg-[#9B8CFF] px-4 py-2 text-[13px] font-semibold text-[#0B0D17]"
                    onClick={() => setPanel("main")}
                  >
                    {copy.backHome}
                  </button>
                </div>
              ) : (
                <form
                  className="space-y-3"
                  onSubmit={(e) => {
                    e.preventDefault();
                    sendContact();
                  }}
                >
                  <Field label={copy.email}>
                    <input
                      type="email"
                      required
                      value={contactEmail}
                      onChange={(ev) => {
                        setContactEmail(ev.target.value);
                        setContactErr(null);
                      }}
                      className="sn-landing-field"
                      autoComplete="email"
                    />
                  </Field>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field label={copy.firstName}>
                      <input
                        required
                        value={contactFirst}
                        onChange={(ev) => {
                          setContactFirst(ev.target.value);
                          setContactErr(null);
                        }}
                        className="sn-landing-field"
                        autoComplete="given-name"
                      />
                    </Field>
                    <Field label={copy.lastName}>
                      <input
                        required
                        value={contactLast}
                        onChange={(ev) => {
                          setContactLast(ev.target.value);
                          setContactErr(null);
                        }}
                        className="sn-landing-field"
                        autoComplete="family-name"
                      />
                    </Field>
                  </div>
                  <Field label={copy.message}>
                    <textarea
                      required
                      rows={5}
                      value={contactMessage}
                      onChange={(ev) => {
                        setContactMessage(ev.target.value);
                        setContactErr(null);
                      }}
                      className="sn-landing-field min-h-[8rem] resize-y"
                    />
                  </Field>
                  {contactErr ? <p className="text-[12px] text-[#F87185]">{contactErr}</p> : null}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <button
                      type="submit"
                      disabled={contactBusy}
                      className="rounded-xl bg-[#9B8CFF] px-5 py-2.5 text-[14px] font-semibold text-[#0B0D17] disabled:opacity-50"
                    >
                      {contactBusy ? "…" : copy.send}
                    </button>
                    <button
                      type="button"
                      className="rounded-xl border border-white/20 px-5 py-2.5 text-[14px] font-semibold text-white/85 hover:bg-white/5"
                      onClick={() => setPanel("main")}
                    >
                      {copy.cancel}
                    </button>
                  </div>
                </form>
              )}
            </section>
          ) : null}

          {showRequest ? (
            <section className="relative mx-auto w-full max-w-lg space-y-6 py-4">
              <div>
                <h1 className="text-[2rem] font-semibold tracking-tight text-[#F3F5FA]">
                  {session === "vc" ? copy.requestVcTitle : copy.requestTitle}
                </h1>
                <p
                  className="mt-3 inline-flex items-center rounded-full border px-3 py-1 text-[11px] font-bold uppercase tracking-[0.14em]"
                  style={
                    session === "vc"
                      ? {
                          borderColor: "rgba(235,104,52,0.4)",
                          backgroundColor: "rgba(235,104,52,0.14)",
                          color: "#FFB089",
                        }
                      : {
                          borderColor: "rgba(155,140,255,0.4)",
                          backgroundColor: "rgba(155,140,255,0.14)",
                          color: "#C4B8FF",
                        }
                  }
                >
                  {session === "vc" ? copy.requestVcBadge : copy.requestNasdaqBadge}
                </p>
                <p className="mt-3 text-[15px] leading-relaxed text-[#97A2BA]">
                  {session === "vc" ? copy.requestVcBody : copy.requestNasdaqBody}
                </p>
              </div>
              <aside className="sn-landing-card w-full">
                <div className="space-y-4">
                  <Field label={copy.email}>
                    <input
                      type="email"
                      required
                      className="sn-landing-field"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                      placeholder="name@example.com"
                    />
                  </Field>
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <Field label={copy.firstName}>
                      <input
                        className="sn-landing-field"
                        value={firstName}
                        onChange={(e) => setFirstName(e.target.value)}
                        autoComplete="given-name"
                        maxLength={60}
                        required
                      />
                    </Field>
                    <Field label={copy.lastName}>
                      <input
                        className="sn-landing-field"
                        value={lastName}
                        onChange={(e) => setLastName(e.target.value)}
                        autoComplete="family-name"
                        maxLength={60}
                        required
                      />
                    </Field>
                  </div>
                  <Field label={copy.birthYear}>
                    <input
                      type="text"
                      inputMode="numeric"
                      className="sn-landing-field"
                      value={birthYear}
                      onChange={(e) => setBirthYear(e.target.value.replace(/\D/g, "").slice(0, 4))}
                      autoComplete="bday-year"
                      placeholder="1990"
                      maxLength={4}
                      required
                    />
                  </Field>
                  {session === "nasdaq" ? (
                    <Field label={copy.spaces}>
                      <textarea
                        className="sn-landing-field min-h-[4.75rem] resize-none"
                        value={interestSpaces}
                        onChange={(e) => setInterestSpaces(e.target.value)}
                        required
                      />
                    </Field>
                  ) : (
                    <p className="rounded-lg border border-[#EB6834]/25 bg-[rgba(235,104,52,0.08)] px-3 py-2.5 text-[12px] leading-snug text-[#FFB089]">
                      {copy.vcScopeNote}
                    </p>
                  )}
                  {errLabel ? <p className="text-[12px] text-[#F87185]">{errLabel}</p> : null}
                  <button
                    type="button"
                    disabled={authBusy || !requestReady}
                    className={`mt-1 w-full rounded-xl px-4 py-3 text-[15px] font-semibold text-white transition-colors disabled:opacity-45 ${
                      session === "vc"
                        ? "bg-[#EB6834] shadow-[0_10px_32px_rgba(235,104,52,0.35)] hover:brightness-110"
                        : "bg-[#7C6CF3] shadow-[0_10px_32px_rgba(124,108,243,0.38)] hover:bg-[#8B7CFF]"
                    }`}
                    onClick={submitRequest}
                  >
                    {authBusy ? "…" : session === "vc" ? copy.requestVcBtn : copy.requestBtn}
                  </button>
                  <p className="pt-0.5 text-center text-[12px] leading-snug text-[#5B6580]">
                    {copy.required}
                  </p>
                </div>
              </aside>
            </section>
          ) : null}

          {showSignIn ? (
            <section className="mx-auto grid w-full max-w-5xl items-center gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(280px,380px)]">
              <div className="min-w-0 space-y-4">
                <button
                  type="button"
                  className="text-[12px] text-white/50 hover:text-white/80"
                  onClick={() => setPanel("main")}
                >
                  ← {copy.backHome}
                </button>
                <p className="text-[11px] font-semibold tracking-[0.22em] uppercase text-[#A79AFF]">
                  {copy.signInKicker}
                </p>
                <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">{copy.signInTitle}</h1>
                <p className="max-w-md text-[15px] leading-relaxed text-white/70">
                  {session === "vc" ? copy.signInVc : copy.signInNasdaq} {copy.signInBody}
                </p>
              </div>
              <aside className="sn-landing-card w-full">
                <h2 className="text-lg font-semibold text-white">{copy.logIn}</h2>
                <div className="mt-5 space-y-3">
                  <FieldShell>
                    <input
                      type="email"
                      required
                      className="sn-landing-field"
                      value={signInEmail}
                      onChange={(e) => setSignInEmail(e.target.value)}
                      autoComplete="email"
                      placeholder="name@example.com"
                      aria-label={copy.email}
                    />
                  </FieldShell>
                  {errLabel ? <p className="text-[12px] text-rose-300">{errLabel}</p> : null}
                  <button
                    type="button"
                    disabled={authBusy || !signInEmail.trim().includes("@")}
                    className={`w-full rounded-lg px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 ${
                      session === "vc" ? "bg-[#EB6834]" : "bg-[#7C6CF3]"
                    }`}
                    onClick={() => {
                      armWorkspaceEntry(session);
                      onSignIn(signInEmail.trim());
                    }}
                  >
                    {authBusy ? "…" : copy.continue}
                  </button>
                  <button
                    type="button"
                    className="w-full text-center text-[12px] text-white/50 hover:text-white/80"
                    onClick={() => openAuth(session, "request")}
                  >
                    {copy.needAccess}
                  </button>
                </div>
              </aside>
            </section>
          ) : null}
        </main>

        {hideChrome ? null : (
          <footer className="mt-16 border-t border-white/10 pt-6">
            <p className="max-w-2xl text-[12px] leading-relaxed text-white/40">{copy.disclaimer}</p>
            <p className="mt-3 text-[12px] text-white/35">{copy.footer}</p>
          </footer>
        )}
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-2">
      <span className="text-[13px] font-medium text-[#F3F5FA]">{label}</span>
      <FieldShell>{children}</FieldShell>
    </label>
  );
}

function SessionCard({
  tone,
  kicker,
  title,
  body,
  points,
  primaryLabel,
  secondaryLabel,
  note,
  disabled = false,
  onPrimary,
  onSecondary,
}: {
  tone: "nasdaq" | "vc";
  kicker: string;
  title: string;
  body: string;
  points: readonly string[];
  primaryLabel: string;
  secondaryLabel?: string;
  note?: string;
  disabled?: boolean;
  onPrimary: () => void;
  onSecondary?: () => void;
}) {
  const vc = tone === "vc";
  return (
    <article
      className="flex flex-col rounded-2xl border bg-[#121729]/85 p-6 sm:p-7"
      style={{
        borderColor: vc ? "rgba(235,104,52,0.35)" : "rgba(167,154,255,0.35)",
      }}
    >
      <p
        className="text-[11px] font-bold uppercase tracking-[0.16em]"
        style={{ color: vc ? "#FFB089" : "#C4B8FF" }}
      >
        {kicker}
      </p>
      <h3 className="mt-3 text-[1.35rem] font-semibold tracking-tight text-white">{title}</h3>
      <p className="mt-3 text-[14px] leading-relaxed text-[#97A2BA]">{body}</p>
      <ul className="mt-4 flex-1 space-y-2">
        {points.map((line) => (
          <li key={line} className="flex gap-2 text-[13px] leading-snug text-[#C5CDDC]">
            <span style={{ color: vc ? "#EB6834" : "#A79AFF" }} aria-hidden>
              ·
            </span>
            <span>{line}</span>
          </li>
        ))}
      </ul>
      {note ? <p className="mt-4 text-[12px] leading-snug text-[#97A2BA]">{note}</p> : null}
      <div className="mt-6 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={disabled}
          className="rounded-xl px-4 py-2.5 text-[14px] font-semibold text-white disabled:cursor-not-allowed disabled:opacity-40"
          style={{ background: vc ? "#EB6834" : "#7C6CF3" }}
          onClick={onPrimary}
        >
          {primaryLabel}
        </button>
        {secondaryLabel && onSecondary ? (
          <button
            type="button"
            className="rounded-xl border border-white/20 px-4 py-2.5 text-[14px] font-semibold text-white/90 hover:bg-white/[0.05]"
            onClick={onSecondary}
          >
            {secondaryLabel}
          </button>
        ) : null}
      </div>
    </article>
  );
}
