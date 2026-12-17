// Tone readings: the pure part (types, validation, history rules). No react-native imports, so `bun test` runs it.

export const TONES = ["warm", "natural", "formal", "firm"] as const;
export type Tone = (typeof TONES)[number];
export type Lang = "ar" | "de";

export const TONE_LABEL: Record<Tone, string> = { warm: "ودّي", natural: "طبيعي", formal: "رسمي", firm: "حازم" };
export const LANG_LABEL: Record<Lang, string> = { ar: "العربية", de: "الألمانية" };

export const MAX_TEXT = 600;
export const HISTORY_LIMIT = 40;

export type Reading = { tone: Tone; text: string; back: string; shift: string };

export type Entry = {
  id: string;
  at: number;
  source: Lang;
  target: Lang;
  text: string;
  readings: Reading[];
  closest: Tone;
  /** The tone the person last read it in. */
  tone: Tone;
};

export type FailureKind = "offline" | "rate" | "input" | "provider" | "unavailable" | "preview";

export const FAILURE_TEXT: Record<FailureKind, string> = {
  offline: "لا يوجد اتصال بالإنترنت. جملتك محفوظة كما هي.",
  rate: "طلبات كثيرة خلال وقت قصير. انتظر قليلاً ثم أعد المحاولة.",
  input: "لم نتمكن من قراءة هذه الجملة. جرّب صياغة أقصر.",
  provider: "لم تكتمل الصياغة هذه المرة. أعد المحاولة.",
  unavailable: "خدمة الترجمة متوقفة الآن. جملتك محفوظة، جرّب لاحقاً.",
  preview: "هذه النسخة غير متصلة بخدمة الترجمة.",
};

const isTone = (value: unknown): value is Tone => TONES.includes(value as Tone);
const isLang = (value: unknown): value is Lang => value === "ar" || value === "de";
const isText = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The four readings in tone order, or null when the list is not exactly that. */
export function readReadings(value: unknown): Reading[] | null {
  if (!Array.isArray(value) || value.length !== TONES.length) return null;
  const out: Reading[] = [];
  for (const tone of TONES) {
    const item = value.find((r) => isRecord(r) && r["tone"] === tone);
    if (!isRecord(item)) return null;
    const { text, back, shift } = item;
    if (!isText(text, 2400) || !isText(back, 2400) || !isText(shift, 240)) return null;
    out.push({ tone, text: text.trim(), back: back.trim(), shift: shift.trim() });
  }
  return out;
}

/** A server answer becomes a result only when it is complete. */
export function readAnswer(value: unknown): { readings: Reading[]; closest: Tone } | null {
  if (!isRecord(value) || value["ok"] !== true) return null;
  const readings = readReadings(value["readings"]);
  if (!readings) return null;
  return { readings, closest: isTone(value["closest"]) ? value["closest"] : "natural" };
}

/** Everything read back from the phone's storage passes through here. */
export function isEntry(value: unknown): value is Entry {
  if (!isRecord(value)) return false;
  return (
    typeof value["id"] === "string" &&
    typeof value["at"] === "number" &&
    Number.isFinite(value["at"]) &&
    isLang(value["source"]) &&
    isLang(value["target"]) &&
    value["source"] !== value["target"] &&
    isText(value["text"], MAX_TEXT) &&
    readReadings(value["readings"]) !== null &&
    isTone(value["closest"]) &&
    isTone(value["tone"])
  );
}

export function readHistory(raw: string | null): Entry[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    return Array.isArray(data) ? data.filter(isEntry).slice(0, HISTORY_LIMIT) : [];
  } catch {
    return [];
  }
}

const sameSentence = (a: Entry, b: Pick<Entry, "text" | "source" | "target">) =>
  a.source === b.source && a.target === b.target && a.text.trim() === b.text.trim();

/** Newest first; the same sentence in the same direction is kept once. */
export function addEntry(history: Entry[], entry: Entry): Entry[] {
  return [entry, ...history.filter((item) => !sameSentence(item, entry))].slice(0, HISTORY_LIMIT);
}

export function findEntry(history: Entry[], text: string, source: Lang, target: Lang): Entry | undefined {
  return history.find((item) => sameSentence(item, { text, source, target }));
}

export function setEntryTone(history: Entry[], id: string, tone: Tone): Entry[] {
  return history.map((item) => (item.id === id ? { ...item, tone } : item));
}

export function failureFromStatus(status: number): FailureKind {
  if (status === 429) return "rate";
  if (status === 400 || status === 413) return "input";
  if (status === 503) return "unavailable";
  return "provider";
}
