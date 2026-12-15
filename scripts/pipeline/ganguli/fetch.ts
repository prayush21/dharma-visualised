/**
 * Download the four Gutenberg volumes of Ganguli's translation into
 * .cache/ganguli/raw. Tries Project Gutenberg first, then the GITenberg
 * mirror on GitHub.
 *
 *   npm run pipeline:fetch                 download what is missing
 *   npm run pipeline:fetch -- --force      download again
 *   npm run pipeline:fetch -- --from DIR   copy <ebook>.txt (or <ebook>-0.txt) from DIR
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { RAW_DIR } from "./corpus";
import { VOLUMES } from "./sources";

const { values } = parseArgs({
  options: { force: { type: "boolean", default: false }, from: { type: "string" } },
});

async function download(urls: string[]): Promise<{ body: string; url: string }> {
  const errors: string[] = [];
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers: { "user-agent": "dharma-mandala-pipeline" } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const body = await res.text();
      if (!/BOOK 1?\d/.test(body)) throw new Error("response does not look like the Ganguli text");
      return { body, url };
    } catch (e) {
      errors.push(`${url}: ${(e as Error).message}`);
    }
  }
  throw new Error(`all sources failed:\n  ${errors.join("\n  ")}`);
}

async function main() {
  mkdirSync(RAW_DIR, { recursive: true });
  const manifest: Record<string, { source: string; sha256: string; bytes: number }> = {};
  for (const v of VOLUMES) {
    const dest = join(RAW_DIR, `${v.ebook}.txt`);
    let source = "cached";
    if (values.from) {
      const candidates = [`${v.ebook}.txt`, `${v.ebook}-0.txt`, `pg${v.ebook}.txt`].map((f) => join(values.from!, f));
      const found = candidates.find(existsSync);
      if (!found) throw new Error(`no copy of ebook ${v.ebook} in ${values.from}`);
      copyFileSync(found, dest);
      source = found;
    } else if (values.force || !existsSync(dest)) {
      const { body, url } = await download(v.urls);
      writeFileSync(dest, body);
      source = url;
    }
    const buf = readFileSync(dest);
    manifest[v.ebook] = { source, sha256: createHash("sha256").update(buf).digest("hex"), bytes: buf.length };
    console.log(`ebook ${v.ebook} (books ${v.books.join(", ")}): ${source}, ${buf.length} bytes`);
  }
  writeFileSync(join(RAW_DIR, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
