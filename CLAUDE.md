# The Dharma Mandala

@AGENTS.md

An interactive, explorable web experience that takes people through the Mahabharata as a
study in how dharma depends on context. Dharma here is not a rule book: it is the right
action, done with the right intent, judged in its full context. Choices that look strange
or wrong at first (Draupadi marrying five brothers, Bhishma fighting for the Kauravas,
Karna staying loyal to Duryodhana) make sense, or stay honestly unresolved, once the vows,
curses, boons, loyalties and past lives behind them are visible.

## Sources and honesty (non-negotiable)

- Never invent a citation. If a section number is not verified by a human, the claim has
  status `verify` and cites the parva only. The schema enforces this: a `verify` Vyasa
  citation may not carry `subParva` or `section`, and `core` requires a section (Vyasa)
  or a locator (other works).
- Status values: `core` (checked against the cited source with a full locator),
  `verify` (not yet checked), `popular-memory` (widely believed, not found in Vyasa).
- Primary references: the public-domain K.M. Ganguli translation (1883 to 1896) and the
  BORI Critical Edition. Ganguli follows the vulgate, so note when a passage is
  vulgate-only.
- Every telling has a source layer: `vyasa-critical`, `vulgate`, `classical` (plays and
  Puranic tales), `regional` (Villi Bharatam, Sarala Das, etc.), `modern-literary`
  (Mrityunjaya, Rashmirathi, etc.), `popular` (B.R. Chopra 1988, oral retellings).
- Flag popular beliefs absent from Vyasa with `vyasaPresence: "absent"` (required for the
  popular layer and for `popular-memory`). Example: Draupadi's "a blind man's son is
  blind" taunt.
- Treat every tradition respectfully. Present how each source tells it. Do not issue a
  verdict where the epic leaves a question open: the lens `stance` describes the
  text's position (`endorsed`, `contested`, `open`), never ours.
- Do not flatten anyone into hero or villain. Karna is the model case: loyal and
  generous, yet the man who urged Draupadi's stripping.
- Content written by an LLM is always `verify` until a human confirms it.

## The experience

Radial, with one centre. People explore in any direction (drag, scroll, pinch,
keyboard), not top to bottom.

1. Centre: Bhishma's answer to Draupadi in the dice-game sabha, "the way of dharma is
   subtle" (Sabha Parva). Clicking it opens a short introduction and starts the journey.
2. Ring 1, characters: each owns a sector. Twelve in data, clockwise from the top:
   Draupadi, Yudhishthira, Arjuna, Krishna, Kunti, Karna, Duryodhana, Gandhari, Vidura,
   Drona, Bhishma, Amba/Shikhandi (one sector spanning two lives).
3. Ring 2, moments: decision points in Vyasa's text, in story order within the sector.
4. Ring 3, tellings: later versions of each moment, tied to the moment they retell.
5. Outer halo, context: vows, curses, boons, past lives, debts, friendships, drawn as
   threads that can reach across lifetimes and sectors.

Cross-threads connect moments where lives meet (the sabha; Amba to Shikhandi).

Dharma lens on every moment: duty invoked, competing duty, intent, action, context
revealed later, consequence, and the text's stance. Shown visually (colour, glow,
thread style) so one person can be right by one duty and wrong by another.

Two modes on one canvas:
- Guided journey: a narrated path outward from the centre; the camera zooms and pans to
  each stop. "Decide, then reveal": show the moment as it first appears, let the viewer
  judge, then unfold the context layer by layer and show how the text treats it.
  Implemented: `decideFirst` stops (moments only, enforced in validation) show the
  crossroads with the two lens duties plus "the way is subtle"; the reveal then runs
  what happened, intent, context (lit on the wheel, camera widens), consequence, stance.
  Choices are final once made and are never graded. Opening any node pauses the journey;
  the toolbar resumes it. Deep link: `/#journey/<stop id>`.
- Free exploration: open any node, follow any thread. Minimap; character shortcuts jump
  to a sector.

Semantic zoom: far out, the wheel and names; closer, moments; closer still, tellings,
context threads and text.

## Data model

Content lives in typed JSON under `/data`, validated with zod (`src/lib/schema/`).

| File | Holds |
| --- | --- |
| `centre.json` | quote, speaker, citation, status, intro paragraphs |
| `characters.json` | id, name, epithet, sectorOrder, colour |
| `moments.json` | id, sector, characterIds, title, summary, citation, status, storyOrder, lens |
| `tellings.json` | id, momentId, layer, work, summary, citation, status, vyasaPresence |
| `contexts.json` | id, kind, title, summary, citation, status, characterIds, causes (moment ids) |
| `threads.json` | from, to, kind (fork, merge, trimmed, elaborated, causes, same-scene), note |
| `journey.json` | title, stops (id, nodeId, camera, narration, decideFirst) |

Rules:
- Ids are kebab-case and unique across all collections. `centre` is reserved for the
  centre node. Threads and journey stops may point at any node.
- `moment.sector` must be one of its `characterIds`. `storyOrder` is unique per sector.
- Citations are a tagged union: `vyasa` (edition, parva, optional subParva/section),
  `work` (work, author, date, language, locator), `popular` (note).
- Layout (angles, radii) is computed from data, never hand-placed. Journey camera
  targets are `node`, `sector` or `wheel` plus a zoom multiplier, resolved by the layout.

Validation runs in three places: `npm run validate`, the `prebuild` script, and the
import of `src/lib/data` (so `next build` fails on bad data even without prebuild).
`src/lib/data/validate.ts` adds cross-reference checks on top of the zod schemas.

## Tech

- Next.js (App Router, Cache Components on) + TypeScript, deployed on Vercel.
- This Next.js version differs from older ones: read `node_modules/next/dist/docs/`
  before using an API you have not checked (see AGENTS.md).
- Rendering: SVG for the wheel and threads, custom pan/zoom camera (or d3-zoom);
  Framer Motion for camera moves and reveals.
- Inputs: mouse drag, trackpad scroll in both axes, pinch zoom, keyboard (arrows pan,
  +/- zoom, Tab through nodes, Enter opens).
- Accessibility: real buttons for nodes, aria labels, the list view at `/list` as a
  fallback for all content (the wheel is at `/`), respect `prefers-reduced-motion`.
- Performance: smooth at 150+ nodes; cull offscreen nodes.

## Visual direction

Warm cream ground `#FBF4E6`, deep indigo for Vyasa's text `#23306B`, vermilion for the
centre and cross-threads `#B23A1E`, saffron rings `#D98324`, a distinct hue per source
layer (`src/lib/theme.ts`). Marcellus for display, Inter for body. Calm, sacred,
readable. No gradient washes, no emoji. Prose avoids em dashes.

Crossroads motif (PMD, 2026-12-15): the cream palette stays for the wheel and reading.
Sky imagery (deep blue sky, signposts drawn as dotted-line overlays, hand-drawn crayon
clouds and stars) is reserved for a "crossroads" element: the decision points where a
character chooses between duties, such as the "decide" step of each journey stop.

## Layout of the code

```
data/                 seed content (JSON)
scripts/              validate-data.ts; pipeline/ (Ganguli corpus, LLM drafting, review, promote:
                      see scripts/pipeline/README.md)
drafts/               pipeline draft folders awaiting human review (never loaded by the site)
src/app/              routes; `/` is the wheel, `/list` the accessible list fallback
src/components/mandala/  the radial canvas (camera, inputs, culling, threads)
src/components/detail/   the detail panel (dharma lens, citations, source chips)
src/components/journey/  guided journey panel, the crossroads (sky) element, path on the wheel
src/lib/layout/       radial layout, camera maths, context halo, thread paths, label
                      plan for semantic zoom (labels.ts, text.ts)
src/lib/minimap.ts    minimap coordinate helpers
src/lib/detail.ts     serializable detail per node for the panel
src/lib/journey.ts    journey view models, the decide-then-reveal state machine, path legs
src/lib/schema/       zod schemas, one file per collection, common.ts for citations
src/lib/data/         validate.ts (schema + cross-refs), index.ts (validated dataset)
src/lib/theme.ts      palette, layer colours and labels
tests/                node:test suites (run with tsx)
```

## Commands

- `npm run dev`, `npm run build`, `npm start`
- `npm run validate`: check `/data`
- `npm test`: validator tests
- `npm run typecheck`, `npm run lint`
- `npm run pipeline:fetch`, `pipeline:index`, `pipeline:locate`, `pipeline:draft`, `pipeline:promote`:
  the content pipeline (drafting needs `ant auth login` or `ANTHROPIC_API_KEY`)

## Milestones

1. Scaffold, data schema and zod validation; load the seed content; this file. (done)
2. Radial layout engine plus pan/zoom camera; render centre, sectors, moments, tellings. (done)
3. Detail panel with dharma lens, citations and source chips; cross-threads and context threads. (done)
4. Semantic zoom levels and minimap. (done)
5. Guided journey with "decide, then reveal". (done)
6. Content pipeline: pull passages from the Ganguli text, draft moments and tellings
   with an LLM, mark every item `verify` until a human confirms it. (done: tooling;
   no drafts run yet)
7. Expand to 10+ characters; polish, accessibility pass, deploy. (done: 12 characters,
   polish and accessibility pass; Vercel deploy pending the owner's account)

Polish notes: threads are drawn in screen pixels via `--u` (world units per pixel at
the zoom step, set by Mandala) rather than `vector-effect: non-scaling-stroke`, which
repaints dashed curves far slower during camera moves. Threads are culled by their
bounds (`visibleThreads`). Known gap: at far zoom, tellings and contexts are smaller
than 24px targets; their positions are the visualisation, and `/list` offers them all.
