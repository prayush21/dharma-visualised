/**
 * Text size estimates for labels, without a DOM. The server uses them to size the
 * character band and to decide at which zoom each label fits. They are deliberately
 * a little generous: a label estimated too wide only appears one zoom step later,
 * while one estimated too narrow could overlap its neighbour.
 *
 * Widths are in em, per character, for Inter (body) and Marcellus (display). The
 * font settings mirror the `.node__label` rules in globals.css; keep them in step.
 */

export type LabelFont = "body" | "display";

export interface LabelStyle {
  /** CSS font-size in px (world units before the label scale). */
  fontSize: number;
  /** CSS max-width in em, or null for `white-space: nowrap`. */
  maxWidthEm: number | null;
  font: LabelFont;
  /** Extra width per character in em (letter-spacing). */
  letterSpacing: number;
  lineHeight: number;
}

const NARROW = new Set([..."iljI.,:;!|'’‘`"]);
const SEMI = new Set([..."frt()[]\"“”-/ "]);
const WIDE = new Set([..."mwMW"]);

/** Approximate advance of one character in em for Inter. */
function charEm(ch: string): number {
  if (NARROW.has(ch)) return 0.26;
  if (SEMI.has(ch)) return ch === " " ? 0.28 : 0.37;
  if (WIDE.has(ch)) return ch === "m" || ch === "w" ? 0.84 : 0.92;
  if (ch >= "A" && ch <= "Z") return 0.68;
  if (ch >= "0" && ch <= "9") return 0.6;
  return 0.56;
}

/** Width of a run of text in px. */
export function textWidth(text: string, style: Pick<LabelStyle, "fontSize" | "font" | "letterSpacing">): number {
  const scale = style.font === "display" ? 1.0 : 1.04;
  let em = 0;
  for (const ch of text) em += charEm(ch) * scale + style.letterSpacing;
  return em * style.fontSize;
}

/**
 * The box a label takes before the label scale: width is the widest wrapped line
 * (CSS `max-width` with normal wrapping at spaces), height is lines * line-height.
 */
export function labelSize(text: string, style: LabelStyle): { width: number; height: number; lines: number } {
  const lineH = style.fontSize * style.lineHeight;
  if (style.maxWidthEm === null) return { width: textWidth(text, style), height: lineH, lines: 1 };
  const max = style.maxWidthEm * style.fontSize;
  const space = textWidth(" ", style);
  let lines = 0;
  let widest = 0;
  let line = -1;
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const w = textWidth(word, style);
    if (line < 0) {
      line = w;
      lines = 1;
    } else if (line + space + w <= max) {
      line += space + w;
    } else {
      widest = Math.max(widest, line);
      line = w;
      lines++;
    }
  }
  widest = Math.max(widest, line, 0);
  // Once it wraps, a `width: max-content` box fills its max-width; a single overlong
  // word overflows it, so take the wider of the two.
  const width = lines > 1 ? Math.max(max, widest) : widest;
  return { width, height: Math.max(1, lines) * lineH, lines: Math.max(1, lines) };
}

/** Label kinds that carry text on the canvas (the centre quote sits inside its disk). */
export type LabelKind = "character" | "moment" | "telling" | "context";

/** Mirrors `.node--<kind> .node__label` in globals.css. */
export const LABEL_STYLE: Record<LabelKind, LabelStyle> = {
  character: { fontSize: 26, maxWidthEm: null, font: "display", letterSpacing: 0.03, lineHeight: 1.2 },
  moment: { fontSize: 16, maxWidthEm: 8.2, font: "body", letterSpacing: 0.012, lineHeight: 1.2 },
  telling: { fontSize: 13.5, maxWidthEm: 9.5, font: "body", letterSpacing: 0, lineHeight: 1.2 },
  context: { fontSize: 13.5, maxWidthEm: 10, font: "body", letterSpacing: 0, lineHeight: 1.2 },
};

/**
 * Character names grow like other labels (1 / sqrt(k)) only down to this zoom;
 * further out they shrink with the wheel, so their world size never exceeds the
 * size at this zoom and the band can be made wide enough for them once.
 */
export const NAME_REF_ZOOM = 0.2;

/** World-units-per-CSS-px of a character name at zoom k. */
export function nameScale(k: number): number {
  return 1 / Math.sqrt(Math.max(k, NAME_REF_ZOOM));
}
