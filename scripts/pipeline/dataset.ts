import { readFileSync } from "node:fs";
import { join } from "node:path";
import { validateData, type Dataset, type RawData } from "../../src/lib/data/validate";

export const DATA_DIR = join(process.cwd(), "data");
export const COLLECTIONS = ["centre", "characters", "moments", "tellings", "contexts", "threads", "journey"] as const;

export function readRaw(dir = DATA_DIR): RawData {
  const read = (name: string): unknown => JSON.parse(readFileSync(join(dir, `${name}.json`), "utf8"));
  return Object.fromEntries(COLLECTIONS.map((c) => [c, read(c)])) as unknown as RawData;
}

/** Read and validate /data. Throws DataValidationError listing every problem. */
export function loadDataset(dir = DATA_DIR): Dataset {
  return validateData(readRaw(dir));
}
