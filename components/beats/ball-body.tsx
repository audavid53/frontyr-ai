"use client";
// A character drawn as balls. "Body" joins them with limbs in the character's own colours; "balls" and
// "dots" show the tracked balls themselves. Every shape is placed from lib/beats/engine.ts each frame.
import { useRef } from "react";
import { useFrame, useThree, type ThreeEvent } from "@react-three/fiber";
import { CylinderGeometry, DoubleSide, Euler, Group, Matrix4, Mesh, Quaternion, SphereGeometry, Vector3 } from "three";
import { ballAt, bodyAt, cutAge, faceAt, limbs, overturn, rotY as spin, trail, type BallState } from "@/lib/beats/engine";
import { drawnAt } from "@/lib/beats/make";
import { BALL_COLOR, BALLS, type AnimElement, type Ball, type Wear } from "@/lib/beats/types";
import type { Vec3 } from "@/lib/types";
import { isWhole } from "@/lib/beats/faces";
import { eyesPatch, faceTexture, mouthPatch } from "./face-sprite";
import { useEditorApi, usePlayer, useView } from "./state";

const SPHERE = new SphereGeometry(1, 32, 24);
const TUBE = new CylinderGeometry(1, 1, 1, 20, 1, true);
/** Hips to chest: narrower at the top of the unit, as wide as the two balls it joins. */
const WAIST = new CylinderGeometry(0.98, 1, 1, 32, 1, true);
const SKIRT = new CylinderGeometry(0.8, 1.2, 1, 32, 3, true);
const CAPE_ROWS = 9;
const CAPE_COLS = 7;
const UP = new Vector3(0, 1, 0);

/** Ball sizes in body heights. */
const RADIUS: Record<Ball, number> = { hips: 0.118, chest: 0.122, head: 0.108, handL: 0.05, handR: 0.05, footL: 0.05, footR: 0.05 };
const DOT: Record<Ball, number> = { hips: 0.105, chest: 0.05, head: 0.065, handL: 0.062, handR: 0.055, footL: 0.062, footR: 0.05 };
const BUILD = { slim: 0.8, average: 1, stocky: 1.32 } as const;

const v1 = new Vector3();
const v2 = new Vector3();
const m1 = new Matrix4();
const m2 = new Matrix4();

/** Volume-keeping stretch along the travel, then squash straight down. */
/** The pull of speed along the travel, into `m2`. */
function stretched({ stretch: k, dir: [x, y, z] }: BallState) {
  const a = 1 / Math.sqrt(k);
  const d = k - a;
  return m2.set(a + d * x * x, d * x * y, d * x * z, 0, d * x * y, a + d * y * y, d * y * z, 0, d * x * z, d * y * z, a + d * z * z, 0, 0, 0, 0, 1);
}
function placeBall(mesh: Mesh, p: Vec3, r: number, s?: BallState) {
  mesh.matrixAutoUpdate = false;
  const q = s?.squash ?? 1;
  const w = 1 / Math.sqrt(q);
  m1.makeScale(w * r, q * r, w * r);
  if (s && s.stretch > 1.005) m1.premultiply(stretched(s));
  m1.setPosition(p[0], p[1], p[2]);
  mesh.matrix.copy(m1);
  mesh.matrixWorldNeedsUpdate = true;
}
function placeTube(mesh: Mesh, a: Vec3, b: Vec3, r: number, flat = 1) {
  v1.set(...a);
  v2.set(...b).sub(v1);
  const L = v2.length();
  mesh.visible = L > 1e-4;
  mesh.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  mesh.quaternion.setFromUnitVectors(UP, v2.normalize());
  mesh.scale.set(r, L, r * flat);
}

/** Links in a braid. */
const TAIL = 8;
const LIMB = ["armL1", "armL2", "armR1", "armR2", "legL1", "legL2", "legR1", "legR2"] as const;
const JOINT = ["shoulderL", "shoulderR", "elbowL", "elbowR", "hipL", "hipR", "kneeL", "kneeR"] as const;

/** The body exactly as drawn, while its beat is being posed and nothing plays. */
export const isPosing = (el: string, beats: { id: string; el: string; poses?: unknown[]; rig?: unknown }[]) => {
  const { layer, tab, sel, mode } = useView.getState();
  return (!!layer || !!tab) && mode === "action" && !usePlayer.getState().playing && sel?.kind === "beat" && beats.some((b) => b.id === sel.id && b.el === el && (tab ? b.rig : b.poses));
};
const DEG = Math.PI / 180;
const e1 = new Euler();
const x1 = new Vector3();
const y1 = new Vector3();
const z1 = new Vector3();
const q1 = new Quaternion();

export function BallBody({ el, wear: worn, selected, onSelect, onBallDown }: { el: AnimElement; wear?: Wear; selected: boolean; onSelect: () => void; onBallDown?: (ball: Ball, e: ThreeEvent<PointerEvent>) => void }) {
  const { compiled, doc } = useEditorApi();
  const look = useView((s) => s.look);
  const active = useView((s) => s.ball);
  const parts = useRef(new Map<string, Mesh>());
  const face = useRef<Group>(null);
  const hair = useRef<(Mesh | null)[]>([]);
  const tails = useRef<(Mesh | null)[]>([]);
  const cape = useRef<Mesh>(null);
  const skirt = useRef<Mesh>(null);
  const eyes = useRef<Mesh>(null);
  const mouth = useRef<Mesh>(null);
  const invalidate = useThree((s) => s.invalidate);
  const sprites = el.face !== "dots";
  const reg = (k: string) => (m: Mesh | null) => void (m ? parts.current.set(k, m) : parts.current.delete(k));
  const body = look === "body";
  const wide = BUILD[el.build];
  // What they wear decides the hair and the cape; without it the plain look of the element stands.
  const style = worn?.hair.style;
  const hairy = worn ? "none" : el.hair;
  const caped = el.cloth === "cape" || !!worn?.cape;

  useFrame(() => {
    const posing = isPosing(el.id, doc.beats);
    const t = posing ? usePlayer.getState().t : drawnAt(doc, usePlayer.getState().t, el.id);
    const s = bodyAt(compiled, el.id, t, posing);
    if (!s) return;
    const H = s.height;
    /** The body's own directions in the world, also while it is upside down. */
    const rotY = (v: Vec3, deg: number) => overturn(spin(v, deg), s.over);
    const get = (k: string) => parts.current.get(k);
    for (const b of BALLS) {
      const m = get(b);
      const girth = b === "hips" || b === "chest" ? wide : b === "head" ? 1 + (wide - 1) * 0.15 : 1 + (wide - 1) * 0.5;
      if (!m) continue;
      placeBall(m, s.balls[b].p, (body ? RADIUS[b] * girth : DOT[b]) * H, s.balls[b]);
    }
    const l = limbs(s, 1 + (wide - 1) * 0.7);
    if (body)
      for (const side of ["L", "R"] as const) {
        const foot = get(`foot${side}`);
        const turned = (k: "foot" | "hand") => {
          const [yaw, pitch, roll] = s.rig.turns[`${k}${side}`];
          return m2.makeRotationFromEuler(e1.set(pitch * DEG, yaw * DEG, roll * DEG, "YXZ"));
        };
        // A foot is a ball with a toe: longer forward and flatter. Flat on the ground it turns with the body; off it, the toe stands square to the shin.
        if (foot) {
          const p = s.balls[`foot${side}`].p;
          const off = Math.min(1, Math.max(0, (p[1] - s.root[1]) / H - 0.05) / 0.08);
          const f = rotY([0, 0, 1], s.yaw);
          const d = x1.set(p[0] - l[`knee${side}`][0], p[1] - l[`knee${side}`][1], p[2] - l[`knee${side}`][2]).normalize();
          const u = overturn([0, 1, 0], s.over);
          z1.set(f[0] + u[0] * 0.6, f[1] + u[1] * 0.6, f[2] + u[2] * 0.6);
          z1.addScaledVector(d, -z1.dot(d)).normalize().lerp(v1.set(...f), 1 - off).normalize();
          y1.set(...u).addScaledVector(z1, -z1.dot(v1.set(...u))).normalize();
          x1.crossVectors(y1, z1);
          foot.matrix.multiply(m1.makeBasis(x1, y1, z1)).multiply(turned("foot")).multiply(m2.makeScale(0.95, 0.8, 1.7)).multiply(m1.makeTranslation(0, 0, 0.28));
        }
        // A hand is a mitten that carries on from the forearm, with a thumb to show which way it is turned.
        const hand = get(`hand${side}`);
        const thumb = get(`thumb${side}`);
        if (hand && thumb) {
          const h = s.balls[`hand${side}`].p;
          const e = l[`elbow${side}`];
          z1.set(h[0] - e[0], h[1] - e[1], h[2] - e[2]).normalize();
          const out = rotY([side === "L" ? 1 : -1, 0.35, 0], s.chestYaw);
          y1.set(...out);
          y1.addScaledVector(z1, -y1.dot(z1)).normalize();
          x1.crossVectors(y1, z1);
          hand.matrix.multiply(m1.makeBasis(x1, y1, z1)).multiply(turned("hand"));
          thumb.matrixAutoUpdate = false;
          thumb.matrix.copy(hand.matrix).multiply(m1.makeTranslation(side === "L" ? -0.62 : 0.62, 0, 0.42)).multiply(m2.makeScale(0.34, 0.34, 0.6));
          thumb.matrixWorldNeedsUpdate = true;
          hand.matrix.multiply(m2.makeScale(1, 0.72, 1.25));
        }
      }
    const arm = 0.034 * H * (1 + (wide - 1) * 0.6);
    const leg = 0.046 * H * (1 + (wide - 1) * 0.6);
    if (body) {
      for (const j of JOINT) {
        const m = get(j);
        if (m) placeBall(m, l[j], j.startsWith("shoulder") ? arm * 1.72 : j.startsWith("elbow") ? arm : j.startsWith("hip") ? leg * 1.25 : leg);
      }
      const tube = (k: string, a: Vec3, b: Vec3, r: number, flat = 1) => {
        const m = get(k);
        if (m) placeTube(m, a, b, r, flat);
      };
      tube("armL1", l.shoulderL, l.elbowL, arm);
      tube("armL2", l.elbowL, s.balls.handL.p, arm * 0.95);
      tube("armR1", l.shoulderR, l.elbowR, arm);
      tube("armR2", l.elbowR, s.balls.handR.p, arm * 0.95);
      tube("legL1", l.hipL, l.kneeL, leg);
      tube("legL2", l.kneeL, s.balls.footL.p, leg * 0.92);
      tube("legR1", l.hipR, l.kneeR, leg);
      tube("legR2", l.kneeR, s.balls.footR.p, leg * 0.92);
      tube("waist", s.balls.hips.p, s.balls.chest.p, RADIUS.hips * wide * H * 0.99);
      tube("neck", s.balls.chest.p, s.balls.head.p, 0.05 * H * (1 + (wide - 1) * 0.6));
    } else {
      const tube = (k: string, a: Ball, b: Ball) => {
        const m = get(k);
        if (m) placeTube(m, s.balls[a].p, s.balls[b].p, 0.006 * H);
      };
      tube("waist", "hips", "chest");
      tube("neck", "chest", "head");
      tube("armL1", "chest", "handL");
      tube("armR1", "chest", "handR");
      tube("legL1", "hips", "footL");
      tube("legR1", "hips", "footR");
    }
    if (face.current) {
      const h = s.balls.head;
      face.current.position.set(...h.p);
      face.current.rotation.set((s.headPitch * Math.PI) / 180, (s.headYaw * Math.PI) / 180, 0, "YXZ");
      if (s.over) face.current.quaternion.premultiply(q1.setFromAxisAngle(v1.set(...s.over.ax), s.over.a));
      face.current.scale.set(H / Math.sqrt(h.squash), H * h.squash, H / Math.sqrt(h.squash));
      // The face stretches with the head: one that comes at the camera would otherwise swallow its own eyes.
      face.current.matrixAutoUpdate = false;
      face.current.updateMatrix();
      if (h.stretch > 1.005) face.current.matrix.setPosition(0, 0, 0).premultiply(stretched(h)).setPosition(...h.p);
      face.current.matrixWorldNeedsUpdate = true;
    }
    if (sprites && eyes.current && mouth.current) {
      const f = faceAt(compiled, el.id, t);
      eyes.current.visible = !isWhole(f.mouth) && !worn?.visor;
      eyes.current.geometry = eyesPatch(f.eyes);
      mouth.current.geometry = mouthPatch(f.mouth);
    }
    // Loose parts hang from springs that follow the body late.
    const since = cutAge(compiled, el.id, t);
    if (hairy !== "none" && body) {
      const n = hairy === "long" ? 5 : 3;
      const head = (x: number) => ballAt(compiled, el.id, "head", x);
      for (let i = 0; i < n; i++) {
        const m = hair.current[i];
        if (!m) continue;
        const from = i === 0 ? s.balls.head.p : trail(head, t, 5.2 - i * (hairy === "long" ? 0.75 : 0.9), 0.3, since);
        const back = rotY(hairy === "long" ? [0, 0.075 - i * 0.05, -0.095 - i * 0.012] : [0, [0.058, 0.128, 0.165][i], [-0.034, -0.035, -0.045][i]], s.headYaw);
        const gap: Vec3 = [from[0] - s.balls.head.p[0], from[1] - s.balls.head.p[1], from[2] - s.balls.head.p[2]];
        const far = Math.hypot(...gap) / (0.14 * H * (i / n + 0.2));
        const k = far > 1 ? 1 / far : 1;
        placeBall(m, [s.balls.head.p[0] + gap[0] * k + back[0] * H, s.balls.head.p[1] + gap[1] * k + back[1] * H, s.balls.head.p[2] + gap[2] * k + back[2] * H], (hairy === "long" ? 0.054 - i * 0.004 : [0.074, 0.046, 0.034][i]) * H);
      }
    }
    if ((style === "braids" || style === "long") && body) {
      // Two braids, or one fall of hair, on springs: each link later than the one above it and never through the back.
      const head = (x: number) => ballAt(compiled, el.id, "head", x);
      const ropes = style === "braids" ? [-1, 1] : [0];
      ropes.forEach((side, r) => {
        let at: Vec3 = s.balls.head.p;
        for (let i = 0; i < TAIL; i++) {
          const m = tails.current[r * TAIL + i];
          if (!m) continue;
          const u = i / (TAIL - 1);
          const late = trail(head, t, 4.6 - i * 0.38, 0.32, since);
          const rest = rotY([side * (0.07 + 0.03 * u), 0.03 - 0.4 * u, -0.095 - 0.075 * u], s.headYaw * (1 - u) + s.chestYaw * u);
          const want = [0, 1, 2].map((k) => late[k] + rest[k] * H) as Vec3;
          if (i) {
            // The length of a link is fixed, so a jerk swings it and never stretches it.
            const d = [0, 1, 2].map((k) => want[k] - at[k]) as Vec3;
            const len = Math.hypot(...d) || 1;
            at = [0, 1, 2].map((k) => at[k] + (d[k] / len) * Math.min(len, 0.066 * H)) as Vec3;
          } else at = want;
          placeBall(m, at, (style === "braids" ? 0.034 - 0.012 * u : 0.066 - 0.02 * u) * H);
        }
      });
    }
    if (caped && body) {
      // A sheet hung from the shoulders. Each row follows the chest later than the one above, held to it by its length.
      const g = cape.current?.geometry;
      const pos = g?.attributes.position;
      if (g && pos) {
        const chest = (x: number) => ballAt(compiled, el.id, "chest", x);
        const side = rotY([1, 0, 0], s.chestYaw);
        const back = rotY([0, 0, -1], s.chestYaw);
        const c = s.balls.chest.p;
        const r = 0.125 * wide * H;
        let row: Vec3 = [c[0] + back[0] * r, c[1] + 0.075 * H, c[2] + back[2] * r];
        for (let i = 0; i < CAPE_ROWS; i++) {
          if (i) {
            const late = trail(chest, t, 3.6 - i * 0.28, 0.4, since);
            const u = i / (CAPE_ROWS - 1);
            const want: Vec3 = [0, 1, 2].map((k) => late[k] + back[k] * (r + 0.09 * H * u) - (k === 1 ? 0.6 * H * u - 0.075 * H : 0) - row[k]) as Vec3;
            const len = Math.hypot(...want) || 1;
            const step = (0.6 * H) / (CAPE_ROWS - 1);
            const next = row.map((v, k) => v + (want[k] / len) * step) as Vec3;
            // Never through the back, never through the floor.
            const out = (next[0] - c[0]) * back[0] + (next[2] - c[2]) * back[2];
            const push = Math.max(0, r - out);
            row = [next[0] + back[0] * push, Math.max(s.root[1] + 0.02 * H, next[1]), next[2] + back[2] * push];
          }
          const w = (0.11 + 0.075 * (i / (CAPE_ROWS - 1))) * wide * H;
          for (let j = 0; j < CAPE_COLS; j++) {
            const v = (j / (CAPE_COLS - 1)) * 2 - 1;
            const wrap = -v * v * 0.05 * wide * H;
            pos.setXYZ(i * CAPE_COLS + j, row[0] + side[0] * v * w + back[0] * wrap, row[1], row[2] + side[2] * v * w + back[2] * wrap);
          }
        }
        pos.needsUpdate = true;
        g.computeVertexNormals();
      }
    }
    if (el.cloth === "skirt" && body && skirt.current) {
      const hips = (x: number) => ballAt(compiled, el.id, "hips", x);
      const lag = trail(hips, t, 3.6, 0.35, since);
      const h = s.balls.hips.p;
      const k = 0.55;
      // The hem follows late: it rides up in a drop and swings past at a stop. The knees hold it off the floor.
      const lift = Math.max(-0.05, Math.min(0.12, (lag[1] - h[1]) / H)) * H * k;
      const hem: Vec3 = [h[0] + (lag[0] - h[0]) * k * 0.7, h[1] - 0.17 * H + lift, h[2] + (lag[2] - h[2]) * k * 0.7];
      hem[1] = Math.max(hem[1], Math.min(s.balls.footL.p[1], s.balls.footR.p[1]) + 0.02 * H);
      const top: Vec3 = [h[0], h[1] + 0.045 * H, h[2]];
      placeTube(skirt.current, hem, top, 0.128 * H * wide);
      const short = Math.max(0.05 * H, Math.hypot(top[0] - hem[0], top[1] - hem[1], top[2] - hem[2]));
      const flare = Math.sqrt((0.215 * H) / short);
      skirt.current.scale.x *= Math.min(1.3, flare);
      skirt.current.scale.z *= Math.min(1.3, flare);
    }
  });

  const glow = selected ? "#7ab82b" : "#000000";
  const skin = <meshStandardMaterial color={el.color} roughness={0.62} emissive={glow} emissiveIntensity={selected ? 0.12 : 0} />;
  const cloth = <meshStandardMaterial color={el.accent} roughness={0.8} side={DoubleSide} emissive={glow} emissiveIntensity={selected ? 0.12 : 0} />;
  // Which parts each outfit covers.
  const shorts = <meshStandardMaterial color="#3d4a5c" roughness={0.85} emissive={glow} emissiveIntensity={selected ? 0.12 : 0} />;
  const cover = (color: string) => <meshStandardMaterial color={color} roughness={0.78} emissive={glow} emissiveIntensity={selected ? 0.12 : 0} />;
  const wear = (part: string) => {
    if (worn) {
      if (part.startsWith("foot")) return cover(worn.shoes);
      if (/^hand/.test(part)) return cover(worn.gloves ?? worn.skin);
      if (/^(shoulder|elbow|arm)/.test(part)) return cover(worn.sleeveless ? worn.skin : (part.startsWith("shoulder") ? worn.top : (worn.trim ?? worn.top)));
      if (part === "waist") return cover(worn.belly ?? worn.top);
      if (part === "chest") return cover(worn.top);
      if (/^(hip|knee|leg)/.test(part)) return cover(worn.bottom);
      return cover(worn.skin);
    }
    if (el.cloth === "skirt" || el.cloth === "cape") return part === "hips" || (el.cloth === "cape" && part.startsWith("hip")) ? cloth : skin;
    if (el.cloth !== "outfit") return skin;
    if (/^(chest|waist|shoulder|arm.1)/.test(part)) return cloth;
    return /^(hip|leg.1)/.test(part) ? shorts : skin;
  };
  const down = (b: Ball) => (e: ThreeEvent<PointerEvent>) => onBallDown?.(b, e);
  return (
    <group
      onClick={(e) => {
        if (e.delta > 4) return;
        e.stopPropagation();
        onSelect();
      }}
    >
      {BALLS.map((b) => (
        <mesh key={`${b}${body}`} ref={reg(b)} geometry={SPHERE} castShadow={look !== "dots"} frustumCulled={false} onPointerDown={down(b)}>
          {body ? wear(b) : look === "dots" ? <meshBasicMaterial color={BALL_COLOR[b]} toneMapped={false} /> : <meshStandardMaterial color={BALL_COLOR[b]} roughness={0.35} emissive={BALL_COLOR[b]} emissiveIntensity={active === b ? 0.6 : 0.12} />}
        </mesh>
      ))}
      {body
        ? (["thumbL", "thumbR"] as const).map((k) => (
            <mesh key={k} ref={reg(k)} geometry={SPHERE} castShadow frustumCulled={false}>
              {worn ? cover(worn.gloves ?? worn.skin) : skin}
            </mesh>
          ))
        : null}
      {body
        ? JOINT.map((j) => (
            <mesh key={j} ref={reg(j)} geometry={SPHERE} castShadow frustumCulled={false}>
              {wear(j)}
            </mesh>
          ))
        : null}
      {(body ? [...LIMB, "waist", "neck"] : look === "balls" ? ["waist", "neck", "armL1", "armR1", "legL1", "legR1"] : []).map((k) => (
        <mesh key={`${k}${body}`} ref={reg(k)} geometry={k === "waist" ? WAIST : TUBE} castShadow frustumCulled={false}>
          {body ? wear(k) : <meshStandardMaterial color="#5b6653" roughness={0.9} />}
        </mesh>
      ))}
      {body ? (
        <>
          {style === "braids" || style === "long"
            ? Array.from({ length: TAIL * (style === "braids" ? 2 : 1) }, (_, i) => (
                <mesh key={`t${i}`} ref={(m) => void (tails.current[i] = m)} geometry={SPHERE} castShadow frustumCulled={false}>
                  <meshStandardMaterial color={worn!.hair.color} roughness={0.85} />
                </mesh>
              ))
            : null}
          <group ref={face}>
            {worn ? <Headwear worn={worn} r={RADIUS.head * (1 + (wide - 1) * 0.15)} /> : null}
            {sprites ? (
              <>
                <mesh ref={eyes} frustumCulled={false} scale={RADIUS.head * (1 + (wide - 1) * 0.15)} renderOrder={2}>
                  <meshBasicMaterial map={faceTexture(invalidate)} transparent depthWrite={false} toneMapped={false} />
                </mesh>
                <mesh ref={mouth} frustumCulled={false} scale={RADIUS.head * (1 + (wide - 1) * 0.15)} renderOrder={3}>
                  <meshBasicMaterial map={faceTexture(invalidate)} transparent depthWrite={false} toneMapped={false} />
                </mesh>
              </>
            ) : null}
            {(sprites ? [] : [-1, 1]).map((x) => (
              <group key={x} position={[x * 0.04, 0.012, 0.094]}>
                <mesh geometry={SPHERE} scale={[0.0165, 0.025, 0.012]}>
                  <meshBasicMaterial color="#1d1712" />
                </mesh>
                <mesh geometry={SPHERE} position={[0.005, 0.01, 0.011]} scale={0.0055}>
                  <meshBasicMaterial color="#ffffff" />
                </mesh>
                <mesh geometry={SPHERE} position={[0, 0.039, 0.0]} rotation={[0, 0, x * -0.18]} scale={[0.022, 0.0055, 0.009]}>
                  <meshBasicMaterial color="#33231b" />
                </mesh>
              </group>
            ))}
            {sprites ? null : (
              <mesh geometry={SPHERE} position={[0, -0.014, 0.108]} scale={[0.02, 0.016, 0.017]}>
                {skin}
              </mesh>
            )}
          </group>
          {hairy !== "none"
            ? Array.from({ length: hairy === "long" ? 5 : 3 }, (_, i) => (
                <mesh key={`h${i}`} ref={(m) => void (hair.current[i] = m)} geometry={SPHERE} castShadow frustumCulled={false}>
                  <meshStandardMaterial color="#33231b" roughness={0.9} />
                </mesh>
              ))
            : null}
          {caped ? (
            <mesh ref={cape} castShadow frustumCulled={false}>
              <planeGeometry args={[1, 1, CAPE_COLS - 1, CAPE_ROWS - 1]} />
              {worn?.cape ? <meshStandardMaterial color={worn.cape} roughness={0.8} side={DoubleSide} /> : cloth}
            </mesh>
          ) : null}
          {el.cloth === "skirt" ? (
            <mesh ref={skirt} geometry={SKIRT} castShadow frustumCulled={false}>
              {cloth}
            </mesh>
          ) : null}
        </>
      ) : null}
    </group>
  );
}

/** Hair close to the head, a cap and a visor, in the head's own space (z = the way it looks). */
const DOME = new SphereGeometry(1, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2);
const BAND = new SphereGeometry(1, 32, 12, Math.PI * 0.08, Math.PI * 0.84, Math.PI * 0.4, Math.PI * 0.17);
function Headwear({ worn, r }: { worn: Wear; r: number }) {
  const { hair, cap, visor } = worn;
  const paint = <meshStandardMaterial color={hair.color} roughness={0.9} />;
  const curls = hair.style === "afro" && !cap;
  return (
    <>
      {hair.style === "bald" || cap ? null : (
        <mesh geometry={DOME} scale={[r * 1.07, r * 1.1, r * 1.09]} rotation={[-0.42, 0, 0]} position={[0, r * 0.02, -r * 0.03]} castShadow>{paint}</mesh>
      )}
      {curls ? <mesh geometry={SPHERE} scale={[r * 1.38, r * 1.2, r * 1.2]} position={[0, r * 0.62, -r * 0.42]} castShadow>{paint}</mesh> : null}
      {hair.style === "bun" && !cap ? <mesh geometry={SPHERE} scale={r * 0.46} position={[0, r * 1.05, -r * 0.55]} castShadow>{paint}</mesh> : null}
      {cap ? (
        <>
          <mesh geometry={DOME} scale={[r * 1.1, r * 1.05, r * 1.12]} rotation={[-0.12, 0, 0]} position={[0, r * 0.2, 0]} castShadow><meshStandardMaterial color={cap} roughness={0.75} side={DoubleSide} /></mesh>
          <mesh geometry={SPHERE} scale={[r * 0.78, r * 0.07, r * 0.62]} position={[0, r * 0.4, r * 1.12]} rotation={[0.12, 0, 0]} castShadow><meshStandardMaterial color={cap} roughness={0.75} /></mesh>
        </>
      ) : null}
      {visor ? <mesh geometry={BAND} scale={[r * 1.1, r * 1.1, r * 1.12]} position={[0, -r * 0.02, 0]}><meshStandardMaterial color={visor} emissive={visor} emissiveIntensity={0.7} roughness={0.25} side={DoubleSide} /></mesh> : null}
    </>
  );
}
