"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import {
  isDeciding,
  judgements,
  shownLayers,
  type Choice,
  type JourneyLayer,
  type JourneyState,
  type JourneyStopView,
  type JourneyView,
} from "@/lib/journey";
import type { Status } from "@/lib/schema";
import detail from "../detail/DetailPanel.module.css";
import { Crossroads } from "./Crossroads";
import styles from "./JourneyPanel.module.css";

export interface JourneyPanelProps {
  journey: JourneyView;
  state: JourneyState;
  onDecide: (choice: Choice) => void;
  onNext: () => void;
  onPrev: () => void;
  onRevealAll: () => void;
  onGoto: (index: number) => void;
  /** Leave the journey for free exploration; it can be resumed where it stopped. */
  onPause: () => void;
  onExit: () => void;
  onRestart: () => void;
  /** Open a node in the detail panel (pauses the journey). */
  onOpenNode: (id: string) => void;
}

const EASE = [0.22, 1, 0.36, 1] as const;

/**
 * The guided journey's panel. It takes the same place as the detail panel, so the
 * wheel stays usable beside it. Each stop opens with its narration; a crossroads
 * stop then waits for the viewer's judgement before any layer of the dharma lens
 * unfolds, one layer at a time.
 */
export function JourneyPanel(props: JourneyPanelProps) {
  const { journey, state, onPause } = props;
  const headingId = useId();
  const eyebrowId = useId();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !e.defaultPrevented) {
        e.preventDefault();
        onPause();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onPause]);

  const done = state.status === "done";
  const stop = journey.stops[state.index];

  return (
    <section id="journey-panel" className={`${detail.panel} ${styles.panel}`} aria-labelledby={`${eyebrowId} ${headingId}`}>
      <header className={`${detail.header} ${styles.header}`}>
        <div className={styles.headMain}>
          <p id={eyebrowId} className={detail.eyebrow}>
            Guided journey{" "}
            <span className={styles.count}>
              {done ? "The end" : `Stop ${state.index + 1} of ${journey.stops.length}`}
            </span>
          </p>
          <Progress {...props} />
        </div>
        <button
          type="button"
          className={detail.close}
          onClick={onPause}
          aria-label="Leave the journey. You can resume it from the toolbar."
          title="Leave the journey"
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      </header>
      {done ? (
        <Summary key="summary" {...props} headingId={headingId} />
      ) : (
        <Stop key={stop.id} {...props} stop={stop} headingId={headingId} />
      )}
    </section>
  );
}

/** One dot per stop. Visited stops can be revisited; the current one is marked. */
function Progress({ journey, state, onGoto }: JourneyPanelProps) {
  const furthest = Math.max(state.index, ...journey.stops.map((s, i) => (state.revealed[s.id] !== undefined ? i : 0)));
  return (
    <ol className={styles.progress} aria-label="Journey stops">
      {journey.stops.map((s, i) => {
        const current = state.status !== "done" && i === state.index;
        const visited = i <= furthest;
        return (
          <li key={s.id}>
            <button
              type="button"
              className={`${styles.dot} ${current ? styles.dotCurrent : visited ? styles.dotVisited : ""} ${s.crossroads ? styles.dotCrossroads : ""}`}
              onClick={() => onGoto(i)}
              aria-current={current ? "step" : undefined}
              aria-label={`Stop ${i + 1}: ${s.title}${s.crossroads ? ", a crossroads" : ""}${visited ? "" : ", not yet visited"}`}
              title={s.title}
            />
          </li>
        );
      })}
    </ol>
  );
}

function Stop({
  journey,
  state,
  stop,
  headingId,
  onDecide,
  onNext,
  onPrev,
  onRevealAll,
  onOpenNode,
}: JourneyPanelProps & { stop: JourneyStopView; headingId: string }) {
  const reduced = useReducedMotion() ?? false;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const layerRefs = useRef<(HTMLHeadingElement | null)[]>([]);
  const sectionRefs = useRef<(HTMLElement | null)[]>([]);
  /** Set when the viewer decides: focus then moves to the first revealed layer. */
  const focusAfterDecide = useRef(false);

  const deciding = isDeciding(stop, state);
  const shown = shownLayers(stop, state);
  const choice = state.choices[stop.id] ?? null;
  const last = state.index === journey.stops.length - 1;
  const next = journey.stops[state.index + 1];

  // A new stop starts at the top, with focus on its title so screen readers begin there.
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  // After a judgement the crossroads buttons are disabled; move focus to what it revealed.
  useEffect(() => {
    if (!focusAfterDecide.current || choice === null) return;
    focusAfterDecide.current = false;
    const el = layerRefs.current[0];
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "nearest", behavior: reduced ? "auto" : "smooth" });
  }, [choice, reduced]);

  // Keep the newest layer in view as the reveal goes on.
  const prevShown = useRef(shown);
  useEffect(() => {
    if (shown > prevShown.current) {
      // The whole new layer, or its top when it is taller than the panel.
      const el = sectionRefs.current[shown - 1];
      const body = bodyRef.current;
      if (el && body) {
        const fits = el.offsetHeight < body.clientHeight;
        el.scrollIntoView({ block: fits ? "nearest" : "start", behavior: reduced ? "auto" : "smooth" });
      }
    }
    prevShown.current = shown;
  }, [shown, reduced]);

  // "Show all" leaves the footer once everything is out, so focus would drop to the
  // page. Send it to the first layer it revealed instead.
  const focusLayer = useRef<number | null>(null);
  useEffect(() => {
    const i = focusLayer.current;
    if (i === null) return;
    focusLayer.current = null;
    const el = layerRefs.current[i];
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" });
  }, [shown, reduced]);

  const revealAll = () => {
    focusLayer.current = shown;
    onRevealAll();
  };

  const decide = (c: Choice) => {
    focusAfterDecide.current = true;
    onDecide(c);
  };

  const primary = deciding
    ? null
    : shown < stop.layers.length
      ? { label: "Reveal", sub: stop.layers[shown].title }
      : last
        ? { label: "Finish the journey", sub: "See your crossroads together" }
        : { label: "Next stop", sub: next.title };

  return (
    <>
      <div className={`${detail.body} ${styles.body}`} ref={bodyRef}>
        <p className={styles.narration}>{stop.narration}</p>
        <p className={styles.stopEyebrow}>
          <span className={styles.accent} style={{ background: stop.accent }} aria-hidden="true" />
          {stop.eyebrow}
        </p>
        <h2
          id={headingId}
          ref={headingRef}
          tabIndex={-1}
          className={stop.kind === "centre" ? detail.quote : detail.title}
        >
          {stop.kind === "centre" ? <>&ldquo;{stop.title}&rdquo;</> : stop.title}
        </h2>

        {stop.crossroads && <Crossroads crossroads={stop.crossroads} choice={choice} onDecide={decide} />}

        <div className={styles.layers}>
          {stop.layers.slice(0, shown).map((layer, i) => (
            <motion.section
              key={layer.key}
              ref={(el) => {
                sectionRefs.current[i] = el;
              }}
              className={styles.layer}
              initial={reduced ? false : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: EASE }}
              aria-labelledby={`${headingId}-layer-${i}`}
            >
              {stop.layers.length > 1 && (
                <h3
                  id={`${headingId}-layer-${i}`}
                  ref={(el) => {
                    layerRefs.current[i] = el;
                  }}
                  tabIndex={-1}
                  className={styles.layerTitle}
                >
                  <span className={styles.layerNo} aria-hidden="true">
                    {i + 1}
                  </span>
                  {layer.title}
                </h3>
              )}
              <LayerBody layer={layer} stop={stop} choice={choice} onOpenNode={onOpenNode} />
            </motion.section>
          ))}
        </div>

        <p className="visually-hidden" aria-live="polite">
          {deciding ? "" : shown > 1 ? `Revealed: ${stop.layers[shown - 1].title}` : ""}
        </p>
      </div>

      <footer className={styles.footer}>
        <button type="button" className={styles.back} onClick={onPrev} disabled={state.index === 0}>
          Back
        </button>
        {deciding ? (
          <p className={styles.hint}>Choose a way at the crossroads to go on.</p>
        ) : (
          <>
            {shown < stop.layers.length && stop.layers.length > 2 && (
              <button type="button" className={styles.skip} onClick={revealAll}>
                Show all
              </button>
            )}
            {primary && (
              <button type="button" className={styles.primary} onClick={onNext}>
                <span className={styles.primaryLabel}>{primary.label}</span>
                <span className={styles.primarySub}>{primary.sub}</span>
              </button>
            )}
          </>
        )}
      </footer>
    </>
  );
}

function LayerBody({
  layer,
  stop,
  choice,
  onOpenNode,
}: {
  layer: JourneyLayer;
  stop: JourneyStopView;
  choice: Choice | null;
  onOpenNode: (id: string) => void;
}) {
  switch (layer.key) {
    case "intro":
      return (
        <>
          <p className={detail.speaker}>{layer.speaker}</p>
          <Sources status={layer.status} statusLabel={layer.statusLabel} citation={layer.citation} />
          <div className={detail.prose}>
            {layer.paragraphs.map((p, i) => (
              <p key={i}>{p}</p>
            ))}
          </div>
        </>
      );
    case "summary":
      return (
        <>
          {layer.status && layer.statusLabel && layer.citation && (
            <Sources status={layer.status} statusLabel={layer.statusLabel} citation={layer.citation} />
          )}
          <p className={detail.summary}>{layer.text}</p>
          {stop.kind !== "centre" && (
            <OpenButton onClick={() => onOpenNode(stop.nodeId)}>Open its threads and full details</OpenButton>
          )}
        </>
      );
    case "happened":
      return (
        <>
          <Sources status={layer.status} statusLabel={layer.statusLabel} citation={layer.citation} />
          <p className={detail.summary}>{layer.summary}</p>
          <p className={styles.action}>
            <span className={styles.factLabel}>The action</span>
            {layer.action}
          </p>
        </>
      );
    case "intent":
    case "consequence":
      return <p className={detail.summary}>{layer.text}</p>;
    case "context":
      return (
        <>
          <p className={detail.summary}>{layer.text}</p>
          {layer.contexts.length > 0 && (
            <>
              <p className={styles.wheelNote}>Lit on the wheel, in the outer ring:</p>
              <ul className={detail.contextList}>
                {layer.contexts.map((c) => (
                  <li key={c.id}>
                    <button type="button" className={detail.contextButton} onClick={() => onOpenNode(c.id)}>
                      <span className={detail.contextKind}>{c.kindLabel}</span>
                      {c.title}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      );
    case "stance": {
      const x = stop.crossroads;
      return (
        <>
          <div className={`${detail.stance} ${detail[`stance-${layer.value}`]} ${styles.stance}`}>
            <p className={detail.stanceBadge}>
              <span className={detail.stanceMark} aria-hidden="true" />
              {layer.label}
            </p>
            <p className={detail.stanceExplain}>{layer.explain}</p>
            <p className={detail.stanceNote}>{layer.note}</p>
          </div>
          {x && choice && (
            <p className={styles.compare}>
              <span className={styles.factLabel}>Your judgement</span>
              {choice === "subtle"
                ? "You left it open, as Bhishma did."
                : `You leaned toward ${choice === "invoked" ? x.invoked.kindLabel : x.competing.kindLabel}.`}
            </p>
          )}
          {layer.tellings.length > 0 && (
            <div className={styles.tellings}>
              <p className={styles.factLabel}>Retold later</p>
              <ul className={styles.tellingList}>
                {layer.tellings.map((t) => (
                  <li key={t.id}>
                    <button type="button" className={styles.telling} onClick={() => onOpenNode(t.id)}>
                      <span className={detail.layerDot} style={{ background: t.layerColour }} aria-hidden="true" />
                      <span>
                        {t.work}
                        <span className={styles.tellingLayer}>
                          {t.layerLabel}
                          {t.vyasaPresence === "absent" ? ", not in Vyasa" : ""}
                          {t.vyasaPresence === "vulgate-only" ? ", vulgate only" : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      );
    }
  }
}

function Summary({
  journey,
  state,
  headingId,
  onGoto,
  onExit,
  onRestart,
  onPrev,
}: JourneyPanelProps & { headingId: string }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);
  const rows = judgements(journey.stops, state);
  const indexOf = new Map(journey.stops.map((s, i) => [s.id, i]));
  return (
    <>
      <div className={`${detail.body} ${styles.body}`}>
        <p className={styles.narration}>The journey ends where it began, with a question that stays subtle.</p>
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className={detail.title}>
          Your crossroads
        </h2>
        <p className={detail.summary}>
          How you judged each moment, beside how the text treats it. There is no score: where the epic leaves a
          question open, so does this page.
        </p>
        <ol className={styles.rows}>
          {rows.map((r) => (
            <li key={r.stopId} className={styles.row}>
              <button type="button" className={styles.rowButton} onClick={() => onGoto(indexOf.get(r.stopId) ?? 0)}>
                <span className={styles.rowTitle}>
                  <span className={styles.accent} style={{ background: r.character.colour }} aria-hidden="true" />
                  {r.title}
                </span>
                <span className={styles.rowLine}>
                  <span className={styles.factLabel}>You</span>
                  {r.choice === null
                    ? "Not yet judged"
                    : r.leanedToward
                      ? `Leaned toward ${r.leanedToward.kindLabel}`
                      : "Left it open"}
                </span>
                <span className={styles.rowLine}>
                  <span className={styles.factLabel}>The text</span>
                  <span className={`${styles.miniStance} ${detail[`stance-${r.stance.value}`]}`}>
                    <span className={detail.stanceMark} aria-hidden="true" />
                    {r.stance.label}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      </div>
      <footer className={styles.footer}>
        <button type="button" className={styles.back} onClick={onPrev}>
          Back
        </button>
        <button type="button" className={styles.skip} onClick={onRestart}>
          Walk it again
        </button>
        <button type="button" className={styles.primary} onClick={onExit}>
          <span className={styles.primaryLabel}>Explore freely</span>
          <span className={styles.primarySub}>The whole wheel is open</span>
        </button>
      </footer>
    </>
  );
}

function Sources({ status, statusLabel, citation }: { status: Status; statusLabel: string; citation: string }) {
  return (
    <div className={detail.sources}>
      <div className={detail.chips}>
        <span className={`${detail.chip} ${detail[`status-${status}`]}`}>
          <span className={detail.srOnly}>Status: </span>
          {statusLabel}
        </span>
      </div>
      <p className={detail.citation}>
        <span className={detail.citationLabel}>Source</span> {citation}
      </p>
      {status === "verify" && (
        <p className={detail.unverified}>Unverified: not yet checked against the source by a person.</p>
      )}
    </div>
  );
}

function OpenButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" className={styles.open} onClick={onClick}>
      {children}
      <span aria-hidden="true"> &rsaquo;</span>
    </button>
  );
}
