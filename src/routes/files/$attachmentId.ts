import { createFileRoute } from "@tanstack/react-router";
import { getEveryAppUser } from "@every-app/sdk/server";
import { env } from "cloudflare:workers";
import { getAttachment } from "@/server/messages";

// Downloads one attachment of the signed-in member's own mail. Always a
// download with a neutral type, so nothing a stranger sent renders here.
export const Route = createFileRoute("/files/$attachmentId")({
  server: {
    handlers: {
      GET: async ({ request, params }) => {
        const user = await getEveryAppUser(request, env);
        if (!user) return new Response("Not found", { status: 404 });
        const attachment = await getAttachment(user.id, params.attachmentId);
        const object = attachment ? await env.files.get(attachment.fileKey) : null;
        if (!attachment || !object) return new Response("Not found", { status: 404 });
        const ascii = attachment.filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
        return new Response(object.body, {
          headers: {
            "content-type": "application/octet-stream",
            "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(attachment.filename)}`,
            "content-length": String(object.size),
            "x-content-type-options": "nosniff",
            "content-security-policy": "default-src 'none'; sandbox",
            "cache-control": "private, no-store",
          },
        });
      },
    },
  },
});
