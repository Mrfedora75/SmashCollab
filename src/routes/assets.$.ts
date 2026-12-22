import { createFileRoute } from "@tanstack/react-router";

/**
 * Missing hashed files under /assets (an old chunk after a redeploy) must 404
 * as plain text with no-store. Falling through to the HTML app shell makes
 * dynamic import fail, and a long-lived cache on that HTML keeps the failure.
 * Existing files are served from the static asset directory before this route.
 */
export const Route = createFileRoute("/assets/$")({
  server: {
    handlers: {
      GET: async () =>
        new Response("Not found", {
          status: 404,
          headers: {
            "Content-Type": "text/plain; charset=utf-8",
            "Cache-Control": "no-store",
          },
        }),
    },
  },
});
