import { writeFileSync } from "node:fs";
import {
  PLATFORM_PATENTS,
  PLATFORM_SCREEN_PAPERS,
  PLATFORM_UNIVERSITIES,
} from "../desktop-ui/src/sheet/modalityPlatformPatentScreen.ts";

/** Keep in sync with scripts/platform_universities.py OPS_ASSIGNEES. */
const OPS = [
  ["uk", "Cambridge", "University of Cambridge", "cambridge"],
  ["uk", "Oxford", "University of Oxford", "oxford"],
  ["uk", "London", "Imperial College London", "imperial"],
  ["uk", "London", "University College London", "ucl"],
  ["uk", "London", "King's College London", "kcl"],
  ["uk", "Manchester", "University of Manchester", "manchester"],
  ["uk", "Edinburgh", "University of Edinburgh", "edinburgh"],
  ["uk", "Glasgow", "University of Glasgow", "glasgow"],
  ["uk", "London", "Institute of Cancer Research", "icr"],
  ["uk", "London", "Queen Mary University of London", "qmul"],
  ["uk", "Dundee", "University of Dundee", "dundee"],
  ["uk", "Nottingham", "University of Nottingham", "nottingham"],
  ["uk", "Birmingham", "University of Birmingham", "birmingham"],
  ["uk", "Bristol", "University of Bristol", "bristol"],
  ["uk", "Newcastle", "Newcastle University", "newcastle"],
  ["uk", "Southampton", "University of Southampton", "southampton"],
  ["uk", "Cardiff", "Cardiff University", "cardiff"],
  ["uk", "London", "Francis Crick Institute", "crick"],
  ["uk", "Liverpool", "University of Liverpool", "liverpool"],
  ["it", "Padova", "Università degli Studi di Padova", "padova"],
  ["it", "Bologna", "Università di Bologna", "bologna"],
  ["it", "Milano", "Università degli Studi di Milano", "milano"],
  ["it", "Torino", "Università di Torino", "torino"],
  ["it", "Siena", "Università di Siena", "siena"],
  ["it", "Pisa", "Università di Pisa", "pisa"],
  ["it", "Roma", "Sapienza Università di Roma", "sapienza"],
  ["it", "Napoli", "Università Federico II", "federico2"],
  ["it", "Firenze", "Università di Firenze", "firenze"],
  ["it", "Genova", "Università di Genova", "genova"],
  ["it", "Genova", "Istituto Italiano di Tecnologia", "iit"],
  ["it", "Chieti", "Università G. d’Annunzio Chieti–Pescara", "chieti"],
  ["it", "Catanzaro", "Università Magna Graecia di Catanzaro", "catanzaro"],
  ["it", "L’Aquila", "Università degli Studi dell’Aquila", "laquila"],
  ["it", "Pavia", "Università di Pavia", "pavia"],
  ["it", "Parma", "Università di Parma", "parma"],
  ["it", "Verona", "Università di Verona", "verona"],
  ["it", "Milano", "Università Vita-Salute San Raffaele", "sanraffaele"],
];

const byId = new Map(
  PLATFORM_UNIVERSITIES.map((u) => [
    u.id,
    {
      id: u.id,
      name: u.name,
      country: u.country,
      place: u.place,
      inventors: u.inventors.map((i) => ({
        id: i.id,
        name: i.name,
        patentNumbers: i.patentNumbers,
      })),
    },
  ]),
);

for (const [country, place, name, id] of OPS) {
  const exists = [...byId.values()].some((u) => u.name === name || u.id === id);
  if (!exists) {
    byId.set(id, { id, name, country, place, inventors: [] });
  }
}

const payload = {
  patentNumbers: PLATFORM_PATENTS.map((p) => p.number),
  paperHrefs: PLATFORM_SCREEN_PAPERS.map((p) => p.href),
  unis: [...byId.values()].sort((a, b) => a.name.localeCompare(b.name)),
};

writeFileSync(
  new URL("./platforms_desk_baseline.json", import.meta.url),
  `${JSON.stringify(payload, null, 2)}\n`,
  "utf8",
);
console.log(`unis=${payload.unis.length} patents=${payload.patentNumbers.length}`);
