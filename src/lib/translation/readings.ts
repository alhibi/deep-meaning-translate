import { z } from "zod";

/**
 * Tone readings: one sentence rendered four times, once per tone, each with a faithful
 * back-reading so the writer sees how it will be understood.
 *
 * This is the server side of the separate phone app under `expo/`. The prompt lives beside
 * its parser (the rule for every text-in / JSON-out task); nothing here knows a provider.
 * A reply is accepted only when all four tones are present, non-empty and written in the
 * expected script — a partial or wrong-language answer is a failure, never a result.
 */

export const READING_TONES = ["warm", "natural", "formal", "firm"] as const;
export type ReadingTone = (typeof READING_TONES)[number];

export const READINGS_MAX_TEXT = 600;
const MAX_READING = 2400;
const MAX_SHIFT = 240;

export const ReadingsInput = z
  .object({
    text: z.string().trim().min(1).max(READINGS_MAX_TEXT),
    source: z.enum(["ar", "de"]),
    target: z.enum(["ar", "de"]),
  })
  .refine((value) => value.source !== value.target);
export type ReadingsRequest = z.infer<typeof ReadingsInput>;

export interface Reading {
  tone: ReadingTone;
  /** The sentence in the target language, in this tone. */
  text: string;
  /** A literal back-reading in the source language: how the listener will take it. */
  back: string;
  /** One short Arabic line: what this tone changes for the listener. */
  shift: string;
}

export interface ReadingsResult {
  readings: Reading[];
  /** The tone nearest to the register of the sentence as written. */
  closest: ReadingTone;
}

export const READINGS_SYSTEM = `You are a meaning-first translator between Arabic and German.

Render the SOURCE sentence into the TARGET language four times, once per tone. Facts, names, numbers, dates, deadlines, negation and what is being asked stay identical in all four. Only the manner changes. Never drop a detail to make a tone shorter, and never add information, excuses or explanations the source does not contain; only the courtesy words a tone needs are allowed.

Tones:
- warm: close and friendly, the way you speak to someone you like.
- natural: how a fluent speaker would simply say it, in the register of the source.
- formal: polite distance, for an office, a landlord or a stranger. German uses "Sie".
- firm: clear and unambiguous, sets a boundary. Never rude, sarcastic or threatening.

When the TARGET is Arabic: "warm" and "natural" use clear, plain spoken Arabic that is understood across the Arab world (no Egyptian, Gulf or Maghrebi-specific words, and not heavily Levantine); "formal" and "firm" use modern standard Arabic. When the TARGET is German: natural, idiomatic German a native speaker would write, never word-for-word.

For each tone give:
- "text": the sentence in the TARGET language.
- "back": a faithful, literal back-translation of that "text" into the SOURCE language, so the writer sees exactly how it will be understood, including anything that became softer or harder. Translate what you wrote; do not copy the source.
- "shift": one short sentence in Arabic, at most 14 words, in everyday words (no grammar terms), saying what this tone changes for the listener.

"closest" is the tone whose manner is nearest to the SOURCE as written.

Reply with JSON only, in exactly this shape:
{"closest":"natural","readings":{"warm":{"text":"","back":"","shift":""},"natural":{"text":"","back":"","shift":""},"formal":{"text":"","back":"","shift":""},"firm":{"text":"","back":"","shift":""}}}`;

const NAMES = { ar: "Arabic", de: "German" } as const;

export function readingsUserPrompt(request: ReadingsRequest): string {
  return `SOURCE language: ${NAMES[request.source]}\nTARGET language: ${NAMES[request.target]}\nSOURCE:\n${request.text}`;
}

const ARABIC = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g;
const LATIN = /[A-Za-z\u00C0-\u024F]/g;

/** True when the text is mainly written in the script of `language`. */
export function inScript(text: string, language: "ar" | "de"): boolean {
  const arabic = text.match(ARABIC)?.length ?? 0;
  const latin = text.match(LATIN)?.length ?? 0;
  if (arabic + latin === 0) return false;
  return language === "ar" ? arabic > latin : latin > arabic;
}

function field(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text.length > 0 && text.length <= max ? text : null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Read a model reply. Null when it is not the complete, well-formed answer: all four tones,
 * each in the target script with a back-reading in the source script.
 */
export function parseReadings(raw: string, request: ReadingsRequest): ReadingsResult | null {
  let data: unknown;
  try {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start < 0 || end <= start) return null;
    data = JSON.parse(raw.slice(start, end + 1));
  } catch {
    return null;
  }
  if (!isRecord(data) || !isRecord(data["readings"])) return null;
  const readings: Reading[] = [];
  for (const tone of READING_TONES) {
    const entry = data["readings"][tone];
    if (!isRecord(entry)) return null;
    const text = field(entry["text"], MAX_READING);
    const back = field(entry["back"], MAX_READING);
    const shift = field(entry["shift"], MAX_SHIFT);
    if (!text || !back || !shift) return null;
    if (!inScript(text, request.target) || !inScript(back, request.source)) return null;
    readings.push({ tone, text, back, shift });
  }
  const closest = READING_TONES.find((tone) => tone === data["closest"]) ?? "natural";
  return { readings, closest };
}
