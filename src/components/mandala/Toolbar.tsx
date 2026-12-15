import type { LayoutSector } from "@/lib/layout";
import type { JourneyStatus } from "@/lib/journey";

interface Props {
  sectors: readonly LayoutSector[];
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onSector: (id: string) => void;
  journey: {
    status: JourneyStatus;
    /** Current stop, from 1. */
    stop: number;
    total: number;
    /** The journey panel is showing. */
    open: boolean;
    onStart: () => void;
  };
}

/** The journey button, zoom controls and one shortcut per character sector. */
export function Toolbar({ sectors, onZoomIn, onZoomOut, onReset, onSector, journey }: Props) {
  const paused = journey.status === "paused";
  return (
    <div className="mandala-toolbar" role="toolbar" aria-label="Wheel controls">
      <div className="mandala-toolbar__group">
        <button
          type="button"
          className={`tool tool--journey${paused ? " is-paused" : ""}`}
          onClick={journey.onStart}
          aria-pressed={journey.open}
          aria-controls={journey.open ? "journey-panel" : undefined}
        >
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path
              d="M2.5 13.5c2-1 2.5-3.5 5-4s3.5-3 6-6"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeDasharray="0.1 3"
            />
            <circle cx="2.5" cy="13.5" r="1.6" fill="currentColor" />
            <circle cx="13.5" cy="3.5" r="1.6" fill="currentColor" />
          </svg>
          {paused ? `Resume journey, stop ${journey.stop} of ${journey.total}` : "Guided journey"}
        </button>
      </div>
      <div className="mandala-toolbar__group">
        <button type="button" className="tool" onClick={onZoomIn} aria-label="Zoom in">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M8 3v10M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
        <button type="button" className="tool" onClick={onZoomOut} aria-label="Zoom out">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M3 8h10" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
        <button type="button" className="tool" onClick={onReset} aria-label="Reset view to the whole wheel">
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <circle cx="8" cy="8" r="1.6" fill="currentColor" />
          </svg>
        </button>
      </div>
      <div className="mandala-toolbar__group">
        {sectors.map((s) => (
          <button
            key={s.id}
            type="button"
            className="tool tool--sector"
            onClick={() => onSector(s.id)}
            aria-label={`Go to ${s.name}'s sector`}
          >
            <span className="tool__dot" style={{ background: s.colour }} aria-hidden="true" />
            {s.name}
          </button>
        ))}
      </div>
    </div>
  );
}
