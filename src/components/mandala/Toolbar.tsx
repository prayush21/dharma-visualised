import type { LayoutSector } from "@/lib/layout";

interface Props {
  sectors: readonly LayoutSector[];
  onZoomIn: () => void;
  onZoomOut: () => void;
  onReset: () => void;
  onSector: (id: string) => void;
}

/** Zoom controls and one shortcut per character sector. */
export function Toolbar({ sectors, onZoomIn, onZoomOut, onReset, onSector }: Props) {
  return (
    <div className="mandala-toolbar" role="toolbar" aria-label="Wheel controls">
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
