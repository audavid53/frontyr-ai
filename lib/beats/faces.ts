// The face sprites: where each one sits on the sheet, and which one shows. The sheet is
// public/beats/faces/base.png (1344 × 756). To use a better sheet, replace the picture and these boxes.
import type { Intent } from "./types";

export const FACE_SHEET = { url: "/beats/faces/base.png", w: 1344, h: 756 };
/** x, y, width, height in sheet pixels. */
export type Box = [number, number, number, number];

export const EYES = {
  open: { label: "Open", box: [38, 166, 83, 72] },
  bored: { label: "Bored", box: [142, 178, 90, 62] },
  closed: { label: "Closed", box: [253, 178, 84, 50] },
  happy: { label: "Happy", box: [353, 176, 98, 56] },
  squint: { label: "Squeezed shut", box: [467, 182, 86, 48] },
  shock: { label: "Shocked", box: [574, 160, 88, 84] },
  angry: { label: "Angry", box: [677, 184, 97, 55] },
  worried: { label: "Worried", box: [789, 171, 88, 69] },
  suspicious: { label: "Suspicious", box: [896, 174, 90, 57] },
  wink: { label: "Wink", box: [1006, 168, 85, 72] },
  dizzy: { label: "Dizzy", box: [1115, 166, 83, 70] },
  star: { label: "Star-struck", box: [1214, 163, 101, 78] },
  joy: { label: "Joyful", box: [36, 535, 87, 48] },
  glare: { label: "Evil", box: [140, 542, 94, 36] },
  sly: { label: "Sly", box: [250, 538, 89, 38] },
  relieved: { label: "Relieved", box: [362, 537, 81, 44] },
} satisfies Record<string, { label: string; box: Box }>;

export const MOUTHS = {
  flat: { label: "Flat", box: [48, 372, 64, 25] },
  smile: { label: "Smile", box: [145, 368, 84, 28] },
  grin: { label: "Grin", box: [252, 360, 86, 54] },
  laugh: { label: "Laugh", box: [360, 353, 85, 65] },
  frown: { label: "Frown", box: [470, 368, 80, 36] },
  wobble: { label: "Wobbly", box: [577, 372, 83, 27] },
  oh: { label: "Oh", box: [708, 358, 36, 55] },
  scream: { label: "Shout", box: [799, 345, 68, 82] },
  teeth: { label: "Gritted", box: [899, 363, 84, 46] },
  cat: { label: "Cat", box: [1011, 370, 76, 32] },
  tongue: { label: "Tongue out", box: [1114, 357, 85, 63] },
  smirk: { label: "Smirk", box: [1223, 358, 82, 57] },
  pout: { label: "Pout", box: [494, 538, 41, 45] },
  dog: { label: "Dog", box: [574, 526, 87, 69] },
  snarl: { label: "Snarl", box: [681, 541, 90, 41] },
  smoke: { label: "Cigarette", box: [792, 537, 83, 50] },
  moustache: { label: "Moustache", box: [896, 542, 90, 37] },
  cry: { label: "Crying (whole face)", box: [996, 517, 106, 86], whole: true },
  kiss: { label: "Kiss", box: [1134, 536, 51, 52] },
  clench: { label: "Clenched", box: [1218, 535, 92, 52] },
} satisfies Record<string, { label: string; box: Box; whole?: true }>;

export type EyesId = keyof typeof EYES;
export type MouthId = keyof typeof MOUTHS;
export const isEyes = (x: string | null | undefined): x is EyesId => !!x && Object.hasOwn(EYES, x);
export const isMouth = (x: string | null | undefined): x is MouthId => !!x && Object.hasOwn(MOUTHS, x);
export const isWhole = (m: MouthId) => "whole" in MOUTHS[m];

/** The face a feeling wears when nobody chose one. */
export const FACE_OF: Record<Intent, { eyes: EyesId; mouth: MouthId }> = {
  neutral: { eyes: "open", mouth: "flat" },
  confident: { eyes: "open", mouth: "smirk" },
  playful: { eyes: "open", mouth: "grin" },
  panicked: { eyes: "shock", mouth: "wobble" },
  tired: { eyes: "bored", mouth: "flat" },
  sad: { eyes: "worried", mouth: "frown" },
  angry: { eyes: "angry", mouth: "snarl" },
  sneaky: { eyes: "suspicious", mouth: "smirk" },
};
