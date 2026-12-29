import { wearFromWords } from "@/lib/world/look";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { shotGroups } from "@/components/beats/generate";
import { DEFAULT_TEXT, FALLBACK_TEXT, isTextModel, MODEL_HEADER, TEXT_MODELS } from "@/lib/ai-options";
import { shotCamera } from "@/lib/beats/compose";
import { bodyAt, compile, propAt } from "@/lib/beats/engine";
import { boardAsk, boardAt, boardKey, boardsOf, keySpots } from "@/lib/film/board";
import { SUNSET_SAMPLE_ID, sunsetProject } from "@/lib/film/sample-sunset";
import { SAMPLES, sampleById } from "@/lib/sample-registry";
import { mapPerson, mapPlace } from "@/lib/world/match";

vi.mock("server-only", () => ({}));
const film = sunsetProject();
const scenes = film.film!.scenes;

describe("the storyboard", () => {
  const scene = scenes[0];
  const doc = scene.anim!;
  it("has a frame inside every shot, in time order", () => {
    const spots = keySpots(doc);
    for (const s of doc.shots) expect(spots.some((x) => x.shot.id === s.id && x.t > s.start && x.t < s.start + s.dur)).toBe(true);
    const list = boardsOf(scene, doc);
    expect(list.map((b) => b.t)).toEqual([...list.map((b) => b.t)].sort((a, b) => a - b));
  });
  it("shows a drawn frame only in its own shot, and notices when the staging changed", () => {
    const spot = keySpots(doc).find((s) => s.shot.name === "Selfie")!;
    const list = boardsOf({ boards: [{ id: spot.id, t: spot.t, note: "", url: "x", key: boardKey(doc, spot.t) }] }, doc);
    expect(boardAt(list, doc, 12)?.url).toBe("x");
    expect(boardAt(list, doc, 6)).toBeUndefined();
    const moved = structuredClone(doc);
    moved.elements.find((e) => e.id === "ama")!.pos[0] -= 1;
    expect(boardKey(moved, spot.t)).not.toBe(boardKey(doc, spot.t));
  });
  it("tells the image model who is there and what happens", () => {
    const ask = boardAsk(film, doc, { t: 4.2, note: "The dunk" }, 6);
    expect(ask.prompt).toContain("The dunk");
    expect(ask.prompt).toContain("Kola");
    expect(ask.prompt).not.toContain("selfie");
  });
});

describe("one shot in one go", () => {
  it("writes the ball, the dribbler and the guard of a shot together", () => {
    const doc = structuredClone(scenes[0].anim!);
    const group = shotGroups(doc, doc.beats).find((g) => g.some((b) => b.id === "sg-ball"))!;
    expect(new Set(group.map((b) => b.el))).toEqual(new Set(["ball", "kola", "tobi"]));
    expect(shotGroups(doc, doc.beats).flat()).toHaveLength(doc.beats.length);
  });
});

describe("the model somebody chose", () => {
  afterEach(() => (vi.unstubAllGlobals(), vi.unstubAllEnvs(), vi.doUnmock("next/headers"), vi.resetModules()));
  const send = async (id: string, answer: (model: string) => Response) => {
    vi.stubEnv("OPENAI_API_KEY", "test");
    vi.resetModules();
    vi.doMock("next/headers", () => ({ headers: async () => new Headers({ [MODEL_HEADER]: id }) }));
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (_: unknown, init: RequestInit) => {
      const m = JSON.parse(String(init.body)).model;
      asked.push(m);
      return answer(m);
    });
    const { structured } = await import("@/lib/ai/openai");
    const out = await structured({ schema: z.object({ ok: z.boolean() }), name: "t", instructions: "i", input: "x" });
    return { out, asked };
  };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  const good = () => json({ id: "r", object: "response", status: "completed", output: [{ type: "message", id: "m", role: "assistant", status: "completed", content: [{ type: "output_text", text: '{"ok":true}', annotations: [] }] }] });
  it("is the one that is asked", async () => {
    const id = TEXT_MODELS.find((m) => m.id !== DEFAULT_TEXT)!.id;
    expect((await send(id, good)).asked).toEqual([id]);
  });
  it("falls back when the account cannot use it", async () => {
    const { asked, out } = await send(DEFAULT_TEXT, (m) => (m === FALLBACK_TEXT ? good() : json({ error: { message: "The model does not exist or you do not have access to it.", code: "model_not_found" } }, 404)));
    expect(asked.at(-1)).toBe(FALLBACK_TEXT);
    expect(out).toEqual({ ok: true });
  });
  it("is never one we do not offer", async () => {
    expect(isTextModel("gpt-expensive")).toBe(false);
    expect((await send("gpt-expensive", good)).asked).not.toContain("gpt-expensive");
  });
});

describe("matching the 3D to a picture", () => {
  it("builds the set and keeps wild answers inside the world", () => {
    const e = mapPlace({ sky: "#102030", horizon: "red", floor: "#405060", pieces: [{ kind: "hoop", x: 900, z: -8, facing: 0, width: 0, height: 0, depth: 0, colors: ["nope", "#ffffff"], up: 0 }] }, { ...film.environments[0], imageUrl: "https://x/set.png", pieces: undefined, objects: [] });
    expect(e.matched).toBe("https://x/set.png");
    expect(e.objects.length).toBeGreaterThan(2);
    expect(e.pieces![0].at[0]).toBe(45);
    expect(e.horizonColor).toBe(film.environments[0].horizonColor);
  });
  it("dresses a character", () => {
    const m = mapPerson({ height: 40, build: "slim", skin: "#6b412b", hair: "braids", hairColor: "#000000", top: "#EE8322", trim: null, bottom: "#ee8322", shoes: "x", sleeveless: true, cap: null, visor: "#ff0000", gloves: null, cape: null });
    expect(m.height).toBe(4);
    expect(m.wear).toMatchObject({ top: "#ee8322", visor: "#ff0000", sleeveless: true });
    expect(m.wear.cap).toBeUndefined();
  });
});

describe("the staged study", () => {
  it("opens from its link and is not offered on the home page", () => {
    expect(sampleById(SUNSET_SAMPLE_ID)?.make().id).toBe(SUNSET_SAMPLE_ID);
    expect(SAMPLES.some((s) => s.id === SUNSET_SAMPLE_ID)).toBe(false);
  });
  it("covers every scene with shots, without a gap", () => {
    for (const s of scenes) {
      let t = 0;
      for (const x of s.anim!.shots) { expect(x.start).toBeCloseTo(t, 3); t = x.start + x.dur; }
    }
    expect(scenes.reduce((n, s) => n + s.anim!.shots.reduce((a, x) => a + x.dur, 0), 0)).toBeCloseTo(63.5, 1);
  });
  it("dribbles, dunks through the rim and lands the shuttlecock on a head", () => {
    const c = compile(scenes[0].anim!);
    const rim = propAt(c, "ball", 2.3 + 2.02).p;
    expect(rim[1]).toBeCloseTo(3.05, 1);
    const [s, h] = [propAt(c, "shuttle", 9.4).p, bodyAt(c, "zuri", 9.4)!.balls.head.p];
    expect(Math.hypot(s[0] - h[0], s[2] - h[2])).toBeLessThan(0.2);
    expect(s[1]).toBeGreaterThan(h[1]);
  });
  it("tips the camera through a shot that ends tilted", () => {
    const doc = scenes[0].anim!;
    const whip = doc.shots.find((s) => s.name === "Whip")!;
    expect(shotCamera(compile(doc), whip, whip.start + whip.dur).roll).toBeCloseTo(-82, 0);
  });
});

it("gives every object of the staged sets its own id", () => {
  for (const e of film.environments) expect(new Set(e.objects.map((o) => o.id)).size).toBe(e.objects.length);
});

describe("clothes from words", () => {
  it("knows a dark jacket", () => {
    expect(wearFromWords("Serious adult presenter in a plain dark jacket on a TV screen.")?.top).toBe("#2f3540");
  });
});
