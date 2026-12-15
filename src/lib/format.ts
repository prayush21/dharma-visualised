import type { Citation } from "@/lib/schema";

/** Human-readable citation line. Shows only what the data states. */
export function formatCitation(c: Citation): string {
  switch (c.kind) {
    case "vyasa": {
      const ed = c.edition === "ganguli" ? "Ganguli" : "Critical Edition";
      const parts = [`${c.parva} Parva`, c.subParva && `${c.subParva} sub-parva`, c.section && `section ${c.section}`];
      return `${ed}, ${parts.filter(Boolean).join(", ")}`;
    }
    case "work":
      return [c.work, c.author, c.date, c.language, c.locator].filter(Boolean).join(", ");
    case "popular":
      return "Popular tradition";
  }
}
