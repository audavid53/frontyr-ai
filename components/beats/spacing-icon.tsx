import { spacingAt } from "@/lib/beats/engine";
import type { Spacing } from "@/lib/beats/types";

/** The spacing as an animator draws it: one dot per frame along a line. */
export function SpacingIcon({ kind }: { kind: Spacing }) {
  const n = 9;
  return (
    <svg viewBox="0 0 44 26" className="w-full" aria-hidden>
      {Array.from({ length: n }, (_, i) => {
        const s = spacingAt(kind, i / (n - 1));
        return <circle key={i} cx={5 + s * 34} cy={21 - Math.sin(Math.PI * s) * 14} r={2.6} fill="var(--brand-600)" fillOpacity={0.55} />;
      })}
    </svg>
  );
}
