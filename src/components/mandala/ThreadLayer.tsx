import { memo, type CSSProperties } from "react";
import type { ThreadPath } from "@/lib/layout";

interface Props {
  threads: readonly ThreadPath[];
  selected: string | null;
}

/**
 * Widths and dashes are given in screen pixels and multiplied by --u, the world
 * units per pixel at the current zoom step (set on the surface by Mandala once per
 * step). That keeps threads fine at every zoom like a non-scaling stroke, without
 * its cost: non-scaling dashed strokes repaint far slower during camera moves.
 */
function strokeStyle(t: ThreadPath): CSSProperties {
  const u = (n: number | string) => `calc(${n} * var(--u, 1))`;
  return {
    strokeWidth: u(t.style.width),
    strokeDasharray: t.style.dash ? t.style.dash.split(/\s+/).map(u).join(" ") : undefined,
  };
}

/**
 * Cross-threads (where lives meet) and context threads (vows, curses, boons reaching
 * the moments they shape). Drawn under the node marks. When a node is selected, its
 * threads come forward and the rest fade back.
 */
export const ThreadLayer = memo(function ThreadLayer({ threads, selected }: Props) {
  const touches = (t: ThreadPath) => selected !== null && (t.from === selected || t.to === selected);
  const anyActive = selected !== null && threads.some(touches);
  return (
    <g className={`threads${anyActive ? " has-active" : ""}`} aria-hidden="true">
      {threads.map((t) => (
        <path
          key={t.id}
          className={`thread thread--${t.category}${touches(t) ? " is-active" : ""}`}
          d={t.d}
          stroke={t.style.colour}
          style={strokeStyle(t)}
        />
      ))}
    </g>
  );
});
