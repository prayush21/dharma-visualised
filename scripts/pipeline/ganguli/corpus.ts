import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { GanguliSection } from "./types";

export const CACHE_DIR = join(process.cwd(), ".cache", "ganguli");
export const RAW_DIR = join(CACHE_DIR, "raw");
export const SECTIONS_PATH = join(CACHE_DIR, "sections.jsonl");

export class CorpusMissingError extends Error {}

/** Load the segmented corpus written by build-index.ts. */
export function loadCorpus(path = SECTIONS_PATH): GanguliSection[] {
  if (!existsSync(path)) {
    throw new CorpusMissingError(
      `Ganguli corpus not found at ${path}.\n` +
        "Run `npm run pipeline:fetch` and then `npm run pipeline:index` first.",
    );
  }
  return readFileSync(path, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((l) => JSON.parse(l) as GanguliSection);
}

export function sectionByKey(sections: GanguliSection[]): Map<string, GanguliSection> {
  return new Map(sections.map((s) => [s.key, s]));
}
