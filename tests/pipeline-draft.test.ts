import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { readRaw } from "../scripts/pipeline/dataset";
import { assembleMoments, fixDashes, slugify, takenIds, uniqueId, type ReviewItem } from "../scripts/pipeline/draft/assemble";
import { ScriptedDrafter } from "../scripts/pipeline/draft/llm";
import { buildPassages, excerptFor } from "../scripts/pipeline/draft/passages";
import { renderReviewMarkdown, REVIEW_INSTRUCTIONS, type ReviewFile } from "../scripts/pipeline/draft/review";
import { runDraft } from "../scripts/pipeline/draft/run";
import type { GanguliSection } from "../scripts/pipeline/ganguli/types";
import { applyVerification, promote, resequence } from "../scripts/pipeline/promote";
import { validateData } from "../src/lib/data/validate";

const dataset = validateData(readRaw());

const section = (key: string, parva: GanguliSection["parva"], n: number, text: string, subParva?: string): GanguliSection => ({
  key,
  parva,
  ...(subParva ? { subParva } : {}),
  section: String(n),
  ordinal: n,
  source: { ebook: 15475, line: n * 10 },
  text,
});

const corpus: GanguliSection[] = [
  section("udyoga-145", "Udyoga", 145, "Kunti said, 'Thou art my son, O Karna, and not the son of Radha.'\n\nKarna said, 'I believe not the words spoken by thee, O Kshatriya lady. It is not for my good that thou now urgest me. Duryodhana hath honoured me; I will not abandon him.'", "Bhagwat Yana Parva"),
  section("udyoga-146", "Udyoga", 146, "Karna said, 'I will not slay thy sons, save Arjuna alone. Thou shalt have five sons, O lady, either with Arjuna or with Karna.'", "Bhagwat Yana Parva"),
  section("vana-300", "Vana", 300, "Surya said unto Karna, 'Give not thy ear-rings unto Indra, who will come disguised as a Brahmana.' Karna said, 'If Indra cometh to beg, I will give, for I never refuse a Brahmana.'", "Kundala-harana Parva"),
];

const lens = {
  dutyInvoked: { kind: "loyalty-to-friend", note: "Duryodhana raised him up when others scorned him." },
  competingDuty: { kind: "duty-as-son", note: "Kunti is his mother and asks him to join his brothers." },
  intent: "To keep faith with the friend who honoured him.",
  action: "He refuses to change sides but promises to spare four of the brothers.",
  contextRevealed: { summary: "His friendship with Duryodhana and his vow of giving.", contextIds: ["context-duryodhana-friendship", "context-made-up"] },
  consequence: "Kunti leaves with a promise that she will still have five sons.",
  stance: { value: "open", note: "The text records both his loyalty and the cost." },
};

const plan = { episodes: [{ title: "Kunti's appeal", parva: "Udyoga", searchTerms: ["Kunti", "Radha", "five sons"], why: "Mother against friend." }] };

const momentReply = {
  moments: [
    {
      slug: "Kunti's Appeal by the River",
      title: "Kunti asks Karna to change sides",
      summary: "Kunti tells Karna he is her firstborn — and asks him to join the Pandavas. He refuses, but promises to spare four of them.",
      otherCharacterIds: ["shakuni", "ashvatthama", "draupadi"],
      evidence: [
        { passage: "P2", quote: "Duryodhana hath honoured me; I will not abandon him." },
        { passage: "P3", quote: "Thou shalt have five sons, O lady" },
        { passage: "P2", quote: "Karna said, 'I shall always love you, mother.'" },
      ],
      lens,
      uncertainty: "",
    },
    {
      slug: "invented-scene",
      title: "A scene that is not in the passages",
      summary: "Karna does something the text never says.",
      otherCharacterIds: [],
      evidence: [{ passage: "P1", quote: "Karna wept and gave away his kingdom to the poor." }],
      lens,
      uncertainty: "",
    },
    {
      slug: "split-evidence",
      title: "Evidence from two parvas",
      summary: "Mixes scenes.",
      otherCharacterIds: [],
      evidence: [
        { passage: "P1", quote: "I never refuse a Brahmana" },
        { passage: "P3", quote: "I will not slay thy sons, save Arjuna alone" },
      ],
      lens,
      uncertainty: "",
    },
  ],
};

const tellingReply = {
  tellings: [
    {
      momentId: "karna-kunti-appeal",
      slug: "rashmirathi-kunti",
      layer: "modern-literary",
      work: "Rashmirathi",
      author: "Ramdhari Singh Dinkar",
      date: "1952",
      language: "Hindi",
      summary: "Dinkar gives the meeting its emotional centre.",
      vyasaPresence: "present",
      evidence: [],
      uncertainty: "",
    },
    {
      momentId: "karna-kunti",
      slug: "folk-belief",
      layer: "popular",
      work: "Oral retellings",
      author: "",
      date: "",
      language: "",
      summary: "A folk detail.",
      vyasaPresence: "absent",
      evidence: [],
      uncertainty: "Not sure where this circulates.",
    },
    {
      momentId: "karna-kunti",
      slug: "vulgate-no-evidence",
      layer: "vulgate",
      work: "Vulgate Udyoga Parva",
      author: "",
      date: "",
      language: "",
      summary: "Claims a vulgate detail without evidence.",
      vyasaPresence: "vulgate-only",
      evidence: [],
      uncertainty: "",
    },
    {
      momentId: "no-such-moment",
      slug: "orphan",
      layer: "classical",
      work: "Some play",
      author: "",
      date: "",
      language: "",
      summary: "Attached to nothing.",
      vyasaPresence: "unclear",
      evidence: [],
      uncertainty: "",
    },
  ],
};

const critiqueReply = {
  issues: [
    { id: "telling-folk-belief", severity: "block", category: "wrong-or-doubtful-source", note: "No source given." },
    { id: "unknown-id", severity: "warn", category: "other", note: "Ignored." },
  ],
};

test("slugify, uniqueId and dash fixing", () => {
  assert.equal(slugify("Kunti's Appeal by the River"), "kunti-s-appeal-by-the-river");
  const taken = new Set(["a", "a-2"]);
  assert.equal(uniqueId("a", taken), "a-3");
  assert.equal(fixDashes("one — two").text, "one, two");
  assert.equal(fixDashes("sections 3–5").text, "sections 3 to 5");
  assert.equal(fixDashes("plain, text").changed, false);
});

test("excerpts keep paragraphs around names and stay verbatim", () => {
  const text = ["Alpha.", "Karna spoke.", "Gamma.", "Delta.", "Epsilon.", "Karna again."].join("\n\n");
  const ex = excerptFor(text, [/Karna/g], 40, 0);
  assert.equal(ex, "Karna spoke.\n\n[...]\n\nKarna again.");
});

test("a full scripted run enforces the sourcing rules", async () => {
  const drafter = new ScriptedDrafter([plan, momentReply, tellingReply, critiqueReply]);
  const result = await runDraft(dataset, corpus, drafter, {
    characterId: "karna",
    moments: 3,
    tellingsPerMoment: 2,
    tellingsFor: ["karna-kunti"],
  });
  assert.deepEqual(drafter.prompts.map((p) => p.label), ["plan:karna", "moments:karna", "tellings:karna", "critique:karna"]);
  assert.match(drafter.prompts[1].user, /\[P1\] Ganguli, Vana Parva, Kundala-harana Parva, section 300/);

  // One moment survives: the invented scene and the two-parva one are rejected.
  assert.equal(result.moments.length, 1);
  const m = result.moments[0];
  assert.equal(m.id, "karna-kunti-s-appeal-by-the-river");
  assert.equal(m.status, "verify");
  assert.deepEqual(m.citation, { kind: "vyasa", edition: "ganguli", parva: "Udyoga" });
  assert.deepEqual(m.characterIds, ["karna", "draupadi"], "unknown character ids are dropped");
  assert.deepEqual(m.lens.contextRevealed.contextIds, ["context-duryodhana-friendship"]);
  assert.doesNotMatch(m.summary, /—/);
  const maxExisting = Math.max(...dataset.moments.filter((x) => x.sector === "karna").map((x) => x.storyOrder));
  assert.equal(m.storyOrder, maxExisting + 1);

  const r = result.review.find((x) => x.id === m.id)!;
  assert.equal(r.evidence.filter((e) => e.found).length, 2);
  assert.equal(r.evidence.filter((e) => !e.found).length, 1);
  assert.deepEqual(r.candidateLocator, { parva: "Udyoga", subParva: "Bhagwat Yana Parva", section: "145" });
  assert.ok(r.notes.some((n) => /Dashes rewritten/.test(n)));
  assert.ok(r.notes.some((n) => /shakuni, ashvatthama/.test(n)));
  assert.deepEqual(result.rejected.map((x) => x.slug).sort(), ["invented-scene", "orphan", "rashmirathi-kunti", "split-evidence", "vulgate-no-evidence"]);

  // Tellings on moment ids that do not exist are rejected, as is a vulgate claim without evidence.
  assert.deepEqual(result.tellings.map((t) => t.id), ["telling-folk-belief"]);
  const folk = result.tellings.find((t) => t.id === "telling-folk-belief")!;
  assert.equal(folk.citation.kind, "popular");
  assert.equal(folk.status, "verify");
  assert.equal(result.review.find((x) => x.id === folk.id)!.critique[0].severity, "block");
  for (const t of result.tellings) assert.ok(t.citation.kind !== "work" || !t.citation.locator, "no invented locators");
  assert.deepEqual(result.problems, []);
});

test("drafts for a new character need a name and produce a stub", async () => {
  await assert.rejects(runDraft(dataset, corpus, new ScriptedDrafter([]), { characterId: "radha", moments: 1, tellingsPerMoment: 0 }), /--name/);
  const drafter = new ScriptedDrafter([{ episodes: [] }, { moments: [] }]);
  const r = await runDraft(dataset, corpus, drafter, { characterId: "radha", characterName: "Radha", moments: 1, tellingsPerMoment: 0 });
  assert.equal(r.newCharacter, true);
  assert.equal(r.character.sectorOrder, Math.max(...dataset.characters.map((c) => c.sectorOrder)) + 1);
});

test("assembleMoments rejects a moment with no verifiable evidence", () => {
  const passages = buildPassages(corpus.map((s) => ({ section: s, score: 1, snippets: [] })), ["Karna"]);
  const a = assembleMoments({
    drafts: [{ ...momentReply.moments[1], lens: lens as never }],
    passages,
    character: dataset.characters.find((c) => c.id === "karna")!,
    dataset,
    characterIds: new Set(dataset.characters.map((c) => c.id)),
    taken: takenIds(dataset),
  });
  assert.equal(a.items.length, 0);
  assert.match(a.rejected[0].reasons[0], /verbatim/);
});

test("promote: only accepted items, verified ones become core, the rest stay parva-only", async () => {
  const drafter = new ScriptedDrafter([plan, momentReply, tellingReply, { issues: [] }]);
  const result = await runDraft(dataset, corpus, drafter, { characterId: "karna", moments: 3, tellingsPerMoment: 2, tellingsFor: ["karna-kunti"] });
  const dir = mkdtempSync(join(tmpdir(), "promote-"));
  const items: ReviewItem[] = result.review.map((r) => ({ ...r }));
  const moment = items.find((i) => i.kind === "moment")!;
  moment.decision = "accept";
  moment.verified = { section: "146", subParva: "Bhagwat Yana Parva", by: "A. Reviewer" };
  const telling = items.find((i) => i.kind === "telling")!;
  telling.decision = "accept";
  const file: ReviewFile = {
    run: { id: "t", createdAt: "now", model: "scripted", character: "karna", passages: [], usage: [], newCharacter: false },
    instructions: REVIEW_INSTRUCTIONS,
    items,
    rejected: result.rejected,
  };
  writeFileSync(join(dir, "review.json"), JSON.stringify(file));
  writeFileSync(join(dir, "moments.json"), JSON.stringify(result.moments));
  writeFileSync(join(dir, "tellings.json"), JSON.stringify(result.tellings));
  assert.match(renderReviewMarkdown(file, result.moments, result.tellings), /candidate, unverified/);

  const out = promote(readRaw(), dir);
  const m = out.data.moments.find((x) => x.id === moment.id)!;
  assert.equal(m.status, "core");
  assert.deepEqual(
    { section: m.citation.kind === "vyasa" && m.citation.section, sub: m.citation.kind === "vyasa" && m.citation.subParva },
    { section: "146", sub: "Bhagwat Yana Parva" },
  );
  const t = out.data.tellings.find((x) => x.id === telling.id)!;
  assert.equal(t.status, "verify");
  assert.equal(out.promoted.length, 2);
  assert.equal(out.skipped.length, 0);
  // Karna's Udyoga moments now sort before Karna Parva's sunk wheel.
  const karna = out.data.moments.filter((x) => x.sector === "karna").sort((a, b) => a.storyOrder - b.storyOrder);
  assert.equal(karna.at(-1)!.id, "karna-sunk-wheel");
  assert.equal(readFileSync(join(dir, "review.json"), "utf8").includes("A. Reviewer"), true);
});

test("applyVerification refuses to make a popular citation core", () => {
  const item = { id: "x", momentId: "karna-kunti", layer: "popular" as const, work: "w", summary: "s", citation: { kind: "popular" as const, note: "n" }, status: "verify" as const, vyasaPresence: "absent" as const };
  const review = { verified: { by: "R" } } as ReviewItem;
  assert.throws(() => applyVerification(item, review), /popular/);
});

test("resequence orders a sector by parva", () => {
  const ms = dataset.moments.filter((m) => m.sector === "karna").map((m, i) => ({ ...m, storyOrder: 10 - i }));
  const { moments } = resequence(ms, new Set(["karna"]));
  const orders = moments.map((m) => m.storyOrder).sort((a, b) => a - b);
  assert.deepEqual(orders, ms.map((_, i) => i));
});
