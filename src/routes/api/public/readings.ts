import { createFileRoute } from "@tanstack/react-router";
import { handleReadings, readingsPreflight } from "@/lib/translation/readings.server";

/** Tone readings for the separate phone app under `expo/`. */
export const Route = createFileRoute("/api/public/readings")({
  staticData: { sitemap: false },
  server: {
    handlers: {
      OPTIONS: ({ request }) => readingsPreflight(request),
      POST: ({ request }) => handleReadings(request),
    },
  },
});
