/** All times refer to the samples in the synthesized audio, never to a render clock. */
export interface PhonemeCue {
  phoneme: string;
  startSeconds: number;
  endSeconds: number;
}

export type Viseme = "sil" | "PP" | "FF" | "TH" | "DD" | "kk" | "CH" | "SS" | "nn" | "RR" | "aa" | "E" | "I" | "O" | "U";
export type VisemeWeights = Partial<Record<Viseme, number>>;

export interface SpeechPlayback {
  phonemes: readonly PhonemeCue[];
  currentTime: () => number;
}

export interface TimedSpeechResponse {
  audioBase64?: string;
  mimeType?: string;
  phonemes?: PhonemeCue[];
  sync?: "phoneme-aligned" | "provider-visemes" | "unavailable";
  provider?: string;
  useBrowserTTS?: boolean;
  text?: string;
}

const GROUPS: readonly [string, Viseme][] = [
  ["pbm", "PP"], ["fvʋ", "FF"], ["θð", "TH"], ["tdɖʈ", "DD"],
  ["kgɡŋxχɣqɢ", "kk"], ["ʃʒɕʑʈʂɖʐ", "CH"], ["szʂʐcçʝ", "SS"],
  ["nlɲɳɴɭʎɫɾ", "nn"], ["rɹʁʀɻɚɝ", "RR"],
  ["aɑɐæɒʌ", "aa"], ["eɛəɜɘɤ", "E"], ["iɪɨɯ", "I"],
  ["oɔøœɞ", "O"], ["uʊwyʏʉɥ", "U"], ["hɦ", "aa"],
];

/** IPA is supplied by Piper's own phonemizer, including German umlauts and consonants. */
export function phonemeToViseme(phoneme: string): Viseme {
  const symbols = phoneme.normalize("NFC").replace(/[ˈˌːˑ͜͡\s_^$#|]/gu, "");
  if (!symbols) return "sil";
  if (/^(tʃ|dʒ|ts|t͡s)/u.test(symbols)) return "CH";
  for (const symbol of symbols) {
    const group = GROUPS.find(([characters]) => characters.includes(symbol));
    if (group) return group[1];
  }
  return "sil";
}

export function validPhonemes(value: unknown): value is PhonemeCue[] {
  if (!Array.isArray(value) || value.length > 20000) return false;
  let previousEnd = 0;
  for (const cue of value) {
    if (!cue || typeof cue.phoneme !== "string" || cue.phoneme.length > 24 ||
      !Number.isFinite(cue.startSeconds) || !Number.isFinite(cue.endSeconds) ||
      cue.startSeconds < previousEnd - 0.0001 || cue.endSeconds < cue.startSeconds || cue.endSeconds > 600) return false;
    previousEnd = cue.endSeconds;
  }
  return true;
}

function cueViseme(cues: readonly PhonemeCue[], index: number): Viseme {
  const mark = cues[index]?.phoneme;
  if (/^[ˈˌ]+$/u.test(mark ?? "")) {
    for (let next = index + 1; next < cues.length; next++) {
      if (!/^[ˈˌːˑ͜͡]+$/u.test(cues[next].phoneme)) return phonemeToViseme(cues[next].phoneme);
    }
  }
  if (/^[ːˑ\p{M}]+$/u.test(mark ?? "")) {
    for (let previous = index - 1; previous >= 0; previous--) {
      if (!/^[ˈˌːˑ\p{M}]+$/u.test(cues[previous].phoneme)) return phonemeToViseme(cues[previous].phoneme);
    }
  }
  return phonemeToViseme(mark ?? "");
}

/** Sample by the media element's clock. Small boundary blends avoid adding smoothing lag. */
export function sampleVisemes(cues: readonly PhonemeCue[], seconds: number): VisemeWeights {
  if (!Number.isFinite(seconds) || seconds < 0 || !cues.length) return { sil: 1 };
  let low = 0, high = cues.length - 1, index = -1;
  while (low <= high) {
    const middle = (low + high) >>> 1;
    if (cues[middle].startSeconds <= seconds) { index = middle; low = middle + 1; }
    else high = middle - 1;
  }
  if (index < 0 || seconds >= cues[index].endSeconds) return { sil: 1 };
  const cue = cues[index];
  const current = cueViseme(cues, index);
  const next = cues[index + 1];
  const blendDuration = Math.min(0.035, (cue.endSeconds - cue.startSeconds) * 0.3);
  const contiguous = next && next.startSeconds - cue.endSeconds < 0.015;
  if (!contiguous || blendDuration <= 0 || seconds < cue.endSeconds - blendDuration) return { [current]: 1 };
  const following = cueViseme(cues, index + 1);
  if (following === current) return { [current]: 1 };
  const progress = Math.min(1, (seconds - (cue.endSeconds - blendDuration)) / blendDuration);
  const smooth = progress * progress * (3 - 2 * progress);
  return { [current]: 1 - smooth, [following]: smooth };
}

const NATIVE_NAMES: Record<Viseme, string[]> = {
  sil: ["sil", "visemesil"], PP: ["pp", "visemepp"], FF: ["ff", "visemeff"],
  TH: ["th", "visemeth"], DD: ["dd", "visemedd"], kk: ["kk", "visemekk"],
  CH: ["ch", "visemech"], SS: ["ss", "visemess"], nn: ["nn", "visemenn"],
  RR: ["rr", "visemerr"], aa: ["aa", "ah", "visemeaa"], E: ["e", "visemee"],
  I: ["ih", "i", "visemei"], O: ["oh", "o", "visemeo"], U: ["ou", "u", "visemeu"],
};
export const normalizeMorphName = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");
export function nativeViseme(name: string): Viseme | undefined {
  const normalized = normalizeMorphName(name);
  return (Object.keys(NATIVE_NAMES) as Viseme[]).find(key => NATIVE_NAMES[key].includes(normalized));
}

const ARKIT: Record<Viseme, Readonly<Record<string, number>>> = {
  sil: {},
  PP: { mouthClose: 0.8, mouthPressLeft: 0.45, mouthPressRight: 0.45 },
  FF: { jawOpen: 0.08, mouthRollLower: 0.55, mouthUpperUpLeft: 0.1, mouthUpperUpRight: 0.1 },
  TH: { jawOpen: 0.18, tongueOut: 0.2, mouthLowerDownLeft: 0.12, mouthLowerDownRight: 0.12 },
  DD: { jawOpen: 0.2 }, kk: { jawOpen: 0.26 }, CH: { jawOpen: 0.2, mouthFunnel: 0.3 },
  SS: { jawOpen: 0.1, mouthStretchLeft: 0.15, mouthStretchRight: 0.15 },
  nn: { jawOpen: 0.14 }, RR: { jawOpen: 0.2, mouthPucker: 0.18 },
  aa: { jawOpen: 0.72 },
  E: { jawOpen: 0.3, mouthStretchLeft: 0.3, mouthStretchRight: 0.3 },
  I: { jawOpen: 0.16, mouthStretchLeft: 0.4, mouthStretchRight: 0.4 },
  O: { jawOpen: 0.42, mouthFunnel: 0.7, mouthPucker: 0.2 },
  U: { jawOpen: 0.18, mouthFunnel: 0.25, mouthPucker: 0.75 },
};
export const speechMorphNames = new Set(Object.values(ARKIT).flatMap(value => Object.keys(value).map(normalizeMorphName)));
export function arkitSpeechWeights(visemes: VisemeWeights): Record<string, number> {
  const result: Record<string, number> = {};
  for (const [viseme, weight] of Object.entries(visemes)) {
    for (const [name, influence] of Object.entries(ARKIT[viseme as Viseme])) {
      const key = normalizeMorphName(name);
      result[key] = (result[key] ?? 0) + influence * (weight ?? 0);
    }
  }
  return result;
}
