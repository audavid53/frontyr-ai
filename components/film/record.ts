"use client";
// Filming what is on the stage. Scenes are played one after the other in real time onto one canvas, with their sound; where
// a shot has a finished take, the take is filmed in its place.
import { usePlayer, useView } from "@/components/beats/state";
import { pickMime } from "@/components/studio/render/recorder";
import { docEnd } from "@/lib/beats/types";
import type { FilmScene } from "@/lib/film/types";
import { soundForRecording } from "./sound-track";

export interface Filmed {
  blob: Blob;
  mime: string;
  firstFrame: string;
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const stage = () => document.querySelector<HTMLCanvasElement>("[data-stage] canvas");
const picture = () => document.querySelector<HTMLVideoElement>("[data-take][data-on=true]") ?? stage();

export async function film(scenes: Pick<FilmScene, "id" | "anim">[], o: { aspect: number; width: number; sound: boolean; from?: number; to?: number; takes: boolean; stopped: () => boolean; progress: (p: number) => void }): Promise<Filmed | null> {
  if (typeof MediaRecorder === "undefined") throw new Error("This browser cannot record video.");
  const list = scenes.filter((s) => docEnd(s.anim) > 0);
  if (!list.length) throw new Error("There is nothing to film yet.");
  const W = Math.round(o.width / 2) * 2;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = Math.round(W / o.aspect / 2) * 2;
  const g = canvas.getContext("2d")!;
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, canvas.height);
  const view = useView.getState();
  const before = { scene: view.scene, sel: view.sel, arcs: view.arcs, camera: view.camera, orbit: view.orbit, reference: view.reference, mode: view.mode, look: view.look, thirds: view.thirds, filming: null };
  const was = usePlayer.getState();
  const total = list.reduce((n, s) => n + (o.to ?? docEnd(s.anim)) - (o.from ?? 0), 0);
  const mime = pickMime();
  const tracks = [...canvas.captureStream(30).getVideoTracks(), ...(o.sound ? await soundForRecording() : [])];
  const rec = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: 12_000_000 });
  const parts: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && parts.push(e.data);
  const done = new Promise<void>((r) => (rec.onstop = () => r()));
  const draw = () => {
    const p = picture();
    const w = p instanceof HTMLVideoElement ? p.videoWidth : (p?.width ?? 0);
    const h = p instanceof HTMLVideoElement ? p.videoHeight : (p?.height ?? 0);
    if (!p || !w || !h) return;
    const k = Math.max(W / w, canvas.height / h);
    g.drawImage(p, (W - w * k) / 2, (canvas.height - h * k) / 2, w * k, h * k);
  };
  let firstFrame = "";
  let past = 0;
  try {
    for (const s of list) {
      const from = o.from ?? 0;
      const end = docEnd(s.anim);
      const to = Math.min(o.to ?? end, end);
      usePlayer.setState({ playing: false, loop: false, muted: !o.sound, t: from });
      useView.getState().set({ scene: s.id, sel: null, ball: null, arcs: false, camera: "shot", orbit: false, reference: false, mode: "action", look: "body", thirds: false, filming: o.takes ? "takes" : "stage" });
      // The stage of the next scene, its pictures and its first drawing need a moment.
      await pause(900);
      if (o.stopped()) return null;
      draw();
      firstFrame ||= canvas.toDataURL("image/jpeg", 0.9);
      if (rec.state === "inactive") rec.start(500);
      else rec.resume();
      usePlayer.setState({ playing: true });
      await new Promise<void>((r) => {
        const watch = () => {
          const p = usePlayer.getState();
          draw();
          o.progress(Math.min(1, (past + p.t - from) / total));
          if (o.stopped() || !p.playing || p.t >= to - 0.01) return r();
          requestAnimationFrame(watch);
        };
        requestAnimationFrame(watch);
      });
      usePlayer.setState({ playing: false });
      if (o.stopped()) return null;
      rec.pause();
      past += to - from;
    }
  } finally {
    if (rec.state !== "inactive") rec.stop();
    usePlayer.setState({ playing: false, loop: was.loop, muted: was.muted, t: 0 });
    useView.getState().set(before);
  }
  await done;
  return { blob: new Blob(parts, { type: mime }), mime, firstFrame };
}
