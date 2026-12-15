"use client";

import { memo, useEffect, useMemo, useRef, useId, useState, useSyncExternalStore, type JSX } from "react";
import type { Camera, Layout, Point, Viewport } from "@/lib/layout";
import { inRect, miniToWorld, minimapMap, minimapTransform, viewportRect, type MiniRect, type MinimapMap } from "@/lib/minimap";
import { palette } from "@/lib/theme";
import styles from "./Minimap.module.css";

export interface MinimapProps {
  /** Merged layout, including context nodes (kind "context") and rings.halo. */
  layout: Layout;
  /** Subscribe to camera changes; called with the latest camera and viewport. Returns unsubscribe. */
  subscribe: (fn: (cam: Camera, vp: Viewport) => void) => () => void;
  /** Move the camera so its centre is this world point (animated by the caller). */
  onJump: (world: Point) => void;
  /** Centre the camera on this world point immediately (called continuously while dragging). */
  onDragTo: (world: Point) => void;
  selected: string | null;
}

/** Internal drawing size in SVG units. CSS scales the SVG to 168px or 112px. */
const SIZE = 168;
const PADDING = 6;
/** Pointer travel, in minimap units, before a press becomes a drag. */
const DRAG_SLOP = 3;
const NARROW_QUERY = "(max-width: 719.98px)";

function subscribeNarrow(cb: () => void) {
  const mq = window.matchMedia(NARROW_QUERY);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const narrowSnapshot = () => window.matchMedia(NARROW_QUERY).matches;
const narrowServer = () => false;

/** Dot radius in minimap px, per node kind. */
const DOT: Record<string, number> = { character: 2.6, moment: 1.6, telling: 1, context: 1.2 };

/** The whole wheel in miniature. Depends on the layout only, so camera moves never re-render it. */
const MinimapWheel = memo(function MinimapWheel({ layout, map }: { layout: Layout; map: MinimapMap }) {
  const { sectors, rings, nodes } = layout;
  const u = 1 / map.scale; // one minimap px in world units
  return (
    <g transform={minimapTransform(map)}>
      {sectors.map((s) => (
        <path key={`w-${s.id}`} d={s.wedgePath} fill={s.colour} fillOpacity={0.14} />
      ))}
      {sectors.map((s) => (
        <path key={`b-${s.id}`} d={s.bandPath} fill={s.colour} fillOpacity={0.45} />
      ))}
      <g fill="none" stroke={palette.ring}>
        {rings.halo && (
          <circle r={rings.halo} strokeWidth={0.6} strokeDasharray="2 2" strokeOpacity={0.7} vectorEffect="non-scaling-stroke" />
        )}
        <circle r={rings.moments} strokeWidth={0.6} strokeOpacity={0.8} vectorEffect="non-scaling-stroke" />
        {rings.tellings.map((r) => (
          <circle key={r} r={r} strokeWidth={0.5} strokeOpacity={0.5} vectorEffect="non-scaling-stroke" />
        ))}
      </g>
      {nodes.map((n) => {
        if (n.kind === "centre") return null;
        const fill = n.kind === "moment" ? palette.vyasa : n.colour;
        return <circle key={n.id} cx={n.x} cy={n.y} r={(DOT[n.kind] ?? 1) * u} fill={fill} />;
      })}
      <circle r={Math.max(rings.centre, 3.5 * u)} fill={palette.centre} />
    </g>
  );
});

/** A ring around the selected node; re-renders only when the selection changes. */
const MinimapSelection = memo(function MinimapSelection({
  layout,
  map,
  selected,
}: {
  layout: Layout;
  map: MinimapMap;
  selected: string | null;
}) {
  const node = selected ? layout.nodes.find((n) => n.id === selected) : undefined;
  if (!node) return null;
  const u = 1 / map.scale;
  const r = node.kind === "centre" ? Math.max(layout.rings.centre, 3.5 * u) + 2.5 * u : 4 * u;
  return (
    <g transform={minimapTransform(map)}>
      <circle cx={node.x} cy={node.y} r={r} fill="none" stroke={palette.centre} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
      <circle cx={node.x} cy={node.y} r={1.8 * u} fill={palette.centre} />
    </g>
  );
});

/**
 * A small round overview of the whole wheel with a rectangle for what the main
 * camera sees. Click to jump there; drag to pan. Hidden from screen readers: the
 * list view and keyboard navigation cover the same ground.
 */
export function Minimap({ layout, subscribe, onJump, onDragTo, selected }: MinimapProps): JSX.Element {
  const map = useMemo(() => minimapMap(layout.box, SIZE, PADDING), [layout.box]);
  const svgRef = useRef<SVGSVGElement>(null);
  const rectRef = useRef<SVGRectElement>(null);
  const lastRect = useRef<MiniRect | null>(null);
  const handlers = useRef({ onJump, onDragTo });
  useEffect(() => {
    handlers.current = { onJump, onDragTo };
  }, [onJump, onDragTo]);

  const narrow = useSyncExternalStore(subscribeNarrow, narrowSnapshot, narrowServer);
  const [choice, setChoice] = useState<boolean | null>(null);
  const shown = choice ?? !narrow;

  // The viewport rectangle follows the camera imperatively: no React state per frame.
  useEffect(
    () =>
      subscribe((cam, vp) => {
        const el = rectRef.current;
        if (!el || !vp.width || !vp.height) return;
        const r = viewportRect(map, cam, vp);
        lastRect.current = r;
        el.setAttribute("x", r.x.toFixed(2));
        el.setAttribute("y", r.y.toFixed(2));
        el.setAttribute("width", r.width.toFixed(2));
        el.setAttribute("height", r.height.toFixed(2));
        el.removeAttribute("visibility");
      }),
    [subscribe, map],
  );

  // Native listeners, so the main canvas's own native listeners never see these events.
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    let press: { id: number; start: Point; offset: Point; dragging: boolean } | null = null;

    const toMini = (e: PointerEvent): Point => {
      const b = svg.getBoundingClientRect();
      return { x: ((e.clientX - b.left) / b.width) * SIZE, y: ((e.clientY - b.top) / b.height) * SIZE };
    };

    const onDown = (e: PointerEvent) => {
      e.stopPropagation();
      if (e.pointerType === "mouse" && e.button !== 0) return;
      e.preventDefault();
      const p = toMini(e);
      const r = lastRect.current;
      // Grabbing the rectangle keeps the grab point under the pointer; elsewhere the
      // rectangle centres on the pointer once the press turns into a drag.
      const onRect = r !== null && inRect(r, p, 2);
      const offset = onRect ? { x: p.x - (r.x + r.width / 2), y: p.y - (r.y + r.height / 2) } : { x: 0, y: 0 };
      press = { id: e.pointerId, start: p, offset, dragging: onRect };
      try {
        svg.setPointerCapture(e.pointerId);
      } catch {
        // The pointer may already be gone; the press still works without capture.
      }
    };
    const onMove = (e: PointerEvent) => {
      e.stopPropagation();
      if (!press || e.pointerId !== press.id) return;
      const p = toMini(e);
      if (!press.dragging && Math.hypot(p.x - press.start.x, p.y - press.start.y) < DRAG_SLOP) return;
      press.dragging = true;
      handlers.current.onDragTo(miniToWorld(map, { x: p.x - press.offset.x, y: p.y - press.offset.y }));
    };
    const onUp = (e: PointerEvent) => {
      e.stopPropagation();
      if (!press || e.pointerId !== press.id) return;
      const wasDrag = press.dragging;
      press = null;
      if (svg.hasPointerCapture(e.pointerId)) svg.releasePointerCapture(e.pointerId);
      if (!wasDrag && e.type === "pointerup") handlers.current.onJump(miniToWorld(map, toMini(e)));
    };
    const stop = (e: Event) => e.stopPropagation();
    const onWheel = (e: WheelEvent) => {
      e.stopPropagation();
      e.preventDefault();
    };

    svg.addEventListener("pointerdown", onDown);
    svg.addEventListener("pointermove", onMove);
    svg.addEventListener("pointerup", onUp);
    svg.addEventListener("pointercancel", onUp);
    svg.addEventListener("click", stop);
    svg.addEventListener("dblclick", stop);
    svg.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      svg.removeEventListener("pointerdown", onDown);
      svg.removeEventListener("pointermove", onMove);
      svg.removeEventListener("pointerup", onUp);
      svg.removeEventListener("pointercancel", onUp);
      svg.removeEventListener("click", stop);
      svg.removeEventListener("dblclick", stop);
      svg.removeEventListener("wheel", onWheel);
    };
  }, [map]);

  const clipId = `minimap-clip-${useId().replace(/:/g, "")}`;
  return (
    <nav className={styles.root} aria-label="Minimap" data-shown={shown}>
      <button
        type="button"
        className={styles.toggle}
        aria-pressed={shown}
        aria-label={shown ? "Hide minimap" : "Show minimap"}
        onClick={() => setChoice(!shown)}
      >
        <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
          <circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" strokeWidth="1.4" />
          <rect x="6" y="5" width="5" height="4" fill="none" stroke="currentColor" strokeWidth="1.2" />
        </svg>
      </button>
      <div className={styles.card} aria-hidden="true">
        <svg ref={svgRef} className={styles.map} viewBox={`0 0 ${SIZE} ${SIZE}`} focusable="false">
          <defs>
            <clipPath id={clipId}>
              <circle cx={SIZE / 2} cy={SIZE / 2} r={SIZE / 2 - 1} />
            </clipPath>
          </defs>
          <g clipPath={`url(#${clipId})`}>
            <MinimapWheel layout={layout} map={map} />
            <MinimapSelection layout={layout} map={map} selected={selected} />
            <rect ref={rectRef} className={styles.view} visibility="hidden" rx={2} />
          </g>
        </svg>
      </div>
    </nav>
  );
}
