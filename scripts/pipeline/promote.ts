/**
 * Move reviewed drafts into /data.
 *
 *   npm run pipeline:promote -- drafts/<run>            dry run: show what would change
 *   npm run pipeline:promote -- drafts/<run> --write    apply
 *
 * Rules:
 * - only items whose review decision is "accept" are promoted;
 * - an item whose reviewer filled `verified` (after checking the printed
 *   text) becomes status "core", with the verified section and sub-parva
 *   (Vyasa) or locator (later works) written into its citation;
 * - every other accepted item stays "verify" and cites the parva only;
 * - accepted moments in a sector are re-sequenced into story order by parva,
 *   keeping existing relative order inside a parva;
 * - the merged dataset must pass the full validator, or nothing is written.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Character, Moment, Telling, type Parva } from "../../src/lib/schema";
import { DataValidationError, validateData, type Dataset, type RawData } from "../../src/lib/data/validate";
import type { ReviewItem } from "./draft/assemble";
import type { ReviewFile } from "./draft/review";
import { DATA_DIR, readRaw } from "./dataset";
import { PARVA_BOOK } from "./ganguli/sources";

export interface PromoteResult {
  data: Dataset;
  promoted: { id: string; status: string }[];
  skipped: { id: string; reason: string }[];
  resequenced: string[];
}

/** Apply a reviewer's verification to an item. Returns the promoted item. */
export function applyVerification<T extends Moment | Telling>(item: T, review: ReviewItem): T {
  const v = review.verified;
  if (!v) return { ...item, status: "verify" };
  if (!v.by?.trim()) throw new Error(`${item.id}: "verified" needs the reviewer's name in "by"`);
  const c = item.citation;
  if (c.kind === "vyasa") {
    if (!v.section) throw new Error(`${item.id}: a verified Vyasa citation needs "section"`);
    return {
      ...item,
      status: "core",
      citation: { ...c, section: v.section, ...(v.subParva ? { subParva: v.subParva } : {}), note: c.note ?? `Verified by ${v.by}.` },
    };
  }
  if (c.kind === "work") {
    if (!v.locator) throw new Error(`${item.id}: a verified work citation needs "locator"`);
    return { ...item, status: "core", citation: { ...c, locator: v.locator } };
  }
  throw new Error(`${item.id}: a popular citation cannot be verified to "core"; leave "verified" empty`);
}

/** Story order inside a sector: by parva, then the existing order. */
export function resequence(moments: Moment[], sectors: Set<string>): { moments: Moment[]; changed: string[] } {
  const changed: string[] = [];
  const bookOf = (m: Moment) => (m.citation.kind === "vyasa" ? PARVA_BOOK[m.citation.parva as Parva] : 99);
  const out = moments.map((m) => ({ ...m }));
  for (const sector of sectors) {
    const inSector = out.filter((m) => m.sector === sector);
    const sorted = [...inSector].sort((a, b) => bookOf(a) - bookOf(b) || a.storyOrder - b.storyOrder);
    sorted.forEach((m, i) => {
      if (m.storyOrder !== i) changed.push(m.id);
      m.storyOrder = i;
    });
  }
  return { moments: out, changed };
}

export function promote(raw: RawData, draftDir: string): PromoteResult {
  const review = JSON.parse(readFileSync(join(draftDir, "review.json"), "utf8")) as ReviewFile;
  const readArr = (name: string) => (existsSync(join(draftDir, name)) ? (JSON.parse(readFileSync(join(draftDir, name), "utf8")) as unknown[]) : []);
  const draftMoments = readArr("moments.json").map((m) => Moment.parse(m));
  const draftTellings = readArr("tellings.json").map((t) => Telling.parse(t));
  const draftChars = readArr("characters.json").map((c) => Character.parse(c));

  const base = validateData(raw);
  const decisions = new Map(review.items.map((i) => [i.id, i]));
  const promoted: PromoteResult["promoted"] = [];
  const skipped: PromoteResult["skipped"] = [];

  const take = <T extends Moment | Telling>(items: T[]): T[] =>
    items.flatMap((item) => {
      const r = decisions.get(item.id);
      if (!r) {
        skipped.push({ id: item.id, reason: "not in review.json" });
        return [];
      }
      if (r.decision !== "accept") {
        skipped.push({ id: item.id, reason: `decision is "${r.decision}"` });
        return [];
      }
      const p = applyVerification(item, r);
      promoted.push({ id: p.id, status: p.status });
      return [p];
    });

  const moments = take(draftMoments);
  const tellings = take(draftTellings);
  const newChars = draftChars.filter((c) => moments.some((m) => m.sector === c.id) && !base.characters.some((b) => b.id === c.id));
  for (const c of newChars) {
    if (/to be written/i.test(c.epithet)) throw new Error(`character "${c.id}" still has the placeholder epithet; edit characters.json in the draft folder`);
  }
  const sectors = new Set(moments.map((m) => m.sector));
  const seq = resequence([...base.moments, ...moments], sectors);
  const data = validateData({
    ...base,
    characters: [...base.characters, ...newChars],
    moments: seq.moments,
    tellings: [...base.tellings, ...tellings],
  });
  return { data, promoted, skipped, resequenced: seq.changed };
}

function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { write: { type: "boolean", default: false } } });
  const dir = positionals[0];
  if (!dir) throw new Error("usage: npm run pipeline:promote -- <draft folder> [--write]");
  const result = promote(readRaw(), dir);
  for (const p of result.promoted) console.log(`promote ${p.id} as ${p.status}`);
  for (const s of result.skipped) console.log(`skip    ${s.id}: ${s.reason}`);
  if (result.resequenced.length) console.log(`storyOrder renumbered: ${result.resequenced.join(", ")}`);
  if (!values.write) {
    console.log("\ndry run; nothing written. Add --write to apply.");
    return;
  }
  const json = (x: unknown) => JSON.stringify(x, null, 2) + "\n";
  writeFileSync(join(DATA_DIR, "characters.json"), json(result.data.characters));
  writeFileSync(join(DATA_DIR, "moments.json"), json(result.data.moments));
  writeFileSync(join(DATA_DIR, "tellings.json"), json(result.data.tellings));
  console.log("\nwritten to data/. Run `npm run validate` and review the diff before committing.");
}

if (process.argv[1]?.endsWith("promote.ts")) {
  try {
    main();
  } catch (e) {
    console.error(e instanceof DataValidationError || e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
