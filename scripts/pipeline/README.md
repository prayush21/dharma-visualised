# Content pipeline

Drafts moments and tellings for The Dharma Mandala from K.M. Ganguli's
public-domain translation, with Claude, and keeps a human in charge of every
claim. Nothing the pipeline writes reaches `/data` until a reviewer accepts it.

## The steps

```
npm run pipeline:fetch      # download the 4 Gutenberg volumes to .cache/ganguli/raw
npm run pipeline:index      # split them into 2,107 sections, report numbering gaps
npm run pipeline:locate -- --moments              # candidate sections for every "verify" item in /data
npm run pipeline:draft -- --character karna       # draft into drafts/<run>/ (needs credentials)
npm run pipeline:promote -- drafts/<run>          # dry run; add --write to apply
```

`.cache/` is git-ignored. `drafts/` is not: commit a draft folder when you
want its review to happen in a pull request.

Credentials for `pipeline:draft`: run `ant auth login`, or set
`ANTHROPIC_API_KEY`. Never commit a key. The default model is
`claude-opus-5-5` (adaptive thinking, effort `high`, structured output).
Server-side refusal fallbacks are on, so a declined request is retried on a
fallback model inside the same call. `--dry-run` makes no API call and writes
the first prompt to the draft folder so you can see exactly what would be sent.

## What a draft run does

1. **Scout.** The model names episodes for the character and the words
   Ganguli would use in them. This only steers search; it is never cited.
2. **Retrieve.** BM25 search over the sections, once per scouted episode
   (inside its parva) and once broadly (the character's names near words
   about duty, vows, curses and boons), capped at six sections per parva.
   Long sections are cut to the paragraphs around the character's names.
3. **Draft moments** from the numbered passages, each with one to three
   verbatim evidence quotes and a full dharma lens.
4. **Draft tellings** for the new moments (and any `--tellings-for` ids):
   classical, regional, modern-literary, popular and vulgate layers. The
   critical edition layer is not offered because we hold no CE text.
5. **Critique.** A second call reviews every draft against the passages and
   the house rules and attaches `block` or `warn` issues for the reviewer.
6. **Assemble and validate** (in code, `draft/assemble.ts`):
   - status is always `verify`;
   - Vyasa citations are built from the passages the evidence really came
     from, at parva level only: no section, no sub-parva;
   - every quote must be found verbatim in the full section text, or it is
     dropped; a moment with no surviving evidence, or evidence from two
     parvas, is rejected;
   - telling citations never carry a locator; a vulgate telling needs a
     verified Ganguli quote; a popular telling with no named author gets a
     `popular` citation asking a reviewer where it circulates;
   - ids are generated, kebab-case and unique; unknown character and context
     ids are dropped and reported; em and en dashes are rewritten;
   - the drafts merged into `/data` must pass the full validator.

## Reviewing

Each run writes `moments.json`, `tellings.json`, `review.json` and
`review.md` (plus `characters.json` for a new character, and `plan.json`).

In `review.json`, set each item's `decision` to `accept` or `reject`, and
edit the wording in `moments.json` / `tellings.json` directly.
`candidateLocator` is where retrieval found the evidence: a lead, not a
citation. Only after checking the printed text, fill `verified`:

```json
"verified": { "section": "146", "subParva": "Bhagwat Yana Parva", "by": "Your name" }
```

(for a later work, `"locator": "Canto 5"` instead of `section`). Accepted
items with `verified` are promoted as `core` with that locator; accepted
items without it stay `verify` and cite the parva only. Promote also
re-sequences each touched sector into story order by parva, then runs the
full validator and writes nothing if it fails. It rewrites
`data/characters.json`, `moments.json` and `tellings.json` with standard
two-space JSON formatting.

## Known gaps in the source text

The Gutenberg files lose five section headings, so the section before each
gap probably also holds the missing one. Sections next to a gap carry
`boundaryUncertain`, and the review file warns about them:

| Parva | Missing heading | Folded into |
| --- | --- | --- |
| Adi | 177 | 176 |
| Sabha | 67 | 66 |
| Drona | 54, 55 | 53 |
| Drona | 189 | 188 |
| Shanti | 364 | 363 |

Sabha 67 matters: Bhishma's first "morality is subtle" reply to Draupadi
sits in the text the index labels Sabha 66, and he repeats it ("the course
of morality is subtle") in section 68. Check the printed edition before
citing either.

## Files

```
ganguli/sources.ts      the four volumes, their URLs, book to parva map
ganguli/segment.ts      pure: Gutenberg text to sections, numbering report
ganguli/search.ts       pure: BM25 search, name aliases, verbatim quote check
ganguli/fetch.ts        CLI: download (Gutenberg, then GITenberg mirror) or --from DIR
ganguli/build-index.ts  CLI: write .cache/ganguli/sections.jsonl
ganguli/locate.ts       CLI: candidate sections for a query or for every "verify" item
draft/schema.ts         what the model returns (never ids, statuses or citations)
draft/prompts.ts        the four prompts, with the house rules restated
draft/llm.ts            Claude client (the only network code) and a scripted fake
draft/passages.ts       excerpts and labels for prompts
draft/assemble.ts       pure: drafts to schema-valid items, enforcing the rules
draft/run.ts            one run, no fs, testable end to end
draft/review.ts         review.json and review.md
draft.ts, promote.ts    CLIs
```

Tests: `tests/pipeline-ganguli.test.ts`, `tests/pipeline-draft.test.ts`
(offline; the real-corpus test runs only once the index exists).
