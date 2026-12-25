import { createFileRoute } from "@tanstack/react-router";
import { handleAccountDeleteRequest } from "@/lib/server/account-delete.server";

/** POST deletes the signed-in creator's Smash Collab data. Auth user deletion happens in the browser. */
export const Route = createFileRoute("/api/account/delete")({
  server: {
    handlers: {
      POST: async ({ request }) => handleAccountDeleteRequest(request),
    },
  },
});
