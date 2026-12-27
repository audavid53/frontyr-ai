// The samples that can be compared with the lesson they were measured from.
import { chairAt } from "./reference-chair";
import { palmAt, type Tracked } from "./reference-palm";
import { CHAIR_SAMPLE_ID } from "./sample-chair";
import { PALM_SAMPLE_ID } from "./sample-palm";

type Measured = Partial<Record<Tracked, [number, number]>> | null;
const REFERENCES: Record<string, (t: number) => Measured> = { [PALM_SAMPLE_ID]: palmAt, [CHAIR_SAMPLE_ID]: chairAt };

export const hasReference = (id: string) => Object.hasOwn(REFERENCES, id);
export const measuredAt = (id: string, t: number): Measured => (hasReference(id) ? REFERENCES[id](t) : null);
