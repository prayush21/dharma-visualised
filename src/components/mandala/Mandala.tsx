"use client";

import { animate } from "motion";
import { useReducedMotion } from "motion/react";
import Link from "next/link";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent as ReactMouseEvent,
} from "react";
import {
  cameraTransform,
  fitBox,
  frameBox,
  labelStepCss,
  lerpCamera,
  lodForStep,
  nameScale,
  panBy,
  zoomStep,
  zoomAt,
  ZOOM_LADDER,
  type Box,
  type Camera,
  type LabelPlan,
  type Layout,
  type Viewport,
} from "@/lib/layout";
import { adjacentInOrder, isNearEdge, nodesInOrder, visibleLinks, visibleNodeIds, visibleThreads } from "@/lib/layout/cull";
import { DetailPanel } from "@/components/detail/DetailPanel";
import { JourneyPanel } from "@/components/journey/JourneyPanel";
import { JourneyPath } from "@/components/journey/JourneyPath";
import {
  boxAroundPoints,
  initialJourneyState,
  journeyHash,
  journeyLegs,
  journeyReducer,
  shownLayers,
  stopIndexFromHash,
  type JourneyAction,
  type JourneyState,
  type JourneyView,
} from "@/lib/journey";
import type { NodeDetail as PanelDetail } from "@/lib/detail";
import type { ThreadPath } from "@/lib/layout";
import { ThreadLayer } from "./ThreadLayer";
import { Minimap } from "./Minimap";
import { NodeLayer } from "./NodeLayer";
import { Toolbar } from "./Toolbar";
import type { NodeDetails } from "./types";
import { WheelBackdrop } from "./WheelBackdrop";
import { WheelMarks } from "./WheelMarks";

interface Props {
  layout: Layout;
  details: NodeDetails;
  /** Rich content for the detail panel, one entry per node id. */
  panels: Record<string, PanelDetail>;
  threads: ThreadPath[];
  /** Each label's side and the smallest zoom at which it shows (planLabels, run on the server). */
  labels: LabelPlan;
  /** The guided journey's stops, resolved on the server (buildJourney). */
  journey: JourneyView;
}

/** A camera snapshot plus the viewport it was taken in; drives culling. */
interface View {
  camera: Camera;
  viewport: Viewport;
}

const PAN_STEP = 80;
const ZOOM_STEP = 1.25;
const DRAG_THRESHOLD = 4;
const VIEW_THROTTLE_MS = 100;
const SETTLE_MS = 120;
/** Width the card takes from the right edge on wide screens (card plus margin). */
const CARD_RESERVE = 460;
/** Matches the detail panel breakpoint (DetailPanel.module.css): side panel from 720px, bottom sheet below. */
const WIDE = 720;
const EASE = [0.22, 1, 0.36, 1] as const;
/** Journey camera moves are slower than a click, so the eye can follow the path. */
const JOURNEY_FLIGHT = 1.15;
/** Padding around a moment and its context nodes when the context layer opens. */
const CONTEXT_PAD = 110;
const NO_IDS: ReadonlySet<string> = new Set();

/** Show rules for every zoom step; static, so it is built once per module. */
const LABEL_STEP_CSS = labelStepCss();

/**
 * The radial canvas. Camera state lives in a ref and is written to the DOM in a
 * requestAnimationFrame batch; React only hears about the camera (for culling) at
 * most every 100ms while it moves, and once more when it settles.
 */
export function Mandala({ layout, details, panels, threads, labels, journey }: Props) {
  const reduced = useReducedMotion() ?? false;
  const reducedRef = useRef(reduced);
  useEffect(() => {
    reducedRef.current = reduced;
  }, [reduced]);

  const surfaceRef = useRef<HTMLDivElement>(null);
  const gRef = useRef<SVGGElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const camRef = useRef<Camera>({ x: 0, y: 0, k: 0.5 });
  const vpRef = useRef<Viewport>({ width: 0, height: 0 });
  const fittedRef = useRef(false);
  const animRef = useRef<{ stop: () => void } | null>(null);
  /** Where the running animation is heading, so repeated zoom steps compound. */
  const targetRef = useRef<Camera | null>(null);
  const rafRef = useRef(0);
  const lastPushRef = useRef(0);
  const settleRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const lastKRef = useRef(0);
  const stepRef = useRef<number | null>(null);
  const movingRef = useRef(false);
  const buttonsRef = useRef(new Map<string, HTMLButtonElement>());
  const selectedRef = useRef<string | null>(null);

  const [view, setView] = useState<View | null>(null);
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [focused, setFocused] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ id: string; n: number } | null>(null);
  const [journeyState, dispatchJourney] = useReducer(
    (s: JourneyState, a: JourneyAction) => journeyReducer(journey.stops, s, a),
    initialJourneyState,
  );

  useEffect(() => {
    selectedRef.current = selected;
  }, [selected]);

  const nodeById = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);
  const ordered = useMemo(() => nodesInOrder(layout), [layout]);
  const limit = layout.rings.extent * 1.15;
  /** The home view: the outer ring plus room for its labels, a little tighter than layout.box. */
  const homeBox = useMemo(() => {
    const outer = layout.rings.halo ?? layout.rings.tellings.at(-1) ?? layout.rings.moments;
    const half = Math.min(layout.rings.extent, outer + 120);
    return { minX: -half, minY: -half, maxX: half, maxY: half };
  }, [layout.rings]);

  // ---- camera plumbing -------------------------------------------------------

  const pushView = useCallback(() => {
    lastPushRef.current = performance.now();
    setView({ camera: { ...camRef.current }, viewport: { ...vpRef.current } });
  }, []);

  /** Runs once the camera has been still for SETTLE_MS. */
  const settle = useCallback(() => {
    if (movingRef.current) {
      surfaceRef.current?.classList.remove("is-moving");
      movingRef.current = false;
    }
    pushView();
  }, [pushView]);

  /** Minimap and other listeners that follow the camera without React renders. */
  const camSubsRef = useRef(new Set<(c: Camera, vp: Viewport) => void>());
  const subscribeCamera = useCallback((fn: (c: Camera, vp: Viewport) => void) => {
    camSubsRef.current.add(fn);
    if (vpRef.current.width) fn(camRef.current, vpRef.current);
    return () => {
      camSubsRef.current.delete(fn);
    };
  }, []);

  const apply = useCallback(() => {
    rafRef.current = 0;
    const c = camRef.current;
    const vp = vpRef.current;
    if (!vp.width) return;
    const { tx, ty, k } = cameraTransform(c, vp);
    gRef.current?.setAttribute("transform", `translate(${tx} ${ty}) scale(${k})`);
    const o = overlayRef.current;
    if (o) {
      o.style.transform = `translate(${tx}px, ${ty}px) scale(${k})`;
      if (k !== lastKRef.current) {
        o.style.setProperty("--label-scale", String(1 / Math.sqrt(k)));
        o.style.setProperty("--k", String(k));
        o.style.setProperty("--name-scale", String(nameScale(k)));
        lastKRef.current = k;
      }
    }
    // Semantic zoom: one attribute write per zoom bucket, never a React render.
    const step = zoomStep(k);
    if (step !== stepRef.current) {
      const surface = surfaceRef.current;
      surface?.setAttribute("data-zoom-step", String(step));
      surface?.setAttribute("data-lod", lodForStep(step));
      // World units per screen pixel at this step, for thread widths and dashes.
      surface?.style.setProperty("--u", String(1 / ZOOM_LADDER[Math.max(0, step)]));
      stepRef.current = step;
    }
    if (!movingRef.current) {
      surfaceRef.current?.classList.add("is-moving");
      movingRef.current = true;
    }
    for (const fn of camSubsRef.current) fn(c, vp);
    if (performance.now() - lastPushRef.current > VIEW_THROTTLE_MS) pushView();
    clearTimeout(settleRef.current);
    settleRef.current = setTimeout(settle, SETTLE_MS);
  }, [pushView, settle]);

  /** Set the camera. `sync` writes the DOM now (used inside animation frames). */
  const setCamera = useCallback(
    (next: Camera, sync = false) => {
      camRef.current = {
        x: Math.max(-limit, Math.min(limit, next.x)),
        y: Math.max(-limit, Math.min(limit, next.y)),
        k: next.k,
      };
      if (sync) {
        if (rafRef.current) cancelAnimationFrame(rafRef.current);
        apply();
      } else if (!rafRef.current) {
        rafRef.current = requestAnimationFrame(apply);
      }
    },
    [apply, limit],
  );

  const stopAnim = useCallback(() => {
    animRef.current?.stop();
    animRef.current = null;
    targetRef.current = null;
  }, []);

  const flyTo = useCallback(
    (target: Camera, duration = 0.7) => {
      stopAnim();
      if (reducedRef.current) {
        setCamera(target);
        return;
      }
      const from = { ...camRef.current };
      targetRef.current = target;
      animRef.current = animate(0, 1, {
        duration,
        ease: EASE,
        onUpdate: (t: number) => setCamera(lerpCamera(from, target, t), true),
        onComplete: () => {
          animRef.current = null;
          targetRef.current = null;
        },
      });
    },
    [setCamera, stopAnim],
  );

  /** Space taken by the card, so framing keeps the target clear of it. */
  const reserve = useCallback((cardOpen: boolean) => {
    const vp = vpRef.current;
    if (!cardOpen) return { right: 0, bottom: 0 };
    return vp.width >= WIDE ? { right: CARD_RESERVE, bottom: 0 } : { right: 0, bottom: Math.round(vp.height * 0.62) };
  }, []);

  /** Camera that fits a box into the part of the viewport the card leaves free. */
  const fitFor = useCallback(
    (box: Box, zoom: number, cardOpen: boolean): Camera => {
      const vp = vpRef.current;
      const r = reserve(cardOpen);
      const free = { width: vp.width - r.right, height: vp.height - r.bottom };
      const c = fitBox(box, free, zoom);
      return { x: c.x + r.right / 2 / c.k, y: c.y + r.bottom / 2 / c.k, k: c.k };
    },
    [reserve],
  );

  const resetView = useCallback(() => flyTo(fitBox(homeBox, vpRef.current, 1, 24)), [flyTo, homeBox]);

  const zoomBy = useCallback(
    (factor: number) => {
      const vp = vpRef.current;
      flyTo(zoomAt(targetRef.current ?? camRef.current, vp, factor, { x: vp.width / 2, y: vp.height / 2 }), 0.25);
    },
    [flyTo],
  );

  // ---- viewport: first fit, then keep the centre on resize --------------------

  useLayoutEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const measure = (width: number, height: number) => {
      if (!width || !height) return;
      vpRef.current = { width, height };
      if (!fittedRef.current) {
        fittedRef.current = true;
        camRef.current = fitBox(homeBox, vpRef.current, 1, 24);
        setReady(true);
      }
      setCamera(camRef.current, true);
      pushView();
    };
    const rect = el.getBoundingClientRect();
    measure(rect.width, rect.height);
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      measure(r.width, r.height);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [homeBox, setCamera, pushView]);

  useEffect(
    () => () => {
      clearTimeout(settleRef.current);
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      animRef.current?.stop();
    },
    [],
  );

  // ---- pointer, wheel and gesture input ---------------------------------------

  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const pointers = new Map<number, { x: number; y: number }>();
    let start: { x: number; y: number } | null = null;
    let dragging = false;
    let suppressClick = false;
    let pinch: { dist: number; mid: { x: number; y: number } } | null = null;
    let gestureScale = 1;

    const local = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const capture = (id: number) => {
      try {
        if (!el.hasPointerCapture(id)) el.setPointerCapture(id);
      } catch {
        // The pointer may already be gone (a very quick tap); nothing to capture.
      }
    };
    const pinchState = () => {
      const [a, b] = [...pointers.values()];
      return { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    };

    const onDown = (e: PointerEvent) => {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      stopAnim();
      suppressClick = false;
      // A press on the empty canvas gives the wheel keyboard focus, so +/- and the
      // arrows work right after a click; a press on a node focuses that node instead.
      if (!(e.target as HTMLElement).closest("[data-node-id]")) {
        el.closest<HTMLElement>(".mandala")?.focus({ preventScroll: true });
      }
      pointers.set(e.pointerId, local(e));
      if (pointers.size === 1) {
        start = local(e);
        dragging = false;
      } else if (pointers.size === 2) {
        pinch = pinchState();
        dragging = true;
        for (const id of pointers.keys()) capture(id);
      }
    };

    const onMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const p = local(e);
      pointers.set(e.pointerId, p);
      if (pointers.size >= 2 && pinch) {
        const now = pinchState();
        let c = zoomAt(camRef.current, vpRef.current, now.dist / pinch.dist, now.mid);
        c = panBy(c, now.mid.x - pinch.mid.x, now.mid.y - pinch.mid.y);
        setCamera(c);
        pinch = now;
        return;
      }
      if (!dragging) {
        if (!start || Math.hypot(p.x - start.x, p.y - start.y) <= DRAG_THRESHOLD) return;
        dragging = true;
        capture(e.pointerId);
        el.classList.add("is-dragging");
        setCamera(panBy(camRef.current, p.x - start.x, p.y - start.y));
        return;
      }
      setCamera(panBy(camRef.current, p.x - prev.x, p.y - prev.y));
    };

    const onUp = (e: PointerEvent) => {
      if (!pointers.delete(e.pointerId)) return;
      if (dragging) suppressClick = true;
      if (pointers.size < 2) pinch = null;
      if (pointers.size === 1) {
        // One finger left after a pinch: keep panning from where it is.
        start = [...pointers.values()][0];
      }
      if (pointers.size === 0) {
        dragging = false;
        start = null;
        el.classList.remove("is-dragging");
      }
    };

    const onClickCapture = (e: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      e.stopPropagation();
      e.preventDefault();
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      stopAnim();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? vpRef.current.height : 1;
      const dx = e.deltaX * unit;
      const dy = e.deltaY * unit;
      if (e.ctrlKey || e.metaKey) {
        // Trackpad pinch arrives here in Chrome and Firefox. Clamp so one mouse notch is not a leap.
        const d = Math.max(-40, Math.min(40, dy));
        setCamera(zoomAt(camRef.current, vpRef.current, Math.exp(-d * 0.01), local(e)));
      } else {
        setCamera(panBy(camRef.current, -dx, -dy));
      }
    };

    // Safari's trackpad pinch.
    type GestureEvent = Event & { scale: number; clientX: number; clientY: number };
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      stopAnim();
      gestureScale = 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const g = e as GestureEvent;
      const factor = g.scale / gestureScale;
      gestureScale = g.scale;
      setCamera(zoomAt(camRef.current, vpRef.current, factor, local(g)));
    };
    const onGestureEnd = (e: Event) => e.preventDefault();

    // Focus can scroll an overflow:hidden box; the camera is the only scroll here.
    const onScroll = () => {
      el.scrollTop = 0;
      el.scrollLeft = 0;
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove);
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onUp);
    el.addEventListener("click", onClickCapture, true);
    el.addEventListener("wheel", onWheel, { passive: false });
    el.addEventListener("gesturestart", onGestureStart);
    el.addEventListener("gesturechange", onGestureChange);
    el.addEventListener("gestureend", onGestureEnd);
    el.addEventListener("scroll", onScroll);
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onUp);
      el.removeEventListener("click", onClickCapture, true);
      el.removeEventListener("wheel", onWheel);
      el.removeEventListener("gesturestart", onGestureStart);
      el.removeEventListener("gesturechange", onGestureChange);
      el.removeEventListener("gestureend", onGestureEnd);
      el.removeEventListener("scroll", onScroll);
    };
  }, [setCamera, stopAnim]);

  // ---- selection, focus and keyboard ------------------------------------------

  const register = useCallback((id: string, el: HTMLButtonElement | null) => {
    if (el) buttonsRef.current.set(id, el);
    else buttonsRef.current.delete(id);
  }, []);

  const select = useCallback(
    (id: string) => {
      const node = nodeById.get(id);
      if (!node) return;
      // Opening a node is free exploration: the journey steps aside and can be resumed.
      dispatchJourney({ type: "pause" });
      setSelected(id);
      const frame = node.kind === "character" ? "sector" : node.kind === "centre" ? "wheel" : "node";
      flyTo(fitFor(frameBox(layout, frame, id), node.kind === "centre" ? 1.6 : 1, true));
    },
    [flyTo, fitFor, layout, nodeById],
  );

  const closeCard = useCallback(() => {
    const id = selectedRef.current;
    setSelected(null);
    if (id) setFocusRequest((r) => ({ id, n: (r?.n ?? 0) + 1 }));
  }, []);

  /** Bring a node into view when focus reaches it off screen or near the edge. */
  const onFocusNode = useCallback(
    (id: string) => {
      setFocused(id);
      const node = nodeById.get(id);
      const vp = vpRef.current;
      if (!node || !vp.width) return;
      const r = reserve(selectedRef.current !== null);
      const inset = Math.min(vp.width, vp.height) * 0.12;
      if (!isNearEdge(camRef.current, vp, node, inset, r.right, r.bottom)) return;
      const k = camRef.current.k;
      flyTo({ x: node.x + r.right / 2 / k, y: node.y + r.bottom / 2 / k, k });
    },
    [flyTo, nodeById, reserve],
  );

  // Move focus once the requested node has rendered.
  useEffect(() => {
    if (!focusRequest) return;
    buttonsRef.current.get(focusRequest.id)?.focus({ preventScroll: true });
  }, [focusRequest]);

  // The detail panel moves focus to its own heading when it opens.

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const target = e.target as HTMLElement;
    if (e.key === "Escape") {
      if (selectedRef.current) {
        e.preventDefault();
        closeCard();
      }
      return;
    }
    if (cardRef.current?.contains(target)) return;
    if (e.altKey || e.ctrlKey || e.metaKey) return;

    const nodeId = target.dataset?.nodeId;
    if (e.key === "Tab" && nodeId) {
      const next = adjacentInOrder(ordered, nodeId, e.shiftKey ? -1 : 1);
      if (!next) return; // let focus leave the canvas
      e.preventDefault();
      setFocused(next.id);
      setFocusRequest((r) => ({ id: next.id, n: (r?.n ?? 0) + 1 }));
      return;
    }

    switch (e.key) {
      case "ArrowLeft":
        stopAnim();
        setCamera(panBy(camRef.current, PAN_STEP, 0));
        break;
      case "ArrowRight":
        stopAnim();
        setCamera(panBy(camRef.current, -PAN_STEP, 0));
        break;
      case "ArrowUp":
        stopAnim();
        setCamera(panBy(camRef.current, 0, PAN_STEP));
        break;
      case "ArrowDown":
        stopAnim();
        setCamera(panBy(camRef.current, 0, -PAN_STEP));
        break;
      case "+":
      case "=":
        zoomBy(ZOOM_STEP);
        break;
      case "-":
      case "_":
        zoomBy(1 / ZOOM_STEP);
        break;
      case "0":
        resetView();
        break;
      default:
        return;
    }
    e.preventDefault();
  };

  // A plain click on the empty canvas closes the card.
  const onSurfaceClick = (e: ReactMouseEvent) => {
    if (!(e.target as HTMLElement).closest("[data-node-id]") && selectedRef.current) setSelected(null);
  };

  const flyToSector = useCallback(
    (id: string) => flyTo(fitFor(frameBox(layout, "sector", id), 1, selectedRef.current !== null)),
    [flyTo, fitFor, layout],
  );

  // ---- guided journey -----------------------------------------------------------

  const journeyOpen = journeyState.status === "active" || journeyState.status === "done";
  const stop = journey.stops[journeyState.index];
  const shown = stop ? shownLayers(stop, journeyState) : 0;
  const contextAt = stop ? stop.layers.findIndex((l) => l.key === "context") : -1;
  /** The context layer is open (or the stop is itself a context): its nodes light up. */
  const contextOpen = journeyOpen && !!stop && (contextAt < 0 ? stop.contextIds.length > 0 : shown > contextAt);
  const journeyFocus = journeyState.status === "active" && stop ? stop.nodeId : null;
  const lit = useMemo(
    () => (contextOpen && stop ? new Set(stop.contextIds.filter((id) => id !== stop.nodeId)) : NO_IDS),
    [contextOpen, stop],
  );

  const journeyPoints = useMemo(
    () => journey.stops.map((s) => nodeById.get(s.nodeId)).filter((n) => n !== undefined).map((n) => ({ x: n.x, y: n.y })),
    [journey.stops, nodeById],
  );
  const legs = useMemo(() => journeyLegs(journeyPoints), [journeyPoints]);

  // Camera: frame each stop as it opens, then widen to take in the context nodes once
  // the context layer is revealed. The layout resolves every target; none is hand-placed.
  const contextWiden = contextOpen && lit.size > 0 && stop?.camera.frame === "node";
  useEffect(() => {
    if (journeyState.status !== "active" || !stop) return;
    if (contextWiden) {
      const pts = [stop.nodeId, ...lit].map((id) => nodeById.get(id)).filter((n) => n !== undefined);
      const box = boxAroundPoints(pts, CONTEXT_PAD);
      if (box) {
        flyTo(fitFor(box, 1, true), JOURNEY_FLIGHT);
        return;
      }
    }
    flyTo(fitFor(frameBox(layout, stop.camera.frame, stop.nodeId), stop.camera.zoom, true), JOURNEY_FLIGHT);
    // Re-run only when the stop or the context framing changes, not on every reveal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [journeyState.status, journeyState.index, contextWiden]);

  const startJourney = useCallback(() => {
    setSelected(null);
    const status = journeyState.status;
    dispatchJourney(status === "paused" ? { type: "resume" } : status === "done" ? { type: "restart" } : { type: "start" });
  }, [journeyState.status]);

  const pauseJourney = useCallback(() => {
    dispatchJourney({ type: "pause" });
    // Hand focus back to the canvas, on the node the journey was showing.
    const id = journey.stops[journeyState.index]?.nodeId;
    if (id) setFocusRequest((r) => ({ id, n: (r?.n ?? 0) + 1 }));
  }, [journey.stops, journeyState.index]);

  // Deep links: #journey/<stop id> opens the journey at that stop.
  useEffect(() => {
    const open = () => {
      const i = stopIndexFromHash(window.location.hash, journey.stops);
      if (i === null) return;
      setSelected(null);
      dispatchJourney({ type: "start", index: i });
    };
    open();
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [journey.stops]);

  // Keep the address in step with the journey, without adding history entries.
  useEffect(() => {
    const { pathname, search, hash } = window.location;
    if (journeyState.status === "active" && stop) {
      const next = journeyHash(stop.id);
      if (hash !== next) window.history.replaceState(null, "", `${pathname}${search}${next}`);
    } else if (hash.startsWith("#journey")) {
      window.history.replaceState(null, "", `${pathname}${search}`);
    }
  }, [journeyState.status, stop]);

  // ---- culling ----------------------------------------------------------------

  const ids = useMemo(
    () =>
      view
        ? visibleNodeIds(layout.nodes, view.camera, view.viewport, [selected, focused, focusRequest?.id, journeyFocus, ...lit])
        : null,
    [view, layout.nodes, selected, focused, focusRequest, journeyFocus, lit],
  );
  const links = useMemo(() => (ids ? visibleLinks(layout.links, ids) : layout.links), [ids, layout.links]);
  const shownThreads = useMemo(() => {
    if (!view) return threads;
    const forced = new Set<string>();
    for (const id of [selected, journeyFocus]) if (id) forced.add(id);
    return visibleThreads(threads, view.camera, view.viewport, forced);
  }, [view, threads, selected, journeyFocus]);

  return (
    <main className="mandala-page">
      <Link className="skip-link" href="/list">
        Read everything as a list
      </Link>
      <h1 className="mandala-title">The Dharma Mandala</h1>
      <Link className="list-link" href="/list">
        List view
      </Link>
      <style>{LABEL_STEP_CSS}</style>
      <section
        className="mandala"
        aria-label="The Dharma Mandala wheel"
        aria-describedby="mandala-help"
        data-panel={selected || journeyOpen ? "open" : undefined}
        // Focusable, so the arrow and +/- keys work before any node has focus.
        tabIndex={0}
        onKeyDown={onKeyDown}
      >
        <p id="mandala-help" className="visually-hidden">
          Drag, or scroll with a trackpad, to move around the wheel. Pinch, or press plus and minus, to zoom, and press
          zero to see the whole wheel again. Arrow keys move the view. Tab moves between the centre, characters,
          moments and tellings in story order, and Enter opens one. Escape closes the open panel.
        </p>
        <div
          ref={surfaceRef}
          className={`mandala-surface${ready ? " is-ready" : ""}`}
          onClick={onSurfaceClick}
        >
          <svg className="mandala-svg" aria-hidden="true" focusable="false">
            <g ref={gRef}>
              <WheelBackdrop layout={layout} />
              <ThreadLayer threads={shownThreads} selected={selected ?? journeyFocus} />
              {journeyState.status !== "idle" && (
                <JourneyPath
                  legs={legs}
                  points={journeyPoints}
                  index={journeyState.index}
                  done={journeyState.status === "done"}
                />
              )}
              <WheelMarks
                layout={layout}
                nodeById={nodeById}
                ids={ids}
                links={links}
                selected={selected ?? journeyFocus}
                lit={lit}
              />
            </g>
          </svg>
          <div ref={overlayRef} className="mandala-overlay">
            <NodeLayer
              layout={layout}
              details={details}
              ids={ids}
              selected={selected}
              current={journeyFocus}
              lit={lit}
              labels={labels}
              register={register}
              onSelect={select}
              onFocusNode={onFocusNode}
            />
          </div>
        </div>
        <Toolbar
          sectors={layout.sectors}
          onZoomIn={() => zoomBy(ZOOM_STEP)}
          onZoomOut={() => zoomBy(1 / ZOOM_STEP)}
          onReset={resetView}
          onSector={flyToSector}
          journey={{
            status: journeyState.status,
            stop: journeyState.index + 1,
            total: journey.stops.length,
            open: journeyOpen && !selected,
            onStart: startJourney,
          }}
        />
        {/* Hidden while the detail panel is open, which takes the same corner. */}
        {!selected && !journeyOpen && (
          <Minimap
            layout={layout}
            subscribe={subscribeCamera}
            selected={selected}
            onJump={(p) => flyTo({ ...(targetRef.current ?? camRef.current), x: p.x, y: p.y }, 0.45)}
            onDragTo={(p) => {
              stopAnim();
              setCamera({ ...camRef.current, x: p.x, y: p.y });
            }}
          />
        )}
        <div ref={cardRef} className="detail-host">
          {selected && panels[selected] && (
            <DetailPanel
              detail={panels[selected]}
              onClose={closeCard}
              onNavigate={select}
              onStartJourney={startJourney}
              journeyStatus={journeyState.status}
            />
          )}
          {!selected && journeyOpen && (
            <JourneyPanel
              journey={journey}
              state={journeyState}
              onDecide={(choice) => dispatchJourney({ type: "decide", choice })}
              onNext={() => dispatchJourney({ type: "next" })}
              onPrev={() => dispatchJourney({ type: "prev" })}
              onRevealAll={() => dispatchJourney({ type: "revealAll" })}
              onGoto={(index) => dispatchJourney({ type: "goto", index })}
              onPause={pauseJourney}
              onExit={() => {
                dispatchJourney({ type: "exit" });
                resetView();
              }}
              onRestart={() => dispatchJourney({ type: "restart" })}
              onOpenNode={select}
            />
          )}
        </div>
      </section>
    </main>
  );
}
