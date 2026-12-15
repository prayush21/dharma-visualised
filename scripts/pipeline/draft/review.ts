/**
 * The review files a human works through before anything reaches /data.
 * review.json is the source of truth (promote.ts reads it); review.md is the
 * same content laid out for reading.
 */
import type { Moment, Telling } from "../../../src/lib/schema";
import type { Rejection, ReviewItem } from "./assemble";
import type { DraftUsage } from "./llm";

export interface RunInfo {
  id: string;
  createdAt: string;
  model: string;
  character: string;
  /** Passages given to the model, by label. */
  passages: { ref: string; sectionKey: string; parva: string; subParva?: string; section: string }[];
  usage: DraftUsage[];
  newCharacter: boolean;
}

export interface ReviewFile {
  run: RunInfo;
  instructions: string[];
  items: ReviewItem[];
  rejected: Rejection[];
}

export const REVIEW_INSTRUCTIONS = [
  "Every item here was drafted by a language model and has status \"verify\". Nothing is published until you act.",
  "For each item set \"decision\" to \"accept\" or \"reject\". Edit moments.json or tellings.json directly to fix wording.",
  "candidateLocator is where retrieval found the evidence. It is a lead, not a citation: open the printed Ganguli text (or sacred-texts / Gutenberg) and check it.",
  "Only after checking the printed text, fill \"verified\" with the section (Vyasa) or locator (later works) and your name in \"by\". Accepted items with \"verified\" are promoted as \"core\"; accepted items without it stay \"verify\" and cite the parva only.",
  "Where boundaryUncertain is set, the Gutenberg file is missing the next section heading, so the true section may be the next number. Check before citing.",
  "Then run: npm run pipeline:promote -- <this folder> (dry run), and add --write to apply.",
];

const esc = (s: string) => s.replace(/\|/g, "\\|");

export function renderReviewMarkdown(file: ReviewFile, moments: Moment[], tellings: Telling[]): string {
  const byId = new Map<string, Moment | Telling>([...moments, ...tellings].map((x) => [x.id, x]));
  const lines: string[] = [];
  lines.push(`# Draft review: ${file.run.character}`, "");
  lines.push(`Run \`${file.run.id}\`, ${file.run.createdAt}, model \`${file.run.model}\`.`, "");
  lines.push("## How to review", "", ...file.instructions.map((i) => `- ${i}`), "");
  if (file.run.newCharacter)
    lines.push("> This character is not in data/characters.json yet. A stub is in characters.json here: write a real epithet and pick a colour before promoting.", "");

  for (const kind of ["moment", "telling"] as const) {
    const items = file.items.filter((i) => i.kind === kind);
    if (!items.length) continue;
    lines.push(`## ${kind === "moment" ? "Moments" : "Tellings"} (${items.length})`, "");
    for (const item of items) {
      const x = byId.get(item.id);
      const blocks = item.critique.filter((c) => c.severity === "block").length;
      lines.push(`### ${item.title}${blocks ? " (held by critic)" : ""}`, "");
      lines.push(`- id: \`${item.id}\``);
      if (x && "momentId" in x) lines.push(`- retells: \`${x.momentId}\``);
      if (x && "lens" in x) lines.push(`- duties: ${x.lens.dutyInvoked.kind} against ${x.lens.competingDuty.kind}; text's stance: ${x.lens.stance.value}`);
      if (item.candidateLocator) {
        const c = item.candidateLocator;
        lines.push(
          `- look first at: ${c.parva} Parva${c.subParva ? `, ${c.subParva}` : ""}, Ganguli section ${c.section} (candidate, unverified)${
            c.boundaryUncertain ? ". The next heading is missing in the Gutenberg text, so it may be the following section." : ""
          }`,
        );
      }
      if (x) lines.push("", `> ${x.summary}`);
      if (item.evidence.length) {
        lines.push("", "| passage | where | found verbatim | quote |", "| --- | --- | --- | --- |");
        for (const e of item.evidence)
          lines.push(
            `| ${e.passage} | ${e.parva ? `${e.parva} ${e.section}${e.sourceLine ? `, ebook ${e.sourceLine.ebook} line ${e.sourceLine.line}` : ""}` : "?"} | ${e.found ? "yes" : "no, dropped"} | ${esc(e.quote)} |`,
          );
      }
      if (item.critique.length) {
        lines.push("", "Critic:");
        for (const c of item.critique) lines.push(`- **${c.severity}** (${c.category}): ${c.note}`);
      }
      if (item.notes.length) lines.push("", "Pipeline notes:", ...item.notes.map((n) => `- ${n}`));
      if (item.uncertainty) lines.push("", `Model's own doubts: ${item.uncertainty}`);
      lines.push("");
    }
  }
  if (file.rejected.length) {
    lines.push(`## Rejected by the pipeline (${file.rejected.length})`, "");
    for (const r of file.rejected) lines.push(`- ${r.kind} \`${r.slug}\`: ${r.reasons.join("; ")}`);
    lines.push("");
  }
  const tokens = file.run.usage.reduce((a, u) => [a[0] + u.inputTokens, a[1] + u.outputTokens], [0, 0]);
  lines.push("## Run details", "", `Passages: ${file.run.passages.map((p) => `${p.ref} = ${p.sectionKey}`).join(", ")}.`, "");
  lines.push(`Tokens: ${tokens[0]} in, ${tokens[1]} out, over ${file.run.usage.length} call(s).`, "");
  return lines.join("\n");
}
