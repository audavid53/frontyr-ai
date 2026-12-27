// Curves in space. An arc is judged as a whole line, not axis by axis: it keeps its roundness through a key
// and only comes to rest where two keys sit almost on top of each other (a hold).
import type { Vec3 } from "@/lib/types";

const len = (v: Vec3) => Math.hypot(v[0], v[1], v[2]);

/** A smooth line through the points at their times. It starts and ends at rest. */
export function arcThrough(ts: number[], ps: Vec3[]): (t: number) => Vec3 {
  const n = ts.length;
  if (n === 1) return () => ps[0];
  const h = Array.from({ length: n - 1 }, (_, i) => Math.max(1e-6, ts[i + 1] - ts[i]));
  const d = h.map((w, i) => [0, 1, 2].map((k) => (ps[i + 1][k] - ps[i][k]) / w) as Vec3);
  const m = ps.map((_, i): Vec3 => {
    if (i === 0 || i === n - 1) return [0, 0, 0];
    const [a, b] = [d[i - 1], d[i]];
    const v = [0, 1, 2].map((k) => (a[k] * h[i] + b[k] * h[i - 1]) / (h[i - 1] + h[i])) as Vec3;
    // Never faster through a key than three times the slower side: a hold stays held.
    const cap = 3 * Math.min(len(a), len(b));
    const s = len(v) > cap ? cap / len(v) : 1;
    return [v[0] * s, v[1] * s, v[2] * s];
  });
  return (t) => {
    if (t <= ts[0]) return ps[0];
    if (t >= ts[n - 1]) return ps[n - 1];
    let i = 0;
    while (t > ts[i + 1]) i++;
    const u = (t - ts[i]) / h[i];
    const u2 = u * u;
    const u3 = u2 * u;
    return [0, 1, 2].map((k) => (2 * u3 - 3 * u2 + 1) * ps[i][k] + (u3 - 2 * u2 + u) * h[i] * m[i][k] + (3 * u2 - 2 * u3) * ps[i + 1][k] + (u3 - u2) * h[i] * m[i + 1][k]) as Vec3;
  };
}

/**
 * How far to leave the straight line at `t`, for a ball going through `ps`. A head or chest dips under it, as
 * in the seated speech of the lesson (0.4 of the distance); a hand swings out around the body.
 */
export function bow(ts: number[], ps: Vec3[], around: Vec3[] | null, amount: number): (t: number) => Vec3 {
  const at = bowSpans(ps, around, amount);
  return (t) => {
    let i = ts.length - 2;
    while (i > 0 && t < ts[i]) i--;
    return at(i, Math.min(1, Math.max(0, (t - ts[i]) / Math.max(1e-6, ts[i + 1] - ts[i]))));
  };
}
/** The same, by span and share of the way through it. */
export function bowSpans(ps: Vec3[], around: Vec3[] | null, amount: number): (span: number, u: number) => Vec3 {
  const spans = ps.slice(1).map((b, i): Vec3 => {
    const a = ps[i];
    const c: Vec3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = len(c);
    if (L < 1e-3) return [0, 0, 0];
    const side: Vec3 = around ? ([0, 1, 2].map((k) => (a[k] + b[k]) / 2 - (around[i][k] + around[i + 1][k]) / 2) as Vec3) : [0, -1, 0];
    // Only the part square to the line bends it.
    const along = (side[0] * c[0] + side[1] * c[1] + side[2] * c[2]) / (L * L);
    const out = side.map((v, k) => v - c[k] * along) as Vec3;
    const o = len(out);
    if (o < 1e-3) return [0, 0, 0];
    // A dip belongs to sideways travel: straight up or down stays straight.
    const k = (amount * (around ? 0.32 : 0.3) * L * (around ? 1 : o)) / o;
    return [out[0] * k, out[1] * k, out[2] * k];
  });
  return (i, u) => {
    const k = 16 * u * u * (1 - u) * (1 - u);
    const s = spans[i] ?? [0, 0, 0];
    return [s[0] * k, s[1] * k, s[2] * k];
  };
}
