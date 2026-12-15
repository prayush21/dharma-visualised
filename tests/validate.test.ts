import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { DataValidationError, validateData, type RawData } from "../src/lib/data/validate";

const read = (name: string) => JSON.parse(readFileSync(join(process.cwd(), "data", `${name}.json`), "utf8"));
const seed = (): RawData => ({
  centre: read("centre"),
  characters: read("characters"),
  moments: read("moments"),
  tellings: read("tellings"),
  contexts: read("contexts"),
  threads: read("threads"),
  journey: read("journey"),
});

function expectProblem(raw: RawData, pattern: RegExp) {
  assert.throws(
    () => validateData(raw),
    (e: unknown) => e instanceof DataValidationError && e.problems.some((p) => pattern.test(p)),
  );
}

test("seed content validates", () => {
  const d = validateData(seed());
  assert.ok(d.moments.length > 0);
});

test("a section number on a 'verify' citation is rejected", () => {
  const raw = seed();
  (raw.moments as { citation: Record<string, unknown> }[])[0].citation.section = "999";
  expectProblem(raw, /must cite only the parva/);
});

test("'core' without a section is rejected", () => {
  const raw = seed();
  (raw.moments as { status: string }[])[0].status = "core";
  expectProblem(raw, /needs a verified section/);
});

test("popular tellings must flag presence in Vyasa", () => {
  const raw = seed();
  const t = (raw.tellings as Record<string, unknown>[]).find((x) => x.layer === "popular")!;
  delete t.vyasaPresence;
  expectProblem(raw, /vyasaPresence/);
});

test("dangling references are reported", () => {
  const raw = seed();
  (raw.tellings as { momentId: string }[])[0].momentId = "no-such-moment";
  (raw.threads as { to: string }[])[0].to = "nowhere";
  expectProblem(raw, /unknown id "no-such-moment"/);
  expectProblem(raw, /unknown id "nowhere"/);
});

test("duplicate ids across collections are rejected", () => {
  const raw = seed();
  (raw.contexts as { id: string }[])[0].id = "draupadi";
  expectProblem(raw, /already used by a character/);
});

test("a telling cannot point at a context", () => {
  const raw = seed();
  (raw.tellings as { momentId: string }[])[0].momentId = "context-shiva-boon";
  expectProblem(raw, /is a context, expected moment/);
});
