// Stand-in sounds the app makes itself, so an animatic is never silent: no key, no download, no licence. Each is a
// few lines of noise and sine worked out sample by sample. A generated or uploaded recording takes its place.
export const RATE = 22050;

export const FOLEY = {
  steps: "Footsteps", soft: "Soft steps", whoosh: "Whoosh", thud: "Thud", hit: "Hit", crash: "Crash", bounce: "Bounce", roll: "Rolling", scrape: "Scrape", cloth: "Rustle", creak: "Creak", slap: "Slap", door: "Door", knock: "Knock", engine: "Engine", splash: "Splash", glass: "Glass", bell: "Bell", beep: "Beeps", cheer: "Cheer",
  wind: "Wind", rain: "Rain", birds: "Birds", city: "Traffic", room: "Room tone", waves: "Waves", night: "Crickets", crowd: "Crowd", fire: "Fire", hum: "Low hum",
} as const;
export type FoleyId = keyof typeof FOLEY;
export const isFoley = (x: string | undefined): x is FoleyId => !!x && x in FOLEY;

const TAU = Math.PI * 2;
/** Same sound every time: the noise is counted, not random. */
function noise(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296) * 2 - 1;
  };
}
/** Noise with the highs taken off (and the lows, when asked). */
function band(seed: number, low: number, high = 0) {
  const n = noise(seed);
  const a = 1 - Math.exp((-TAU * low) / RATE);
  const b = high ? 1 - Math.exp((-TAU * high) / RATE) : 0;
  let [x, y] = [0, 0];
  return () => {
    x += a * (n() - x);
    if (!b) return x;
    y += b * (x - y);
    return x - y;
  };
}

type Voice = (t: number) => number;
/** One hit: a low knock, and a burst of noise on top. */
function knockAt(at: number, o: { f: number; fall: number; body: number; click: number; low: number; seed: number }): Voice {
  const n = band(o.seed, o.low);
  return (t) => {
    const x = t - at;
    if (x < 0 || x > o.fall * 9) return 0;
    const e = Math.exp(-x / o.fall);
    return Math.sin(TAU * o.f * x * (1 - Math.min(0.5, x * 1.8))) * e * o.body + n() * Math.exp(-x / (o.fall * 0.45)) * o.click;
  };
}
const all = (list: Voice[]): Voice => (t) => list.reduce((s, v) => s + v(t), 0);
const each = (dur: number, gap: number, make: (at: number, i: number) => Voice): Voice => all(Array.from({ length: Math.max(1, Math.floor(dur / gap + 0.3)) }, (_, i) => make(i * gap + 0.04, i)));
/** A swell from nothing to nothing over the whole sound. */
const swell = (t: number, dur: number, peak = 0.5) => {
  const u = t / dur;
  return u <= 0 || u >= 1 ? 0 : u < peak ? Math.sin((u / peak) * (Math.PI / 2)) ** 2 : Math.cos(((u - peak) / (1 - peak)) * (Math.PI / 2)) ** 2;
};
const chirp = (at: number, f: number, seed: number): Voice => (t) => {
  const x = t - at;
  return x < 0 || x > 0.16 ? 0 : Math.sin(TAU * (f + Math.sin(x * 90 + seed) * 420) * x) * Math.sin((x / 0.16) * Math.PI) * 0.22;
};

function voiceOf(id: FoleyId, dur: number, beat: number): Voice {
  switch (id) {
    case "steps":
    case "soft": {
      const k = id === "soft" ? 0.4 : 1;
      return each(dur, beat || 0.5, (at, i) => knockAt(at, { f: i % 2 ? 92 : 104, fall: 0.035, body: 0.6 * k, click: 0.7 * k, low: 1500, seed: 11 + i }));
    }
    case "whoosh": {
      const n = band(3, 2400, 300);
      return (t) => n() * swell(t, dur, 0.6) * 2.4;
    }
    case "thud":
      return knockAt(0, { f: 68, fall: 0.11, body: 1, click: 0.8, low: 700, seed: 5 });
    case "hit":
      return knockAt(0, { f: 130, fall: 0.06, body: 0.9, click: 1.6, low: 3200, seed: 7 });
    case "slap":
      return knockAt(0, { f: 300, fall: 0.025, body: 0.5, click: 1.8, low: 5200, seed: 8 });
    case "crash":
      return all([knockAt(0, { f: 60, fall: 0.2, body: 0.9, click: 1.4, low: 4200, seed: 9 }), ...[0.09, 0.16, 0.27, 0.41].map((at, i) => knockAt(at, { f: 180 + i * 130, fall: 0.05, body: 0.35, click: 0.7, low: 5000, seed: 20 + i }))]);
    case "bounce": {
      const list: Voice[] = [];
      for (let at = 0, gap = Math.min(0.55, dur * 0.35), i = 0; at < dur && i < 9; at += gap, gap *= 0.72, i++) list.push(knockAt(at, { f: 150, fall: 0.05, body: 0.8 * 0.78 ** i, click: 0.35 * 0.78 ** i, low: 1800, seed: 30 + i }));
      return all(list);
    }
    case "roll": {
      const n = band(13, 260);
      return (t) => n() * (0.7 + 0.3 * Math.sin(t * 38)) * Math.max(0, 1 - t / dur) ** 0.6 * 4;
    }
    case "scrape": {
      const n = band(17, 1700, 350);
      return (t) => n() * (0.6 + 0.4 * Math.sin(t * 23)) * Math.min(1, t * 12, (dur - t) * 10) * 1.7;
    }
    case "cloth": {
      const n = band(19, 4200, 1200);
      return (t) => n() * swell(t, dur, 0.35) * 0.9;
    }
    case "creak":
      return (t) => (((t * (95 + 60 * (t / dur))) % 1) - 0.5) * swell(t, dur, 0.4) * 0.35;
    case "door":
      return all([voiceOf("creak", dur * 0.7, 0), knockAt(dur * 0.72, { f: 85, fall: 0.09, body: 1, click: 0.9, low: 1100, seed: 41 })]);
    case "knock":
      return all([0, 0.2, 0.4].map((at, i) => knockAt(at, { f: 210, fall: 0.035, body: 0.9, click: 0.4, low: 1600, seed: 50 + i })));
    case "engine": {
      const n = band(23, 420);
      return (t) => (Math.sin(TAU * 52 * t) * 0.35 + ((t * 104) % 1) * 0.25 - 0.12 + n() * 1.2) * Math.min(1, t * 4, (dur - t) * 4) * 0.8;
    }
    case "splash": {
      const n = band(29, 3800, 500);
      return (t) => n() * Math.min(1, t * 60) * Math.exp(-t / (dur * 0.28)) * 2.4;
    }
    case "glass":
      return all([0, 0.03, 0.08, 0.15, 0.24].map((at, i): Voice => (t) => (t < at ? 0 : Math.sin(TAU * (2100 + i * 730) * (t - at)) * Math.exp(-(t - at) / 0.09) * 0.3)));
    case "bell":
      return (t) => (Math.sin(TAU * 880 * t) + Math.sin(TAU * 1318 * t) * 0.5 + Math.sin(TAU * 2217 * t) * 0.25) * Math.exp(-t / 0.5) * 0.4;
    case "beep":
      return (t) => (t % 0.4 < 0.12 ? Math.sin(TAU * (t % 0.8 < 0.4 ? 880 : 1175) * t) * 0.3 : 0);
    case "cheer":
    case "crowd": {
      const list = Array.from({ length: 5 }, (_, i) => band(60 + i, 900 + i * 260, 260 + i * 90));
      return (t) => list.reduce((s, n, i) => s + n() * (0.6 + 0.4 * Math.sin(t * (1.7 + i * 0.63) + i * 2)), 0) * (id === "cheer" ? swell(t, dur, 0.3) * 1.3 : 0.5);
    }
    case "wind": {
      const n = band(71, 520, 90);
      return (t) => n() * (0.55 + 0.45 * Math.sin(t * 0.7) * Math.sin(t * 0.31 + 1)) * 2.4;
    }
    case "rain": {
      const [n, drop] = [band(73, 5200, 900), noise(74)];
      return () => n() * 0.75 + (drop() > 0.9992 ? 0.35 : 0);
    }
    case "birds": {
      const [air, list] = [band(79, 700, 120), [] as Voice[]];
      for (let at = 0.4, i = 0; at < dur; i++, at += 0.5 + ((i * 7) % 5) * 0.55) for (let k = 0; k < 1 + (i % 3); k++) list.push(chirp(at + k * 0.19, 2700 + ((i * 383) % 900), i));
      return all([() => air() * 0.35, ...list]);
    }
    case "night": {
      const air = band(83, 420, 80);
      return (t) => air() * 0.4 + (t % 0.9 < 0.34 ? Math.sin(TAU * 4300 * t) * (Math.sin(TAU * 27 * t) > 0 ? 1 : 0) * 0.07 : 0);
    }
    case "city": {
      const n = band(89, 300);
      return (t) => n() * (1.6 + Math.sin(t * 0.5) * 0.7) * 1.4;
    }
    case "waves": {
      const n = band(97, 1300, 120);
      return (t) => n() * (0.25 + 0.75 * Math.max(0, Math.sin(t * 0.85)) ** 2) * 1.6;
    }
    case "fire": {
      const [n, pop] = [band(101, 380), noise(102)];
      return () => n() * 1.5 + (pop() > 0.9988 ? pop() * 0.6 : 0);
    }
    case "hum":
      return (t) => (Math.sin(TAU * 58 * t) + Math.sin(TAU * 116.4 * t) * 0.4) * 0.22;
    case "room":
    default: {
      const n = band(107, 240);
      return () => n() * 0.8;
    }
  }
}

/** Seconds a stand-in lasts by itself, for the ones that are over quickly. */
const LONG: Partial<Record<FoleyId, number>> = { thud: 0.6, hit: 0.45, slap: 0.3, crash: 1, knock: 0.7, glass: 0.7, bell: 1.6 };
/** Backgrounds are made once at this length and repeated. */
export const LOOP_SECS = 12;
export const isLoop = (id: FoleyId) => ["wind", "rain", "birds", "city", "room", "waves", "night", "crowd", "fire", "hum"].includes(id);

/** The sound as samples, −1…1. `beat` is the gap between footsteps, in seconds. */
export function foley(id: FoleyId, secs: number, beat = 0): Float32Array {
  const dur = Math.max(0.05, isLoop(id) ? Math.min(secs, LOOP_SECS) : Math.min(secs, LONG[id] ?? 20));
  const out = new Float32Array(Math.ceil(dur * RATE));
  const v = voiceOf(id, dur, beat);
  let peak = 1e-6;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs((out[i] = v(i / RATE))));
  // Every stand-in is as loud as the next one; backgrounds sit far under the action. Soft ends, so nothing clicks.
  const k = (isLoop(id) ? 0.28 : 0.75) / peak;
  const edge = Math.min(out.length / 2, RATE * (isLoop(id) ? 0.4 : 0.004));
  for (let i = 0; i < out.length; i++) out[i] *= k * Math.min(1, (i + (isLoop(id) ? 0 : edge)) / edge, (out.length - i) / edge);
  return out;
}
