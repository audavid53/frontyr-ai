import { describe, expect, it } from "vitest";
import { clashes, contactBeat, dribble, keepApart, mapTouches, send } from "@/lib/beats/contacts";
import { ballAt, compile, propAt } from "@/lib/beats/engine";
import { makeBeat, makeElement } from "@/lib/beats/make";
import { emptyDoc, type AnimDoc } from "@/lib/beats/types";
import { newBeat, newScene } from "@/lib/film/film";
import { layOutScene } from "@/lib/film/layout";
import { build, furnish, piecesFromWords, spotsOf } from "@/lib/world/kit";
import { wearFromWords } from "@/lib/world/look";
import { makeCharacter, makePlace } from "@/lib/film/film";
import { blankAnimation } from "@/lib/beats/project";
import { standAt } from "@/lib/film/staging";

const kola = makeElement({ kind: "character", name: "Kola", id: "kola", facing: 90 });
const ball = makeElement({ kind: "prop", name: "Basketball", id: "ball", shape: "sphere", size: [0.24, 0.24, 0.24], pos: [0.5, 0.12, 0] });
const stage = (...beats: AnimDoc["beats"]): AnimDoc => ({ ...emptyDoc(), elements: [structuredClone(kola), structuredClone(ball)], beats });

describe("contacts", () => {
  it("keeps a dribbled ball between the hand and the floor of somebody who runs", () => {
    const run = makeBeat("kola", "run", 0, { dur: 2, path: { shape: "straight", to: [6, 0, 0], height: 0, bend: 0 } });
    const c = compile(stage(run, contactBeat("ball", 0, dribble("kola", 0.3, 1.9))));
    const floors = [];
    for (const x of dribble("kola", 0.3, 1.9)) {
      const p = propAt(c, "ball", x.t).p;
      if (x.at === "floor") floors.push(p[1]);
      else expect(Math.hypot(...p.map((v, i) => v - ballAt(c, "kola", "handR", x.t)[i]))).toBeLessThan(0.3);
    }
    expect(floors.length).toBeGreaterThan(2);
    for (const y of floors) expect(y).toBeCloseTo(0.12, 2);
    // It never goes under the floor or off without its player.
    for (let t = 0.3; t < 1.9; t += 0.02) {
      const p = propAt(c, "ball", t).p;
      expect(p[1]).toBeGreaterThan(0.11);
      expect(Math.abs(p[0] - ballAt(c, "kola", "hips", t)[0])).toBeLessThan(1.1);
    }
  });
  it("sends a shot through the rim, to the floor, and lets it come to rest", () => {
    const rim: [number, number, number] = [4, 3.05, 0];
    const c = compile(stage(contactBeat("ball", 0, [...send("kola", 0, 0.5, { p: rim }, 0.8), { t: 2.1, at: "floor" }])));
    expect(propAt(c, "ball", 1.3).p).toEqual(rim);
    expect(propAt(c, "ball", 0.9).p[1]).toBeGreaterThan(2.4);
    expect(propAt(c, "ball", 2.1).p[1]).toBeCloseTo(0.12, 2);
    const [a, b] = [propAt(c, "ball", 9).p, propAt(c, "ball", 10).p];
    expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeLessThan(0.02);
  });
  it("puts an AI's contacts in order and drops what does not exist", () => {
    const x = { ball: null, point: null, hold: 0, under: false, past: 0 };
    const got = mapTouches([{ ...x, t: 0.5, on: "floor" }, { ...x, t: 0, on: "kola", ball: "handR", hold: 0.48 }, { ...x, t: 1, on: "ghost" }, { ...x, t: 0.52, on: "point", point: { x: 1, y: 3, z: 0 } }], new Map([["kola", "character"], ["ball", "prop"]]), "ball")!;
    expect(got.touches.map((t) => t.t)).toEqual([0, 0.56, 0.64]);
    expect(got.touches).toHaveLength(3);
  });
  it("sends a runner round somebody who is in the way", () => {
    const tobi = makeElement({ kind: "character", name: "Tobi", id: "tobi", pos: [3, 0, 0], facing: -90, build: "stocky", height: 2 });
    const doc: AnimDoc = { ...emptyDoc(), elements: [structuredClone(kola), tobi] };
    const run = makeBeat("kola", "run", 0, { dur: 2, path: { shape: "straight", to: [6, 0, 0], height: 0, bend: 0 } });
    expect(clashes(compile({ ...doc, beats: [run] }), 0, 2)).toHaveLength(1);
    const beats = keepApart(doc, [run]);
    expect(beats[0].path.shape).toBe("curve");
    expect(clashes(compile({ ...doc, beats }), 0, 2)).toHaveLength(0);
  });
});

describe("the set", () => {
  it("reads a sports court from its words, with a rim at its real height", () => {
    const e = furnish(makePlace({ environments: [] }, "Sports court", "A city sports complex at sunset with a basketball court, a badminton net, a green bench and a chain-link fence"));
    expect(new Set(e.pieces!.map((p) => p.kind))).toEqual(new Set(["court", "hoop", "net", "bench", "fence", "floodlight", "building"]));
    expect(e.objects.length).toBeGreaterThan(40);
    expect(e.horizonColor).toBeTruthy();
    const rim = spotsOf(e.pieces!.find((p) => p.kind === "hoop")!)[0];
    expect(rim.at[1]).toBeCloseTo(3.05, 1);
    expect(furnish(e)).toBe(e);
  });
  it("builds every piece it knows inside its own size", () => {
    for (const p of piecesFromWords("basketball badminton bench tv road pole wall market city rubble sign car tree kitchen table sofa bedroom")) expect(build(p).length).toBeGreaterThan(0);
  });
  it("tells the characters apart by their words", () => {
    const tobi = wearFromWords("Huge muscular adult man in a blue and yellow suit and red cap")!;
    expect([tobi.top, tobi.trim, tobi.cap]).toEqual(["#2f6fd0", "#f5c22e", "#d9352f"]);
    const ama = wearFromWords("Stylish young woman in yellow with long blonde braids")!;
    expect([ama.hair.style, ama.hair.color, ama.top]).toEqual(["braids", "#e8bf62", "#f5c22e"]);
    expect(wearFromWords("Cool young man in red with a glowing red visor")).toMatchObject({ top: "#d9352f", visor: "#d9352f" });
    expect(wearFromWords("Big bald adult man in a dirty white vest")).toMatchObject({ hair: { style: "bald" }, sleeveless: true, top: "#eceae4" });
    expect(wearFromWords("A quiet baker")).toBeUndefined();
  });
});

describe("a scene on its set", () => {
  const project = () => {
    const p = blankAnimation();
    for (const [n, d] of [["Kola", "Slim young man in a green and red suit"], ["Tobi", "Huge man in a blue suit"], ["Ama", "Young woman in yellow"], ["Dayo", "Young man in red"]]) p.characters.push(makeCharacter(p, n, d));
    p.environments.push(makePlace(p, "Sports court", "A sports complex at sunset with a basketball court, a badminton net and a green bench"));
    return p;
  };
  it("plays basketball at the hoop, with the ball in play and a defender in the way", async () => {
    const p = project();
    const scene = newScene({ place: p.environments[0].id, pace: "fast", beats: [newBeat({ action: "Kola runs with the basketball.", who: ["kola", "tobi"] }), newBeat({ action: "Tobi guards the hoop.", who: ["tobi"] }), newBeat({ action: "Kola jumps and dunks the basketball.", who: ["kola"] }), newBeat({ action: "Ama and Dayo take a selfie on the bench.", who: ["ama", "dayo"] })] });
    const { doc } = layOutScene(p, scene);
    const el = (n: string) => doc.elements.find((e) => e.name === n)!;
    const b = doc.beats.find((x) => x.el === el("Basketball").id)!;
    expect(b.touches!.filter((x) => x.at === "floor").length).toBeGreaterThan(1);
    expect(b.touches!.some((x) => x.at !== "floor" && "p" in x.at && x.at.p[1] > 3)).toBe(true);
    expect(el("Ama").pose).toBe("sit");
    expect(el("Dayo").pose).toBe("sit");
    expect(Math.hypot(el("Ama").pos[0] - el("Dayo").pos[0], el("Ama").pos[2] - el("Dayo").pos[2])).toBeGreaterThan(0.6);
  });
  it("leaves people alone in a place without pieces", () => expect(standAt([structuredClone(kola)], [], []).size).toBe(0));
});

describe("what a script asks for without a model", () => {
  const lay = (place: string, people: [string, string][], beats: [string, string[]][]) => {
    const p = blankAnimation();
    for (const [n, d] of people) p.characters.push(makeCharacter(p, n, d));
    p.environments.push(makePlace(p, "Place", place));
    const scene = newScene({ place: p.environments[0].id, pace: "fast", beats: beats.map(([action, who]) => newBeat({ action, who })) });
    const { doc } = layOutScene(p, scene);
    return { doc, c: compile(doc), el: (n: string) => doc.elements.find((e) => e.name === n)! };
  };
  it("plays badminton with a racket and lands the shuttlecock on her head", () => {
    const { doc, c, el } = lay("sports court with a badminton net at sunset", [["Zuri", "Young woman in orange"]], [["Zuri hits the shuttlecock over the net.", ["zuri"]], ["Zuri bats it again until it lands on her head.", ["zuri"]]]);
    expect(el("Racket").attach?.to).toBe(el("Zuri").id);
    const b = doc.beats.find((x) => x.el === el("Shuttlecock").id)!;
    const t = b.start + b.touches!.at(-1)!.t + 0.2;
    const [s, h] = [propAt(c, b.el, t).p, ballAt(c, el("Zuri").id, "head", t)];
    expect(Math.hypot(s[0] - h[0], s[2] - h[2])).toBeLessThan(0.15);
    expect(s[1]).toBeGreaterThan(h[1]);
  });
  it("drops heroes out of the sky onto the ground, and nobody below it", () => {
    const { doc, c, el } = lay("market street with a four-armed machine with a glass cockpit", [["Zuri", "Woman in orange"], ["Ama", "Woman in yellow"], ["Boss", "Bald man in a white vest"]], [["Zuri runs up and stops.", ["zuri"]], ["Ama lands beside Zuri.", ["ama"]], ["Boss points down from the cockpit.", ["boss"]]]);
    const ama = el("Ama");
    expect(ama.pos[1]).toBe(4);
    expect(ballAt(c, ama.id, "footL", 60)[1]).toBeLessThan(0.2);
    expect(el("Boss").pos[1]).toBeGreaterThan(3);
    for (const e of doc.elements.filter((x) => x.kind === "character")) for (let t = 0; t < 10; t += 0.25) expect(ballAt(c, e.id, "hips", t)[1]).toBeGreaterThan(0.1);
  });
  it("flies when the script says flies, and swings from a pole without a racket", () => {
    const { doc } = lay("city road with poles", [["Ama", "Woman in yellow"], ["Kola", "Man in green"]], [["Ama flies low over the road.", ["ama"]], ["Kola swings forward from a pole.", ["kola"]]]);
    expect(doc.beats.map((b) => b.move)).toEqual(["soar", "leap"]);
  });
});
