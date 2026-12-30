// Bundles the draft voice (Kokoro) into public/voice, next to the runtime it needs, so nothing but the model itself comes
// from another site. onnxruntime-node (200 MB, for servers) is replaced by an empty package in package.json's overrides.
import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { rolldown } from "rolldown";

const out = "public/voice";
await mkdir(out, { recursive: true });
const bundle = await rolldown({ input: "draft-voice/worker.ts", platform: "browser", onLog: (level, log, next) => (log.code === "EVAL" ? undefined : next(level, log)) });
await bundle.write({ file: `${out}/worker.js`, format: "es", minify: true, codeSplitting: false });
await bundle.close();
for (const f of ["ort-wasm-simd-threaded.jsep.mjs", "ort-wasm-simd-threaded.jsep.wasm"]) await copyFile(`node_modules/@huggingface/transformers/dist/${f}`, `${out}/${f}`);
await writeFile(`${out}/NOTICE.txt`, `Draft voices
Kokoro-82M (Apache-2.0): https://huggingface.co/hexgrad/Kokoro-82M
kokoro-js, transformers.js, phonemizer.js (Apache-2.0): https://github.com/hexgrad/kokoro, https://github.com/huggingface/transformers.js, https://github.com/xenova/phonemizer.js
ONNX Runtime Web (MIT): https://github.com/microsoft/onnxruntime
worker.js contains eSpeak NG, licensed under the GPL version 3 or later. Source: https://github.com/espeak-ng/espeak-ng
`);
