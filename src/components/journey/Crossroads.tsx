"use client";

import { useId } from "react";
import type { Choice, Crossroads as CrossroadsData } from "@/lib/journey";
import styles from "./Crossroads.module.css";

interface Props {
  crossroads: CrossroadsData;
  /** The viewer's judgement, once made. The signs stay, with the chosen way marked. */
  choice: Choice | null;
  onDecide: (choice: Choice) => void;
}

/**
 * The crossroads: the one place the sky imagery appears. A deep blue night, crayon
 * clouds and stars, and a signpost drawn in dotted lines whose two arms are the two
 * duties pulling against each other. At its foot, a third way: Bhishma's answer.
 * Every sign is a real button; the drawing behind them is decoration.
 */
export function Crossroads({ crossroads, choice, onDecide }: Props) {
  const questionId = useId();
  const filterId = `crayon-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const decided = choice !== null;
  const sign = (which: Choice) =>
    `${styles.sign} ${decided ? (choice === which ? styles.chosen : styles.notChosen) : ""}`;

  return (
    <div
      className={`${styles.crossroads} ${decided ? styles.decided : ""}`}
      role="group"
      aria-labelledby={questionId}
    >
      <Sky filterId={filterId} />
      <p id={questionId} className={styles.question}>
        {decided ? (
          <>
            <span className={styles.kicker}>Your judgement</span>
            {choice === "subtle"
              ? "You left it open: the way is subtle."
              : `You leaned toward ${choice === "invoked" ? crossroads.invoked.kindLabel : crossroads.competing.kindLabel}.`}
          </>
        ) : (
          <>
            <span className={styles.kicker}>A crossroads for {crossroads.character.name}</span>
            Which duty should weigh more here?
          </>
        )}
      </p>

      <div className={styles.post} aria-hidden="true" />

      <div className={styles.signs}>
        <button
          type="button"
          className={`${sign("invoked")} ${styles.left}`}
          onClick={() => onDecide("invoked")}
          disabled={decided}
          aria-pressed={choice === "invoked"}
        >
          <SignBoard direction="left" />
          <span className={styles.signLabel}>Duty invoked</span>
          <span className={styles.signKind}>{crossroads.invoked.kindLabel}</span>
          <span className={styles.signNote}>{crossroads.invoked.note}</span>
        </button>
        <button
          type="button"
          className={`${sign("competing")} ${styles.right}`}
          onClick={() => onDecide("competing")}
          disabled={decided}
          aria-pressed={choice === "competing"}
        >
          <SignBoard direction="right" />
          <span className={styles.signLabel}>Competing duty</span>
          <span className={styles.signKind}>{crossroads.competing.kindLabel}</span>
          <span className={styles.signNote}>{crossroads.competing.note}</span>
        </button>
        <button
          type="button"
          className={`${sign("subtle")} ${styles.stone}`}
          onClick={() => onDecide("subtle")}
          disabled={decided}
          aria-pressed={choice === "subtle"}
        >
          <span className={styles.stoneText}>I cannot decide: the way is subtle</span>
        </button>
      </div>
    </div>
  );
}

/** An arrow-shaped board outlined in dots. Stretches with the button; the stroke does not. */
function SignBoard({ direction }: { direction: "left" | "right" }) {
  const d =
    direction === "left"
      ? "M 8 50 L 22 3 L 197 3 L 197 97 L 22 97 Z"
      : "M 192 50 L 178 3 L 3 3 L 3 97 L 178 97 Z";
  return (
    <svg className={styles.board} viewBox="0 0 200 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path d={d} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

/**
 * Flat night sky with clouds and stars in a crayon hand: a turbulence filter roughens
 * every edge, and short hatching strokes fill the clouds the way wax fills paper.
 */
function Sky({ filterId }: { filterId: string }) {
  const crayon = `url(#${filterId})`;
  return (
    <svg className={styles.sky} viewBox="0 0 400 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <filter id={filterId} x="-10%" y="-10%" width="120%" height="120%">
          <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="7" result="noise" />
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="3.2" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </defs>
      <g filter={crayon}>
        {/* clouds: a soft body, then hatching and an outline in wax. Kept to the edges,
            clear of the question and the signs. */}
        <g className={styles.cloud}>
          <path d="M-14 34 q6 -20 26 -14 q10 -16 30 -6 q16 -4 20 10 q12 2 8 12 h-80 z" />
          <path className={styles.hatch} d="M-4 40 l10 -10 M10 42 l14 -14 M26 42 l14 -14 M42 42 l12 -12 M56 42 l8 -8" />
        </g>
        <g className={styles.cloud}>
          <path d="M318 286 q4 -16 22 -12 q8 -14 26 -6 q16 -4 20 10 q14 2 10 12 q-2 6 -12 6 h-62 q-12 -2 -4 -10 z" />
          <path className={styles.hatch} d="M328 292 l8 -8 M338 294 l12 -12 M352 294 l14 -14 M366 294 l12 -12 M380 294 l8 -8" />
        </g>
        <g className={styles.cloud}>
          <path d="M-20 262 q6 -18 26 -12 q10 -14 28 -4 q16 -2 18 12 q12 4 6 12 h-72 q-12 -2 -6 -8 z" />
          <path className={styles.hatch} d="M-10 266 l10 -10 M4 268 l12 -12 M18 268 l12 -12 M32 268 l10 -10" />
        </g>
        {/* stars */}
        <g className={styles.star}>
          <path d="M376 14 l3 8 l8 1 l-6 5 l2 8 l-7 -4 l-7 4 l2 -8 l-6 -5 l8 -1 z" />
          <path d="M18 160 l2 6 l6 1 l-5 4 l2 6 l-5 -3 l-5 3 l2 -6 l-5 -4 l6 -1 z" />
          <path d="M384 128 l2 5 l5 1 l-4 3 l1 5 l-4 -2 l-4 2 l1 -5 l-4 -3 l5 -1 z" />
          <path d="M110 288 l2 5 l5 1 l-4 3 l1 5 l-4 -2 l-4 2 l1 -5 l-4 -3 l5 -1 z" />
        </g>
        <g className={styles.speck}>
          <circle cx="96" cy="10" r="1.4" />
          <circle cx="10" cy="104" r="1.4" />
          <circle cx="300" cy="8" r="1.2" />
          <circle cx="392" cy="214" r="1.5" />
          <circle cx="250" cy="294" r="1.3" />
          <circle cx="386" cy="70" r="1.2" />
          <circle cx="12" cy="214" r="1.4" />
        </g>
      </g>
    </svg>
  );
}
