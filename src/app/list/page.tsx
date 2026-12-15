import { data } from "@/lib/data";
import { formatCitation } from "@/lib/format";
import { layerColour, layerLabel, statusLabel } from "@/lib/theme";
import type { Status } from "@/lib/schema";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "The Dharma Mandala: list view",
};

/**
 * A plain list of all content, read from the validated dataset. It is the
 * accessible fallback for the radial canvas at `/`.
 */
export default function ListView() {
  const { centre, characters, moments, tellings, contexts } = data;
  const sectors = [...characters].sort((a, b) => a.sectorOrder - b.sectorOrder);

  return (
    <main className="list">
      <header>
        <p className="meta">
          The Dharma Mandala. <Link href="/">Back to the wheel</Link>
        </p>
        <p className="centre-quote">&ldquo;{centre.quote}&rdquo;</p>
        <p className="meta">
          {centre.speaker}. {formatCitation(centre.citation)} <StatusChip status={centre.status} />
        </p>
        {centre.intro.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </header>

      {sectors.map((ch) => (
        <section key={ch.id} className="sector" aria-labelledby={`sector-${ch.id}`}>
          <h2 id={`sector-${ch.id}`} style={{ color: ch.colour }}>
            {ch.name}
          </h2>
          <p className="meta">{ch.epithet}</p>

          {moments
            .filter((m) => m.sector === ch.id)
            .sort((a, b) => a.storyOrder - b.storyOrder)
            .map((m) => {
              const mTellings = tellings.filter((t) => t.momentId === m.id);
              const mContexts = contexts.filter((c) => c.causes.includes(m.id));
              return (
                <article key={m.id} id={m.id} className="moment">
                  <h3>{m.title}</h3>
                  <p className="meta">
                    {formatCitation(m.citation)} <StatusChip status={m.status} />
                  </p>
                  <p>{m.summary}</p>
                  <dl className="lens" aria-label="Dharma lens">
                    <dt>Duty invoked</dt>
                    <dd>{m.lens.dutyInvoked.note}</dd>
                    <dt>Competing duty</dt>
                    <dd>{m.lens.competingDuty.note}</dd>
                    <dt>Intent</dt>
                    <dd>{m.lens.intent}</dd>
                    <dt>Action</dt>
                    <dd>{m.lens.action}</dd>
                    <dt>Context revealed</dt>
                    <dd>{m.lens.contextRevealed.summary}</dd>
                    <dt>Consequence</dt>
                    <dd>{m.lens.consequence}</dd>
                    <dt>The text&rsquo;s stance</dt>
                    <dd>
                      {m.lens.stance.value}: {m.lens.stance.note}
                    </dd>
                  </dl>
                  {mContexts.length > 0 && (
                    <>
                      <p className="meta">Context</p>
                      <ul className="contexts">
                        {mContexts.map((c) => (
                          <li key={c.id}>
                            <span className="chip">{c.kind}</span>
                            <strong>{c.title}.</strong> {c.summary} <StatusChip status={c.status} />
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {mTellings.length > 0 && (
                    <>
                      <p className="meta">Tellings</p>
                      <ul className="tellings">
                        {mTellings.map((t) => (
                          <li key={t.id}>
                            <span className="chip" style={{ color: layerColour[t.layer] }}>
                              {layerLabel[t.layer]}
                            </span>
                            <strong>{t.work}.</strong> {t.summary}{" "}
                            {t.vyasaPresence === "absent" && <em>Not in Vyasa. </em>}
                            {t.vyasaPresence === "vulgate-only" && <em>Vulgate only. </em>}
                            <span className="meta">{formatCitation(t.citation)}</span>{" "}
                            <StatusChip status={t.status} />
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </article>
              );
            })}
        </section>
      ))}
    </main>
  );
}

function StatusChip({ status }: { status: Status }) {
  return <span className="chip">{statusLabel[status]}</span>;
}
