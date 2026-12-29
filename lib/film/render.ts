// Export: a scene cut into stretches a video model can take, what each is asked, and which take is in the film.
import { shotPrompt } from "@/lib/beats/words";
import type { AnimDoc, Shot } from "@/lib/beats/types";
import type { Project } from "@/lib/types";
import { MAX_CLIP_SECONDS } from "@/lib/video-options";
import { mainPicture, sheetPicture } from "@/lib/world";
import type { Board, FilmScene, Take } from "./types";

export interface Stretch {
  /** Its first shot, which names it. */
  id: string;
  from: number;
  to: number;
  shots: Shot[];
}

/** Whole shots, together as long as one clip can be. A longer shot is cut into even parts. */
export function stretches(doc: Pick<AnimDoc, "shots">, most = 12): Stretch[] {
  const out: Stretch[] = [];
  const list = [...doc.shots].sort((a, b) => a.start - b.start).filter((s) => s.dur > 0.05);
  for (const s of list) {
    const last = out.at(-1);
    if (last && s.start + s.dur - last.from <= most + 0.01) {
      last.shots.push(s);
      last.to = s.start + s.dur;
      continue;
    }
    const n = s.dur > MAX_CLIP_SECONDS ? Math.ceil(s.dur / most) : 1;
    for (let i = 0; i < n; i++) out.push({ id: i ? `${s.id}.${i}` : s.id, from: s.start + (s.dur * i) / n, to: s.start + (s.dur * (i + 1)) / n, shots: [s] });
  }
  return out;
}

/** Changes whenever something in this stretch of the animatic does. */
export function stretchKey(doc: AnimDoc, x: Pick<Stretch, "from" | "to">): string {
  const during = (start: number, dur: number) => start < x.to && start + dur > x.from;
  const text = JSON.stringify([x.from, x.to, doc.style, doc.envId, doc.elements, doc.beats.filter((b) => during(b.start, b.dur)), doc.shots.filter((s) => during(s.start, s.dur)).map((s) => [s.start, s.dur, s.camera, s.cameraEnd, s.move, s.follow, s.marks])]);
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

export const takesOf = (s: Pick<FilmScene, "takes">, id: string) => (s.takes ?? []).filter((t) => t.shot === id).sort((a, b) => b.at - a.at);
/** The one that plays: chosen by hand, or the newest that came out. */
export const takeFor = (s: Pick<FilmScene, "takes" | "picked">, id: string): Take | undefined => {
  if (s.picked?.[id] === "none") return undefined;
  const done = takesOf(s, id).filter((t) => t.videoUrl);
  return done.find((t) => t.id === s.picked?.[id]) ?? done[0];
};
export const isRunning = (t: Take) => !!t.job && !t.videoUrl && (t.job.status === "queued" || t.job.status === "running");

export interface Picture {
  label: string;
  url: string;
}
/** Who and where, as pictures. The order is the order the words name them in. */
export function picturesFor(p: Pick<Project, "characters" | "environments" | "style">, doc: AnimDoc, x: Stretch, boards: Board[] = []): Picture[] {
  const seen = new Set([...x.shots.flatMap((s) => s.on), ...doc.beats.filter((b) => b.start < x.to && b.start + b.dur > x.from).map((b) => b.el)]);
  const people = doc.elements.filter((e) => e.kind === "character" && seen.has(e.id)).flatMap((e) => {
    const c = p.characters.find((k) => k.id === e.refId || k.name === e.name);
    const url = c && (sheetPicture(c) ?? mainPicture(c));
    return url ? [{ label: e.name, url }] : [];
  });
  const env = p.environments.find((e) => e.id === doc.envId);
  const place = env && mainPicture(env);
  const style = p.style.imageUrl ?? p.style.refUrl;
  const drawn = boards.filter((b) => b.url && b.t >= x.from - 0.02 && b.t < x.to).sort((a, b) => a.t - b.t)[0];
  return [...(drawn ? [{ label: `the finished look of the frame at ${Math.max(0, drawn.t - x.from).toFixed(1)} s: match its characters, place, light and style`, url: drawn.url! }] : []), ...people, ...(place ? [{ label: `the place, ${env.name}`, url: place }] : []), ...(style ? [{ label: "the drawing style", url: style }] : [])];
}

/** What a model is told about a stretch. `video`: the animatic itself goes along. */
export function stretchPrompt(p: Project, doc: AnimDoc, x: Stretch, o: { pictures: string[]; video: boolean; frame: boolean; limit: number }): string {
  const refs = [o.video ? "@Video1 is the animatic. Follow its cuts, its camera, where everybody stands and when they move. It is a sketch: never copy its simple bodies or flat colours." : o.frame ? "The first picture is the opening frame of the animatic: keep its framing and positions, and draw it finished." : "", ...o.pictures.map((l, i) => `@Image${i + 1} is ${l}.`)].filter(Boolean).join(" ");
  const parts = x.shots.map((s, i) => `${x.shots.length > 1 ? `CUT ${i + 1}, from ${(Math.max(0, s.start - x.from)).toFixed(1)} s\n` : ""}${shotPrompt(p, doc, s)}`);
  // The people and the place are said once.
  const once = parts.map((t, i) => (i ? t.split("\n\n").filter((q) => !/^(?:STYLE|PLACE):/.test(q) && !q.startsWith("Follow the block-out")).join("\n\n") : t));
  const full = [refs, ...once].filter(Boolean).join("\n\n");
  return full.length <= o.limit ? full : `${full.slice(0, o.limit - 1)}…`;
}
