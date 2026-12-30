"use client";
// A character made for the library itself, before there is a film: a name, a few words, and a body.
import dynamic from "next/dynamic";
import { useState } from "react";
import { UserPlus } from "@phosphor-icons/react";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { makeCharacter, type Body } from "@/lib/film/film";
import { fromCharacter, makeSaved } from "@/lib/saved/items";
import { useLibrary } from "@/lib/saved/store";
import { LABEL } from "./picture";

const BodyDials = dynamic(() => import("@/components/film/sound-fields").then((m) => m.BodyDials), { ssr: false });

export function NewCharacter({ onMade }: { onMade: (id: string) => void }) {
  const [name, setName] = useState("");
  const [looks, setLooks] = useState("");
  const [body, setBody] = useState<Body>({});
  const taken = () => Object.values(useLibrary.getState().items).flatMap((i) => (i.kind === "character" ? [i.character] : []));
  const make = () => {
    const c = makeCharacter({ characters: taken() }, name.trim(), looks.trim());
    // The words already say something about the weight; the dials have the last word.
    if (Object.keys(body).length) c.body = { ...c.body, ...body };
    const item = makeSaved(fromCharacter(c, taken().length));
    useLibrary.getState().put(item);
    onMade(item.id);
  };
  const guess = makeCharacter({ characters: [] }, name, looks).body;
  return (
    <div className="space-y-3 pb-2">
      <label className="block"><span className={LABEL}>Name</span><Input autoFocus value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Maya" /></label>
      <label className="block"><span className={LABEL}>What they look like</span><Textarea rows={3} maxLength={1500} value={looks} onChange={(e) => setLooks(e.target.value)} placeholder="A wiry courier in a yellow raincoat, always out of breath" /></label>
      <div className="rounded-[24px] bg-muted p-4">
        <h3 className="mb-1 text-sm font-extrabold">Body</h3>
        <BodyDials value={{ ...guess, ...body }} onDone={(b) => setBody((x) => ({ ...x, ...b }))} />
      </div>
      <Button variant="primary" className="w-full" disabled={!name.trim()} onClick={make}><UserPlus weight="fill" /> Save to your library</Button>
    </div>
  );
}
