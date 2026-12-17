import { describe, expect, test } from "bun:test";

import { addEntry, failureFromStatus, findEntry, readAnswer, readHistory, setEntryTone, TONES, type Entry } from "./readings";

const readings = TONES.map((tone) => ({ tone, text: `Text ${tone}`, back: `رجوع ${tone}`, shift: "يتغيّر الوقع." }));
const entry = (id: string, text: string): Entry => ({
  id,
  at: 1,
  source: "ar",
  target: "de",
  text,
  readings,
  closest: "natural",
  tone: "natural",
});

describe("server answer", () => {
  test("is a result only with all four tones", () => {
    expect(readAnswer({ ok: true, readings, closest: "firm" })?.closest).toBe("firm");
    expect(readAnswer({ ok: true, readings: readings.slice(0, 3), closest: "firm" })).toBeNull();
    expect(readAnswer({ ok: false, kind: "provider" })).toBeNull();
    expect(readAnswer({ ok: true, readings: readings.map((r) => ({ ...r, text: " " })) })).toBeNull();
  });

  test("an unknown nearest tone falls back to natural", () => {
    expect(readAnswer({ ok: true, readings, closest: "angry" })?.closest).toBe("natural");
  });

  test("statuses map to what the person can do", () => {
    expect(failureFromStatus(429)).toBe("rate");
    expect(failureFromStatus(503)).toBe("unavailable");
    expect(failureFromStatus(400)).toBe("input");
    expect(failureFromStatus(502)).toBe("provider");
  });
});

describe("kept sentences", () => {
  test("corrupted storage never reaches the screen", () => {
    expect(readHistory("not json")).toEqual([]);
    expect(readHistory(JSON.stringify([entry("a", "مرحبا"), { id: "b" }, { ...entry("c", "x"), target: "ar" }]))).toHaveLength(1);
  });

  test("the same sentence is kept once, newest first", () => {
    const history = addEntry(addEntry([], entry("a", "مرحبا")), entry("b", "كيفك"));
    const next = addEntry(history, entry("c", " مرحبا "));
    expect(next.map((item) => item.id)).toEqual(["c", "b"]);
    expect(findEntry(next, "كيفك", "ar", "de")?.id).toBe("b");
    expect(findEntry(next, "كيفك", "de", "ar")).toBeUndefined();
  });

  test("remembers the tone it was last read in", () => {
    expect(setEntryTone([entry("a", "مرحبا")], "a", "firm")[0]?.tone).toBe("firm");
  });
});
