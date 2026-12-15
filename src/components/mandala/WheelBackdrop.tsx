import { memo } from "react";
import type { Layout } from "@/lib/layout";
import { palette } from "@/lib/theme";

/**
 * The parts of the wheel that are always drawn: sector wedges, the ring 1 bands,
 * the ring circles and the centre disk. They never change after the layout is
 * computed, so this component renders once.
 */
export const WheelBackdrop = memo(function WheelBackdrop({ layout }: { layout: Layout }) {
  const { sectors, rings } = layout;
  return (
    <g className="wheel-backdrop">
      {sectors.map((s) => (
        <path key={`w-${s.id}`} d={s.wedgePath} fill={s.colour} fillOpacity={0.055} />
      ))}
      {rings.halo && <circle className="halo-ring" r={rings.halo} />}
      <circle className="ring ring--moments" r={rings.moments} />
      {rings.tellings.map((r) => (
        <circle key={r} className="ring ring--tellings" r={r} />
      ))}
      {sectors.map((s) => (
        <path key={`b-${s.id}`} className="band" d={s.bandPath} fill={s.colour} fillOpacity={0.13} />
      ))}
      <circle className="ring ring--band" r={rings.bandInner} />
      <circle className="ring ring--band" r={rings.bandOuter} />
      <circle r={rings.centre} fill={palette.centre} />
      <circle className="ring ring--centre" r={rings.centre + 8} />
    </g>
  );
});
