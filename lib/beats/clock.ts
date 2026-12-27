// What play plays: the selected beat over and over, or everything when none is selected.
import type { Beat } from "./types";

/** A beat may be run into from this far before its start. */
const RUN_IN = 0.2;

/** The time after `dt` seconds, or null when playing stops. `fresh` is the first step after pressing play. */
export function tick(t: number, dt: number, end: number, loop: boolean, fresh: boolean, beat?: Pick<Beat, "start" | "dur">): number | null {
  const from = beat?.start ?? 0;
  const to = beat ? beat.start + beat.dur : end;
  if (to <= from) return null;
  if (beat && t < from - RUN_IN) return from;
  const next = t + dt;
  if (next < to) return next;
  return loop || fresh || (beat && t > to) ? from : null;
}
