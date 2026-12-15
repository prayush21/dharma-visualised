import { memo } from "react";

interface Props {
  /** One SVG path per leg (see journeyLegs); null where a leg starts and ends at one point. */
  legs: readonly (string | null)[];
  /** Stop positions in world coordinates, in journey order. */
  points: readonly { x: number; y: number }[];
  /** Current stop index; legs before it are walked, the rest are still ahead. */
  index: number;
  /** Past the last stop: every leg has been walked. */
  done: boolean;
}

/**
 * The narrated path drawn on the wheel: legs already walked in solid vermilion,
 * the road ahead in faint dots, and a small marker at every stop.
 */
export const JourneyPath = memo(function JourneyPath({ legs, points, index, done }: Props) {
  return (
    <g className="journey-path" aria-hidden="true">
      {legs.map((d, i) =>
        d ? <path key={i} className={`journey-leg${done || i < index ? " is-walked" : ""}`} d={d} /> : null,
      )}
      {points.map((p, i) => (
        <circle
          key={i}
          className={`journey-stop${!done && i === index ? " is-current" : done || i < index ? " is-walked" : ""}`}
          cx={p.x}
          cy={p.y}
          r={4}
        />
      ))}
    </g>
  );
});
