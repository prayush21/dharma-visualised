import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { loadCorpus, SECTIONS_PATH } from "../scripts/pipeline/ganguli/corpus";
import { findQuote, searchSections, termRegex } from "../scripts/pipeline/ganguli/search";
import { cleanSubParva, numberingReport, romanToInt, segmentVolume } from "../scripts/pipeline/ganguli/segment";

const header = "\uFEFFThe Project Gutenberg EBook\r\n\r\n*** START OF THIS PROJECT GUTENBERG EBOOK THE MAHABHARATA ***\r\n\r\n";
const footer = "\r\n\r\n*** END OF THIS PROJECT GUTENBERG EBOOK THE MAHABHARATA ***\r\n\r\nLicence text SECTION IX\r\n";

const romanVolume = [
  header,
  "BOOK 2\r\n\r\nSABHA PARVA\r\n\r\nSECTION I\r\n\r\n(Sabhakriya Parva)\r\n\r\nOm! First section text.\r\n\r\n",
  "SECTION II\r\n\r\n(Sabhakriya Parva continued)\r\n\r\nSecond, with 12 numbers on a line\r\n\r\n12\r\n\r\nstill second.\r\n\r\n",
  "Thus endeth the second section of the Sabhakriya Parva.\r\n\r\n",
  "SECTION IV\r\n\r\n(Dyuta Parva)\r\n\r\nFourth; third heading is lost.\r\n\r\n",
  "SECTION V-VI\r\n [(An editor's note)]\r\n\r\nMerged five and six.\r\n\r\nFOOTNOTES\r\n\r\n1. A footnote.\r\n\r\nSECTION XL\r\n\r\nNot a section.",
  footer,
].join("");

const arabicVolume = [
  header,
  "BOOK 8\r\n\r\nKarna-parva\r\n\r\nFront matter.\r\n\r\n1\r\n\r\nOm! First.\r\n\r\n",
  "2\r\n\r\nSecond. A stray number follows.\r\n\r\n7\r\n\r\nStill second.\r\n\r\n3\r\n\r\nThird.\r\n\r\n",
  "BOOK 11\r\n\r\nStri-parva\r\n\r\n1\r\n\r\n(Jalapradanika-parva)\r\n\r\nStri one.",
  footer,
].join("");

test("roman numerals", () => {
  assert.equal(romanToInt("XLVII"), 47);
  assert.equal(romanToInt("CCCLXV"), 365);
  assert.equal(romanToInt("CXCIX"), 199);
});

test("sub-parva names are cleaned", () => {
  assert.equal(cleanSubParva("Stri-vilapa-parva"), "Stri-vilapa Parva");
  assert.equal(cleanSubParva("Pauloma Parva"), "Pauloma Parva");
});

test("roman headings, sub-parvas, colophons, merged headings, footnotes and gaps", () => {
  const s = segmentVolume(romanVolume, 15474);
  assert.deepEqual(s.map((x) => x.key), ["sabha-1", "sabha-2", "sabha-4", "sabha-5-6"]);
  assert.equal(s[0].subParva, "Sabhakriya Parva");
  assert.equal(s[1].subParva, "Sabhakriya Parva");
  assert.equal(s[2].subParva, "Dyuta Parva");
  assert.match(s[1].text, /still second/);
  assert.doesNotMatch(s[1].text, /Thus endeth/);
  assert.deepEqual(s[1].boundaryUncertain, { missingAfter: [3] });
  assert.equal(s[3].section, "5-6");
  assert.doesNotMatch(s[3].text, /footnote/i);
  assert.equal(s[0].source.ebook, 15474);
  const r = numberingReport(s)[0];
  assert.deepEqual(r.gaps, [3]);
  assert.equal(r.last, 6);
});

test("arabic headings only count when they continue the sequence", () => {
  const s = segmentVolume(arabicVolume, 15476);
  assert.deepEqual(s.map((x) => x.key), ["karna-1", "karna-2", "karna-3", "stri-1"]);
  assert.match(s[1].text, /Still second/);
  assert.equal(s[3].parva, "Stri");
  assert.equal(s[3].subParva, "Jalapradanika Parva");
});

const fixture = segmentVolume(romanVolume, 15474);

test("term matching is whole-word and tolerant of apostrophe style", () => {
  assert.ok(termRegex("Suta's son").test("the Suta\u2019s son spoke"));
  assert.ok(!termRegex("Kunti").test("Kuntibhoja"));
  assert.ok(termRegex("son of Radha").test("the son of\nRadha"));
});

test("search ranks by terms, requires groups and caps per parva", () => {
  const hits = searchSections(fixture, { any: ["merged"] }, { limit: 5 });
  assert.equal(hits[0].section.key, "sabha-5-6");
  assert.equal(searchSections(fixture, { all: [["nobody"]], any: ["merged"] }).length, 0);
  assert.equal(searchSections(fixture, { any: ["section", "second", "fourth", "merged"] }, { perParva: 2 }).length, 2);
  assert.equal(searchSections(fixture, { any: ["merged"], parvas: ["Karna"] }).length, 0);
});

test("findQuote matches verbatim text modulo whitespace, quote marks and dashes", () => {
  const text = "Bhishma answered, \u2018I have already said, O blessed one\nthat the course of morality is subtle.\u2019 Vaisampayana said,--\u201CThen\u201D";
  assert.ok(findQuote(text, "I have already said, O blessed one that the course of morality is subtle."));
  assert.ok(findQuote(text, "\u201Cthe course of morality is subtle\u201D"));
  assert.ok(findQuote(text, "Vaisampayana said, - \"Then\""));
  assert.ok(!findQuote(text, "the course of dharma is subtle"));
  assert.ok(!findQuote(text, "subtle"), "very short quotes prove nothing");
});

test("real corpus anchors (skipped until the corpus is built)", { skip: !existsSync(SECTIONS_PATH) }, () => {
  const corpus = loadCorpus();
  const counts = numberingReport(corpus);
  assert.equal(counts.length, 18);
  assert.equal(counts.find((c) => c.parva === "Karna")?.count, 96);
  const hits = searchSections(corpus, { all: [["Bhishma"]], any: ["course of morality is subtle"], parvas: ["Sabha"] }, { limit: 1 });
  assert.equal(hits[0]?.section.subParva, "Dyuta Parva");
});
