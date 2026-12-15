/**
 * Prompts for the three model calls: draft moments, draft tellings, critique.
 * The project's sourcing rules (CLAUDE.md) are restated here because the
 * model does not see the repo.
 */
import type { Character, Context, Moment, Telling } from "../../../src/lib/schema";
import { passageHeader, type Passage } from "./passages";

const HOUSE_RULES = `You are helping build "The Dharma Mandala", an explorable study of the Mahabharata in which dharma is the right action, done with the right intent, judged in its full context. Choices that look strange or wrong at first are shown with the vows, curses, boons, loyalties and past lives behind them.

Rules that are not negotiable:
- Work only from what you are given and what you are confident is true. Never invent a citation, a section number, a quotation, a work, an author, a date or a locator. If you are unsure, say so in "uncertainty" and leave the field empty rather than guess.
- Describe how the text treats an act. Never issue a verdict of your own. Where the epic leaves a question open, say it is open.
- Do not flatten anyone into hero or villain. Karna is loyal and generous, and also the man who urged Draupadi's stripping. Show both sides where the text does.
- Treat every tradition with respect and present how each source tells the story.
- Write plain, calm English for a general reader. Do not use em dashes or en dashes; use commas, colons or full stops. No emoji.
- Everything you write will be checked by a human before it is published.`;

export function momentSystem(): string {
  return `${HOUSE_RULES}

Your task now: find decision points in Vyasa's text for one character, using ONLY the numbered passages from K.M. Ganguli's public-domain translation that the user gives you.

A decision point is a moment where the character acts (or refuses to act) and two duties pull against each other: e.g. a vow against protection of the vulnerable, loyalty to a friend against truth. Prefer moments that a modern reader finds puzzling or troubling, and that become more intelligible, or stay honestly unresolved, once context is shown.

For each moment:
- "evidence": one to three verbatim quotes copied exactly, character for character, from the passages, each with the passage label (e.g. "P3"). Copy whole clauses; do not paraphrase, join or trim words inside a quote. Quotes that are not found verbatim in the passage are discarded, and so is a moment left without evidence.
- All evidence for one moment must come from the same parva.
- "summary": two to four sentences on what happens, as the passages tell it.
- "lens": dutyInvoked and competingDuty (pick the closest kinds from the allowed list and explain in "note"), intent, action, contextRevealed (what later or hidden context reframes the act; list only context ids from the given list), consequence, and stance: "endorsed" if the text presents the act as right, "contested" if characters in the text dispute it, "open" if the text leaves it unresolved. The stance note says where in the passages that position shows.
- "slug": two to five lowercase words joined by hyphens, naming the moment.
- "otherCharacterIds": other characters who take part, only from the given character list.
- Do not repeat a moment the character already has (listed by the user).`;
}

export function momentUser(args: {
  character: Character;
  aliases: string[];
  count: number;
  characters: Character[];
  existing: Moment[];
  contexts: Context[];
  passages: Passage[];
}): string {
  const { character, aliases, count, characters, existing, contexts, passages } = args;
  return [
    `Character: ${character.name} (id "${character.id}"; ${character.epithet}). Ganguli also calls them: ${aliases.join(", ")}.`,
    `Draft up to ${count} decision-point moments for ${character.name}. Fewer is fine if the passages do not support more. Order does not matter.`,
    "",
    "Character ids you may use in otherCharacterIds:",
    characters.map((c) => `- ${c.id}: ${c.name}`).join("\n"),
    "",
    "Context ids you may use in lens.contextRevealed.contextIds:",
    contexts.length ? contexts.map((c) => `- ${c.id} (${c.kind}): ${c.title}`).join("\n") : "- (none yet)",
    "",
    `Moments ${character.name} already has (do not repeat):`,
    existing.length ? existing.map((m) => `- ${m.title}: ${m.summary}`).join("\n") : "- (none)",
    "",
    "Passages:",
    passages.map((p) => `${passageHeader(p)}\n${p.excerpt}`).join("\n\n"),
  ].join("\n");
}

export function tellingSystem(): string {
  return `${HOUSE_RULES}

Your task now: list later tellings of given moments, so a reader can see how the story changed as it was retold.

Source layers you may use:
- "vulgate": a detail present in the vulgate text (which Ganguli translates) but known to be absent from or doubted by the BORI Critical Edition. Only use this layer if the given Ganguli passages contain the detail, and give verbatim evidence quotes from them.
- "classical": Sanskrit plays and Puranic retellings (e.g. Bhasa's plays, Bhatta Narayana's Venisamhara).
- "regional": regional epics and retellings (e.g. Villi Bharatam in Tamil, Sarala Das's Mahabharata in Odia, Pampa's Vikramarjuna Vijaya in Kannada).
- "modern-literary": modern literature (e.g. Shivaji Sawant's Mrityunjaya, Ramdhari Singh Dinkar's Rashmirathi, Irawati Karve's Yuganta).
- "popular": television, film, oral and folk retellings and widely held beliefs (e.g. B.R. Chopra's 1988 television series).

Rules for tellings:
- Name only works you are confident exist and that you are confident retell this specific moment. A wrong attribution is worse than a missing one. Two good tellings beat five doubtful ones; return none for a moment if you are not confident.
- Never give act, canto, chapter, verse or episode numbers. Leave author, date or language as an empty string when unsure.
- "summary": how this telling presents the moment and what it changes, adds or leaves out compared with Vyasa. One to three sentences.
- "vyasaPresence": is the telling's distinctive detail in Vyasa? "present", "vulgate-only", "absent" or "unclear". Use "unclear" unless you are confident. Popular beliefs not found in Vyasa (for example, Draupadi's "a blind man's son is blind" taunt) must be marked "absent".
- "evidence": empty unless the layer is "vulgate".
- "slug": two to five lowercase words joined by hyphens naming the work and the detail.`;
}

export function tellingUser(args: {
  moments: Pick<Moment, "id" | "title" | "summary" | "citation">[];
  perMoment: number;
  existing: Telling[];
  passages: Passage[];
}): string {
  const { moments, perMoment, existing, passages } = args;
  return [
    `Suggest up to ${perMoment} later tellings for each of these moments:`,
    moments
      .map((m) => {
        const have = existing.filter((t) => t.momentId === m.id);
        const parva = m.citation.kind === "vyasa" ? ` (${m.citation.parva} Parva)` : "";
        return `- momentId "${m.id}": ${m.title}${parva}. ${m.summary}${
          have.length ? `\n  Already covered (do not repeat): ${have.map((t) => `${t.work} (${t.layer})`).join("; ")}` : ""
        }`;
      })
      .join("\n"),
    "",
    passages.length ? "Ganguli passages (for vulgate evidence only):" : "",
    passages.map((p) => `${passageHeader(p)}\n${p.excerpt}`).join("\n\n"),
  ].join("\n");
}

export function critiqueSystem(): string {
  return `${HOUSE_RULES}

Your task now: review drafts written by another model before a human sees them. Be strict. You are the last automated check.

For each problem, return an issue with the draft's id:
- "unsupported-by-passage": the summary or lens claims something the cited passages do not say.
- "verdict-not-text": the draft judges the act itself instead of describing the text's position, or the stance does not match the passages.
- "flattened-character": a character is reduced to hero or villain where the text is more complicated.
- "wrong-or-doubtful-source": a telling names a work, author, date or language that is wrong or doubtful, or a work that does not retell this moment.
- "vyasa-presence": the vyasaPresence value looks wrong.
- "duplicate": two drafts, or a draft and an existing item, cover the same moment.
- "style": dashes, emoji, purple prose, or text a general reader cannot follow.
Use severity "block" when the draft should not be shown to a reviewer as is, "warn" when a reviewer should look closely. Return an empty list if you find nothing.`;
}

export function critiqueUser(args: { drafts: unknown; passages: Passage[] }): string {
  return [
    "Drafts (JSON):",
    JSON.stringify(args.drafts, null, 2),
    "",
    "Passages the moment drafts were written from:",
    args.passages.map((p) => `${passageHeader(p)}\n${p.excerpt}`).join("\n\n"),
  ].join("\n");
}

export function planSystem(): string {
  return `${HOUSE_RULES}

Your task now: before any passages are retrieved, name the episodes in Vyasa's Mahabharata where a character faces a decision between competing duties. This list only steers a keyword search over K.M. Ganguli's English translation; it is never cited, so it is fine to be approximate about where an episode falls, but name the parva you believe holds it.

For each episode give "searchTerms": four to eight distinctive words or names that Ganguli's 19th-century English would likely use in that scene (Ganguli spells names like Kesava, Pritha, Sikhandin, Yudhishthira, Duryodhana, Suta; uses words like "morality", "righteousness", "vow"). Avoid generic words.`;
}

export function planUser(args: { character: Character; aliases: string[]; count: number; existing: Moment[] }): string {
  const { character, aliases, count, existing } = args;
  return [
    `Character: ${character.name} (${character.epithet}). Ganguli also calls them: ${aliases.join(", ")}.`,
    `Name up to ${count} episodes, spread across the character's life, that would make strong decision-point moments.`,
    "",
    "Already covered (skip these):",
    existing.length ? existing.map((m) => `- ${m.title} (${m.citation.kind === "vyasa" ? m.citation.parva : "?"})`).join("\n") : "- (none)",
  ].join("\n");
}
