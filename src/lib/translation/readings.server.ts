import { clientAddress, parseAdmittedJson } from "@/lib/requestSafety";
import { runAnalysis } from "./engine.server";
import { READINGS_SYSTEM, ReadingsInput, parseReadings, readingsUserPrompt } from "./readings";
import { takeReadingsToken } from "./throttle";
import { TranslationError } from "./types";

/**
 * Transport for the phone app's tone readings (`/api/public/readings`).
 *
 * An installed phone app sends no Origin header, so absence is allowed; a browser is
 * admitted only from this project's own hosts (Quick view), and from localhost in an
 * explicit development environment. This is not authentication: the endpoint spends the
 * deployment's provider key without an account, so it has its own small per-client budget,
 * a bounded body and a deadline. Text is never logged.
 */

const PROJECT_HOST = /(^|[.-])357b2cd7-3d5a-4491-bdd3-a34538e57752([.-])/;
const DEADLINE_MS = 40_000;

export function readingsOriginAllowed(origin: string | null): boolean {
  if (!origin) return true;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (
    url.protocol === "https:" &&
    url.hostname.endsWith(".lovable.app") &&
    PROJECT_HOST.test(url.hostname)
  )
    return true;
  const environment = process.env["NODE_ENV"];
  return (
    (environment === "development" || environment === "test") &&
    url.protocol === "http:" &&
    url.hostname === "localhost"
  );
}

function cors(origin: string | null): Record<string, string> {
  return {
    ...(origin ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Accept",
    "Access-Control-Max-Age": "600",
    "Access-Control-Expose-Headers": "Retry-After",
    Vary: "Origin",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
  };
}

function answer(
  body: unknown,
  status: number,
  origin: string | null,
  extra: Record<string, string> = {},
): Response {
  return Response.json(body, { status, headers: { ...cors(origin), ...extra } });
}

export function readingsPreflight(request: Request): Response {
  const origin = request.headers.get("Origin");
  if (!readingsOriginAllowed(origin)) return answer({ ok: false, kind: "input" }, 403, null);
  return new Response(null, { status: 204, headers: cors(origin) });
}

export async function handleReadings(request: Request): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (!readingsOriginAllowed(origin)) return answer({ ok: false, kind: "input" }, 403, null);
  const admitted = await parseAdmittedJson(request, ReadingsInput, () =>
    takeReadingsToken(clientAddress(request)),
  );
  if (!admitted.ok) {
    return admitted.kind === "rate"
      ? answer({ ok: false, kind: "rate" }, 429, origin, { "Retry-After": "20" })
      : answer({ ok: false, kind: "input" }, 400, origin);
  }
  try {
    const signal = AbortSignal.any([request.signal, AbortSignal.timeout(DEADLINE_MS)]);
    const raw = await runAnalysis(READINGS_SYSTEM, readingsUserPrompt(admitted.data), {
      signal,
      chars: admitted.data.text.length * 8,
      profile: "full",
    });
    const result = parseReadings(raw, admitted.data);
    // An incomplete or wrong-language reply is a failure the person can retry, never a result.
    if (!result) return answer({ ok: false, kind: "provider" }, 502, origin);
    return answer({ ok: true, ...result }, 200, origin);
  } catch (error) {
    // The provider account itself cannot answer (no balance, rejected key): say so plainly
    // instead of inviting a retry that cannot succeed. No message or text leaves the server.
    if (error instanceof TranslationError && (error.kind === "quota" || error.kind === "auth"))
      return answer({ ok: false, kind: "unavailable" }, 503, origin);
    if (error instanceof TranslationError && error.kind === "rate")
      return answer({ ok: false, kind: "rate" }, 429, origin, { "Retry-After": "20" });
    return answer({ ok: false, kind: "provider" }, 502, origin);
  }
}
