import { afterEach, describe, expect, it, vi } from "vitest";
import { consentScript, heardConsent, isOwnVoice, performance, pickWords, readWav, soundsNigerian, writeWav } from "@/lib/voice-tune";
import { voiceError } from "@/lib/server/workers";
import { isTake, readWords, signWords } from "@/lib/server/voices";

describe("the agreement", () => {
  const words = ["river", "mango", "silver"];
  it("accepts the script as a transcript would write it", () => {
    expect(heardConsent(consentScript(words), words)).toBe(true);
    expect(heardConsent("I agree that Frontier may copy my voice for this account. Today's words are River Mango and Silver.", words)).toBe(true);
  });
  it("refuses another day's words, a missing agreement and a refusal", () => {
    expect(heardConsent(consentScript(["river", "mango", "candle"]), words)).toBe(false);
    expect(heardConsent("Today's words are river, mango, silver.", words)).toBe(false);
    expect(heardConsent("I do not agree that you copy my voice. River mango silver", words)).toBe(false);
  });
  it("picks three different words", () => expect(new Set(pickWords()).size).toBe(3));
  it("ties the words to the user who asked for them", async () => {
    const token = await signWords("google:1", words);
    expect(await readWords(token, "google:1")).toEqual(words);
    await expect(readWords(token, "google:2")).rejects.toThrow(/expired/);
    await expect(readWords("nonsense", "google:1")).rejects.toThrow(/expired/);
  });
});

describe("a performance", () => {
  it("starts from the character and is moved by the delivery, inside the worker's limits", () => {
    expect(performance(undefined)).toEqual({ emotion: 0.5, pace: 1, variation: 0.8 });
    expect(performance({ emotion: 0.6 }, "shouting").emotion).toBeCloseTo(0.95);
    expect(performance({ emotion: 1.4 }, "screaming").emotion).toBe(1.5);
    expect(performance({ emotion: 0.3, pace: 0.7 }, "a tired whisper")).toEqual({ emotion: 0.25, pace: 0.7, variation: 0.8 });
  });
  it("tells own voices from stock ones", () => {
    expect(isOwnVoice(`vo_${crypto.randomUUID()}`)).toBe(true);
    expect(isOwnVoice("JBFqnCBsd6RMkjVDRZzb")).toBe(false);
  });
});

describe("recordings", () => {
  it("writes a WAV that it can read back", () => {
    const wav = writeWav(new Float32Array(48_000).fill(2), 24_000);
    expect(readWav(wav)).toEqual({ seconds: 2, rate: 24_000 });
    expect(new DataView(wav.buffer).getInt16(44, true)).toBe(32767);
  });
  it("refuses a header that lies about its length", () => {
    const wav = writeWav(new Float32Array(100), 24_000);
    new DataView(wav.buffer).setUint32(40, 10_000_000, true);
    expect(readWav(wav)).toBeNull();
    expect(readWav(new Uint8Array(10))).toBeNull();
  });
});

it("keeps only takes the casting worker made, never an upload", () => {
  expect(isTake("google_1/voice-cast/a.mp3")).toBe(true);
  expect(isTake("google_1/audio/a.mp3")).toBe(false);
  expect(isTake("google_1/audio/voice-cast/a.mp3")).toBe(false);
});

it("shows only the worker messages written for people", () => {
  expect(voiceError("input: The voice clip needs at least 5 seconds of speech.")).toBe("The voice clip needs at least 5 seconds of speech.");
  expect(voiceError("RuntimeError")).toMatch(/could not be spoken/);
});

describe("speaking a line", () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  it("waits for the job, through a dropped look", async () => {
    const { speakLine } = await import("@/lib/voice-line");
    const net = vi.fn()
      .mockResolvedValueOnce(reply({ job: { id: "gj_1", status: "running" } }))
      .mockResolvedValueOnce(reply({}, 503))
      .mockResolvedValueOnce(reply({ job: { id: "gj_1", status: "succeeded", url: "/media/a.mp3" } }));
    vi.stubGlobal("fetch", net);
    expect(await speakLine({ text: "Hi", voice: `vo_${crypto.randomUUID()}` })).toBe("/media/a.mp3");
    expect(net.mock.calls.map((c) => c[0])).toEqual(["/api/voices/speak", "/api/gen/gj_1", "/api/gen/gj_1"]);
  });
  it("passes on why it failed", async () => {
    const { speakLine } = await import("@/lib/voice-line");
    vi.stubGlobal("fetch", vi.fn(async () => reply({ job: { id: "gj_1", status: "failed", url: null, error: "That language is not supported." } })));
    await expect(speakLine({ text: "Hi", voice: `vo_${crypto.randomUUID()}` })).rejects.toThrow("not supported");
  });
  it("keeps stock voices on their own route", async () => {
    const { speakLine } = await import("@/lib/voice-line");
    const net = vi.fn(async (...args: string[]) => (void args, reply({ url: "/media/b.mp3" })));
    vi.stubGlobal("fetch", net);
    expect(await speakLine({ text: "Hi", voice: "JBFqnCBsd6RMkjVDRZzb" })).toBe("/media/b.mp3");
    expect(net.mock.calls[0][0]).toBe("/api/ai/audio");
  });
});

describe("a sound effect", () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (body: unknown) => new Response(JSON.stringify(body));
  it("takes an answer at once, or waits for the job", async () => {
    const { makeSound } = await import("@/lib/voice-line");
    const net = vi.fn(async (url: string, init?: RequestInit) => (void init, reply(url.startsWith("/api/gen/") ? { job: { id: "gj_1", status: "succeeded", url: "/media/job.mp3" } } : { job: { id: "gj_1", status: "running" } })));
    vi.stubGlobal("fetch", net);
    expect(await makeSound("rain on a roof", 60, true)).toBe("/media/job.mp3");
    expect(JSON.parse(String(net.mock.calls[0][1]?.body))).toEqual({ kind: "sfx", text: "rain on a roof", seconds: 22, loop: true });
    vi.stubGlobal("fetch", vi.fn(async () => reply({ url: "/media/now.mp3" })));
    expect(await makeSound("door slam", 0.2)).toBe("/media/now.mp3");
  });
});

describe("a character's voice in a film", () => {
  it("takes away recordings in the old voice, and only those", async () => {
    const { setVoice } = await import("@/lib/film/film");
    const line = (id: string, who: string, more = {}) => ({ id, kind: "voice", text: "Hi", at: 0, dur: 1, volume: 1, who, url: "/media/x", ...more });
    const audio = [line("a", "e1"), line("b", "e2"), line("c", "e1", { voice: "own" }), { ...line("d", "e1"), kind: "effect" }];
    const p = { characters: [{ id: "ada" }, { id: "tobi" }], film: { scenes: [{ anim: { elements: [{ id: "e1", refId: "ada" }, { id: "e2", refId: "tobi" }], audio } }] } } as never;
    setVoice(p, "ada", "vo_1");
    expect(audio.map((a) => !!a.url)).toEqual([false, true, true, true]);
    audio[0].url = "/media/y";
    setVoice(p, "ada", "vo_1");
    expect(audio[0].url).toBe("/media/y");
  });
});

it("gives a voice described as Nigerian the Nigerian model", () => {
  expect(soundsNigerian("a warm Nigerian auntie, playful")).toBe(true);
  expect(soundsNigerian("market trader from Lagos")).toBe(true);
  expect(soundsNigerian("a gruff Scottish captain")).toBe(false);
});
