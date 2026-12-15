import { memo, useMemo } from "react";
import type { Layout, LayoutNode } from "@/lib/layout";
import type { NodeDetails } from "./types";

interface Props {
  layout: Layout;
  details: NodeDetails;
  ids: ReadonlySet<string> | null;
  selected: string | null;
  register: (id: string, el: HTMLButtonElement | null) => void;
  onSelect: (id: string) => void;
  onFocusNode: (id: string) => void;
}

/**
 * One real button per rendered node, placed at its world position inside the
 * camera-transformed overlay. DOM order follows reading order, so native Tab order
 * matches the custom Tab handling in Mandala.
 */
export const NodeLayer = memo(function NodeLayer({ layout, details, ids, selected, register, onSelect, onFocusNode }: Props) {
  const sides = useMemo(() => labelSides(layout.nodes), [layout.nodes]);
  return (
    <>
      {layout.nodes.map((n) =>
        ids && !ids.has(n.id) ? null : (
          <NodeButton
            key={n.id}
            node={n}
            side={sides.get(n.id) ?? n.labelSide}
            ariaLabel={details[n.id]?.ariaLabel ?? n.label}
            selected={selected === n.id}
            register={register}
            onSelect={onSelect}
            onFocusNode={onFocusNode}
          />
        ),
      )}
    </>
  );
});

type Side = LayoutNode["labelSide"];

/**
 * Label placement tuned for legibility on top of the layout's default:
 * - moment labels sit beside their mark unless the moment is almost straight above
 *   or below the centre, since neighbours near 12 and 6 o'clock are too close for
 *   stacked labels;
 * - a telling straight outward from a side-labelled moment puts its label above or
 *   below its dot, so it does not run into the moment's label.
 */
function labelSides(nodes: readonly LayoutNode[]): Map<string, Side> {
  const sides = new Map<string, Side>();
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const vertical = (a: number): Side => (Math.cos(a) > 0 ? "top" : "bottom");
  for (const n of nodes) {
    if (n.kind === "moment") {
      const s = Math.sin(n.angle);
      sides.set(n.id, Math.abs(s) < 0.12 ? vertical(n.angle) : s > 0 ? "right" : "left");
    }
  }
  for (const n of nodes) {
    if (n.kind !== "telling") continue;
    const parent = n.parent ? byId.get(n.parent) : undefined;
    const parentSide = parent ? sides.get(parent.id) : undefined;
    const sideways = n.labelSide === "left" || n.labelSide === "right";
    const inLine = parent && Math.abs(n.angle - parent.angle) < 0.03;
    sides.set(n.id, sideways && inLine && parentSide === n.labelSide ? vertical(n.angle) : n.labelSide);
  }
  return sides;
}

/** Hit radius in world units: a little larger than the mark so it is easy to press. */
function hitRadius(n: LayoutNode): number {
  if (n.kind === "centre") return n.size;
  if (n.kind === "character") return 30;
  return n.size + 6;
}

interface ButtonProps {
  node: LayoutNode;
  side: Side;
  ariaLabel: string;
  selected: boolean;
  register: Props["register"];
  onSelect: Props["onSelect"];
  onFocusNode: Props["onFocusNode"];
}

const NodeButton = memo(function NodeButton({ node: n, side, ariaLabel, selected, register, onSelect, onFocusNode }: ButtonProps) {
  const r = hitRadius(n);
  return (
    <button
      ref={(el) => register(n.id, el)}
      type="button"
      className={`node node--${n.kind}${selected ? " is-selected" : ""}`}
      data-node-id={n.id}
      aria-label={ariaLabel}
      aria-expanded={selected}
      aria-controls={selected ? "detail-panel" : undefined}
      style={{ left: n.x - r, top: n.y - r, width: r * 2, height: r * 2, color: n.colour }}
      onClick={() => onSelect(n.id)}
      onFocus={() => onFocusNode(n.id)}
    >
      <span className={`node__label node__label--${side}`} aria-hidden="true">
        {n.kind === "centre" ? <CentreQuote text={n.label} /> : n.label}
      </span>
    </button>
  );
});

/** Breaks the centre quote into short, balanced lines that sit inside the disk. */
function CentreQuote({ text }: { text: string }) {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  const per = Math.ceil(words.length / 3);
  for (let i = 0; i < words.length; i += per) lines.push(words.slice(i, i + per).join(" "));
  return (
    <>
      {lines.map((l) => (
        <span key={l} className="centre-line">
          {l}
        </span>
      ))}
    </>
  );
}
