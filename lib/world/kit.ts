// The set, out of a box of known pieces. A picture of a place, or its words, becomes a list of pieces with a size, a colour
// and a spot on the floor; each piece is built from a few plain shapes at its real size, and knows where people stand, sit
// or aim at it. So a basketball court has a hoop to dunk in and a bench to sit on, not only a colour.
import type { Environment, SceneObject, Vec3 } from "../types";
import { COCKPIT_AT, COCKPIT_PARTS, DRIVER_AT, ROBOT_HEIGHT, ROBOT_PARTS } from "./robot";

export const PIECES = {
  court: "painted sports floor, w × d, three colours",
  hoop: "basketball hoop on a post, rim 3.05 m up, faces the way the board looks",
  net: "badminton, tennis or volleyball net, w wide, h high",
  bench: "bench with a back, w wide, faces the way people sit",
  fence: "chain-link fence, w wide, h high",
  floodlight: "tall lamp post with bright panels",
  screen: "big TV or billboard on legs, w × h, faces its audience",
  road: "asphalt strip with a dashed line, w wide, d long",
  pavement: "raised kerb or walkway, w × d",
  pole: "street pole, h high",
  wall: "wall, w wide, h high",
  building: "house or tower with windows, w × h × d",
  stall: "market stall with a counter and an awning, w wide",
  sign: "hanging or standing sign without letters, w × h",
  rubble: "heap of broken blocks, w wide",
  car: "parked car",
  tree: "tree with a round crown, h high",
  bush: "bush or hedge, w wide",
  table: "table, w × h × d",
  chair: "chair, faces the way people sit",
  sofa: "sofa, w wide",
  bed: "bed, w × d",
  shelf: "shelf or cupboard, w × h",
  counter: "counter or desk, w × h × d",
  door: "door in its frame",
  window: "window, w × h",
  lamp: "standing lamp",
  rock: "rock, w wide",
  crate: "crate or box",
  robot: "giant robot or war machine with a cockpit on top, h high, faces its enemy",
  block: "anything else as one box, w × h × d",
  drum: "anything else as one cylinder, w × h",
} as const;
export type PieceKind = keyof typeof PIECES;
export const PIECE_KINDS = Object.keys(PIECES) as [PieceKind, ...PieceKind[]];

export interface Piece {
  id: string;
  kind: PieceKind;
  /** Metres on the floor: x to the right of the picture, z towards us. */
  at: [number, number];
  /** Degrees: 0 looks towards us, 90 to the right of the picture. */
  facing: number;
  /** Width, height, depth in metres. Missing or 0 = the size such a thing has. */
  size?: [number, number, number];
  /** Main colour, second colour, third colour. */
  colors?: string[];
  /** Metres above the floor, for what hangs or stands on something. */
  up?: number;
}

const SIZE: Record<PieceKind, Vec3> = {
  court: [15, 0.02, 12], hoop: [1.8, 3.95, 1.2], net: [6.1, 1.55, 0.06], bench: [1.9, 0.85, 0.55], fence: [8, 3, 0.05], floodlight: [1.6, 7.5, 0.3], screen: [5, 2.8, 0.3], road: [7, 0.02, 60], pavement: [2.4, 0.14, 60],
  pole: [0.16, 5, 0.16], wall: [6, 1.1, 0.25], building: [7, 9, 6], stall: [2.6, 2.4, 1.4], sign: [1.8, 0.7, 0.08], rubble: [2.2, 0.8, 1.6], car: [1.8, 1.4, 4], tree: [2.6, 4.5, 2.6], bush: [1.6, 0.9, 0.9],
  table: [1.4, 0.75, 0.8], chair: [0.5, 0.9, 0.5], sofa: [2, 0.85, 0.9], bed: [1.6, 0.6, 2], shelf: [1.2, 1.9, 0.4], counter: [2.4, 1, 0.7], door: [1, 2.1, 0.12], window: [1.4, 1.2, 0.08], lamp: [0.4, 1.6, 0.4], rock: [1, 0.6, 0.8], crate: [0.7, 0.7, 0.7], robot: [6.6, ROBOT_HEIGHT, 3], block: [1, 1, 1], drum: [0.6, 1, 0.6],
};
const COLORS: Partial<Record<PieceKind, string[]>> = {
  court: ["#2f7fb8", "#2f9a63", "#d9793a"], hoop: ["#f4f6f8", "#e2572b", "#39424e"], net: ["#f7f7f2", "#39424e"], bench: ["#2f8f57", "#39424e"], fence: ["#8c97a3", "#5c6672"], floodlight: ["#39424e", "#fff3c9"], screen: ["#2b3340", "#8fd6ff"],
  road: ["#5a5d66", "#e9dfc3"], pavement: ["#a9a7a3"], pole: ["#4c5560"], wall: ["#b9a58c"], building: ["#b98a72", "#ffd79a", "#7c6459"], stall: ["#8d6b4e", "#e0563b", "#f3e3c3"], sign: ["#d8a13a"], rubble: ["#8d8a86", "#6d6a68"], car: ["#3b78c4"],
  tree: ["#7a5a40", "#5f9a3a"], bush: ["#5f9a3a"], table: ["#9c7350"], chair: ["#7a5c43"], sofa: ["#7b6bb0"], bed: ["#e8e2d5", "#7a5c43"], shelf: ["#8d6b4e", "#c9a57d"], counter: ["#8a6a50", "#d9cbb2"], door: ["#7a5c43", "#d9cbb2"], window: ["#bfe3f5", "#f4f6f8"], lamp: ["#39424e", "#fff3c9"], rock: ["#8d8a86"], crate: ["#b98a56"], block: ["#b9b2a6"], drum: ["#8c97a3"],
};
const DEG = Math.PI / 180;
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const turn = (x: number, z: number, deg: number): [number, number] => [x * Math.cos(deg * DEG) + z * Math.sin(deg * DEG), -x * Math.sin(deg * DEG) + z * Math.cos(deg * DEG)];
export const sizeOf = (p: Piece): Vec3 => SIZE[p.kind].map((v, i) => (p.size?.[i] && p.size[i] > 0.01 ? p.size[i] : v)) as Vec3;

/** A point given in the piece's own axes (x to its left, y up, z the way it faces), in the world. */
export function fromPiece(p: Piece, v: Vec3): Vec3 {
  const [x, z] = turn(v[0], v[2], p.facing);
  return [r3(p.at[0] + x), r3((p.up ?? 0) + v[1]), r3(p.at[1] + z)];
}

/** The shapes of one piece. Their ids begin with the piece's own. */
export function build(p: Piece): SceneObject[] {
  const [w, h, d] = sizeOf(p);
  const all = COLORS[p.kind] ?? ["#b9b2a6"];
  const c = (i: number) => p.colors?.[i] || all[i] || p.colors?.[0] || all[0];
  const out: SceneObject[] = [];
  const add = (name: string, shape: SceneObject["shape"], pos: Vec3, scale: Vec3, color: string, o: { rot?: Vec3; glow?: boolean } = {}) =>
    out.push({ id: `${p.id}:${out.length}`, name: `${p.kind} ${name}`.trim(), shape, position: fromPiece(p, pos), rotation: [o.rot?.[0] ?? 0, p.facing + (o.rot?.[1] ?? 0), o.rot?.[2] ?? 0], scale: scale.map(r3) as Vec3, color, ...(o.glow ? { glow: true } : {}) });
  const box = (name: string, pos: Vec3, s: Vec3, color: string, o?: { rot?: Vec3; glow?: boolean }) => add(name, "box", pos, s, color, o);
  const legs = (y: number, t: number, color: string) => { for (const x of [-1, 1]) for (const z of [-1, 1]) box("leg", [x * (w / 2 - t), y / 2, z * (d / 2 - t)], [t, y, t], color); };
  switch (p.kind) {
    case "court": {
      box("floor", [0, 0.004, 0], [w, 0.008, d], c(0));
      box("half", [-w * 0.3, 0.008, 0], [w * 0.4, 0.008, d], c(1));
      box("lane", [-w * 0.3, 0.012, -d * 0.18], [w * 0.2, 0.008, d * 0.5], c(2));
      for (const x of [-0.5, -0.1, 0.5]) box("line", [x * w * 0.985, 0.014, 0], [0.06, 0.008, d * 0.985], "#f7f7f2");
      for (const z of [-0.5, 0.5]) box("line", [0, 0.014, z * d * 0.985], [w * 0.985, 0.008, 0.06], "#f7f7f2");
      add("ring", "cylinder", [-w * 0.3, 0.013, d * 0.08], [w * 0.2, 0.008, w * 0.2], "#f7f7f2");
      add("ring in", "cylinder", [-w * 0.3, 0.015, d * 0.08], [w * 0.2 - 0.12, 0.008, w * 0.2 - 0.12], c(2));
      break;
    }
    case "hoop": {
      const rim = h * 0.772;
      box("foot", [0, 0.12, -1.15], [0.7, 0.24, 0.7], c(2));
      add("post", "cylinder", [0, (rim + 0.3) / 2, -1.15], [0.16, rim + 0.3, 0.16], c(2));
      box("arm", [0, rim + 0.25, -0.62], [0.12, 0.12, 1.1], c(2));
      box("board", [0, rim + 0.42, -0.06], [w, 1.05, 0.05], c(0));
      box("square", [0, rim + 0.3, -0.03], [0.6, 0.45, 0.012], c(1));
      box("square in", [0, rim + 0.3, -0.022], [0.5, 0.35, 0.012], c(0));
      add("rim", "torus", [0, rim, 0.29], [0.56, 0.56, 0.3], c(1), { rot: [90, 0, 0] });
      for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * Math.PI; add("net", "cylinder", [Math.cos(a) * 0.19, rim - 0.2, 0.29 + Math.sin(a) * 0.19], [0.014, 0.4, 0.014], "#f7f7f2"); }
      break;
    }
    case "net": {
      for (const x of [-1, 1]) add("post", "cylinder", [(x * w) / 2, h / 2, 0], [0.07, h, 0.07], c(1));
      box("tape", [0, h - 0.04, 0], [w, 0.08, 0.03], c(0));
      const [n, low] = [Math.min(30, Math.round(w / 0.24)), h - 0.78];
      for (let i = 1; i < n; i++) box("cord", [-w / 2 + (w * i) / n, (h + low) / 2, 0], [0.014, h - low, 0.014], c(0));
      for (let i = 0; i < 4; i++) box("cord", [0, low + (i * (h - low)) / 4, 0], [w, 0.014, 0.014], c(0));
      break;
    }
    case "bench":
      for (let i = 0; i < 3; i++) box("seat", [0, 0.44, -d * 0.18 + i * 0.17], [w, 0.04, 0.14], c(0));
      for (let i = 0; i < 2; i++) box("back", [0, 0.62 + i * 0.18, -d * 0.36], [w, 0.13, 0.04], c(0), {});
      for (const x of [-1, 1]) { box("leg", [x * (w / 2 - 0.16), 0.22, 0], [0.06, 0.44, d * 0.7], c(1)); box("post", [x * (w / 2 - 0.16), 0.62, -d * 0.4], [0.06, 0.5, 0.05], c(1)); }
      break;
    case "fence": {
      const n = Math.max(1, Math.round(w / 2.6));
      for (let i = 0; i <= n; i++) add("post", "cylinder", [-w / 2 + (w * i) / n, h / 2, 0], [0.07, h, 0.07], c(1));
      for (const y of [0.06, h - 0.04]) box("rail", [0, y, 0], [w, 0.05, 0.05], c(1));
      // Diagonal wires both ways, far enough apart to read as mesh.
      const [step, L] = [0.42, h * Math.SQRT2];
      for (const s of [-1, 1]) for (let x = -w / 2 + h / 2; x <= w / 2 - h / 2 + 0.01; x += step) box("wire", [x, h / 2, 0], [0.018, L, 0.018], c(0), { rot: [0, 0, s * 45] });
      break;
    }
    case "floodlight":
      add("post", "cylinder", [0, h / 2, 0], [0.18, h, 0.18], c(0));
      box("bar", [0, h, 0], [w, 0.1, 0.1], c(0));
      for (const x of [-0.33, 0, 0.33]) for (const y of [-0.28, 0.28]) box("light", [x * w, h + y, 0.1], [w * 0.28, 0.44, 0.1], c(1), { glow: true });
      break;
    case "screen": {
      const base = p.up ? 0 : 2.2;
      box("frame", [0, base + h / 2, 0], [w + 0.3, h + 0.3, d], c(0));
      box("picture", [0, base + h / 2, d / 2 + 0.01], [w, h, 0.02], c(1), { glow: true });
      if (base) for (const x of [-1, 1]) add("leg", "cylinder", [x * w * 0.32, base / 2, 0], [0.2, base, 0.2], c(0));
      break;
    }
    case "robot": {
      const k = h / ROBOT_HEIGHT;
      const put = (list: typeof ROBOT_PARTS, from: Vec3) => { for (const q of list) add("part", q.shape, q.pos.map((v, i) => (v + from[i]) * k) as Vec3, q.size.map((v) => v * k) as Vec3, q.color, { rot: q.rot, glow: q.glow }); };
      put(ROBOT_PARTS, [0, 0, 0]);
      put(COCKPIT_PARTS, COCKPIT_AT);
      break;
    }
    case "road":
      box("asphalt", [0, 0.004, 0], [w, 0.008, d], c(0));
      for (let z = -d / 2 + 1.5; z < d / 2; z += 3.4) box("dash", [0, 0.01, z], [0.14, 0.008, 1.7], c(1));
      for (const x of [-1, 1]) box("edge", [x * (w / 2 - 0.2), 0.01, 0], [0.1, 0.008, d], c(1));
      break;
    case "pavement": box("", [0, h / 2, 0], [w, h, d], c(0)); break;
    case "pole": add("", "cylinder", [0, h / 2, 0], [w, h, w], c(0)); break;
    case "wall": box("", [0, h / 2, 0], [w, h, d], c(0)); box("cap", [0, h, 0], [w + 0.06, 0.08, d + 0.08], c(1)); break;
    case "building": {
      box("", [0, h / 2, 0], [w, h, d], c(0));
      box("roof", [0, h + 0.1, 0], [w + 0.3, 0.25, d + 0.3], c(2));
      const [nx, ny] = [Math.min(5, Math.max(2, Math.round(w / 1.9))), Math.min(6, Math.max(1, Math.round(h / 2.8)))];
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) box("window", [-w / 2 + (w * (i + 0.5)) / nx, (h * (j + 0.55)) / ny, d / 2 + 0.01], [(w / nx) * 0.5, (h / ny) * 0.42, 0.04], (i * 3 + j * 5) % 4 ? c(2) : c(1), { glow: !((i * 3 + j * 5) % 4) });
      break;
    }
    case "stall":
      box("counter", [0, 0.45, 0], [w, 0.9, d * 0.7], c(0));
      for (const x of [-1, 1]) for (const z of [-1, 1]) box("post", [x * w * 0.48, h / 2, z * d * 0.46], [0.07, h, 0.07], c(0));
      for (let i = 0; i < 6; i++) box("awning", [-w / 2 + (w * (i + 0.5)) / 6, h, 0.1], [w / 6, 0.07, d * 1.2], i % 2 ? c(2) : c(1), { rot: [12, 0, 0] });
      break;
    case "sign": { const y = p.up ? 0 : 2.3; box("", [0, y + h / 2, 0], [w, h, d], c(0)); if (y) add("post", "cylinder", [0, y / 2, -0.06], [0.08, y, 0.08], "#4c5560"); break; }
    case "rubble":
      for (let i = 0; i < 9; i++) { const k = 0.45 + ((i * 37) % 10) / 14; box("", [(((i * 53) % 100) / 100 - 0.5) * w, h * k * 0.3, (((i * 29) % 100) / 100 - 0.5) * d], [w * 0.26 * k, h * 0.6 * k, d * 0.3 * k], c(i % 2), { rot: [(i * 31) % 40, (i * 47) % 90, (i * 19) % 35] }); }
      break;
    case "car": add("", "car", [0, h / 2, 0], [w, h, d], c(0)); break;
    case "tree":
      add("trunk", "cylinder", [0, h * 0.28, 0], [w * 0.1, h * 0.56, w * 0.1], c(0));
      add("crown", "sphere", [0, h * 0.7, 0], [w, h * 0.55, d], c(1));
      add("crown", "sphere", [w * 0.26, h * 0.58, w * 0.1], [w * 0.6, h * 0.34, d * 0.6], c(1));
      break;
    case "bush": for (const x of [-0.3, 0, 0.3]) add("", "sphere", [x * w, h * 0.42, 0], [w * 0.5, h * (x ? 0.8 : 1), d], c(0)); break;
    case "table": box("top", [0, h - 0.03, 0], [w, 0.06, d], c(0)); legs(h, 0.06, c(0)); break;
    case "chair": box("seat", [0, 0.45, 0], [w, 0.05, d], c(0)); box("back", [0, 0.7, -d / 2 + 0.03], [w, 0.5, 0.05], c(0)); legs(0.45, 0.05, c(0)); break;
    case "sofa": box("seat", [0, 0.22, 0], [w, 0.44, d], c(0)); box("back", [0, h / 2, -d / 2 + 0.1], [w, h, 0.2], c(0)); for (const x of [-1, 1]) box("arm", [x * (w / 2 - 0.09), 0.32, 0], [0.18, 0.64, d], c(0)); break;
    case "bed": box("frame", [0, h * 0.3, 0], [w, h * 0.6, d], c(1)); box("mattress", [0, h * 0.75, 0], [w * 0.96, h * 0.4, d * 0.96], c(0)); box("pillow", [0, h, -d * 0.38], [w * 0.7, 0.14, d * 0.16], "#ffffff"); break;
    case "shelf": box("back", [0, h / 2, -d / 2 + 0.02], [w, h, 0.04], c(0)); for (let i = 0; i < 5; i++) box("board", [0, 0.03 + ((h - 0.06) * i) / 4, 0], [w, 0.04, d], c(0)); for (const x of [-1, 1]) box("side", [x * (w / 2), h / 2, 0], [0.04, h, d], c(0)); break;
    case "counter": box("", [0, h / 2, 0], [w, h, d], c(0)); box("top", [0, h, 0], [w + 0.08, 0.06, d + 0.08], c(1)); break;
    case "door": box("", [0, h / 2, 0], [w, h, d * 0.6], c(0)); box("frame", [0, h + 0.05, 0], [w + 0.2, 0.1, d], c(1)); for (const x of [-1, 1]) box("frame", [x * (w / 2 + 0.05), h / 2, 0], [0.1, h, d], c(1)); add("knob", "sphere", [w * 0.38, h * 0.48, d * 0.4], [0.07, 0.07, 0.07], "#d9b23a"); break;
    case "window": { const y = p.up ? 0 : 1; box("", [0, y + h / 2, 0], [w + 0.14, h + 0.14, d], c(1)); box("glass", [0, y + h / 2, d / 2], [w, h, 0.02], c(0), { glow: true }); break; }
    case "lamp": add("post", "cylinder", [0, h / 2, 0], [0.05, h, 0.05], c(0)); add("shade", "cone", [0, h, 0], [w, 0.3, w], c(1), { glow: true }); break;
    case "rock": add("", "sphere", [0, h * 0.35, 0], [w, h, d], c(0)); break;
    case "drum": add("", "cylinder", [0, h / 2, 0], [w, h, w], c(0)); break;
    default: box("", [0, h / 2, 0], [w, h, d], c(0));
  }
  return out;
}

/** Where people and things meet a piece: a place to stand, to sit or to aim at, in the world. */
export interface Spot { name: string; at: Vec3; facing: number; how: "stand" | "sit" | "aim" }
export function spotsOf(p: Piece): Spot[] {
  const [w, h, d] = sizeOf(p);
  const s = (name: string, v: Vec3, turned: number, how: Spot["how"]): Spot => ({ name, at: fromPiece(p, v), facing: p.facing + turned, how });
  switch (p.kind) {
    case "hoop": return [s("the middle of the rim", [0, h * 0.772, 0.29], 0, "aim"), s("under the hoop", [0, 0, 0.9], 0, "stand")];
    case "net": return [s("one side of the net", [0, 0, 1.3], 180, "stand"), s("the other side of the net", [0, 0, -1.3], 0, "stand"), s("over the net", [0, h + 0.4, 0], 0, "aim")];
    case "bench": case "sofa": return [s("left end", [w * 0.22, 0, 0.12], 0, "sit"), s("right end", [-w * 0.22, 0, 0.12], 0, "sit")];
    case "chair": return [s("seat", [0, 0, 0.1], 0, "sit")];
    case "screen": return [s("in front of the screen", [0, 0, 6], 180, "stand"), s("the picture", [0, (p.up ? 0 : 2.2) + h / 2, d / 2], 0, "aim")];
    case "pole": return [s("at the pole", [0.5, 0, 0], 0, "stand"), s("high on the pole", [0, h * 0.8, 0], 0, "aim")];
    case "robot": return [s("the cockpit", DRIVER_AT.map((v) => (v * h) / ROBOT_HEIGHT) as Vec3, 0, "sit"), s("in front of the robot", [0, 0, 5], 180, "stand")];
    case "court": case "road": case "pavement": case "fence": case "floodlight": case "building": case "bush": case "tree": return [];
    case "wall": return [s("behind the wall", [0, 0, -d - 0.6], 180, "stand"), s("on top", [0, h, 0], 0, "stand")];
    default: return [s(`in front of the ${p.kind}`, [0, 0, d / 2 + 0.5], 180, "stand")];
  }
}

/* ───────────── words to pieces ───────────── */

/** What a place described like this has in it, laid out so that there is room to act in the middle. */
const READ: [RegExp, (n: string) => Omit<Piece, "id">[]][] = [
  [/basketball|\bhoop|sports? (?:court|complex|ground|field)|playground/, () => [{ kind: "court", at: [1, 0], facing: 0, size: [22, 0, 16] }, { kind: "hoop", at: [-5.2, -3.4], facing: 25 }]],
  [/badminton|tennis|volleyball|\bnet\b/, () => [{ kind: "net", at: [4.6, -1.2], facing: 90 }]],
  [/\bbench/, () => [{ kind: "bench", at: [0.6, -6.2], facing: 0 }]],
  [/fence|sports? (?:court|complex)|playground/, () => [{ kind: "fence", at: [0, -7.4], facing: 0, size: [24, 3.2, 0] }]],
  [/floodlight|sports? (?:court|complex|ground)|stadium/, () => [{ kind: "floodlight", at: [-10, -7.8], facing: 20 }, { kind: "floodlight", at: [10, -7.8], facing: -20 }]],
  [/\btv\b|television|billboard|big screen|screen above|\bscreen\b/, () => [{ kind: "screen", at: [5.4, -8.6], facing: -14 }]],
  [/\broad\b|street|highway/, () => [{ kind: "road", at: [0, 0], facing: 90, size: [8, 0, 90] }, { kind: "pavement", at: [0, -5.4], facing: 90, size: [2.6, 0, 90] }]],
  [/\bpoles?\b|street ?lights?/, () => [-14, -5, 4, 13].map((x) => ({ kind: "pole" as const, at: [x, -4.6] as [number, number], facing: 0 }))],
  [/roadside walls?|low walls?/, () => [{ kind: "wall", at: [-9, -6.6], facing: 0, size: [8, 0.9, 0] }, { kind: "wall", at: [8, -6.6], facing: 0, size: [9, 0.9, 0] }]],
  [/market|stalls?\b|shops?\b/, () => [-7.4, -3.7, 5, 8.4].map((x, i) => ({ kind: "stall" as const, at: [x, -4.4 + (i % 2) * 0.7] as [number, number], facing: i % 2 ? 8 : -6 }))],
  [/city|\btown|street|shopfront|building|road\b/, () => [-16, -8.4, -0.4, 7.6, 15.4].map((x, i) => ({ kind: "building" as const, at: [x, -12.5 - (i % 2)] as [number, number], facing: 0, size: [7.2, 7 + ((i * 5) % 7), 6] as [number, number, number], colors: [["#b98a72", "#ffd79a", "#7c6459"], ["#8f86a8", "#ffcf87", "#655d7e"], ["#c49a6c", "#ffe0a8", "#86694a"]][i % 3] }))],
  [/wreck|broken|rubble|debris|ruin/, () => [[-4.6, -2.2], [3.8, -2.8], [6.8, 0.6]].map(([x, z], i) => ({ kind: "rubble" as const, at: [x, z] as [number, number], facing: i * 40 }))],
  [/\brobot|\bmech\b|(?:armed|giant|war|walking) machine/, () => [{ kind: "robot", at: [6.5, -6.5], facing: -28 }]],
  [/\bsigns?\b/, () => [{ kind: "sign", at: [-5.6, -5.2], facing: 12 }, { kind: "sign", at: [6.6, -5.4], facing: -10 }]],
  [/\bcars?\b|traffic|parking/, () => [{ kind: "car", at: [7, -3.2], facing: 90 }]],
  [/\btrees?\b|park\b|forest|garden/, () => [[-7, -6], [-3.4, -8], [4, -7.4], [8, -5.6]].map(([x, z]) => ({ kind: "tree" as const, at: [x, z] as [number, number], facing: 0 }))],
  [/kitchen|\bbar\b|cafe|counter/, () => [{ kind: "counter", at: [0, -3], facing: 0, size: [4, 0, 0] }, { kind: "shelf", at: [-3, -3.6], facing: 0 }]],
  [/\btables?\b|dining|cafe/, () => [{ kind: "table", at: [2.2, -1.6], facing: 0 }, { kind: "chair", at: [2.2, -2.5], facing: 0 }]],
  [/\bsofa|couch|living room/, () => [{ kind: "sofa", at: [0, -2.4], facing: 0 }]],
  [/\bbed(?:room)?\b/, () => [{ kind: "bed", at: [-2.6, -2.2], facing: 0 }]],
  [/room\b|kitchen|office|house interior|hall\b|cafe/, () => [{ kind: "wall", at: [0, -4.4], facing: 0, size: [11, 3, 0.15] }, { kind: "window", at: [2.4, -4.28], facing: 0 }, { kind: "door", at: [-3.4, -4.26], facing: 0 }]],
];
export function piecesFromWords(words: string): Piece[] {
  const w = words.toLowerCase();
  const n: Record<string, number> = {};
  return READ.flatMap(([re, make]) => (re.test(w) ? make(w) : [])).map((p) => ({ ...p, id: `${p.kind}-${(n[p.kind] = (n[p.kind] ?? 0) + 1)}` }));
}

/** Two colours for the sky, top and horizon, and one for the ground, from what is said about the light. */
export function lightFromWords(words: string): { sky: string; horizon: string; floor?: string } | null {
  const w = words.toLowerCase();
  if (/sunset|sundown|golden hour|dusk|sunrise|dawn/.test(w)) return /dusk/.test(w) && !/orange|golden/.test(w) ? { sky: "#4a4273", horizon: "#f0946a" } : { sky: "#7a5a9e", horizon: "#ffa766" };
  if (/night|midnight/.test(w)) return { sky: "#141c3a", horizon: "#3a4a78" };
  if (/storm|overcast|smoke|fog/.test(w)) return { sky: "#8f99a8", horizon: "#c9ccd0" };
  return null;
}
const GROUND: [RegExp, string][] = [[/sports? (?:court|complex)|basketball/, "#8a8a5e"], [/road|street|city|market/, "#8c8580"], [/beach|desert|sand/, "#ecd9a8"], [/grass|park|forest|garden/, "#8fb06a"]];

/** The set of a place: its pieces turned into shapes. Anything that was put there by hand stays. */
export function setPieces(e: Environment, pieces: Piece[], from: "words" | "picture"): Environment {
  const old = new Set((e.pieces ?? []).map((p) => p.id));
  const own = e.objects.filter((o) => !old.has(o.id.split(":")[0]) || !o.id.includes(":"));
  return { ...e, pieces, matched: from === "picture" ? (e.imageUrl ?? e.refUrl) : e.matched, objects: [...pieces.flatMap(build), ...own] };
}
/** A place that only has words and no set gets one. Nothing that is there already is changed. */
export function furnish(e: Environment): Environment {
  if (e.objects.length || e.pieces) return e;
  const words = `${e.name} ${e.description} ${e.layout ?? ""} ${e.landmarks ?? ""} ${e.timeOfDay ?? ""} ${e.lighting}`;
  const pieces = piecesFromWords(words);
  if (!pieces.length) return e;
  const light = lightFromWords(words);
  const floor = GROUND.find(([re]) => re.test(words.toLowerCase()))?.[1];
  return { ...setPieces(e, pieces, "words"), ...(light ? { skyColor: light.sky, horizonColor: light.horizon } : {}), ...(floor ? { floorColor: floor } : {}) };
}
