// What is on the stage, in words and numbers, from the point of view of whoever is about to move. With this the
// AI can plan motion for this scene (reach that table, look at her, stay in frame) and not a move out of a drawer.
import type { Environment, Vec3 } from "@/lib/types";
import { project, shotCamera } from "./compose";
import { ballAt, bodyAt, centreAt, propAt, rotY, type Compiled } from "./engine";
import { heldShot } from "./make";
import { BALLS } from "./types";

const n2 = (v: number) => String(Math.round(v * 100) / 100);
const v2 = (v: Vec3) => v.map(n2).join(", ");

export function sceneWords(c: Compiled, who: string, t: number, aspect: number, env?: Pick<Environment, "name" | "objects">): string {
  const me = c.doc.elements.find((e) => e.id === who);
  const at = Math.max(0, t);
  const s = me?.kind === "character" ? bodyAt(c, who, at) : null;
  const shot = heldShot(c.doc, at);
  const cam = shot && shotCamera(c, shot, at);
  const seen = (p: Vec3) => {
    if (!cam) return "";
    const q = project(cam, aspect, p);
    return q.depth <= 0 || Math.abs(q.x) > 1 || Math.abs(q.y) > 1 ? ", out of frame" : `, in frame at ${Math.round((q.x + 1) * 50)}% across and ${Math.round((1 - q.y) * 50)}% down`;
  };
  if (!me || !s) return c.doc.elements.slice(0, 40).map((e) => `- ${e.name}: ${v2(centreAt(c, e.id, at))} m${seen(centreAt(c, e.id, at))}`).join("\n");
  const H = s.height;
  const local = (p: Vec3) => rotY([p[0] - s.root[0], p[1] - s.root[1], p[2] - s.root[2]], -s.yaw).map((v) => v / H) as Vec3;
  const lines = [
    `${me.name} at second ${n2(at)}, in its own axes (x = its left, y = up, z = the way it faces, in body heights of ${n2(H)} m, from the floor point it stands on):`,
    `  ${BALLS.map((b) => `${b} ${v2(local(ballAt(c, who, b, at)))}`).join(" · ")}`,
    "AROUND IT, in the same axes:",
    ...c.doc.elements.filter((e) => e.id !== who).slice(0, 40).map((e) => {
      if (e.kind === "character") return `- ${e.name}, a person: head ${v2(local(ballAt(c, e.id, "head", at)))}, feet on ${v2(local(bodyAt(c, e.id, at)!.root))}${seen(ballAt(c, e.id, "head", at))}`;
      const p = propAt(c, e.id, at);
      const size = e.size.map((v) => v / H) as Vec3;
      return `- ${e.name}, ${e.shape}: middle ${v2(local(e.shape === "tree" ? [p.p[0], p.p[1] + e.size[1] / 2, p.p[2]] : p.p))}, size ${v2(size)}${p.held ? ", being held" : ""}${seen(p.p)}`;
    }),
    ...(env?.objects ?? []).slice(0, 30).map((o) => `- ${o.name}, part of ${env!.name}: middle ${v2(local(o.position as Vec3))}, size ${v2((o.scale as Vec3).map((v) => v / H) as Vec3)}`),
  ];
  if (cam && shot) {
    const p = local(cam.pos);
    lines.push(`CAMERA: ${v2(p)} in the same axes. ${me.name}'s head is${seen(ballAt(c, who, "head", at)).replace(/^,/, "") || " in frame"}. Shot size: ${shot.size}. Arcs read best square to this view.`);
  }
  return lines.join("\n");
}
