// Draft voices: Kokoro-82M speaking on the user's own machine. This is a program of its own, built by
// scripts/build-draft-voice.mjs and only ever spoken to with messages, because the part that turns spelling into sounds
// (eSpeak NG) is GPL. It also has a security policy of its own (next.config.ts).
import { env, KokoroTTS } from "kokoro-js";

type Ask = { id: number; text: string; voice: string };
const send = (m: object, move: Transferable[] = []) => (self as unknown as Worker).postMessage(m, move);

env.wasmPaths = new URL("./", self.location.href).href;

// The model is by far the biggest file, so its progress is the progress.
const model = KokoroTTS.from_pretrained("onnx-community/Kokoro-82M-v1.0-ONNX", {
  dtype: "q8",
  device: "wasm",
  progress_callback: (p) => {
    if (p.status === "progress" && p.file.endsWith(".onnx")) send({ progress: p.progress / 100 });
  },
});
model.then(() => send({ ready: true }), (e) => send({ failed: String(e?.message ?? e) }));

/** Kokoro leaves up to a second of quiet around a line, which would run into the next one. */
function trim(a: Float32Array, rate: number) {
  const loud = (x: number) => Math.abs(x) > 0.01;
  const from = a.findIndex(loud);
  if (from < 0) return new Float32Array(a);
  return a.slice(Math.max(0, from - Math.round(rate * 0.05)), a.findLastIndex(loud) + Math.round(rate * 0.12));
}

let queue: Promise<unknown> = Promise.resolve();
self.onmessage = (e: MessageEvent<Ask>) => {
  const { id, text, voice } = e.data;
  queue = queue.then(async () => {
    try {
      const tts = await model;
      const { audio, sampling_rate } = await tts.generate(text, { voice: voice as "af_heart" });
      const samples = trim(audio, sampling_rate);
      send({ id, samples, rate: sampling_rate }, [samples.buffer]);
    } catch (err) {
      send({ id, error: String((err as Error)?.message ?? err) });
    }
  });
};
