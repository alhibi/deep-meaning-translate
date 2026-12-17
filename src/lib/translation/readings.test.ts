import { afterEach, describe, expect, it, vi } from "vitest";
import { ReadingsInput, inScript, parseReadings, type ReadingsRequest } from "./readings";
import { readingsOriginAllowed } from "./readings.server";

const request: ReadingsRequest = { text: "ممكن تبعتلي الملف اليوم؟", source: "ar", target: "de" };

function reply(overrides: Record<string, unknown> = {}): string {
  const tone = (text: string) => ({
    text,
    back: "هل يمكنك إرسال الملف اليوم؟",
    shift: "يبدو أقرب.",
  });
  return JSON.stringify({
    closest: "warm",
    readings: {
      warm: tone("Schickst du mir die Datei heute?"),
      natural: tone("Kannst du mir die Datei heute schicken?"),
      formal: tone("Könnten Sie mir die Datei heute zusenden?"),
      firm: tone("Ich brauche die Datei heute."),
      ...overrides,
    },
  });
}

describe("tone readings parser", () => {
  it("accepts a complete answer and keeps the tone order", () => {
    const result = parseReadings("```json\n" + reply() + "\n```", request);
    expect(result?.readings.map((r) => r.tone)).toEqual(["warm", "natural", "formal", "firm"]);
    expect(result?.closest).toBe("warm");
  });

  it("rejects an answer with a missing or empty tone", () => {
    expect(parseReadings(reply({ firm: undefined }), request)).toBeNull();
    expect(
      parseReadings(reply({ formal: { text: " ", back: "نص", shift: "نص" } }), request),
    ).toBeNull();
  });

  it("rejects a reading in the wrong language", () => {
    const wrong = { text: "أرسل لي الملف اليوم", back: "أرسل لي الملف اليوم", shift: "نص" };
    expect(parseReadings(reply({ warm: wrong }), request)).toBeNull();
    const copied = { text: "Schick mir die Datei.", back: "Send me the file.", shift: "نص" };
    expect(parseReadings(reply({ warm: copied }), request)).toBeNull();
  });

  it("rejects text that is not JSON", () => {
    expect(parseReadings("Sorry, I cannot help.", request)).toBeNull();
  });

  it("falls back to natural when the nearest tone is unknown", () => {
    const raw = JSON.stringify({ ...JSON.parse(reply()), closest: "angry" });
    expect(parseReadings(raw, request)?.closest).toBe("natural");
  });

  it("knows which script a text is written in", () => {
    expect(inScript("Guten Tag", "de")).toBe(true);
    expect(inScript("مرحبا", "de")).toBe(false);
    expect(inScript("123 !", "ar")).toBe(false);
  });
});

describe("tone readings input", () => {
  it("refuses the same language on both sides and oversized text", () => {
    expect(ReadingsInput.safeParse({ text: "hi", source: "de", target: "de" }).success).toBe(false);
    expect(
      ReadingsInput.safeParse({ text: "a".repeat(601), source: "de", target: "ar" }).success,
    ).toBe(false);
    expect(ReadingsInput.safeParse({ text: " Hallo ", source: "de", target: "ar" }).success).toBe(
      true,
    );
  });
});

describe("tone readings origin", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("admits the installed app and this project's own hosts only", () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(readingsOriginAllowed(null)).toBe(true);
    expect(
      readingsOriginAllowed(
        "https://project--357b2cd7-3d5a-4491-bdd3-a34538e57752-dev.lovable.app",
      ),
    ).toBe(true);
    expect(readingsOriginAllowed("https://evil.example")).toBe(false);
    expect(readingsOriginAllowed("https://other-project.lovable.app")).toBe(false);
    expect(readingsOriginAllowed("http://localhost:8081")).toBe(false);
  });

  it("admits localhost only in an explicit development environment", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(readingsOriginAllowed("http://localhost:8081")).toBe(true);
  });
});
