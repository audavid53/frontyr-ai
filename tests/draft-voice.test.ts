import { describe, expect, it } from "vitest";
import { canDraft, draft, draftKey, draftVoice } from "@/lib/draft-voice";
import { ELEVEN_VOICES } from "@/lib/voices";

describe("draft voices", () => {
  it("gives every stock voice a stand-in of its own", () => {
    expect(new Set(ELEVEN_VOICES.map((v) => draftVoice(v.id))).size).toBe(ELEVEN_VOICES.length);
  });
  it("always gives one's own voice the same stand-in", () => {
    const id = "vo_11111111-1111-4111-8111-111111111111";
    expect(draftVoice(id)).toBe(draftVoice(id));
    expect(draftVoice(id)).toMatch(/^[ab][fm]_/);
  });
  it("only drafts English", () => {
    expect([undefined, "en", "en-ng", "yo", "ha", "fr"].map(canDraft)).toEqual([true, true, true, false, false, false]);
  });
  it("makes a line again when its words or its voice change", () => {
    const [a, b] = ELEVEN_VOICES;
    expect(draftKey("Hi", a.id)).not.toBe(draftKey("Hi there", a.id));
    expect(draftKey("Hi", a.id)).not.toBe(draftKey("Hi", b.id));
  });
  it("makes nothing until it is turned on", async () => {
    expect(await draft("Hi", ELEVEN_VOICES[0].id)).toBeNull();
  });
});
