import assert from "node:assert/strict";
import { test } from "node:test";
import { presenceLabel, stanceExplain, threadPhrase } from "../src/lib/detail";
import { layerColour, layerLabel, palette } from "../src/lib/theme";

/** WCAG 2.x relative luminance and contrast ratio. */
function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Layer colours are used as small text (chips, list view) on the cream ground and on
// the slightly lighter chip fill, so each must meet AA for normal text on both.
const grounds = { cream: palette.ground, chip: "#FFF9EE" };

test("every source layer colour meets WCAG AA (4.5:1) as text on cream", () => {
  for (const [layer, colour] of Object.entries(layerColour)) {
    for (const [name, ground] of Object.entries(grounds)) {
      const ratio = contrast(colour, ground);
      assert.ok(ratio >= 4.5, `${layer} ${colour} on ${name} is ${ratio.toFixed(2)}:1`);
    }
  }
});

test("palette text colours meet WCAG AA on cream", () => {
  for (const key of ["vyasa", "centre", "ink"] as const) {
    const ratio = contrast(palette[key], palette.ground);
    assert.ok(ratio >= 4.5, `${key} is ${ratio.toFixed(2)}:1`);
  }
});

test("every layer has a label, and shared panel copy covers every value", () => {
  assert.deepEqual(Object.keys(layerLabel).sort(), Object.keys(layerColour).sort());
  assert.deepEqual(Object.keys(stanceExplain).sort(), ["contested", "endorsed", "open"]);
  for (const kind of ["causes", "same-scene", "fork", "merge", "trimmed", "elaborated"] as const) {
    assert.ok(threadPhrase[kind].in && threadPhrase[kind].out, kind);
  }
  assert.equal(presenceLabel.present, undefined, "a telling present in Vyasa needs no flag");
  assert.ok(presenceLabel.absent && presenceLabel["vulgate-only"] && presenceLabel.unclear);
});
