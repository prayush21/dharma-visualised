import { data } from "@/lib/data";
import {
  buildDetails,
  presenceLabel,
  stanceExplain,
  threadPhrase,
  type CentreDetail,
  type CharacterDetail,
  type ContextDetail,
  type MomentDetail,
  type NodeDetail,
  type RelatedThread,
  type TellingDetail,
  type VyasaPresenceValue,
} from "@/lib/detail";
import type { Status } from "@/lib/schema";
import { statusLabel } from "@/lib/theme";
import type { Metadata } from "next";
import Link from "next/link";
import s from "./list.module.css";

export const metadata: Metadata = {
  title: "The Dharma Mandala: list view",
  description:
    "Every node of the Dharma Mandala as a readable list: the centre, each character's moments with their dharma lens, later tellings and the contexts behind them.",
};

const statusExplain: Record<Status, string> = {
  core: "checked against the cited source, with a full locator.",
  verify: "not yet checked against the source by a person.",
  "popular-memory": "widely believed, but not found in Vyasa.",
};

const statusClass: Record<Status, string> = {
  core: s.statusCore,
  verify: s.statusVerify,
  "popular-memory": s.statusPopular,
};

const CONTENTS_ID = "list-contents";
const CONTEXTS_ID = "list-contexts";

/**
 * A plain, complete reading of the wheel, built from the same view models as the
 * detail panel. It is the accessible fallback for the radial canvas at `/`: every
 * node has an anchor here (its data id), and every thread is a link.
 */
export default function ListView() {
  const details = buildDetails(data);
  const centre = details.centre as CentreDetail;
  const sectors = [...data.characters]
    .sort((a, b) => a.sectorOrder - b.sectorOrder)
    .map((c) => details[c.id] as CharacterDetail);
  const contexts = data.contexts.map((c) => details[c.id] as ContextDetail);
  const get = <T extends NodeDetail>(id: string) => details[id] as T;

  return (
    <div className={s.page}>
      <a className="skip-link" href="#list-main">
        Skip to content
      </a>
      <header className={s.banner}>
        <nav aria-label="Site" className={s.bannerInner}>
          <Link href="/" className={s.brand}>
            The Dharma Mandala
          </Link>
          <Link href="/" className={s.pill}>
            <span aria-hidden="true">&lsaquo;</span>Back to the wheel
          </Link>
        </nav>
      </header>

      <main id="list-main" className={s.main} tabIndex={-1}>
        <h1 className={s.h1}>The whole wheel, as a list</h1>
        <p className={s.lede}>
          Everything on the wheel, in reading order: the question at the centre, then each character&rsquo;s moments in
          story order with their dharma lens and later tellings, then the vows, curses, boons and other contexts behind
          them. Every connection is a link.
        </p>

        <section className={s.legend} aria-labelledby="legend-title">
          <h2 id="legend-title" className={s.smallHeading}>
            How sources are marked
          </h2>
          <ul className={s.legendList}>
            {(Object.keys(statusExplain) as Status[]).map((st) => (
              <li key={st}>
                <StatusChip status={st} />: {statusExplain[st]}
              </li>
            ))}
          </ul>
          <p className={s.legendNote}>
            Each telling also names its source layer, and is flagged when it is not in Vyasa or only in the vulgate.
          </p>
        </section>

        <nav className={s.toc} aria-labelledby={CONTENTS_ID}>
          <h2 id={CONTENTS_ID} className={s.smallHeading}>
            Contents
          </h2>
          <ol className={s.tocList}>
            <li>
              <a href="#centre">The centre</a>
            </li>
            {sectors.map((c) => (
              <li key={c.id}>
                <a href={`#${c.id}`}>
                  <span className={s.dot} style={{ background: c.colour }} aria-hidden="true" />
                  {c.title}
                </a>
              </li>
            ))}
            <li>
              <a href={`#${CONTEXTS_ID}`}>Contexts</a>
            </li>
          </ol>
        </nav>

        <Centre centre={centre} />

        {sectors.map((c) => (
          <section key={c.id} id={c.id} className={s.sector} aria-labelledby={`${c.id}-title`}>
            <h2 id={`${c.id}-title`} className={s.sectorTitle}>
              <span className={s.sectorDot} style={{ background: c.colour }} aria-hidden="true" />
              {c.title}
            </h2>
            <p className={s.epithet}>{c.epithet}</p>
            <p className={s.count}>
              {c.moments.length === 1 ? "1 moment" : `${c.moments.length} moments`}, in story order
            </p>
            <Connections threads={c.threads} headingLevel={3} label={`Threads from ${c.title}`} />
            {c.moments.map((m, i) => (
              <Moment key={m.id} moment={get<MomentDetail>(m.id)} order={i + 1} get={get} />
            ))}
          </section>
        ))}

        <section id={CONTEXTS_ID} className={s.sector} aria-labelledby={`${CONTEXTS_ID}-title`}>
          <h2 id={`${CONTEXTS_ID}-title`} className={s.sectorTitle}>
            Contexts
          </h2>
          <p className={s.epithet}>
            Vows, curses, boons, past lives, debts and friendships: the outer halo of the wheel.
          </p>
          {contexts.map((c) => (
            <Context key={c.id} context={c} />
          ))}
        </section>

        <p className={s.footer}>
          <a href={`#${CONTENTS_ID}`}>Back to contents</a>
          <Link href="/">Back to the wheel</Link>
        </p>
      </main>
    </div>
  );
}

function Centre({ centre }: { centre: CentreDetail }) {
  return (
    <section id="centre" className={s.centre} aria-labelledby="centre-title">
      <h2 id="centre-title" className={s.smallHeading}>
        The centre
      </h2>
      <figure className={s.quoteFigure}>
        <blockquote className={s.quote}>
          <p>&ldquo;{centre.quote}&rdquo;</p>
        </blockquote>
        <figcaption className={s.speaker}>{centre.speaker}</figcaption>
      </figure>
      <Sources status={centre.status} citation={centre.citation} />
      <div className={s.prose}>
        {centre.intro.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
      <Connections threads={centre.threads} headingLevel={3} />
    </section>
  );
}

function Moment({
  moment: m,
  order,
  get,
}: {
  moment: MomentDetail;
  order: number;
  get: <T extends NodeDetail>(id: string) => T;
}) {
  const l = m.lens;
  const shown = new Set(l.contextRevealed.contexts.map((c) => c.id));
  const alsoShaped = m.causes.filter((c) => !shown.has(c.id));
  return (
    <article id={m.id} className={s.moment} aria-labelledby={`${m.id}-title`}>
      <h3 id={`${m.id}-title`} className={s.momentTitle}>
        <span className={s.ordinal} aria-hidden="true">
          {order}
        </span>
        <span>
          <span className="visually-hidden">Moment {order}: </span>
          {m.title}
        </span>
      </h3>
      {m.characters.length > 0 && (
        <p className={s.people}>
          <span className="visually-hidden">Characters: </span>
          {m.characters.map((c, i) => (
            <span key={c.id}>
              {i > 0 && ", "}
              <a href={`#${c.id}`}>{c.name}</a>
            </span>
          ))}
        </p>
      )}
      <Sources status={m.status} citation={m.citation} />
      <p className={s.summary}>{m.summary}</p>

      <h4 className={s.subHeading}>Dharma lens</h4>
      <dl className={s.lens}>
        <div>
          <dt>Duty invoked</dt>
          <dd>
            <span className={`${s.dutyKind} ${s.invoked}`}>{l.dutyInvoked.kindLabel}</span> {l.dutyInvoked.note}
          </dd>
        </div>
        <div>
          <dt>Competing duty</dt>
          <dd>
            <span className={`${s.dutyKind} ${s.competing}`}>{l.competingDuty.kindLabel}</span>{" "}
            {l.competingDuty.note}
          </dd>
        </div>
        <div>
          <dt>Intent</dt>
          <dd>{l.intent}</dd>
        </div>
        <div>
          <dt>Action</dt>
          <dd>{l.action}</dd>
        </div>
        <div>
          <dt>Context revealed later</dt>
          <dd>
            {l.contextRevealed.summary}
            {l.contextRevealed.contexts.length > 0 && (
              <ContextLinks contexts={l.contextRevealed.contexts} label="Contexts revealed" />
            )}
          </dd>
        </div>
        <div>
          <dt>Consequence</dt>
          <dd>{l.consequence}</dd>
        </div>
        <div className={`${s.stance} ${s[`stance-${l.stance.value}`]}`}>
          <dt>How the text treats it</dt>
          <dd>
            <strong className={s.stanceLabel}>
              <span className={s.stanceMark} aria-hidden="true" />
              {l.stance.label}.
            </strong>{" "}
            {stanceExplain[l.stance.value]} {l.stance.note}
          </dd>
        </div>
      </dl>

      {alsoShaped.length > 0 && (
        <>
          <h4 className={s.subHeading}>Also shaped by</h4>
          <ContextLinks contexts={alsoShaped} />
        </>
      )}

      {m.tellings.length > 0 && (
        <>
          <h4 className={s.subHeading}>Later tellings</h4>
          <ul className={s.tellings}>
            {m.tellings.map((t) => (
              <li key={t.id}>
                <Telling telling={get<TellingDetail>(t.id)} />
              </li>
            ))}
          </ul>
        </>
      )}

      <Connections threads={m.threads} headingLevel={4} />
    </article>
  );
}

function Telling({ telling: t }: { telling: TellingDetail }) {
  return (
    <article id={t.id} className={s.telling} aria-labelledby={`${t.id}-title`} style={{ borderColor: t.layerColour }}>
      <h5 id={`${t.id}-title`} className={s.tellingTitle}>
        {t.work}
      </h5>
      <p className={s.chips}>
        <span className={`${s.chip} ${s.layerChip}`} style={{ color: t.layerColour }}>
          <span className={s.dot} style={{ background: t.layerColour }} aria-hidden="true" />
          <span className="visually-hidden">Source layer: </span>
          {t.layerLabel}
        </span>
        <StatusChip status={t.status} />
        <PresenceChip presence={t.vyasaPresence} />
      </p>
      <p className={s.summary}>{t.summary}</p>
      <p className={s.citation}>
        <span className={s.citationLabel}>Source</span> {t.citation}
      </p>
      <Connections threads={t.threads} headingLevel={6} />
    </article>
  );
}

function Context({ context: c }: { context: ContextDetail }) {
  return (
    <article id={c.id} className={s.moment} aria-labelledby={`${c.id}-title`}>
      <p className={s.kind}>{c.contextKindLabel}</p>
      <h3 id={`${c.id}-title`} className={s.momentTitle}>
        {c.title}
      </h3>
      {c.characters.length > 0 && (
        <p className={s.people}>
          <span className="visually-hidden">Characters: </span>
          {c.characters.map((ch, i) => (
            <span key={ch.id}>
              {i > 0 && ", "}
              <a href={`#${ch.id}`}>{ch.name}</a>
            </span>
          ))}
        </p>
      )}
      <Sources status={c.status} citation={c.citation} />
      <p className={s.summary}>{c.summary}</p>
      {c.causes.length > 0 && (
        <>
          <h4 className={s.subHeading}>Helps bring about</h4>
          <ul className={s.links}>
            {c.causes.map((m) => (
              <li key={m.id}>
                <a href={`#${m.id}`}>{m.title}</a>
              </li>
            ))}
          </ul>
        </>
      )}
      <Connections threads={c.threads} headingLevel={4} />
    </article>
  );
}

function ContextLinks({
  contexts,
  label,
}: {
  contexts: { id: string; title: string; kindLabel: string }[];
  label?: string;
}) {
  return (
    <ul className={s.links} aria-label={label}>
      {contexts.map((c) => (
        <li key={c.id}>
          <a href={`#${c.id}`}>
            <span className={s.linkKind}>{c.kindLabel}</span> {c.title}
          </a>
        </li>
      ))}
    </ul>
  );
}

function Connections({
  threads,
  headingLevel,
  label = "Threads",
}: {
  threads: RelatedThread[];
  headingLevel: 3 | 4 | 5 | 6;
  label?: string;
}) {
  if (threads.length === 0) return null;
  const H = `h${headingLevel}` as "h3" | "h4" | "h5" | "h6";
  return (
    <>
      <H className={s.subHeading}>{label}</H>
      <ul className={s.threads}>
        {threads.map((t, i) => (
          <li key={`${t.otherId}-${t.kind}-${i}`}>
            <span className={s.threadKind}>{threadPhrase[t.kind][t.direction]}</span>{" "}
            <a href={`#${t.otherId}`}>{t.otherTitle}</a>
            {t.otherContext && <span className={s.threadContext}> ({t.otherContext})</span>}
            {t.note && <span className={s.threadNote}>. {t.note}</span>}
          </li>
        ))}
      </ul>
    </>
  );
}

function Sources({ status, citation }: { status: Status; citation: string }) {
  return (
    <p className={s.sources}>
      <StatusChip status={status} />
      <span className={s.citation}>
        <span className={s.citationLabel}>Source</span> {citation}
      </span>
    </p>
  );
}

function StatusChip({ status }: { status: Status }) {
  return (
    <span className={`${s.chip} ${statusClass[status]}`}>
      <span className="visually-hidden">Status: </span>
      {statusLabel[status]}
    </span>
  );
}

function PresenceChip({ presence }: { presence: VyasaPresenceValue | null }) {
  const label = presence ? presenceLabel[presence] : undefined;
  if (!label) return null;
  return <span className={`${s.chip} ${presence === "absent" ? s.flagAbsent : s.flagOther}`}>{label}</span>;
}
