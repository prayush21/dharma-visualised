import type { Parva } from "../../../src/lib/schema";

/**
 * The K.M. Ganguli translation (1883 to 1896, public domain) as published by
 * Project Gutenberg in four volumes. Gutenberg is the primary source; the
 * GITenberg copies on GitHub are a byte-for-byte mirror of the same ebooks.
 */
export interface Volume {
  ebook: number;
  books: number[];
  urls: string[];
}

const gutenberg = (n: number) => `https://www.gutenberg.org/cache/epub/${n}/pg${n}.txt`;
const gitenberg = (repo: string, file: string) =>
  `https://raw.githubusercontent.com/GITenberg/${repo}/master/${file}`;

export const VOLUMES: Volume[] = [
  {
    ebook: 15474,
    books: [1, 2, 3],
    urls: [
      gutenberg(15474),
      gitenberg("The-Mahabharata-of-Krishna-Dwaipayana-Vyasa-Volume-1Books-1-2-and-3_15474", "15474-0.txt"),
    ],
  },
  {
    ebook: 15475,
    books: [4, 5, 6, 7],
    urls: [
      gutenberg(15475),
      gitenberg("The-Mahabharata-of-Krishna-Dwaipayana-Vyasa-Volume-2Books-4-5-6-and-7_15475", "15475-0.txt"),
    ],
  },
  {
    ebook: 15476,
    books: [8, 9, 10, 11, 12],
    urls: [
      gutenberg(15476),
      gitenberg("The-Mahabharata-of-Krishna-Dwaipayana-Vyasa-Volume-3Books-8-9-10-11-and-12_15476", "15476.txt"),
    ],
  },
  {
    ebook: 15477,
    books: [13, 14, 15, 16, 17, 18],
    urls: [
      gutenberg(15477),
      gitenberg("The-Mahabharata-of-Krishna-Dwaipayana-Vyasa-Volume-4Books-13-14-15-16-17-and-18_15477", "15477.txt"),
    ],
  },
];

/** Book number to parva, in the schema's spelling. */
export const BOOK_PARVA: Record<number, Parva> = {
  1: "Adi",
  2: "Sabha",
  3: "Vana",
  4: "Virata",
  5: "Udyoga",
  6: "Bhishma",
  7: "Drona",
  8: "Karna",
  9: "Shalya",
  10: "Sauptika",
  11: "Stri",
  12: "Shanti",
  13: "Anushasana",
  14: "Ashvamedhika",
  15: "Ashramavasika",
  16: "Mausala",
  17: "Mahaprasthanika",
  18: "Svargarohana",
};

export const PARVA_BOOK: Record<Parva, number> = Object.fromEntries(
  Object.entries(BOOK_PARVA).map(([b, p]) => [p, Number(b)]),
) as Record<Parva, number>;
