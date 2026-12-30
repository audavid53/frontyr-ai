"use client";
// Choosing, tuning and making a character's voice.
import { useEffect, useRef, useState } from "react";
import { CircleNotch, Microphone, Play, Plus, Sparkle, SpeakerHigh, Stop, Trash, UploadSimple } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Chip, Segmented } from "@/components/ui/chip";
import { Sheet } from "@/components/ui/sheet";
import { toast } from "@/components/ui/toast";
import { api } from "@/lib/api";
import type { Character } from "@/lib/types";
import { useCredits } from "@/lib/use-credits";
import { useVoices, type OwnVoice } from "@/lib/use-voices";
import { canSpeak, finished, lineCost, NO_VOICE, speakLine, type Job } from "@/lib/voice-line";
import { isOwnVoice, TUNE_DEFAULTS, VOICE_LANGUAGES, soundsNigerian, writeWav, type VoiceTune } from "@/lib/voice-tune";
import { cn } from "@/lib/utils";
import { DEFAULT_VOICE, ELEVEN_VOICES } from "@/lib/voices";

const languageName = (id: string | undefined) => VOICE_LANGUAGES.find((l) => l.id === id)?.name ?? "English";

/** The user's own voices first, then the stock ones. */
export function VoicePicker({ value, onChange, color, plain }: { value?: string; onChange: (id: string) => void; color: string; /** Making a new one has its own button nearby. */ plain?: boolean }) {
  const { voices, cloning, casting } = useCredits();
  const { list, load } = useVoices();
  const [making, setMaking] = useState(false);
  useEffect(() => { if (voices) load(); }, [voices, load]);
  const gone = isOwnVoice(value) && list && !list.some((v) => v.id === value);
  return (
    <>
      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {!plain && (cloning || casting) ? (
          <Chip className="h-auto shrink-0 flex-col items-start py-1.5" color={color} onClick={() => setMaking(true)}>
            <span className="flex items-center gap-1 text-[12px] font-extrabold"><Plus weight="bold" className="size-3" /> New voice</span>
            <span className="text-[10px] font-semibold opacity-75">describe or copy</span>
          </Chip>
        ) : null}
        {(list ?? []).map((v) => (
          <Chip key={v.id} className="h-auto shrink-0 flex-col items-start py-1.5" active={value === v.id} color={color} onClick={() => onChange(v.id)}>
            <span className="max-w-28 truncate text-[12px] font-extrabold">{v.name}</span>
            <span className="text-[10px] font-semibold opacity-75">yours, {languageName(v.language)}</span>
          </Chip>
        ))}
        {ELEVEN_VOICES.map((v) => (
          <Chip key={v.id} className="h-auto shrink-0 flex-col items-start py-1.5" active={(value ?? DEFAULT_VOICE) === v.id} color={color} onClick={() => onChange(v.id)}>
            <span className="text-[12px] font-extrabold">{v.name}</span>
            <span className="text-[10px] font-semibold opacity-75">{v.note}</span>
          </Chip>
        ))}
      </div>
      {gone ? <p className="mt-1.5 text-xs text-red-600">This character&apos;s voice was deleted. Pick another.</p> : null}
      <Sheet open={making} onClose={() => setMaking(false)} title="New voice">
        {making ? <NewVoice cloning={cloning} casting={casting} onDone={(v) => { onChange(v.id); setMaking(false); }} /> : null}
      </Sheet>
    </>
  );
}

function Dial({ label, low, high, value, min, max, onDone }: { label: string; low: string; high: string; value: number; min: number; max: number; onDone: (v: number) => void }) {
  const [live, setLive] = useState<number | null>(null);
  const done = () => { if (live !== null) onDone(live); setLive(null); };
  return (
    <label className="block py-1">
      <span className="flex text-xs font-bold"><span className="flex-1">{label}</span></span>
      <input type="range" min={min} max={max} step={0.05} value={live ?? value} onChange={(e) => setLive(Number(e.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done} className="h-6 w-full accent-[var(--brand-600)]" />
      <span className="flex justify-between text-[10.5px] font-semibold text-muted-foreground"><span>{low}</span><span>{high}</span></span>
    </label>
  );
}

/** How an own voice performs for this character. Stock voices have none of these. */
export function VoiceDials({ c, onTune }: { c: Character; onTune: (t: VoiceTune) => void }) {
  const { list, remove } = useVoices();
  const [sure, setSure] = useState(false);
  const voice = list?.find((v) => v.id === c.elevenVoice);
  if (!voice) return null;
  const tune = c.voiceTune ?? {};
  const set = onTune;
  return (
    <div className="mt-2 rounded-[20px] bg-black/[0.03] p-3">
      <Dial label="Emotion" low="Calm" high="Dramatic" value={tune.emotion ?? TUNE_DEFAULTS.emotion} min={0.25} max={1.5} onDone={(emotion) => set({ emotion })} />
      <Dial label="Pace" low="Slower" high="Faster" value={tune.pace ?? TUNE_DEFAULTS.pace} min={0.7} max={1.4} onDone={(pace) => set({ pace })} />
      <Dial label="Variation" low="Every take alike" high="Every take new" value={tune.variation ?? TUNE_DEFAULTS.variation} min={0.3} max={1.2} onDone={(variation) => set({ variation })} />
      <label className="mt-1 flex items-center gap-2 text-xs font-bold">
        Language
        <select value={tune.language ?? voice.language} onChange={(e) => set({ language: e.target.value })} className="h-9 flex-1 rounded-xl border border-border bg-white px-2 text-xs font-semibold">
          {VOICE_LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label>
      <div className="mt-3 flex gap-2">
        <HearVoice c={c} />
        <Button size="sm" variant="ghost" className="ml-auto text-red-600" onClick={() => {
          if (!sure) return setSure(true);
          remove(voice.id).then(() => toast("The voice and its recording are deleted.", "success")).catch((e) => toast(e instanceof Error ? e.message : "The voice could not be deleted.", "error"));
        }} onBlur={() => setSure(false)}><Trash weight="bold" /> {sure ? "Delete for good?" : "Delete voice"}</Button>
      </div>
    </div>
  );
}

/** The character says who they are, in the voice and with the settings they have now. */
function HearVoice({ c }: { c: Character }) {
  const credits = useCredits();
  const [busy, setBusy] = useState(false);
  const voice = c.elevenVoice ?? DEFAULT_VOICE;
  const cost = lineCost(credits.prices, voice);
  const listen = async () => {
    setBusy(true);
    try {
      const url = await speakLine({ text: `Hello, I am ${c.name}. This is how I sound.`, voice, tune: c.voiceTune });
      await new Audio(url).play();
    } catch (e) {
      toast(e instanceof Error ? e.message : "The voice could not speak.", "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <span className="flex min-w-0 flex-col items-start">
      <Button size="sm" variant="primary" disabled={busy || !canSpeak(credits, voice)} onClick={() => void listen()}>{busy ? <CircleNotch weight="bold" className="animate-spin" /> : <Play weight="fill" />} {busy ? "Speaking…" : `Hear it${cost ? ` · ${cost} credit${cost === 1 ? "" : "s"}` : ""}`}</Button>
      {busy && isOwnVoice(voice) ? <span className="mt-1.5 text-[11.5px] leading-snug text-muted-foreground">The first line after a quiet spell can take a minute or two while the voice wakes up.</span> : null}
    </span>
  );
}

/** On a card: whose voice they have. */
export function VoiceTag({ c }: { c: Character }) {
  const { voices } = useCredits();
  const { list, load } = useVoices();
  useEffect(() => { if (voices) load(); }, [voices, load]);
  const name = (list ?? []).find((v) => v.id === c.elevenVoice)?.name ?? ELEVEN_VOICES.find((v) => v.id === c.elevenVoice)?.name;
  return <span className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-muted-foreground"><SpeakerHigh weight="fill" className="size-3.5 shrink-0" /> <span className="truncate">{name ?? (c.elevenVoice ? "Own voice" : "No voice chosen")}</span></span>;
}

/** The voice of one character: which one it is, hearing it, making one for them, choosing another and tuning it. */
export function CharacterVoice({ c, onVoice, onTune }: { c: Character; onVoice: (id: string) => void; onTune: (t: VoiceTune) => void }) {
  const { cloning, casting, audio, voices } = useCredits();
  const list = useVoices((s) => s.list);
  const [making, setMaking] = useState(false);
  const own = list?.find((v) => v.id === c.elevenVoice);
  const stock = ELEVEN_VOICES.find((v) => v.id === (c.elevenVoice ?? DEFAULT_VOICE));
  const can = cloning || casting;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[15px] font-extrabold">{own?.name ?? stock?.name ?? "No voice"}</span>
          <span className="block text-xs font-semibold text-muted-foreground">{own ? `Your own voice, ${languageName(c.voiceTune?.language ?? own.language)}` : stock ? `Ready-made, ${stock.note}` : "Make one or choose one below"}</span>
        </span>
        {own || !stock ? null : <HearVoice c={c} />}
      </div>
      <Button variant="soft" className="mt-3 w-full" disabled={!can} onClick={() => setMaking(true)}><Plus weight="bold" /> Create a voice for {c.name}</Button>
      <p className="mb-3 mt-1.5 text-xs leading-snug text-muted-foreground">{can ? (cloning && casting ? "Describe how they sound, or copy a real person who agrees to it." : casting ? "Describe how they sound." : "Copy a real person who agrees to it.") : "Making voices is not set up on this server yet."}</p>
      <h4 className="mb-1.5 text-xs font-extrabold">Or choose one</h4>
      <VoicePicker plain value={c.elevenVoice} color={c.color} onChange={onVoice} />
      {!audio && !voices ? <p className="mt-1.5 text-xs text-muted-foreground">{NO_VOICE}</p> : null}
      <VoiceDials key={c.id} c={c} onTune={onTune} />
      <Sheet open={making} onClose={() => setMaking(false)} title={`A voice for ${c.name}`}>
        {making ? <NewVoice cloning={cloning} casting={casting} words={c.voice} name={c.name} onDone={(v) => { onVoice(v.id); setMaking(false); }} /> : null}
      </Sheet>
    </>
  );
}

const RATE = 24_000;
/** Any recording the browser can read, as the small mono WAV the server takes. */
async function toWav(data: ArrayBuffer) {
  const ctx = new OfflineAudioContext(1, 1, RATE);
  const audio = await ctx.decodeAudioData(data);
  const mono = new Float32Array(Math.min(audio.length, RATE * 60));
  for (let c = 0; c < audio.numberOfChannels; c++) audio.getChannelData(c).subarray(0, mono.length).forEach((s, i) => (mono[i] += s / audio.numberOfChannels));
  return { wav: writeWav(mono, RATE), seconds: mono.length / RATE };
}
const base64 = (b: Uint8Array) => {
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};

function NewVoice({ cloning, casting, words = "", name = "", onDone }: { cloning: boolean; casting: boolean; /** What is already known about the character. */ words?: string; name?: string; onDone: (v: OwnVoice) => void }) {
  const [how, setHow] = useState<"describe" | "copy">(casting ? "describe" : "copy");
  return (
    <div className="space-y-4">
      {cloning && casting ? <Segmented value={how} onChange={setHow} options={[{ value: "describe", label: "Describe it" }, { value: "copy", label: "Copy a real one" }]} /> : null}
      {how === "describe" ? <CastVoice words={words} name={name} onDone={onDone} /> : <CopyVoice onDone={onDone} />}
    </div>
  );
}

const EXAMPLES = ["A tired old fisherman, low and gravelly", "A cheeky ten-year-old girl who talks fast", "A calm, warm narrator in her forties", "A pompous king with a booming voice"];

function CastVoice({ words: known, name: called, onDone }: { words: string; name: string; onDone: (v: OwnVoice) => void }) {
  const [words, setWords] = useState(known.slice(0, 500));
  const [cast, setCast] = useState<{ words: string; takes: { id: string; url?: string; failed?: string }[] } | null>(null);
  const [pick, setPick] = useState("");
  const [name, setName] = useState(called);
  const [busy, setBusy] = useState(false);
  const open = useRef(true);
  useEffect(() => { open.current = true; return () => void (open.current = false); }, []);
  const waiting = cast?.takes.some((t) => !t.url && !t.failed);
  const make = async () => {
    setBusy(true);
    try {
      const { jobs } = await api<{ jobs: Job[] }>("/api/voices/cast", { description: words.trim() });
      setPick("");
      setCast({ words: words.trim(), takes: jobs.map((j) => ({ id: j.id })) });
      const put = (id: string, t: { url?: string; failed?: string }) => open.current && setCast((c) => c && { ...c, takes: c.takes.map((x) => (x.id === id ? { ...x, ...t } : x)) });
      for (const j of jobs) finished(j).then((url) => put(j.id, { url }), (e) => put(j.id, { failed: e instanceof Error ? e.message : "This take failed." }));
    } catch (e) {
      toast(e instanceof Error ? e.message : "The voices could not be made.", "error");
    } finally {
      setBusy(false);
    }
  };
  const keep = async () => {
    if (!cast || !pick) return;
    setBusy(true);
    try {
      const { voice } = await api<{ voice: OwnVoice }>("/api/voices", { step: "keep", name: name.trim(), language: soundsNigerian(cast.words) ? "en-ng" : "en", take: pick, description: cast.words });
      useVoices.getState().add(voice);
      toast(`${voice.name} is ready.`, "success");
      onDone(voice);
    } catch (e) {
      toast(e instanceof Error ? e.message : "The voice could not be kept.", "error");
      setBusy(false);
    }
  };
  return (
    <div className="space-y-4 pb-2">
      <textarea aria-label="Describe the voice" placeholder="Who is speaking, and how do they sound?" rows={3} maxLength={500} value={words} onChange={(e) => setWords(e.target.value)} className="w-full resize-none rounded-[20px] border border-border p-4 text-[15px] font-semibold outline-none focus:border-brand-400" />
      <div className="flex flex-wrap gap-1.5">
        {EXAMPLES.map((x) => <button key={x} type="button" onClick={() => setWords(x)} className="rounded-full bg-muted px-3 py-1.5 text-xs font-semibold hover:bg-brand-100">{x}</button>)}
      </div>
      <Button variant={cast ? "soft" : "primary"} className="w-full" disabled={words.trim().length < 3 || busy || waiting} onClick={() => void make()}>{waiting ? <CircleNotch weight="bold" className="animate-spin" /> : <Sparkle weight="fill" />} {waiting ? "Casting…" : cast ? "Try three more" : "Hear three voices"}</Button>
      {waiting ? <p className="text-[11.5px] text-muted-foreground">The first voices after a quiet spell can take a minute or two.</p> : null}
      {cast?.takes.map((t, i) => (
        <label key={t.id} className={cn("flex items-center gap-3 rounded-[20px] border-2 p-2.5", pick && pick === t.url ? "border-brand-500 bg-brand-50" : "border-border")}>
          <input type="radio" name="take" aria-label={`Voice ${i + 1}`} disabled={!t.url} checked={!!t.url && pick === t.url} onChange={() => t.url && setPick(t.url)} className="size-4 accent-[var(--brand-500)]" />
          {t.url ? <audio controls src={t.url} className="h-10 min-w-0 flex-1" /> : <span className="flex h-10 items-center gap-2 text-xs font-semibold text-muted-foreground">{t.failed ?? <><CircleNotch weight="bold" className="animate-spin" /> Voice {i + 1}</>}</span>}
        </label>
      ))}
      {pick ? (
        <>
          <input aria-label="Name of the voice" placeholder="Name this voice" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="h-11 w-full rounded-2xl border border-border px-4 text-sm font-semibold outline-none focus:border-brand-400" />
          <Button variant="primary" className="w-full" disabled={!name.trim() || busy} onClick={() => void keep()}>Use this voice</Button>
        </>
      ) : null}
    </div>
  );
}

function CopyVoice({ onDone }: { onDone: (v: OwnVoice) => void }) {
  const [read, setRead] = useState<{ script: string; token: string } | null>(null);
  const [failed, setFailed] = useState("");
  const [name, setName] = useState("");
  // The Nigerian model keeps a Nigerian speaker's accent; the standard one flattens it.
  const [language, setLanguage] = useState(() => (Intl.DateTimeFormat().resolvedOptions().timeZone === "Africa/Lagos" ? "en-ng" : "en"));
  const [agreed, setAgreed] = useState(false);
  const [clip, setClip] = useState<{ wav: Uint8Array; url: string; seconds: number } | null>(null);
  const [recorder, setRecorder] = useState<MediaRecorder | null>(null);
  const [busy, setBusy] = useState(false);
  const live = useRef<MediaRecorder | null>(null);
  useEffect(() => {
    let on = true;
    api<{ script: string; token: string }>("/api/voices", { step: "script" }).then((r) => on && setRead(r)).catch((e) => on && setFailed(e instanceof Error ? e.message : "The text to read could not be loaded."));
    // Closing the sheet lets go of the microphone.
    return () => { on = false; live.current?.stream.getTracks().forEach((t) => t.stop()); };
  }, []);
  useEffect(() => () => { if (clip) URL.revokeObjectURL(clip.url); }, [clip]);
  const take = async (data: ArrayBuffer) => {
    try {
      const { wav, seconds } = await toWav(data);
      setClip({ wav, seconds, url: URL.createObjectURL(new Blob([wav], { type: "audio/wav" })) });
    } catch {
      toast("That recording could not be read. Try another file.", "error");
    }
  };
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true, autoGainControl: true } });
      const r = new MediaRecorder(stream);
      const parts: Blob[] = [];
      r.ondataavailable = (e) => void parts.push(e.data);
      r.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        live.current = null;
        setRecorder(null);
        void new Blob(parts).arrayBuffer().then(take);
      };
      r.start();
      setTimeout(() => r.state === "recording" && r.stop(), 58_000);
      live.current = r;
      setClip(null);
      setRecorder(r);
    } catch {
      toast("The microphone is not available. Allow it in the browser, or upload a recording.", "error");
    }
  };
  const save = async () => {
    if (!clip || !read) return;
    setBusy(true);
    try {
      const { voice } = await api<{ voice: OwnVoice }>("/api/voices", { step: "save", name: name.trim(), language, token: read.token, wav: base64(clip.wav), agreed: true });
      useVoices.getState().add(voice);
      toast(`${voice.name} is ready.`, "success");
      onDone(voice);
    } catch (e) {
      toast(e instanceof Error ? e.message : "The voice could not be made.", "error");
      setBusy(false);
    }
  };
  if (failed) return <p className="py-6 text-sm">{failed}</p>;
  if (!read) return <p className="grid place-items-center py-10"><CircleNotch weight="bold" className="size-6 animate-spin" /></p>;
  return (
    <div className="space-y-4 pb-2">
      <div>
        <p className="mb-2 text-[13px] font-semibold">The person whose voice it is reads this aloud, somewhere quiet:</p>
        <blockquote className="rounded-[20px] bg-brand-50 p-4 text-[15px] font-semibold leading-relaxed">{read.script}</blockquote>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {recorder ? <Button variant="danger" onClick={() => recorder.stop()}><Stop weight="fill" /> Stop</Button> : <Button variant="primary" onClick={() => void start()}><Microphone weight="fill" /> {clip ? "Record again" : "Record"}</Button>}
        <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-2xl bg-brand-50 px-4 text-sm font-semibold text-brand-800 hover:bg-brand-100">
          <UploadSimple weight="bold" /> Upload
          <input type="file" accept="audio/*" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void f.arrayBuffer().then(take); }} />
        </label>
        {recorder ? <span className="text-xs font-bold text-red-600">Recording…</span> : null}
      </div>
      {clip ? <audio controls src={clip.url} className="w-full" /> : null}
      <input aria-label="Name of the voice" placeholder="Name this voice" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} className="h-11 w-full rounded-2xl border border-border px-4 text-sm font-semibold outline-none focus:border-brand-400" />
      <label className="flex items-center gap-2 text-xs font-bold">
        It will speak
        <select value={language} onChange={(e) => setLanguage(e.target.value)} className="h-10 flex-1 rounded-xl border border-border bg-white px-2 text-sm font-semibold">
          {VOICE_LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
        </select>
      </label>
      <label className="flex items-start gap-2 text-[12.5px] font-semibold leading-snug">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className="mt-0.5 size-4 accent-[var(--brand-500)]" />
        The speaker agreed to this copy of their voice and is 18 or older.
      </label>
      <Button variant="primary" className="w-full" disabled={!clip || !name.trim() || !agreed || busy} onClick={() => void save()}>{busy ? <CircleNotch weight="bold" className="animate-spin" /> : null} {busy ? "Checking the recording…" : "Make this voice"}</Button>
      <p className="text-[11.5px] leading-snug text-muted-foreground">Only your account can use this voice. Deleting it also deletes the recording. We send the recording to OpenAI once, to check that the text was read.</p>
    </div>
  );
}
