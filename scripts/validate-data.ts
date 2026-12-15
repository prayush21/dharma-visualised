/**
 * Validate /data against the zod schemas and cross-references.
 * Runs before every build (npm "prebuild") and on its own with `npm run validate`.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { DataValidationError, validateData, type RawData } from "../src/lib/data/validate";

const dir = join(process.cwd(), "data");
const read = (name: string): unknown => JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));

const raw: RawData = {
  centre: read("centre"),
  characters: read("characters"),
  moments: read("moments"),
  tellings: read("tellings"),
  contexts: read("contexts"),
  threads: read("threads"),
  journey: read("journey"),
};

try {
  const d = validateData(raw);
  const byStatus = [...d.moments, ...d.tellings, ...d.contexts].reduce<Record<string, number>>((acc, x) => {
    acc[x.status] = (acc[x.status] ?? 0) + 1;
    return acc;
  }, {});
  console.log(
    `data ok: ${d.characters.length} characters, ${d.moments.length} moments, ${d.tellings.length} tellings, ` +
      `${d.contexts.length} contexts, ${d.threads.length} threads, ${d.journey.stops.length} journey stops`,
  );
  console.log(`status: ${Object.entries(byStatus).map(([k, v]) => `${k} ${v}`).join(", ")}`);
} catch (e) {
  if (e instanceof DataValidationError) {
    console.error(e.message);
    process.exit(1);
  }
  throw e;
}
