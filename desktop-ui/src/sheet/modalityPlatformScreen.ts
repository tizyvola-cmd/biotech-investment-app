/**
 * First-pass VC screening proposal.
 * Institutes whose public programme engineers the therapeutic molecule
 * (protein, antibody, bi/trispecific format, payload/linker, small molecule, PK-PD,
 * brain shuttle as a carrier for any of those modalities).
 * Qualitative fit only — no invented patent counts or scores.
 */

export const MODALITY_AXIS_ORDER = [
  "protein",
  "antibody",
  "bispecific",
  "payload",
  "small_mol",
  "pkpd",
  "brain_shuttle",
] as const;

export type ModalityAxisId = (typeof MODALITY_AXIS_ORDER)[number];

export const MODALITY_AXIS_LABEL: Record<ModalityAxisId, { en: string; it: string }> = {
  protein: { en: "Protein engineering", it: "Ingegneria proteine" },
  antibody: { en: "Antibodies", it: "Anticorpi" },
  bispecific: { en: "Bi/trispecific linkers", it: "Linker bi/trispecifici" },
  payload: { en: "Payload & linker", it: "Payload e linker" },
  small_mol: { en: "Small molecules", it: "Small molecule" },
  pkpd: { en: "PK-PD", it: "PK-PD" },
  brain_shuttle: { en: "Brain shuttle", it: "Brain shuttle" },
};

export const MODALITY_AXIS_COLOR: Record<ModalityAxisId, string> = {
  protein: "#2a78d6",
  antibody: "#0f6e8c",
  bispecific: "#1baf7a",
  payload: "#c98a0b",
  small_mol: "#eb6834",
  pkpd: "#7c5cbf",
  brain_shuttle: "#155e75",
};

export type ModalityFit = "core" | "adjacent";
export type ModalityLane = "desk" | "reference";

export type ModalityInstitute = {
  id: string;
  name: string;
  place: string;
  lane: ModalityLane;
  href: string;
  axes: { id: ModalityAxisId; fit: ModalityFit }[];
  why: { en: string; it: string };
  next: { en: string; it: string };
};

export const MODALITY_SCREEN_ASOF = "2026-10-26";

export const MODALITY_INSTITUTES: ModalityInstitute[] = [
  {
    id: "mrc-lmb",
    name: "MRC Laboratory of Molecular Biology",
    place: "Cambridge, UK",
    lane: "desk",
    href: "https://www2.mrc-lmb.cam.ac.uk/",
    axes: [
      { id: "protein", fit: "core" },
      { id: "antibody", fit: "core" },
      { id: "bispecific", fit: "core" },
      { id: "brain_shuttle", fit: "adjacent" },
    ],
    why: {
      en: "A molecular-engineering lab, not a hospital. The Cambridge antibody and protein-engineering lineage (formats, binders, redesigned proteins) is a public programme.",
      it: "Laboratorio di ingegneria molecolare, non un ospedale. La linea di Cambridge su anticorpi e proteine (formati, binder, proteine ridisegnate) è un programma pubblico, non un singolo paper.",
    },
    next: {
      en: "Separate groups that still design formats and linkers from groups that only solve structures. Ask if any format is a brain shuttle (a carrier arm plus any modality as cargo).",
      it: "Separare i gruppi che disegnano ancora formati e linker da quelli che fanno solo strutture. Chiedere se un formato è un brain shuttle (un braccio vettore più una modality qualunque come cargo).",
    },
  },
  {
    id: "icr",
    name: "Institute of Cancer Research",
    place: "London, UK",
    lane: "desk",
    href: "https://www.icr.ac.uk/",
    axes: [
      { id: "antibody", fit: "core" },
      { id: "payload", fit: "core" },
      { id: "small_mol", fit: "core" },
      { id: "bispecific", fit: "adjacent" },
    ],
    why: {
      en: "One institute houses antibody therapeutics, conjugate chemistry and medicinal chemistry. That is the ADC and format stack, not a disease clinic.",
      it: "Nello stesso istituto convivono terapeutica anticorpale, chimica dei coniugati e chimica farmaceutica. È lo stack ADC e formati, non una clinica di malattia.",
    },
    next: {
      en: "Name the conjugate-chemistry unit apart from the clinical development unit before any outreach.",
      it: "Nominare l’unità di chimica dei coniugati, distinta dallo sviluppo clinico, prima di un contatto.",
    },
  },
  {
    id: "crick",
    name: "Francis Crick Institute",
    place: "London, UK",
    lane: "desk",
    href: "https://www.crick.ac.uk/",
    axes: [
      { id: "protein", fit: "core" },
      { id: "small_mol", fit: "core" },
      { id: "pkpd", fit: "adjacent" },
    ],
    why: {
      en: "Chemical biology and protein engineering sit inside one translational institute, with core facilities that can change a molecule rather than only study it.",
      it: "Chemical biology e ingegneria delle proteine stanno in un istituto traslazionale, con facility che possono modificare la molecola e non solo studiarla.",
    },
    next: {
      en: "Ask which core takes external briefs for binders or chemical series, versus internal biology only.",
      it: "Chiedere quale core accetta brief esterni su binder o serie chimiche, e quale fa solo biologia interna.",
    },
  },
  {
    id: "oxford-cmd",
    name: "Centre for Medicines Discovery, Oxford",
    place: "Oxford, UK",
    lane: "desk",
    href: "https://www.cmd.ox.ac.uk/",
    axes: [
      { id: "protein", fit: "core" },
      { id: "small_mol", fit: "core" },
      { id: "antibody", fit: "adjacent" },
    ],
    why: {
      en: "A named medicines-discovery centre: structures, assays and chemical probes. The screen is whether they engineer formats, or only enable other people’s series.",
      it: "Centro di drug discovery con nome proprio: strutture, assay e sonde chimiche. Lo screening deve dire se ingegnerizzano formati o se abilitano solo le serie altrui.",
    },
    next: {
      en: "Confirm antibody and format work versus probe chemistry before treating it as a modality platform.",
      it: "Confermare il lavoro su anticorpi e formati rispetto alla chimica delle sonde, prima di trattarlo come piattaforma di modality.",
    },
  },
  {
    id: "dundee-ddu",
    name: "Drug Discovery Unit, Dundee",
    place: "Dundee, UK",
    lane: "desk",
    href: "https://www.dundee.ac.uk/",
    axes: [
      { id: "small_mol", fit: "core" },
      { id: "pkpd", fit: "core" },
    ],
    why: {
      en: "A small-molecule discovery unit where DMPK is part of the platform. Useful where the molecule is right but exposure and half-life are not.",
      it: "Unità di discovery small molecule in cui il DMPK fa parte della piattaforma. Serve quando la molecola è giusta ma esposizione e emivita no.",
    },
    next: {
      en: "Check whether they take linker and payload briefs, or only de novo series.",
      it: "Verificare se accettano brief su linker e payload, o solo serie de novo.",
    },
  },
  {
    id: "mario-negri",
    name: "Istituto di Ricerche Farmacologiche Mario Negri",
    place: "Milano, IT",
    lane: "desk",
    href: "https://www.marionegri.it/",
    axes: [
      { id: "pkpd", fit: "core" },
      { id: "small_mol", fit: "core" },
      { id: "brain_shuttle", fit: "adjacent" },
    ],
    why: {
      en: "A pharmacology institute. PK-PD is the programme, which is the axis most protein and antibody labs do not run themselves.",
      it: "Istituto di farmacologia. Il PK-PD è il programma, l’asse che i lab di proteine e anticorpi di solito non coprono da soli.",
    },
    next: {
      en: "Ask which groups measure brain exposure for any cargo — antibody, protein, or small molecule — and whether they engineer the carrier or only the PK.",
      it: "Chiedere quali gruppi misurano l’esposizione nel cervello per qualunque cargo — anticorpo, proteina o small molecule — e se ingegnerizzano il vettore o solo il PK.",
    },
  },
  {
    id: "iit",
    name: "Istituto Italiano di Tecnologia",
    place: "Genova, IT",
    lane: "desk",
    href: "https://www.iit.it/",
    axes: [
      { id: "small_mol", fit: "core" },
      { id: "payload", fit: "adjacent" },
      { id: "pkpd", fit: "adjacent" },
    ],
    why: {
      en: "A technology institute with medicinal chemistry and delivery programmes. The relevant slice is chemistry that changes payload and exposure, not robotics or materials at large.",
      it: "Istituto di tecnologia con chimica farmaceutica e delivery. La fetta utile è la chimica che cambia payload ed esposizione, non robotica o materiali in generale.",
    },
    next: {
      en: "Name the medicinal-chemistry and delivery groups before a first meeting. The institute is wider than this screen.",
      it: "Nominare i gruppi di chimica farmaceutica e delivery prima di un incontro. L’istituto è più largo di questo screening.",
    },
  },
  {
    id: "human-technopole",
    name: "Human Technopole",
    place: "Milano, IT",
    lane: "desk",
    href: "https://humantechnopole.it/",
    axes: [
      { id: "protein", fit: "core" },
      { id: "antibody", fit: "adjacent" },
    ],
    why: {
      en: "National institute built around structural biology and molecular technologies. On this screen only the protein-engineering platform counts, not the genomics core.",
      it: "Istituto nazionale costruito su biologia strutturale e tecnologie molecolari. In questo screening conta la piattaforma di ingegneria delle proteine, non il core di genomica.",
    },
    next: {
      en: "Test whether they design new binders and formats, or mainly determine structures for others.",
      it: "Verificare se disegnano binder e formati nuovi, o se determinano soprattutto strutture per altri.",
    },
  },
  {
    id: "ipd",
    name: "Institute for Protein Design",
    place: "Seattle, US",
    lane: "reference",
    href: "https://www.ipd.uw.edu/",
    axes: [
      { id: "protein", fit: "core" },
      { id: "antibody", fit: "core" },
      { id: "brain_shuttle", fit: "adjacent" },
    ],
    why: {
      en: "Reference bar for de novo proteins and designed binders. Use it to judge whether a UK or Italian group is a platform or a user of other people’s scaffolds.",
      it: "Barra di riferimento per proteine de novo e binder disegnati. Serve a capire se un gruppo UK o italiano è una piattaforma o un utente di scaffold altrui.",
    },
    next: {
      en: "Not a first-call institute for this desk. Cite it when a UK/IT group claims computational protein design, or a designed binder used as a brain shuttle.",
      it: "Non è il primo istituto da chiamare su questo desk. Citarlo quando un gruppo UK/IT dichiara protein design computazionale, o un binder disegnato usato come brain shuttle.",
    },
  },
  {
    id: "uzh-bioc",
    name: "Department of Biochemistry, University of Zurich",
    place: "Zurigo, CH",
    lane: "reference",
    href: "https://www.bioc.uzh.ch/",
    axes: [
      { id: "protein", fit: "core" },
      { id: "antibody", fit: "core" },
      { id: "bispecific", fit: "core" },
    ],
    why: {
      en: "Reference bar for alternative scaffolds and antibody libraries (DARPin and bispecific formats). The question for UK/IT labs is whether they can assemble two or three specificities, not only affinity-mature one arm.",
      it: "Barra di riferimento per scaffold alternativi e librerie anticorpali (DARPin e formati bispecifici). Per i lab UK/IT la domanda è se sanno assemblare due o tre specificità, non solo maturare un braccio.",
    },
    next: {
      en: "Use as a comparator when a UK/IT institute claims a bispecific or trispecific format.",
      it: "Usarlo come confronto quando un istituto UK/IT dichiara un formato bispecifico o trispecifico.",
    },
  },
  {
    id: "eth",
    name: "ETH Zurich, pharmaceutical sciences",
    place: "Zurigo, CH",
    lane: "reference",
    href: "https://ethz.ch/",
    axes: [
      { id: "payload", fit: "core" },
      { id: "pkpd", fit: "core" },
      { id: "protein", fit: "adjacent" },
      { id: "small_mol", fit: "adjacent" },
    ],
    why: {
      en: "Reference bar for conjugate chemistry and pharmaceutical sciences: payload, linker stability, and how the molecule behaves in vivo.",
      it: "Barra di riferimento per chimica dei coniugati e scienze farmaceutiche: payload, stabilità del linker, e come la molecola si comporta in vivo.",
    },
    next: {
      en: "Point a UK/IT payload claim at a named ETH pharmaceutical or organic-chemistry group, not at the university as a whole.",
      it: "Agganciate un claim UK/IT sul payload a un gruppo ETH di scienze farmaceutiche o chimica organica, non all’università intera.",
    },
  },
  {
    id: "scripps",
    name: "Scripps Research",
    place: "La Jolla, US",
    lane: "reference",
    href: "https://www.scripps.edu/",
    axes: [
      { id: "antibody", fit: "core" },
      { id: "payload", fit: "core" },
      { id: "small_mol", fit: "core" },
    ],
    why: {
      en: "Reference bar where antibody engineering and chemical biology share a campus. Useful when a payload or linker claim needs a chemistry comparator.",
      it: "Barra di riferimento dove ingegneria degli anticorpi e chemical biology stanno nello stesso campus. Utile quando un claim su payload o linker ha bisogno di un confronto chimico.",
    },
    next: {
      en: "Comparator only. Do not open this as a UK/IT scouting lead.",
      it: "Solo confronto. Non aprirlo come lead di scouting UK/IT.",
    },
  },
  {
    id: "vib",
    name: "VIB",
    place: "Gent / Leuven, BE",
    lane: "reference",
    href: "https://vib.be/",
    axes: [
      { id: "protein", fit: "core" },
      { id: "antibody", fit: "core" },
    ],
    why: {
      en: "Reference bar for a research institute that turns protein and antibody engineering into spin-outs. The pattern to copy is the platform group, not the disease centre.",
      it: "Barra di riferimento per un istituto che trasforma ingegneria di proteine e anticorpi in spin-out. Il modello da copiare è il gruppo piattaforma, non il centro di malattia.",
    },
    next: {
      en: "When a UK/IT institute has a TTO but no engineering group, it does not pass this screen.",
      it: "Se un istituto UK/IT ha un TTO ma non un gruppo di ingegneria, non passa questo screening.",
    },
  },
  {
    id: "dkfz",
    name: "German Cancer Research Center (DKFZ)",
    place: "Heidelberg, DE",
    lane: "reference",
    href: "https://www.dkfz.de/",
    axes: [
      { id: "antibody", fit: "core" },
      { id: "payload", fit: "core" },
      { id: "bispecific", fit: "adjacent" },
    ],
    why: {
      en: "Reference bar for antibody engineering and conjugates inside a cancer institute. Same test as ICR: chemistry unit versus clinic.",
      it: "Barra di riferimento per ingegneria di anticorpi e coniugati dentro un istituto oncologico. Stesso test dell’ICR: unità di chimica contro clinica.",
    },
    next: {
      en: "Comparator for ADC and bispecific claims. Not the first outreach list.",
      it: "Confronto per claim ADC e bispecifici. Non è la prima lista di contatti.",
    },
  },
  {
    id: "ku-pharmacy",
    name: "Department of Pharmacy, University of Copenhagen",
    place: "Copenaghen, DK",
    lane: "reference",
    href: "https://pharmacy.ku.dk/",
    axes: [
      { id: "brain_shuttle", fit: "core" },
      { id: "antibody", fit: "adjacent" },
      { id: "small_mol", fit: "adjacent" },
      { id: "protein", fit: "adjacent" },
    ],
    why: {
      en: "Reference bar for receptor-mediated transport across the blood-brain barrier. The shuttle is the platform: the cargo can be an antibody, a protein, or a small molecule.",
      it: "Barra di riferimento per il trasporto mediato da recettori attraverso la barriera emato-encefalica. Lo shuttle è la piattaforma: il cargo può essere un anticorpo, una proteina o una small molecule.",
    },
    next: {
      en: "Name the group that builds the carrier, separate from the group that only models the barrier.",
      it: "Nominare il gruppo che costruisce il vettore, distinto da quello che modella solo la barriera.",
    },
  },
  {
    id: "wisc-bbb",
    name: "University of Wisconsin–Madison, BBB transport",
    place: "Madison, US",
    lane: "reference",
    href: "https://www.wisc.edu/",
    axes: [
      { id: "brain_shuttle", fit: "core" },
      { id: "antibody", fit: "core" },
      { id: "protein", fit: "adjacent" },
    ],
    why: {
      en: "Reference bar for antibody carriers that cross the blood-brain barrier. The same carrier idea applies to other modalities: the shuttle is not itself the drug.",
      it: "Barra di riferimento per vettori anticorpali che attraversano la barriera emato-encefalica. La stessa idea vale per le altre modality: lo shuttle non è il farmaco.",
    },
    next: {
      en: "Use as a comparator when a UK/IT group claims a brain shuttle. Ask which receptor (transferrin, CD98, IGF1R) and which cargo.",
      it: "Usarlo come confronto quando un gruppo UK/IT dichiara un brain shuttle. Chiedere quale recettore (transferrina, CD98, IGF1R) e quale cargo.",
    },
  },
];
