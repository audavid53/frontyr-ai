// Words to the stand-in sound that is closest to them.
import { FOLEY, type FoleyId } from "./foley";
export { FOLEY };

const WORDS: [RegExp, FoleyId][] = [
  [/tip ?toe|soft steps|quiet steps|barefoot/i, "soft"],
  [/foot ?steps?|steps|paws|hoo(?:f|ves)|boots/i, "steps"],
  [/door|gate|hatch/i, "door"],
  [/knock/i, "knock"],
  [/engine|motor|car |truck|bus|drives?|vehicle/i, "engine"],
  [/splash|dive into|puddle|plunge/i, "splash"],
  [/glass|shatter|window breaks/i, "glass"],
  [/\bbell|chime|\bding|coin/i, "bell"],
  [/beep|alarm|phone|computer|notification/i, "beep"],
  [/cheer|applau|clap/i, "cheer"],
  [/crash|smash|explo|collaps|shelf|boom/i, "crash"],
  [/slap|\bsnap|catch|high.?five|grab/i, "slap"],
  [/punch|kick|\bhits?\b|smack|strike|crack/i, "hit"],
  [/whoosh|swish|swing|swoosh|flies past|jump|leap|throw/i, "whoosh"],
  [/bounc/i, "bounce"],
  [/\broll/i, "roll"],
  [/creak|squeak|groan|chair|floorboard/i, "creak"],
  [/scrap|drag|push|slid|skid/i, "scrape"],
  [/thud|thump|land|fall|drops?\b|stomp/i, "thud"],
  [/rustl|cloth|fabric|paper|leaves|sits?/i, "cloth"],
  [/wind|breeze|gust/i, "wind"],
  [/\brain(?:s|ing|y)?\b|\bstorm|drizzle/i, "rain"],
  [/bird|chirp|forest|park/i, "birds"],
  [/cricket|night/i, "night"],
  [/\bwaves? (?:crash|break|roll)|\bsea\b|ocean|beach|shore|\briver/i, "waves"],
  [/crowd|people|audience|chatter|market/i, "crowd"],
  [/fire|flame|crackl/i, "fire"],
  [/traffic|city|street/i, "city"],
  [/hum|buzz|space|machine/i, "hum"],
];
/** The stand-in closest to these words. */
export const foleyFor = (text: string): FoleyId | undefined => WORDS.find(([re]) => re.test(text))?.[1];
