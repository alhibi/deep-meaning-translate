// The device side of tone readings: the request, the kept sentences and the clipboard.
import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireOptionalNativeModule } from "expo";
import { Platform } from "react-native";

import {
  failureFromStatus,
  readAnswer,
  readHistory,
  type Entry,
  type FailureKind,
  type Lang,
  type Reading,
  type Tone,
} from "./readings";

const HISTORY_KEY = "sada.history.v1";
const DRAFT_KEY = "sada.draft.v1";
const DEADLINE_MS = 45_000;

export type Draft = { text: string; source: Lang };

export type Answer = { ok: true; readings: Reading[]; closest: Tone } | { ok: false; kind: FailureKind };

/** One real request for the four readings. Nothing is invented when it fails. */
export async function requestReadings(text: string, source: Lang, target: Lang, signal: AbortSignal): Promise<Answer> {
  const base = process.env.EXPO_PUBLIC_LOVABLE_API_URL?.replace(/\/+$/, "");
  if (!base) return { ok: false, kind: "preview" };
  const controller = new AbortController();
  const deadline = setTimeout(() => controller.abort(), DEADLINE_MS);
  const stop = () => controller.abort();
  signal.addEventListener("abort", stop);
  try {
    const response = await fetch(`${base}/api/public/readings`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ text, source, target }),
      signal: controller.signal,
    });
    if (!response.ok) return { ok: false, kind: failureFromStatus(response.status) };
    const answer = readAnswer(await response.json());
    return answer ? { ok: true, ...answer } : { ok: false, kind: "provider" };
  } catch {
    return { ok: false, kind: signal.aborted ? "provider" : "offline" };
  } finally {
    clearTimeout(deadline);
    signal.removeEventListener("abort", stop);
  }
}

export async function loadHistory(): Promise<Entry[]> {
  try {
    return readHistory(await AsyncStorage.getItem(HISTORY_KEY));
  } catch {
    return [];
  }
}

export function saveHistory(history: Entry[]) {
  AsyncStorage.setItem(HISTORY_KEY, JSON.stringify(history)).catch(() => {});
}

export async function loadDraft(): Promise<Draft | null> {
  try {
    const data: unknown = JSON.parse((await AsyncStorage.getItem(DRAFT_KEY)) ?? "null");
    if (typeof data !== "object" || data === null) return null;
    const { text, source } = data as Record<string, unknown>;
    if (typeof text !== "string" || text.length > 600 || (source !== "ar" && source !== "de")) return null;
    return { text, source };
  } catch {
    return null;
  }
}

export function saveDraft(draft: Draft) {
  AsyncStorage.setItem(DRAFT_KEY, JSON.stringify(draft)).catch(() => {});
}

// The clipboard is a native module: an app shell built before it was added does not have it.
const clipboardReady = Platform.OS === "web" || requireOptionalNativeModule("ExpoClipboard") != null;

/** False when this phone cannot copy right now; the caller says so. */
export async function copyText(text: string): Promise<boolean> {
  if (!clipboardReady) return false;
  try {
    const Clipboard = require("expo-clipboard") as typeof import("expo-clipboard");
    await Clipboard.setStringAsync(text);
    return true;
  } catch {
    return false;
  }
}
