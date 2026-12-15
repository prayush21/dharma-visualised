/**
 * Segment the downloaded volumes into sections and write
 * .cache/ganguli/sections.jsonl, then report the numbering per parva.
 * Gaps are listed, never hidden: a gap means the Gutenberg text lost a
 * heading, so the section before it probably holds the missing one too.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { RAW_DIR, SECTIONS_PATH } from "./corpus";
import { numberingReport, segmentVolume } from "./segment";
import { VOLUMES } from "./sources";

const sections = VOLUMES.flatMap((v) => {
  const path = join(RAW_DIR, `${v.ebook}.txt`);
  if (!existsSync(path)) {
    console.error(`missing ${path}; run \`npm run pipeline:fetch\` first`);
    process.exit(1);
  }
  return segmentVolume(readFileSync(path, "utf8"), v.ebook);
});

writeFileSync(SECTIONS_PATH, sections.map((s) => JSON.stringify(s)).join("\n") + "\n");
console.log(`wrote ${sections.length} sections to ${SECTIONS_PATH}\n`);

for (const r of numberingReport(sections)) {
  const notes = [
    r.gaps.length ? `heading missing for ${r.gaps.join(", ")}` : "",
    r.duplicates.length ? `duplicated ${r.duplicates.join(", ")}` : "",
  ].filter(Boolean);
  console.log(`${r.parva.padEnd(16)} ${String(r.count).padStart(4)} sections, 1 to ${r.last}${notes.length ? `  (${notes.join("; ")})` : ""}`);
}
const odd = sections.filter((s) => s.text.length < 400);
if (odd.length) console.log(`\nvery short sections (check segmentation): ${odd.map((s) => s.key).join(", ")}`);
const uncertain = sections.filter((s) => s.boundaryUncertain);
if (uncertain.length)
  console.log(
    `sections that probably run on into a missing one: ${uncertain
      .map((s) => `${s.key} (+${s.boundaryUncertain!.missingAfter.join(",")})`)
      .join(", ")}`,
  );
