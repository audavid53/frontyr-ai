// Who stands where in a place that has things in it: at the hoop when they play basketball, on the bench when they sit, with
// a defender between the ball and the rim. Read from the words of the script; anybody the words do not place is left alone.
import { sizeOf, spotsOf, type Piece } from "@/lib/world/kit";
import type { AnimElement } from "@/lib/beats/types";
import type { Vec3 } from "@/lib/types";
import type { StoryBeat } from "./types";

const AT: [RegExp, Piece["kind"][]][] = [
  [/basketball|dunk|dribbl|\bhoop|\brim\b/i, ["hoop"]],
  [/badminton|shuttlecock|racket|tennis|volleyball|\bnet\b/i, ["net"]],
  [/\bbench|\bsofa|\bcouch|\bchair|\bseat|selfie|\bsit/i, ["bench", "sofa", "chair"]],
  [/\btv\b|television|screen|billboard|\bnews\b/i, ["screen"]],
  [/cockpit|\brobot\b/i, ["robot"]],
  [/\bpole\b/i, ["pole"]],
  [/\bstall|\bmarket\b/i, ["stall"]],
  [/\bcounter|\bdesk\b/i, ["counter"]],
  [/\btable\b/i, ["table"]],
  [/\bcar\b/i, ["car"]],
  [/behind (?:a|the) wall|\bwall\b/i, ["wall"]],
];
const GUARDS = /\bguard|\bblock|\bdefend|\bmark(?:s|ing)\b/i;
const r2 = (n: number) => Math.round(n * 100) / 100;
const face = (from: Vec3, to: Vec3) => Math.round((Math.atan2(to[0] - from[0], to[2] - from[2]) * 180) / Math.PI);
const named = (name: string) => new RegExp(`\\b${name.replace(/[^\p{L}\p{N} ]/gu, ".")}\\b`, "iu");

/** Puts people at the pieces their words name. Returns who was placed. */
export function standAt(elements: AnimElement[], beats: StoryBeat[], pieces: Piece[]): Set<string> {
  const placed = new Set<string>();
  const used = new Set<string>();
  for (const e of elements) {
    if (e.kind !== "character" || !e.refId) continue;
    // Their own part of the first sentence about them, or the whole of it.
    // Somebody on the news is on the screen, not on the court.
    const screen = /news ?(?:reader|caster)|presenter|anchor(?:man|woman)?$/i.test(e.name) && pieces.find((p) => p.kind === "screen");
    if (screen) {
      const [aim, h] = [spotsOf(screen).find((s) => s.how === "aim")!.at, sizeOf(screen)[1]];
      e.height = r2(h * 0.92);
      const a = (screen.facing * Math.PI) / 180;
      e.pos = [r2(aim[0] + Math.sin(a) * 0.25), r2(aim[1] - h / 2 + 0.05), r2(aim[2] + Math.cos(a) * 0.25)];
      e.facing = screen.facing;
      placed.add(e.id);
      continue;
    }
    const beat = beats.find((b) => named(e.name).test(b.action)) ?? beats.find((b) => b.who.includes(e.refId!));
    if (!beat) continue;
    const own = beat.action.split(/(?<=[.;!?])\s+|,?\s+(?=while\b|then\b|as\b)/i).filter((x) => named(e.name).test(x)).join(" ");
    const read = (w: string) => AT.flatMap(([re, kinds]) => (re.test(w) ? pieces.filter((p) => kinds.includes(p.kind)) : []))[0];
    const piece = read(own) ?? read(beat.action);
    if (!piece) continue;
    // Only its driver is in the machine. The others stay where the words leave them.
    if (piece.kind === "robot" && !/cockpit|\b(?:in(?:side)?|drives?|pilots?|controls?) (?:the|a|his|her|their)? ?(?:\w+ )?robot/i.test(own)) continue;
    const spots = spotsOf(piece);
    const rim = spots.find((s) => s.name.includes("rim"));
    if (rim) {
      // The attacker starts out on the court, a defender halfway, each looking at the other.
      const others = elements.filter((x) => placed.has(x.id) && used.has(`${piece.id}:${x.id}`));
      const guard = GUARDS.test(own) && !/\bpast\b|dribbl/i.test(own);
      const a = (piece.facing * Math.PI) / 180;
      const away = guard ? 2.9 : 4.6 + others.length * 0.4;
      const side = guard ? 0.15 : others.length > 1 ? 1.4 * others.length : 0;
      e.pos = [r2(rim.at[0] + Math.sin(a) * away + Math.cos(a) * side), 0, r2(rim.at[2] + Math.cos(a) * away - Math.sin(a) * side)];
      e.facing = guard ? piece.facing : face(e.pos, rim.at);
      used.add(`${piece.id}:${e.id}`);
    } else {
      const free = spots.find((s) => s.how !== "aim" && !used.has(`${piece.id}:${s.name}`)) ?? undefined;
      const spot = free ?? spots.find((s) => s.how !== "aim");
      if (!spot) continue;
      const n = free ? 0 : [...used].filter((k) => k.startsWith(`${piece.id}:`)).length;
      used.add(`${piece.id}:${free ? spot.name : e.id}`);
      e.pos = [r2(spot.at[0] + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 1), piece.kind === "robot" ? spot.at[1] : 0, r2(spot.at[2] + (n > 2 ? 0.8 : 0))];
      e.facing = Math.round(spot.facing);
      if (spot.how === "sit" && !/\b(?:sits? down|walks? (?:up )?to|goes to)\b/i.test(own)) e.pose = "sit";
      used.add(`${piece.id}:${spot.name}`);
    }
    placed.add(e.id);
  }
  return placed;
}
