"use client";

import type { Ref } from "react";
import type { NodeDetail } from "./types";

interface Props {
  nodeId: string;
  detail: NodeDetail | undefined;
  onClose: () => void;
  ref?: Ref<HTMLElement>;
}

const KIND_LABEL: Record<NodeDetail["kind"], string> = {
  centre: "Introduction",
  character: "Character",
  moment: "Moment",
  telling: "Telling",
};

/**
 * A short info card for the selected node. Kept separate from the canvas so the
 * milestone 3 DetailPanel can replace it with the same `{nodeId, onClose}` props.
 */
export function NodeCard({ nodeId, detail, onClose, ref }: Props) {
  if (!detail) return null;
  return (
    <aside
      ref={ref}
      id="node-card"
      className={`node-card node-card--${detail.kind}`}
      aria-labelledby="node-card-title"
      tabIndex={-1}
      data-node={nodeId}
      style={{ borderTopColor: detail.accent }}
    >
      <p className="node-card__kind" style={{ color: detail.accent }}>
        {KIND_LABEL[detail.kind]}
      </p>
      <h2 id="node-card-title" className="node-card__title">
        {detail.title}
      </h2>
      {detail.meta && <p className="node-card__meta">{detail.meta}</p>}
      <div className="node-card__body">
        {detail.paragraphs.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </div>
      {(detail.citation || detail.statusLabel || detail.flag) && (
        <p className="node-card__cite">
          {detail.flag && <em>{detail.flag} </em>}
          {detail.citation}
          {detail.statusLabel && <span className="chip">{detail.statusLabel}</span>}
        </p>
      )}
      <button type="button" className="node-card__close" onClick={onClose} aria-label="Close card">
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <path d="M3 3l10 10M13 3L3 13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </button>
    </aside>
  );
}
