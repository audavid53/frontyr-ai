// The document in words: what a video model is told about each shot, so the decisions made on the timeline
// are not left for it to guess.
import type { Project } from "@/lib/types";
import { CAMERA_MOVE_INFO } from "./camera-moves";
import { COMPOSITION_INFO, SIZE_INFO } from "./compose";
import { carried, phases } from "./engine";
import { moveOf } from "./moves";
import { BALL_LABEL, SPACING_LABEL, type AnimDoc, type Beat, type Shot } from "./types";

const s1 = (n: number) => `${Math.round(n * 10) / 10}`;
const sentence = (t: string) => (t.trim() ? `${t.trim().replace(/[.\s]+$/, "")}. ` : "");

function pathWords(b: Beat): string {
  const [x, y, z] = b.path.to;
  const flat = Math.hypot(x, z);
  if (b.path.shape === "none" || (flat < 0.05 && Math.abs(y) < 0.05 && !b.path.height)) return "";
  const dir = [Math.abs(x) > 0.1 ? `${s1(Math.abs(x))} m to frame ${x > 0 ? "right" : "left"}` : "", Math.abs(z) > 0.1 ? `${s1(Math.abs(z))} m ${z > 0 ? "towards the front" : "into the distance"}` : "", Math.abs(y) > 0.1 ? `${s1(Math.abs(y))} m ${y > 0 ? "up" : "down"}` : ""].filter(Boolean).join(" and ");
  const shape = { none: "", straight: "in a straight line", arc: `in an arc ${s1(b.path.height)} m high`, curve: "along a curve", bounce: `in shrinking bounces from ${s1(b.path.height)} m` }[b.path.shape];
  return `Travels ${[dir, shape].filter(Boolean).join(" ")}. `;
}

/** One beat as direction, with its times counted from `zero`. */
export function beatWords(b: Beat, name: string, zero = 0): string {
  const p = phases(b);
  const at = b.start - zero;
  const t = (x: number) => s1(at + x);
  const thing = moveOf(b.move).region === "prop";
  const said = b.speech?.line.trim();
  return (
    `${t(0)}–${t(p.dur)} s, ${name}: ` +
    (p.antic > 0.05 ? `Wind-up (until ${t(p.antic)} s): ${sentence(b.antic.text)}` : "") +
    `${sentence(b.reading ?? "")}${sentence(b.action || b.label)}${pathWords(b)}` +
    (said ? `Says: “${said}” (${b.speech!.energy > 0.7 ? "loud" : b.speech!.energy < 0.3 ? "quiet" : "speaking"}). ` : "") +
    (p.settle > 0.05 ? `Settle (from ${t(p.antic + p.action)} s): ${sentence(b.settle.text)}` : "") +
    (b.rig && carried(b) ? "The poses ride along the path. " : b.rig ? `${b.rig.air ? `${b.rig.flip ? `Leaves the ground and turns over (${b.rig.flip} flip)` : "Leaves the ground"}, lands` : "Stays on the ground, ends"} ${s1(Math.hypot(b.rig.end.hips[0], b.rig.end.hips[2]))} body heights from where it began.${b.rig.fall ? " Then falls and lies where it falls." : ""} ${b.rig.snap > 0.25 ? "Snaps out of the wind-up and eases into the action." : b.rig.snap < -0.25 ? "Lingers in the wind-up, then goes." : "Bursts out of the wind-up."} ` : b.poses ? `Key poses: ${b.poses.map((k) => `${t(k.t * p.dur)} s ${k.name.toLowerCase()}${(k.stretch ?? 0) < -0.35 ? " (squashed)" : (k.stretch ?? 0) > 0.35 ? " (stretched)" : ""}, ${SPACING_LABEL[k.ease].toLowerCase()}`).join("; ")}. ` : `Pace: ${SPACING_LABEL[b.spacing].toLowerCase()}. `) +
    `Weight: ${b.weight > 0.66 ? "heavy" : b.weight < 0.34 ? "light" : "medium"}${thing ? "" : `, led by the ${BALL_LABEL[b.driver].toLowerCase()}`}. ${sentence(b.force)}` +
    (!thing && b.secondary.amount > 0.05 ? sentence(b.secondary.text) : "") +
    (!thing && b.intent !== "neutral" ? `Feeling: ${b.intent}.` : "")
  ).trim();
}

export function shotPrompt(p: Pick<Project, "style" | "characters" | "environments">, doc: AnimDoc, shot: Shot): string {
  const end = shot.start + shot.dur;
  const beats = doc.beats.filter((b) => b.start < end && b.start + b.dur > shot.start).sort((a, b) => a.start - b.start);
  const seen = new Set([...beats.map((b) => b.el), ...shot.on, ...Object.keys(shot.marks)]);
  const cast = doc.elements.filter((e) => seen.has(e.id) || (e.kind === "prop" && !e.attach && e.shape === "tree"));
  const names = new Map(doc.elements.map((e) => [e.id, e.name]));
  const env = p.environments.find((e) => e.id === doc.envId) ?? p.environments[0];
  const people = cast.filter((e) => e.kind === "character").map((e) => {
    const c = p.characters.find((x) => x.id === e.refId || x.name === e.name);
    return `${e.name}: ${c?.prompt || c?.description || `${e.build} build, ${s1(e.height)} m tall`}`;
  });
  return [
    p.style.prompt ? `STYLE: ${p.style.prompt}` : "",
    env ? `PLACE: ${env.prompt || env.description}` : "",
    people.length ? `CAST: ${people.join("; ")}` : "",
    `SHOT: ${s1(shot.dur)} seconds. ${SIZE_INFO[shot.size].label}, ${COMPOSITION_INFO[shot.rule].label.toLowerCase()}${shot.on[0] ? ` on ${names.get(shot.on[0]) ?? "the subject"}` : ""}. ${shot.move ? `${CAMERA_MOVE_INFO[shot.move.id].words}${shot.move.reverse ? ", played backwards from its end" : ""}, ${SPACING_LABEL[shot.spacing ?? "ease-in-out"].toLowerCase()}.` : shot.follow > 0.05 ? "The camera travels with the subject, slightly late." : shot.cameraEnd ? "The camera moves slowly from its first framing to its last." : "The camera is still."}`,
    beats.length ? `ACTION, second by second:\n${beats.map((b) => `- ${beatWords(b, names.get(b.el) ?? "Subject", shot.start)}`).join("\n")}` : "",
    "Follow the block-out for position, timing and pose. Head and hands travel in arcs, never straight lines. Each body part has its own arc; nothing starts or stops together. Heads stretch and squash slightly with the words.",
  ].filter(Boolean).join("\n\n");
}
