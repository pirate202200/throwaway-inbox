import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import PostalMime, { type Attachment } from "postal-mime";
import { db } from "@/db";
import { addresses, attachments, domains, messages } from "@/db/schema";
import { MAX_MESSAGE_BYTES, splitAddress } from "@/shared/rules";

/** What Email Routing hands the Worker's email() handler. */
export interface IncomingMail {
  from: string;
  to: string;
  raw: ReadableStream;
  rawSize: number;
  setReject(reason: string): void;
}

/**
 * Stores mail for a claimed address on an active domain and rejects the rest.
 * Anyone can send mail, so nothing in it is trusted.
 */
export async function receiveMail(mail: IncomingMail): Promise<void> {
  if (mail.rawSize > MAX_MESSAGE_BYTES) {
    mail.setReject("Message too large");
    return;
  }
  const recipient = splitAddress(mail.to);
  const [address] = recipient
    ? await db
        .select({ id: addresses.id })
        .from(addresses)
        .innerJoin(domains, eq(domains.id, addresses.domainId))
        .where(
          and(
            eq(addresses.localPart, recipient.localPart),
            eq(domains.name, recipient.domain),
            eq(domains.active, true),
          ),
        )
    : [];
  if (!address) {
    mail.setReject("Unknown address");
    return;
  }

  const parsed = await PostalMime.parse(mail.raw, {
    attachmentEncoding: "arraybuffer",
  });
  const messageId = crypto.randomUUID();
  const sender =
    parsed.from && "address" in parsed.from && parsed.from.address
      ? parsed.from
      : { address: mail.from, name: "" };

  const inline: Attachment[] = [];
  const listed: Attachment[] = [];
  for (const part of parsed.attachments) {
    const isImage = part.mimeType.toLowerCase().startsWith("image/");
    const cid = part.contentId?.replace(/^<|>$/g, "");
    const referenced = !!cid && !!parsed.html?.includes(`cid:${cid}`);
    if (isImage && (referenced || part.disposition === "inline")) inline.push(part);
    else listed.push(part);
  }

  const bodyKey = `messages/${messageId}/body.json`;
  await env.files.put(
    bodyKey,
    JSON.stringify({
      text: parsed.text ?? "",
      html: parsed.html ? embedInlineImages(parsed.html, inline) : "",
    }),
    { httpMetadata: { contentType: "application/json" } },
  );

  const files = await Promise.all(
    listed.map(async (part, index) => {
      const id = crypto.randomUUID();
      const fileKey = `messages/${messageId}/files/${id}`;
      const content = bytes(part.content);
      await env.files.put(fileKey, content);
      return {
        id,
        messageId,
        filename: cleanFilename(part.filename, index),
        contentType: part.mimeType || "application/octet-stream",
        size: content.byteLength,
        fileKey,
      };
    }),
  );

  await db.batch([
    db.insert(messages).values({
      id: messageId,
      addressId: address.id,
      fromAddress: sender.address.slice(0, 320),
      fromName: (sender.name ?? "").slice(0, 200),
      subject: (parsed.subject ?? "").slice(0, 1000),
      receivedAt: new Date().toISOString(),
      size: mail.rawSize,
      bodyKey,
    }),
    ...files.map((file) => db.insert(attachments).values(file)),
  ]);
}

function bytes(content: Attachment["content"]): Uint8Array {
  if (typeof content === "string") return new TextEncoder().encode(content);
  return content instanceof Uint8Array ? content : new Uint8Array(content);
}

function base64(data: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < data.length; i += 0x8000) {
    binary += String.fromCharCode(...data.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

/** Puts inline images into the HTML itself, so the body shows them without another request. */
function embedInlineImages(html: string, parts: Attachment[]): string {
  let out = html;
  for (const part of parts) {
    const cid = part.contentId?.replace(/^<|>$/g, "");
    if (!cid) continue;
    const type = part.mimeType.replace(/[^a-z0-9.+/-]/gi, "");
    const uri = `data:${type};base64,${base64(bytes(part.content))}`;
    out = out.split(`cid:${cid}`).join(uri);
  }
  return out;
}

function cleanFilename(name: string | null, index: number): string {
  // eslint-disable-next-line no-control-regex
  const cleaned = (name ?? "").replace(/[\u0000-\u001f\u007f/\\]/g, "_").trim();
  return cleaned.slice(0, 200) || `attachment-${index + 1}`;
}
