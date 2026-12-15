import { memo } from "react";
import { polar, type Layout, type LayoutLink, type LayoutNode } from "@/lib/layout";

interface Props {
  layout: Layout;
  nodeById: ReadonlyMap<string, LayoutNode>;
  ids: ReadonlySet<string> | null;
  links: readonly LayoutLink[];
  selected: string | null;
  /** Context nodes lit by the guided journey. */
  lit?: ReadonlySet<string>;
}

/**
 * Spokes, telling links and node marks for the nodes currently in view. Labels and
 * hit areas live in the HTML overlay (NodeLayer); this layer is purely visual.
 */
/** Rounded so server and client maths render identical attributes. */
const r2 = (v: number) => Math.round(v * 100) / 100;

export const WheelMarks = memo(function WheelMarks({ layout, nodeById, ids, links, selected, lit }: Props) {
  const nodes = ids ? layout.nodes.filter((n) => ids.has(n.id)) : layout.nodes;
  const sel = selected ? nodeById.get(selected) : undefined;
  return (
    <g className="wheel-marks" aria-hidden="true">
      {links.map((l) => {
        const a = nodeById.get(l.from);
        const b = nodeById.get(l.to);
        if (!a || !b) return null;
        if (l.kind === "spoke") {
          // A radial line from the outer edge of the band to the moment.
          const s = polar(layout.rings.bandOuter, b.angle);
          const e = polar(b.r - b.size, b.angle);
          return <line key={`${l.from}-${l.to}`} className="spoke" x1={r2(s.x)} y1={r2(s.y)} x2={r2(e.x)} y2={r2(e.y)} />;
        }
        return (
          <line
            key={`${l.from}-${l.to}`}
            className="telling-link"
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke={b.colour}
          />
        );
      })}
      {nodes.map((n) => {
        if (n.kind === "moment") {
          return <circle key={n.id} className="mark mark--moment" cx={n.x} cy={n.y} r={n.size} />;
        }
        if (n.kind === "telling") {
          return <circle key={n.id} className="mark mark--telling" cx={n.x} cy={n.y} r={n.size} fill={n.colour} />;
        }
        if (n.kind === "context") {
          return <rect key={n.id} className="mark mark--context" x={r2(n.x - n.size)} y={r2(n.y - n.size)} width={n.size * 2} height={n.size * 2} transform={`rotate(45 ${r2(n.x)} ${r2(n.y)})`} fill={n.colour} />;
        }
        return null;
      })}
      {lit &&
        [...lit].map((id) => {
          const n = nodeById.get(id);
          return n ? <circle key={`lit-${id}`} className="mark mark--lit" cx={n.x} cy={n.y} r={n.size + 9} /> : null;
        })}
      {sel && sel.kind !== "centre" && sel.kind !== "character" && (
        <circle className="mark mark--selected" cx={sel.x} cy={sel.y} r={sel.size + 7} />
      )}
    </g>
  );
});
