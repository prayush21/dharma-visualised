/**
 * Draft moments and tellings for one character with Claude, from passages of
 * Ganguli's translation. Writes a review folder; never touches /data.
 *
 *   npm run pipeline:draft -- --character karna --moments 4 --tellings 2
 *   npm run pipeline:draft -- --character krishna --name Krishna --parvas Udyoga,Bhishma
 *   npm run pipeline:draft -- --character bhishma --moments 0 --tellings-for bhishma-vow --tellings 3
 *   npm run pipeline:draft -- --character karna --dry-run     (no API call; writes the prompt)
 *
 * Credentials: ANTHROPIC_API_KEY, or `ant auth login`. Model: claude-opus-5-5 unless --model.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Parva } from "../../src/lib/schema";
import { DataValidationError } from "../../src/lib/data/validate";
import { loadDataset } from "./dataset";
import { CorpusMissingError, loadCorpus } from "./ganguli/corpus";
import { REVIEW_INSTRUCTIONS, renderReviewMarkdown, type ReviewFile } from "./draft/review";
import { ClaudeDrafter, DEFAULT_MODEL, type Drafter, type DraftRequest, type DraftUsage } from "./draft/llm";
import { runDraft } from "./draft/run";

const { values } = parseArgs({
  options: {
    character: { type: "string" },
    name: { type: "string" },
    moments: { type: "string", default: "4" },
    tellings: { type: "string", default: "2" },
    "tellings-for": { type: "string" },
    parvas: { type: "string" },
    terms: { type: "string" },
    "max-sections": { type: "string", default: "30" },
    model: { type: "string", default: DEFAULT_MODEL },
    effort: { type: "string", default: "high" },
    "no-critique": { type: "boolean", default: false },
    "dry-run": { type: "boolean", default: false },
    "no-scout": { type: "boolean", default: false },
    out: { type: "string" },
  },
});

const list = (s?: string) => (s ? s.split(",").map((x) => x.trim()).filter(Boolean) : undefined);

/** Records the first prompt and stops, so a dry run shows exactly what would be sent. */
class DryRunDrafter implements Drafter {
  usage: DraftUsage[] = [];
  prompt?: { system: string; user: string };
  async complete<T>(req: DraftRequest<T>): Promise<T> {
    this.prompt = { system: req.system, user: req.user };
    throw new DryRunStop();
  }
}
class DryRunStop extends Error {}

async function main() {
  if (!values.character) throw new Error("--character <id> is required");
  const parvas = list(values.parvas)?.map((p) => Parva.parse(p.charAt(0).toUpperCase() + p.slice(1).toLowerCase()));
  const dataset = loadDataset();
  const corpus = loadCorpus();
  const runId = `${values.character}-${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}`;
  const outDir = values.out ?? join(process.cwd(), "drafts", runId);
  const opts = {
    characterId: values.character,
    characterName: values.name,
    moments: Number(values.moments),
    tellingsPerMoment: Number(values.tellings),
    tellingsFor: list(values["tellings-for"]),
    parvas,
    terms: list(values.terms),
    maxSections: Number(values["max-sections"]),
    critique: !values["no-critique"],
    // A dry run makes no API calls, so it cannot scout; it shows the broad retrieval.
    scout: !values["no-scout"] && !values["dry-run"],
  };

  if (values["dry-run"]) {
    const dry = new DryRunDrafter();
    await runDraft(dataset, corpus, dry, opts).catch((e) => {
      if (!(e instanceof DryRunStop)) throw e;
    });
    mkdirSync(outDir, { recursive: true });
    if (dry.prompt) {
      writeFileSync(join(outDir, "prompt.md"), `# System\n\n${dry.prompt.system}\n\n# User\n\n${dry.prompt.user}\n`);
      console.log(`dry run: first prompt (${dry.prompt.user.length} characters) written to ${join(outDir, "prompt.md")}`);
    } else console.log("dry run: nothing to draft with these options");
    return;
  }

  const drafter = new ClaudeDrafter({ model: values.model, effort: values.effort as "high" });
  const result = await runDraft(dataset, corpus, drafter, opts);

  mkdirSync(outDir, { recursive: true });
  const review: ReviewFile = {
    run: {
      id: runId,
      createdAt: new Date().toISOString(),
      model: values.model!,
      character: result.character.id,
      passages: result.passages.map((p) => ({
        ref: p.ref,
        sectionKey: p.section.key,
        parva: p.section.parva,
        ...(p.section.subParva ? { subParva: p.section.subParva } : {}),
        section: p.section.section,
      })),
      usage: drafter.usage,
      newCharacter: result.newCharacter,
    },
    instructions: REVIEW_INSTRUCTIONS,
    items: result.review,
    rejected: result.rejected,
  };
  const json = (x: unknown) => JSON.stringify(x, null, 2) + "\n";
  writeFileSync(join(outDir, "moments.json"), json(result.moments));
  writeFileSync(join(outDir, "tellings.json"), json(result.tellings));
  if (result.newCharacter) writeFileSync(join(outDir, "characters.json"), json([result.character]));
  writeFileSync(join(outDir, "review.json"), json(review));
  if (result.plan) writeFileSync(join(outDir, "plan.json"), json(result.plan));
  writeFileSync(join(outDir, "review.md"), renderReviewMarkdown(review, result.moments, result.tellings));

  const held = result.review.filter((r) => r.critique.some((c) => c.severity === "block")).length;
  console.log(`drafted ${result.moments.length} moment(s), ${result.tellings.length} telling(s); ${result.rejected.length} rejected; ${held} held by the critic`);
  console.log(`review: ${join(outDir, "review.md")}`);
  if (result.problems.length) {
    console.error(`drafts do not validate against /data:\n  - ${result.problems.join("\n  - ")}`);
    process.exit(1);
  }
}

main().catch((e) => {
  if (e instanceof CorpusMissingError || e instanceof DataValidationError) console.error(e.message);
  else console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
