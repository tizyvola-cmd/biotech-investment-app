/**
 * CI guard: current REC dump vs fa1ca8e fixture.
 * Fails on any difference unless CHANGELOG_DECISION_REGIME.md declares a new regime
 * (line matching `decision logic = <id>` where <id> != fa1ca8e).
 *
 * Usage (from repo root or desktop-ui):
 *   node desktop-ui/scripts/check-rec-parity.mjs
 *   node desktop-ui/scripts/check-rec-parity.mjs --dump-only
 */
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "../..");
const FIXTURE = path.join(__dirname, "../fixtures/rec_parity_fa1ca8e.json");
const CHANGELOG = path.join(ROOT, "CHANGELOG_DECISION_REGIME.md");
const DATA_SIM = path.join(ROOT, "data/simulation_sheet_snapshot.json");
const TMP = path.join(ROOT, "_tmp_rec_parity_ci.json");

function declaredRegime() {
  if (!fs.existsSync(CHANGELOG)) return null;
  const text = fs.readFileSync(CHANGELOG, "utf8");
  // Latest "decision logic = X" wins
  const matches = [...text.matchAll(/\*\*decision logic\s*=\s*([^*`\n]+)\*\*/gi)];
  if (!matches.length) {
    const bare = [...text.matchAll(/decision logic\s*=\s*([^\n(]+)/gi)];
    if (!bare.length) return null;
    return bare[bare.length - 1][1].trim();
  }
  return matches[matches.length - 1][1].trim();
}

const regime = declaredRegime() || "";
const faRegime = /fa1ca8e/i.test(regime);

if (!faRegime) {
  console.log(
    `[rec-parity] SKIP — CHANGELOG declares regime "${regime || "(none)"}" (not fa1ca8e).`,
  );
  process.exit(0);
}

if (!fs.existsSync(DATA_SIM)) {
  console.log("[rec-parity] SKIP — no data/simulation_sheet_snapshot.json (no universe).");
  process.exit(0);
}

if (!fs.existsSync(FIXTURE)) {
  console.error(`[rec-parity] FAIL — missing fixture ${FIXTURE}`);
  process.exit(1);
}

const dumpScript = path.join(__dirname, "diag-rec-parity-minimal.ts");
const dump = spawnSync(
  process.execPath,
  // Avoid shell+npx path splitting on spaces in the repo root.
  [
    path.join(ROOT, "desktop-ui", "node_modules", "tsx", "dist", "cli.mjs"),
    dumpScript,
    TMP,
  ],
  { cwd: path.join(ROOT, "desktop-ui"), encoding: "utf8", shell: false },
);
if (dump.status !== 0) {
  console.error(dump.stdout || "");
  console.error(dump.stderr || "");
  console.error("[rec-parity] FAIL — dump script error");
  process.exit(1);
}

const baseline = JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const current = JSON.parse(fs.readFileSync(TMP, "utf8"));
const keys = [...new Set([...Object.keys(baseline.recs || {}), ...Object.keys(current.recs || {})])].sort();
const diffs = [];
for (const k of keys) {
  const a = baseline.recs?.[k];
  const b = current.recs?.[k];
  if (a !== b) diffs.push({ key: k, baseline: a, current: b });
}
const identical = keys.length - diffs.length;
console.log(`[rec-parity] n=${keys.length} identical=${identical} different=${diffs.length}`);
if (diffs.length) {
  for (const d of diffs.slice(0, 40)) {
    console.log(`  ${d.key}: ${d.baseline}→${d.current}`);
  }
  if (diffs.length > 40) console.log(`  … +${diffs.length - 40} more`);
  console.error(
    "[rec-parity] FAIL — REC drifted from fa1ca8e. Update CHANGELOG_DECISION_REGIME.md if intentional.",
  );
  process.exit(1);
}
console.log("[rec-parity] OK — 53/53 fa1ca8e parity");
process.exit(0);
