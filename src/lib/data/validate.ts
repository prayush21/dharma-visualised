import { z } from "zod";
import {
  CENTRE_ID,
  Centre,
  Characters,
  Contexts,
  Journey,
  Moments,
  Tellings,
  Threads,
} from "@/lib/schema";

/** Raw JSON, one entry per file in /data. */
export interface RawData {
  centre: unknown;
  characters: unknown;
  moments: unknown;
  tellings: unknown;
  contexts: unknown;
  threads: unknown;
  journey: unknown;
}

export const Dataset = z.strictObject({
  centre: Centre,
  characters: Characters,
  moments: Moments,
  tellings: Tellings,
  contexts: Contexts,
  threads: Threads,
  journey: Journey,
});
export type Dataset = z.infer<typeof Dataset>;

export class DataValidationError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Data validation failed with ${problems.length} problem(s):\n  - ${problems.join("\n  - ")}`);
    this.name = "DataValidationError";
  }
}

/** Every node id that a thread or journey stop may point at. */
export type NodeKind = "centre" | "character" | "moment" | "telling" | "context";

/**
 * Parse every collection with zod, then check the references between them.
 * Throws DataValidationError listing every problem found, so one run shows all of them.
 */
export function validateData(raw: RawData): Dataset {
  const parsed = Dataset.safeParse(raw);
  if (!parsed.success) {
    throw new DataValidationError(
      parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`),
    );
  }
  const data = parsed.data;
  const problems = crossCheck(data);
  if (problems.length) throw new DataValidationError(problems);
  return data;
}

function crossCheck(d: Dataset): string[] {
  const problems: string[] = [];
  const kinds = new Map<string, NodeKind>([[CENTRE_ID, "centre"]]);

  const register = (id: string, kind: NodeKind, where: string) => {
    const existing = kinds.get(id);
    if (existing) problems.push(`${where}: id "${id}" is already used by a ${existing}`);
    else kinds.set(id, kind);
  };
  d.characters.forEach((c, i) => register(c.id, "character", `characters[${i}]`));
  d.moments.forEach((m, i) => register(m.id, "moment", `moments[${i}]`));
  d.tellings.forEach((t, i) => register(t.id, "telling", `tellings[${i}]`));
  d.contexts.forEach((c, i) => register(c.id, "context", `contexts[${i}]`));

  const expect = (id: string, kind: NodeKind | NodeKind[], where: string) => {
    const allowed = Array.isArray(kind) ? kind : [kind];
    const actual = kinds.get(id);
    if (!actual) problems.push(`${where}: unknown id "${id}"`);
    else if (!allowed.includes(actual))
      problems.push(`${where}: "${id}" is a ${actual}, expected ${allowed.join(" or ")}`);
  };

  // Sector order must be unique so the wheel has one slot per character.
  const sectorOrders = new Map<number, string>();
  for (const c of d.characters) {
    const other = sectorOrders.get(c.sectorOrder);
    if (other) problems.push(`characters: "${c.id}" and "${other}" share sectorOrder ${c.sectorOrder}`);
    sectorOrders.set(c.sectorOrder, c.id);
  }

  // Moments: characters exist, lens contexts exist, story order unique per sector.
  const storyOrders = new Map<string, string>();
  d.moments.forEach((m, i) => {
    const at = `moments[${i}] (${m.id})`;
    m.characterIds.forEach((c) => expect(c, "character", `${at}.characterIds`));
    m.lens.contextRevealed.contextIds.forEach((c) => expect(c, "context", `${at}.lens.contextRevealed.contextIds`));
    const key = `${m.sector}:${m.storyOrder}`;
    const other = storyOrders.get(key);
    if (other) problems.push(`${at}: storyOrder ${m.storyOrder} already used by "${other}" in sector "${m.sector}"`);
    storyOrders.set(key, m.id);
  });

  d.tellings.forEach((t, i) => expect(t.momentId, "moment", `tellings[${i}] (${t.id}).momentId`));

  d.contexts.forEach((c, i) => {
    const at = `contexts[${i}] (${c.id})`;
    c.characterIds.forEach((id) => expect(id, "character", `${at}.characterIds`));
    c.causes.forEach((id) => expect(id, "moment", `${at}.causes`));
  });

  const all: NodeKind[] = ["centre", "character", "moment", "telling", "context"];
  d.threads.forEach((t, i) => {
    expect(t.from, all, `threads[${i}].from`);
    expect(t.to, all, `threads[${i}].to`);
  });

  const stopIds = new Set<string>();
  d.journey.stops.forEach((s, i) => {
    const at = `journey.stops[${i}] (${s.id})`;
    if (stopIds.has(s.id)) problems.push(`${at}: duplicate stop id`);
    stopIds.add(s.id);
    expect(s.nodeId, all, `${at}.nodeId`);
    // "Decide, then reveal" needs a dharma lens to decide on, which only moments have.
    if (s.decideFirst && kinds.get(s.nodeId) !== "moment") {
      problems.push(`${at}: decideFirst is only allowed on a moment stop`);
    }
  });

  return problems;
}
