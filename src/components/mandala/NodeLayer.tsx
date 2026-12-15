import { memo } from "react";
import { hitRadius, labelStep, type LabelPlan, type Layout, type LayoutNode } from "@/lib/layout";
import type { NodeDetails } from "./types";

interface Props {
  layout: Layout;
  details: NodeDetails;
  ids: ReadonlySet<string> | null;
  selected: string | null;
  /** The guided journey's current stop, marked like a selection. */
  current: string | null;
  /** Context nodes the journey has lit. */
  lit: ReadonlySet<string>;
  /** Each label's side and the smallest zoom at which it shows; see planLabels. */
  labels: LabelPlan;
  register: (id: string, el: HTMLButtonElement | null) => void;
  onSelect: (id: string) => void;
  onFocusNode: (id: string) => void;
}

/**
 * One real button per rendered node, placed at its world position inside the
 * camera-transformed overlay. DOM order follows reading order, so native Tab order
 * matches the custom Tab handling in Mandala.
 */
export const NodeLayer = memo(function NodeLayer({
  layout,
  details,
  ids,
  selected,
  current,
  lit,
  labels,
  register,
  onSelect,
  onFocusNode,
}: Props) {
  return (
    <>
      {layout.nodes.map((n) =>
        ids && !ids.has(n.id) ? null : (
          <NodeButton
            key={n.id}
            node={n}
            side={labels.side[n.id] ?? n.labelSide}
            minStep={labelStep(labels.zoom[n.id] ?? 0)}
            ariaLabel={details[n.id]?.ariaLabel ?? n.label}
            selected={selected === n.id}
            current={current === n.id}
            lit={lit.has(n.id)}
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

interface ButtonProps {
  node: LayoutNode;
  side: Side;
  /** Zoom step from which the label shows; -1 for always (centre and names). */
  minStep: number;
  ariaLabel: string;
  selected: boolean;
  current: boolean;
  lit: boolean;
  register: Props["register"];
  onSelect: Props["onSelect"];
  onFocusNode: Props["onFocusNode"];
}

const NodeButton = memo(function NodeButton({
  node: n,
  side,
  minStep,
  ariaLabel,
  selected,
  current,
  lit,
  register,
  onSelect,
  onFocusNode,
}: ButtonProps) {
  const r = hitRadius(n);
  return (
    <button
      ref={(el) => register(n.id, el)}
      type="button"
      className={`node node--${n.kind}${selected || current ? " is-selected" : ""}${current ? " is-journey" : ""}${lit ? " is-lit" : ""}`}
      data-node-id={n.id}
      aria-label={ariaLabel}
      aria-expanded={selected}
      aria-controls={selected ? "detail-panel" : undefined}
      style={{ left: n.x - r, top: n.y - r, width: r * 2, height: r * 2, color: n.colour }}
      onClick={() => onSelect(n.id)}
      onFocus={() => onFocusNode(n.id)}
    >
      <span
        className={`node__label node__label--${side}`}
        data-min-step={minStep >= 0 ? minStep : undefined}
        aria-hidden="true"
      >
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
      {lines.map((l, i) => (
        <span key={l} className="centre-line">
          {i > 0 && " "}
          {l}
        </span>
      ))}
    </>
  );
}
