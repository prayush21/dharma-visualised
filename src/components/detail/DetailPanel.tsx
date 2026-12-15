"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import type {
  CharacterRef,
  ContextRef,
  DutyView,
  LayerInfo,
  NodeDetail,
  RelatedThread,
  StanceValue,
  VyasaPresenceValue,
} from "@/lib/detail";
import type { Status } from "@/lib/schema";
import styles from "./DetailPanel.module.css";

export interface DetailPanelProps {
  detail: NodeDetail;
  onClose: () => void;
  onNavigate: (id: string) => void;
  /** Starts (or resumes) the guided journey; offered from the centre's introduction. */
  onStartJourney?: () => void;
  journeyStatus?: "idle" | "active" | "paused" | "done";
}

const kindLabel: Record<NodeDetail["kind"], string> = {
  centre: "Centre",
  character: "Character",
  moment: "Moment in Vyasa",
  telling: "Telling",
  context: "Context",
};

const stanceExplain: Record<StanceValue, string> = {
  endorsed: "The text presents this as in accord with dharma.",
  contested: "Voices inside the text disagree.",
  open: "The text leaves the question unresolved.",
};

/** Thread kinds read from this node's side ("out") or the other node's side ("in"). */
const threadPhrase: Record<RelatedThread["kind"], { out: string; in: string }> = {
  causes: { out: "Leads to", in: "Caused by" },
  "same-scene": { out: "Same scene", in: "Same scene" },
  fork: { out: "Branches into", in: "Branches from" },
  merge: { out: "Merged with", in: "Merged with" },
  trimmed: { out: "Drops", in: "Dropped by" },
  elaborated: { out: "Elaborated in", in: "Elaborates" },
};

const presenceFlag: Partial<Record<VyasaPresenceValue, { label: string; className: string }>> = {
  absent: { label: "Not in Vyasa", className: styles.flagAbsent },
  "vulgate-only": { label: "Vulgate only", className: styles.flagVulgate },
  unclear: { label: "Presence in Vyasa unclear", className: styles.flagUnclear },
};

export function DetailPanel({ detail, onClose, onNavigate, onStartJourney, journeyStatus }: DetailPanelProps) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);

  // Move focus to the heading whenever the panel opens or shows a new node.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [detail.id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const eyebrow =
    detail.kind === "telling"
      ? `${kindLabel.telling}, ${detail.layerLabel}`
      : detail.kind === "context"
        ? `${kindLabel.context}: ${detail.contextKindLabel}`
        : kindLabel[detail.kind];

  return (
    <aside id="detail-panel" className={styles.panel} role="dialog" aria-modal="false" aria-labelledby={headingId}>
      <header className={styles.header}>
        <p className={styles.eyebrow}>{eyebrow}</p>
        <button type="button" className={styles.close} onClick={onClose} aria-label="Close details">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <div className={styles.body} ref={bodyRef}>
        {detail.kind === "centre" ? (
          <>
            <h2 id={headingId} ref={headingRef} tabIndex={-1} className={styles.quote}>
              &ldquo;{detail.quote}&rdquo;
            </h2>
            <p className={styles.speaker}>{detail.speaker}</p>
          </>
        ) : (
          <h2
            id={headingId}
            ref={headingRef}
            tabIndex={-1}
            className={styles.title}
            style={detail.kind === "character" ? { color: detail.colour } : undefined}
          >
            {detail.title}
          </h2>
        )}

        {detail.kind !== "character" && (
          <Sources
            status={detail.status}
            statusLabel={detail.statusLabel}
            citation={detail.citation}
            layer={detail.kind === "telling" ? detail : undefined}
            presence={detail.kind === "telling" ? detail.vyasaPresence : null}
          />
        )}

        {detail.kind === "centre" && (
          <div className={styles.prose}>
            {detail.intro.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        )}

        {detail.kind === "centre" && onStartJourney && (
          <button type="button" className={styles.begin} onClick={onStartJourney}>
            <span className={styles.beginLabel}>
              {journeyStatus === "paused" ? "Resume the guided journey" : "Begin the guided journey"}
            </span>
            <span className={styles.beginSub}>
              A narrated path outward from this question, through the moments where duties collide
            </span>
          </button>
        )}

        {detail.kind === "character" && (
          <>
            <p className={styles.epithet}>{detail.epithet}</p>
            <Section title="Moments in story order">
              <ol className={styles.list}>
                {detail.moments.map((m, i) => (
                  <li key={m.id}>
                    <NavButton onClick={() => onNavigate(m.id)}>
                      <span className={styles.ordinal}>{i + 1}</span>
                      <span>{m.title}</span>
                    </NavButton>
                  </li>
                ))}
              </ol>
            </Section>
          </>
        )}

        {detail.kind === "moment" && (
          <>
            <Characters characters={detail.characters} onNavigate={onNavigate} />
            <p className={styles.summary}>{detail.summary}</p>
            <Lens detail={detail} onNavigate={onNavigate} />
            {detail.tellings.length > 0 && (
              <Section title="Later tellings">
                <ul className={styles.list}>
                  {detail.tellings.map((t) => (
                    <li key={t.id}>
                      <NavButton onClick={() => onNavigate(t.id)}>
                        <span className={styles.layerDot} style={{ background: t.layerColour }} aria-hidden="true" />
                        <span className={styles.navMain}>
                          <span>{t.work}</span>
                          <span className={styles.navSub}>
                            {t.layerLabel}
                            {t.vyasaPresence && presenceFlag[t.vyasaPresence] && (
                              <>, {presenceFlag[t.vyasaPresence]!.label.toLowerCase()}</>
                            )}
                          </span>
                        </span>
                      </NavButton>
                    </li>
                  ))}
                </ul>
              </Section>
            )}
            {(() => {
              const shown = new Set(detail.lens.contextRevealed.contexts.map((c) => c.id));
              const extra = detail.causes.filter((c) => !shown.has(c.id));
              return extra.length > 0 ? (
                <Section title="Also shaped by">
                  <ContextList contexts={extra} onNavigate={onNavigate} />
                </Section>
              ) : null;
            })()}
          </>
        )}

        {detail.kind === "telling" && (
          <>
            <p className={styles.summary}>{detail.summary}</p>
            <Section title="Retells">
              <NavButton onClick={() => onNavigate(detail.moment.id)}>
                <span className={styles.navMain}>
                  <span>{detail.moment.title}</span>
                  <span className={styles.navSub}>Moment in Vyasa</span>
                </span>
              </NavButton>
            </Section>
          </>
        )}

        {detail.kind === "context" && (
          <>
            <Characters characters={detail.characters} onNavigate={onNavigate} />
            <p className={styles.summary}>{detail.summary}</p>
            <Section title="Helps bring about">
              <ul className={styles.list}>
                {detail.causes.map((m) => (
                  <li key={m.id}>
                    <NavButton onClick={() => onNavigate(m.id)}>{m.title}</NavButton>
                  </li>
                ))}
              </ul>
            </Section>
          </>
        )}

        {detail.threads.length > 0 && (
          <Section title="Threads">
            <ul className={styles.list}>
              {detail.threads.map((t, i) => (
                <li key={`${t.otherId}-${t.kind}-${i}`}>
                  <NavButton onClick={() => onNavigate(t.otherId)}>
                    <span className={styles.navMain}>
                      <span className={styles.threadKind}>{threadPhrase[t.kind][t.direction]}</span>
                      <span>{t.otherTitle}</span>
                      {t.otherContext && <span className={styles.navContext}>{t.otherContext}</span>}
                      <span className={styles.navSub}>{t.note}</span>
                    </span>
                  </NavButton>
                </li>
              ))}
            </ul>
          </Section>
        )}
      </div>
    </aside>
  );
}

function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`${styles.section} ${className ?? ""}`}>
      <h3 className={styles.sectionTitle}>{title}</h3>
      {children}
    </section>
  );
}

function NavButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={styles.nav} onClick={onClick}>
      {children}
      <span className={styles.chevron} aria-hidden="true">
        &rsaquo;
      </span>
    </button>
  );
}

function Sources({
  status,
  statusLabel,
  citation,
  layer,
  presence,
}: {
  status: Status;
  statusLabel: string;
  citation: string;
  layer?: LayerInfo;
  presence: VyasaPresenceValue | null;
}) {
  const flag = presence ? presenceFlag[presence] : undefined;
  return (
    <div className={styles.sources}>
      <div className={styles.chips}>
        <span className={`${styles.chip} ${styles[`status-${status}`]}`}>
          <span className={styles.srOnly}>Status: </span>
          {statusLabel}
        </span>
        {layer && (
          <span className={`${styles.chip} ${styles.layerChip}`} style={{ borderColor: layer.layerColour, color: layer.layerColour }}>
            <span className={styles.layerDot} style={{ background: layer.layerColour }} aria-hidden="true" />
            {layer.layerLabel}
          </span>
        )}
        {flag && <span className={`${styles.chip} ${flag.className}`}>{flag.label}</span>}
      </div>
      <p className={styles.citation}>
        <span className={styles.citationLabel}>Source</span> {citation}
      </p>
      {status === "verify" && (
        <p className={styles.unverified}>Unverified: not yet checked against the source by a person.</p>
      )}
    </div>
  );
}

function Characters({ characters, onNavigate }: { characters: CharacterRef[]; onNavigate: (id: string) => void }) {
  return (
    <ul className={styles.people} aria-label="Characters">
      {characters.map((c) => (
        <li key={c.id}>
          <button type="button" className={styles.person} onClick={() => onNavigate(c.id)}>
            <span className={styles.personDot} style={{ background: c.colour }} aria-hidden="true" />
            {c.name}
          </button>
        </li>
      ))}
    </ul>
  );
}

function ContextList({ contexts, onNavigate }: { contexts: ContextRef[]; onNavigate: (id: string) => void }) {
  return (
    <ul className={styles.contextList}>
      {contexts.map((c) => (
        <li key={c.id}>
          <button type="button" className={styles.contextButton} onClick={() => onNavigate(c.id)}>
            <span className={styles.contextKind}>{c.kindLabel}</span>
            {c.title}
          </button>
        </li>
      ))}
    </ul>
  );
}

function DutyCard({ label, duty, tone }: { label: string; duty: DutyView; tone: "invoked" | "competing" }) {
  return (
    <div className={`${styles.duty} ${styles[tone]}`}>
      <p className={styles.dutyLabel}>{label}</p>
      <p className={styles.dutyKind}>{duty.kindLabel}</p>
      <p className={styles.dutyNote}>{duty.note}</p>
    </div>
  );
}

function Lens({
  detail,
  onNavigate,
}: {
  detail: Extract<NodeDetail, { kind: "moment" }>;
  onNavigate: (id: string) => void;
}) {
  const l = detail.lens;
  return (
    <section className={styles.lens} aria-label="Dharma lens">
      <h3 className={styles.sectionTitle}>Dharma lens</h3>
      <div className={styles.duties}>
        <DutyCard label="Duty invoked" duty={l.dutyInvoked} tone="invoked" />
        <span className={styles.versus} aria-hidden="true">
          against
        </span>
        <DutyCard label="Competing duty" duty={l.competingDuty} tone="competing" />
      </div>

      <dl className={styles.facts}>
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
              <ContextList contexts={l.contextRevealed.contexts} onNavigate={onNavigate} />
            )}
          </dd>
        </div>
        <div>
          <dt>Consequence</dt>
          <dd>{l.consequence}</dd>
        </div>
      </dl>

      <div className={`${styles.stance} ${styles[`stance-${l.stance.value}`]}`}>
        <h3 className={styles.sectionTitle}>How the text treats it</h3>
        <p className={styles.stanceBadge}>
          <span className={styles.stanceMark} aria-hidden="true" />
          {l.stance.label}
        </p>
        <p className={styles.stanceExplain}>{stanceExplain[l.stance.value]}</p>
        <p className={styles.stanceNote}>{l.stance.note}</p>
      </div>
    </section>
  );
}
