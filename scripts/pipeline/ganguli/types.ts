import type { Parva } from "../../../src/lib/schema";

/**
 * One section of the K.M. Ganguli translation, as segmented from the
 * Project Gutenberg plain text. This is the unit the pipeline retrieves,
 * quotes from and points reviewers at.
 */
export interface GanguliSection {
  /** Stable key, e.g. "sabha-67" or "karna-34-35" for a merged heading. */
  key: string;
  parva: Parva;
  /** Sub-parva as Ganguli prints it, e.g. "Dyuta Parva". Absent when the text names none. */
  subParva?: string;
  /** Section label as printed, normalised to arabic numbers: "67", or "34-35". */
  section: string;
  /** First section number as an integer, for ordering. */
  ordinal: number;
  /** Source volume file (Gutenberg ebook number) and 1-based line of the heading. */
  source: { ebook: number; line: number };
  /**
   * Set when the next heading in the source is missing, so this section's text
   * probably also holds the missing section(s). Its number is then a weak
   * pointer: a reviewer must check the printed edition before citing it.
   */
  boundaryUncertain?: { missingAfter: number[] };
  /** Section body, CRLF removed, headings and "Thus endeth" colophons stripped. */
  text: string;
}

/** A ranked hit from the corpus search. */
export interface PassageHit {
  section: GanguliSection;
  score: number;
  /** Short windows of text around the matched terms, verbatim from section.text. */
  snippets: string[];
}
