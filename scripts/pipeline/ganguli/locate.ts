/**
 * Point a human verifier at candidate sections in Ganguli's text.
 *
 *   npm run pipeline:locate -- --query "Bhishma,morality,subtle" --parva Sabha
 *   npm run pipeline:locate -- --moments      report for every "verify" item in /data
 *
 * Output is a list of candidates to check against the printed text. It never
 * edits /data and its section numbers are leads, not citations.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { Parva } from "../../../src/lib/schema";
import { loadDataset } from "../dataset";
import { CACHE_DIR, loadCorpus } from "./corpus";
import { aliasesFor, searchSections } from "./search";
import type { GanguliSection, PassageHit } from "./types";

const STOP = new Set(
  "a an and are as at be but by for from has have he her his in into is it its of on or she that the their them they this to was were which who with not no so than then there these those after before when while where what whom whose upon own one two five".split(
    " ",
  ),
);

/** Salient words of a title and summary: long-ish, not stop words, capitalised names kept. */
export function salientTerms(text: string, max = 10): string[] {
  const words = text.match(/[A-Za-z][A-Za-z'-]{3,}/g) ?? [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const w of words) {
    const k = w.toLowerCase().replace(/'s$/, "");
    if (STOP.has(k) || seen.has(k)) continue;
    seen.add(k);
    out.push(w.replace(/'s$/, ""));
    if (out.length >= max) break;
  }
  return out;
}

export function describe(s: GanguliSection): string {
  return `${s.parva} Parva${s.subParva ? `, ${s.subParva}` : ""}, section ${s.section} (Gutenberg ebook ${s.source.ebook}, line ${s.source.line})${
    s.boundaryUncertain ? `; heading for ${s.boundaryUncertain.missingAfter.join(", ")} is missing after it, so check the next number too` : ""
  }`;
}

function printHits(hits: PassageHit[]): string {
  return hits
    .map((h, i) => `${i + 1}. ${describe(h.section)}  [score ${h.score.toFixed(2)}]\n${h.snippets.map((s) => `   > ${s}`).join("\n")}`)
    .join("\n\n");
}

function main() {
  const { values } = parseArgs({
    options: {
      query: { type: "string" },
      all: { type: "string" },
      parva: { type: "string" },
      limit: { type: "string", default: "5" },
      moments: { type: "boolean", default: false },
      out: { type: "string", default: join(CACHE_DIR, "locate-report.md") },
    },
  });
  const corpus = loadCorpus();
  const limit = Number(values.limit);
  const parvas = values.parva ? [Parva.parse(values.parva)] : undefined;

  if (!values.moments) {
    if (!values.query && !values.all) throw new Error('give --query "term,term" (and optionally --all "name,name" and --parva Sabha), or --moments');
    const split = (s?: string) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : []);
    const hits = searchSections(corpus, { all: values.all ? [split(values.all)] : [], any: split(values.query), parvas }, { limit });
    console.log(hits.length ? printHits(hits) : "no matching sections");
    return;
  }

  const d = loadDataset();
  const lines = [
    "# Candidate Ganguli sections for items awaiting verification",
    "",
    "These are search results to check against the printed text, not verified citations.",
    "Once a section is confirmed, a human may add it to the item and set status \"core\".",
    "",
  ];
  const items = [
    ...d.moments.filter((m) => m.status === "verify" && m.citation.kind === "vyasa").map((m) => ({ kind: "moment", id: m.id, title: m.title, text: `${m.title} ${m.summary}`, chars: m.characterIds, citation: m.citation })),
    ...d.contexts.filter((c) => c.status === "verify" && c.citation.kind === "vyasa").map((c) => ({ kind: "context", id: c.id, title: c.title, text: `${c.title} ${c.summary}`, chars: c.characterIds, citation: c.citation })),
  ];
  for (const it of items) {
    const parva = it.citation.kind === "vyasa" ? it.citation.parva : undefined;
    const names = it.chars.flatMap(aliasesFor);
    const hits = searchSections(corpus, { all: [names], any: salientTerms(it.text), parvas: parva ? [parva] : undefined }, { limit: 3, requiredWeight: 0.35 });
    lines.push(`## ${it.title} (${it.kind} \`${it.id}\`, ${parva} Parva)`, "", hits.length ? printHits(hits) : "No candidates found.", "");
  }
  mkdirSync(dirname(values.out!), { recursive: true });
  writeFileSync(values.out!, lines.join("\n"));
  console.log(`wrote candidates for ${items.length} item(s) to ${values.out}`);
}

if (process.argv[1]?.endsWith("locate.ts")) {
  try {
    main();
  } catch (e) {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  }
}
