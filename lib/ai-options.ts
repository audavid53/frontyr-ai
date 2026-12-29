// The models a person can choose between. Prices are the provider's list prices per million tokens (in / out), looked up on
// 2026-12-28 at https://developers.openai.com/docs/models. The server only ever runs a model from this list.
export const TEXT_MODELS = [
  { id: "gpt-6.3-astra", label: "Best", name: "GPT-6.3 Astra", blurb: "Strongest staging and contacts. Slowest, and costs the most.", rate: "$8 / $40" },
  { id: "gpt-6.2-sol", label: "Balanced", name: "GPT-6.2 Sol", blurb: "Good acting at a fair speed.", rate: "$2 / $10" },
  { id: "gpt-6.1-terra", label: "Fast", name: "GPT-6.1 Terra", blurb: "Quick tries and simple actions.", rate: "$1 / $5" },
] as const;
export type TextModel = (typeof TEXT_MODELS)[number]["id"];
export const DEFAULT_TEXT: TextModel = "gpt-6.2-sol";
export const isTextModel = (id: unknown): id is TextModel => TEXT_MODELS.some((m) => m.id === id);
/** What runs when an account has no access to the chosen model yet. */
export const FALLBACK_TEXT = "gpt-5.5";
export const MODEL_HEADER = "x-frontyr-model";

export const IMAGE_CHOICES = [
  { id: "nano-banana", label: "Nano Banana 2.1", blurb: "Keeps characters the same from picture to picture." },
  { id: "seedream", label: "Seedream 5.5", blurb: "Painterly and cheap." },
  { id: "gpt-image", label: "GPT Image 2", blurb: "Follows long descriptions closely." },
] as const;
export type ImageChoice = (typeof IMAGE_CHOICES)[number]["id"];
