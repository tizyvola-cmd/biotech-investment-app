import foundersRaw from "./vi26FoundersDataset.json";
import scoutRaw from "./nextGenScoutDataset.json";
import {
  buildModalityResearchers,
  collectScoutPeople,
  type ModalityResearcher,
  type ModalitySourceInstitute,
} from "./modalityPlatformResearchers";

let cachedYear = -1;
let cached: ModalityResearcher[] | null = null;

/** Researchers with a numbered public filing ≤5 years on a UK/IT modality institute. */
export function listModalityPlatformResearchers(now = new Date()): ModalityResearcher[] {
  const year = now.getFullYear();
  if (cached && cachedYear === year) return cached;
  const founders = ((foundersRaw as { institutes?: ModalitySourceInstitute[] }).institutes ?? []);
  const named = buildModalityResearchers({ founders, scoutPeople: [], now });
  const names = new Set(named.map((row) => row.name));
  const scoutPeople = names.size ? collectScoutPeople(scoutRaw, names) : [];
  cached = buildModalityResearchers({ founders, scoutPeople, now });
  cachedYear = year;
  return cached;
}
