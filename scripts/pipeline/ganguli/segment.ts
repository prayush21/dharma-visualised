/**
 * Split the Gutenberg plain text of Ganguli's translation into sections.
 * Pure functions only, so they can be tested on small fixtures.
 *
 * What the four volumes look like:
 * - "BOOK n" on its own line opens each parva (the parva name follows in
 *   varying spellings, so the book number is what we trust).
 * - Most parvas head each section "SECTION XLVII"; a few print a merged
 *   heading such as "SECTION XXXIV-XXXV".
 * - Karna, Shalya, Sauptika, Stri, Mausala, Mahaprasthanika and
 *   Svargarohana mark sections with a bare arabic number on its own line.
 * - Books close with a FOOTNOTES block, which is skipped.
 * - The sub-parva appears as "(Pauloma Parva)" or "(Pauloma Parva continued)"
 *   just under a heading and holds until the next one.
 */
import type { GanguliSection } from "./types";
import { BOOK_PARVA } from "./sources";

const ROMAN: Record<string, number> = { I: 1, V: 5, X: 10, L: 50, C: 100, D: 500, M: 1000 };

export function romanToInt(s: string): number {
  let total = 0;
  for (let i = 0; i < s.length; i++) {
    const v = ROMAN[s[i]];
    const next = ROMAN[s[i + 1]];
    if (v === undefined) throw new Error(`not a roman numeral: ${s}`);
    total += next !== undefined && next > v ? -v : v;
  }
  return total;
}

/** Normalise a raw Gutenberg file: drop the BOM and carriage returns. */
export function normalise(text: string): string {
  return text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

const BOOK_RE = /^BOOK (\d{1,2})$/;
const SECTION_RE = /^SECTION ([IVXLCDM]+)(?:\s*-\s*([IVXLCDM]+))?\.?$/;
const ARABIC_RE = /^(\d{1,3})$/;
const SUBPARVA_RE = /^\((.+?[Pp]arva)(?:,?\s+continued)?\)$/;
const END_RE = /^\*\*\* ?END OF (THE|THIS) PROJECT GUTENBERG/;
const START_RE = /^\*\*\* ?START OF (THE|THIS) PROJECT GUTENBERG/;
const FOOTNOTES_RE = /^FOOTNOTES$/;
const COLOPHON_RE = /^Thus endeth\b/;

/** Title-case a sub-parva name as printed, keeping its hyphens: "Stri-vilapa-parva" to "Stri-vilapa Parva". */
export function cleanSubParva(raw: string): string {
  return raw
    .replace(/[-\s]+parva$/i, " Parva")
    .replace(/\s+/g, " ")
    .trim();
}

interface Open {
  book: number;
  first: number;
  last: number;
  subParva?: string;
  line: number;
  body: string[];
}

/**
 * Segment one volume. `ebook` is the Gutenberg number, recorded on each
 * section so a reviewer can find the heading in the source file.
 */
export function segmentVolume(raw: string, ebook: number): GanguliSection[] {
  const lines = normalise(raw).split("\n");
  const out: GanguliSection[] = [];

  let started = !lines.some((l) => START_RE.test(l));
  let book: number | null = null;
  let subParva: string | undefined;
  let lastNumber = 0;
  let open: Open | null = null;
  let inFootnotes = false;

  const close = () => {
    if (!open) return;
    const parva = BOOK_PARVA[open.book];
    if (!parva) throw new Error(`unknown book ${open.book} in ebook ${ebook}`);
    const label = open.first === open.last ? `${open.first}` : `${open.first}-${open.last}`;
    out.push({
      key: `${parva.toLowerCase()}-${label}`,
      parva,
      ...(open.subParva ? { subParva: open.subParva } : {}),
      section: label,
      ordinal: open.first,
      source: { ebook, line: open.line },
      text: tidyBody(open.body),
    });
    open = null;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const t = line.trim();
    if (!started) {
      if (START_RE.test(t)) started = true;
      continue;
    }
    if (END_RE.test(t)) break;

    const bookMatch = BOOK_RE.exec(t);
    if (bookMatch) {
      close();
      book = Number(bookMatch[1]);
      inFootnotes = false;
      subParva = undefined;
      lastNumber = 0;
      continue;
    }
    if (book === null || inFootnotes) continue;

    // Each book ends with its footnotes, which run until the next BOOK.
    if (FOOTNOTES_RE.test(t)) {
      close();
      inFootnotes = true;
      continue;
    }

    const blankAround = (lines[i - 1] ?? "").trim() === "" && (lines[i + 1] ?? "").trim() === "";

    // SECTION headings are distinctive enough to need only a blank line
    // before: in the Bhagavad Gita sections an editor's note follows at once.
    const sec = SECTION_RE.exec(t);
    if (sec && (lines[i - 1] ?? "").trim() === "") {
      close();
      const first = romanToInt(sec[1]);
      const last = sec[2] ? romanToInt(sec[2]) : first;
      open = { book, first, last, subParva, line: i + 1, body: [] };
      lastNumber = last;
      continue;
    }

    // Bare numbers are headings only in the parvas that use them, and only
    // when they continue the count. This keeps stray numbers in prose or
    // footnotes from opening a section.
    const arabic = ARABIC_RE.exec(t);
    if (arabic && blankAround) {
      const n = Number(arabic[1]);
      if (n === lastNumber + 1 && line === t) {
        close();
        open = { book, first: n, last: n, subParva, line: i + 1, body: [] };
        lastNumber = n;
        continue;
      }
    }

    const sub = SUBPARVA_RE.exec(t);
    if (sub && blankAround) {
      subParva = cleanSubParva(sub[1]);
      if (open && open.body.join("").trim() === "") open.subParva = subParva;
      continue;
    }

    if (open) open.body.push(line);
  }
  close();
  markGaps(out);
  return out;
}

/**
 * Where the printed text skips a number (the Gutenberg file lost a heading),
 * the section before the gap most likely runs on into the missing one. Say so
 * on that section, so nobody cites its number without checking.
 */
function markGaps(sections: GanguliSection[]) {
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    const next = sections[i + 1];
    const last = Number(s.section.split("-").pop());
    if (next && next.parva === s.parva && next.ordinal > last + 1) {
      const missing: number[] = [];
      for (let n = last + 1; n < next.ordinal; n++) missing.push(n);
      s.boundaryUncertain = { missingAfter: missing };
    }
  }
}

/** Join body lines, drop "Thus endeth" colophons, and trim blank runs. */
function tidyBody(body: string[]): string {
  const paras: string[] = [];
  let current: string[] = [];
  const flush = () => {
    if (current.length) paras.push(current.join("\n"));
    current = [];
  };
  for (const l of body) {
    if (l.trim() === "") flush();
    else current.push(l.trimEnd());
  }
  flush();
  return paras
    .filter((p) => !COLOPHON_RE.test(p.trim()))
    .join("\n\n")
    .trim();
}

export interface NumberingReport {
  parva: string;
  count: number;
  first: number;
  last: number;
  gaps: number[];
  duplicates: number[];
}

/** Check that section numbers run 1..N within each parva, listing every gap and duplicate. */
export function numberingReport(sections: GanguliSection[]): NumberingReport[] {
  const byParva = new Map<string, GanguliSection[]>();
  for (const s of sections) byParva.set(s.parva, [...(byParva.get(s.parva) ?? []), s]);
  return [...byParva.entries()].map(([parva, list]) => {
    const seen = new Map<number, number>();
    let max = 0;
    for (const s of list) {
      const [a, b] = s.section.split("-").map(Number);
      for (let n = a; n <= (b ?? a); n++) {
        seen.set(n, (seen.get(n) ?? 0) + 1);
        max = Math.max(max, n);
      }
    }
    const gaps: number[] = [];
    for (let n = 1; n <= max; n++) if (!seen.has(n)) gaps.push(n);
    const duplicates = [...seen.entries()].filter(([, c]) => c > 1).map(([n]) => n);
    return { parva, count: list.length, first: list[0]?.ordinal ?? 0, last: max, gaps, duplicates };
  });
}
