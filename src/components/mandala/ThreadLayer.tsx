import { memo } from "react";
import type { ThreadPath } from "@/lib/layout";

interface Props {
  threads: readonly ThreadPath[];
  selected: string | null;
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
          strokeWidth={t.style.width}
          strokeDasharray={t.style.dash ?? undefined}
        />
      ))}
    </g>
  );
});
