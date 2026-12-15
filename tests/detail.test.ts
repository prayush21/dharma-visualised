import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { validateData } from "../src/lib/data/validate";
import { buildDetails } from "../src/lib/detail";

const read = (name: string) => JSON.parse(readFileSync(join(process.cwd(), "data", `${name}.json`), "utf8"));
const data = validateData({
  centre: read("centre"),
  characters: read("characters"),
  moments: read("moments"),
  tellings: read("tellings"),
  contexts: read("contexts"),
  threads: read("threads"),
  journey: read("journey"),
});
const details = buildDetails(data);

test("every node id gets a detail of the right kind", () => {
  const expected: [string, string][] = [
    ["centre", "centre"],
    ...data.characters.map((c): [string, string] => [c.id, "character"]),
    ...data.moments.map((m): [string, string] => [m.id, "moment"]),
    ...data.tellings.map((t): [string, string] => [t.id, "telling"]),
    ...data.contexts.map((c): [string, string] => [c.id, "context"]),
  ];
  assert.equal(Object.keys(details).length, expected.length);
  for (const [id, kind] of expected) {
    assert.ok(details[id], `missing detail for ${id}`);
    assert.equal(details[id].kind, kind, id);
    assert.equal(details[id].id, id);
  }
});

test("moment details carry the lens, resolved contexts and tellings", () => {
  for (const m of data.moments) {
    const d = details[m.id];
    assert.equal(d.kind, "moment");
    if (d.kind !== "moment") continue;
    assert.equal(d.lens.dutyInvoked.kind, m.lens.dutyInvoked.kind);
    assert.equal(d.lens.competingDuty.note, m.lens.competingDuty.note);
    assert.equal(d.lens.stance.value, m.lens.stance.value);
    assert.ok(!d.lens.dutyInvoked.kindLabel.includes("-"));
    assert.deepEqual(d.lens.contextRevealed.contexts.map((c) => c.id), m.lens.contextRevealed.contextIds);
    for (const c of d.lens.contextRevealed.contexts) assert.ok(c.title.length > 0);
    assert.deepEqual(
      d.tellings.map((t) => t.id),
      data.tellings.filter((t) => t.momentId === m.id).map((t) => t.id),
    );
    const causeIds = new Set([
      ...data.contexts.filter((c) => c.causes.includes(m.id)).map((c) => c.id),
      ...m.lens.contextRevealed.contextIds,
    ]);
    assert.deepEqual(new Set(d.causes.map((c) => c.id)), causeIds);
    assert.equal(d.causes.length, causeIds.size, "causes are deduped");
    assert.ok(d.citation.length > 0 && d.statusLabel.length > 0);
  }
  const disrobing = details["draupadi-disrobing"];
  assert.ok(disrobing && disrobing.kind === "moment");
  assert.ok(disrobing.tellings.length > 0);
  assert.ok(disrobing.threads.some((t) => t.otherId === "karna-sabha-insult" && t.direction === "in"));
});

test("telling details carry layer info and vyasaPresence", () => {
  for (const t of data.tellings) {
    const d = details[t.id];
    assert.ok(d.kind === "telling");
    assert.equal(d.layer, t.layer);
    assert.match(d.layerColour, /^#[0-9A-Fa-f]{6}$/);
    assert.ok(d.layerLabel.length > 0);
    assert.equal(d.vyasaPresence, t.vyasaPresence ?? null);
    assert.equal(d.moment.id, t.momentId);
  }
});

test("character moments are in story order; context lists what it causes", () => {
  for (const c of data.characters) {
    const d = details[c.id];
    assert.ok(d.kind === "character");
    const orders = d.moments.map((m) => data.moments.find((x) => x.id === m.id)!.storyOrder);
    assert.deepEqual(orders, [...orders].sort((a, b) => a - b));
  }
  for (const c of data.contexts) {
    const d = details[c.id];
    assert.ok(d.kind === "context");
    assert.deepEqual(d.causes.map((m) => m.id), c.causes);
  }
});

test("details survive a JSON round-trip unchanged", () => {
  assert.deepEqual(JSON.parse(JSON.stringify(details)), details);
});
