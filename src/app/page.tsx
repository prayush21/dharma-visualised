import { Mandala } from "@/components/mandala/Mandala";
import type { NodeDetails } from "@/components/mandala/types";
import { data } from "@/lib/data";
import { formatCitation } from "@/lib/format";
import { computeLayout } from "@/lib/layout";
import { CENTRE_ID } from "@/lib/schema";
import { layerColour, layerLabel, palette, statusLabel } from "@/lib/theme";

/**
 * The wheel. The layout is computed here, on the server, from the validated data;
 * the client canvas only draws it and moves the camera. The accessible list of all
 * content lives at /list.
 */
export default function Home() {
  const layout = computeLayout(data);
  return <Mandala layout={layout} details={buildDetails()} />;
}

function buildDetails(): NodeDetails {
  const { centre, characters, moments, tellings } = data;
  const names = new Map(characters.map((c) => [c.id, c.name]));
  const momentTitles = new Map(moments.map((m) => [m.id, m.title]));
  const details: NodeDetails = {};

  details[CENTRE_ID] = {
    kind: "centre",
    title: `“${centre.quote}”`,
    meta: centre.speaker,
    paragraphs: centre.intro,
    citation: formatCitation(centre.citation),
    statusLabel: statusLabel[centre.status],
    accent: palette.centre,
    ariaLabel: `Centre: “${centre.quote}” Open the introduction`,
  };

  for (const c of characters) {
    details[c.id] = {
      kind: "character",
      title: c.name,
      paragraphs: [c.epithet],
      accent: c.colour,
      ariaLabel: `Character: ${c.name}`,
    };
  }

  for (const m of moments) {
    const people = m.characterIds.map((id) => names.get(id) ?? id);
    details[m.id] = {
      kind: "moment",
      title: m.title,
      meta: people.join(", "),
      paragraphs: [m.summary],
      citation: formatCitation(m.citation),
      statusLabel: statusLabel[m.status],
      accent: characters.find((c) => c.id === m.sector)?.colour ?? palette.vyasa,
      ariaLabel: `Moment: ${m.title}, ${names.get(m.sector) ?? m.sector}`,
    };
  }

  for (const t of tellings) {
    const retold = momentTitles.get(t.momentId) ?? t.momentId;
    details[t.id] = {
      kind: "telling",
      title: t.work,
      meta: `${layerLabel[t.layer]} telling of “${retold}”`,
      paragraphs: [t.summary],
      citation: formatCitation(t.citation),
      statusLabel: statusLabel[t.status],
      flag:
        t.vyasaPresence === "absent" ? "Not in Vyasa." : t.vyasaPresence === "vulgate-only" ? "Vulgate only." : undefined,
      accent: layerColour[t.layer],
      ariaLabel: `Telling: ${t.work}, retells ${retold}`,
    };
  }

  return details;
}
