/**
 * The validated dataset. Importing this module validates /data, so any page that
 * uses it fails `next build` on bad content. `npm run validate` runs the same check.
 */
import centre from "../../../data/centre.json";
import characters from "../../../data/characters.json";
import contexts from "../../../data/contexts.json";
import journey from "../../../data/journey.json";
import moments from "../../../data/moments.json";
import tellings from "../../../data/tellings.json";
import threads from "../../../data/threads.json";
import { validateData, type Dataset } from "./validate";

export const data: Dataset = validateData({
  centre,
  characters,
  moments,
  tellings,
  contexts,
  threads,
  journey,
});

export * from "./validate";
