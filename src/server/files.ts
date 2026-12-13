import { env } from "cloudflare:workers";
import { inArray } from "drizzle-orm";
import { db } from "@/db";
import { attachments, messages } from "@/db/schema";

/** The R2 keys of every body and attachment under these addresses. */
export async function collectAddressFiles(addressIds: string[]): Promise<string[]> {
  if (addressIds.length === 0) return [];
  const rows = await db
    .select({ id: messages.id, bodyKey: messages.bodyKey })
    .from(messages)
    .where(inArray(messages.addressId, addressIds));
  return [...rows.map((r) => r.bodyKey), ...(await collectAttachmentFiles(rows.map((r) => r.id)))];
}

/** The R2 keys of these messages' attachments. */
export async function collectAttachmentFiles(messageIds: string[]): Promise<string[]> {
  const keys: string[] = [];
  for (let i = 0; i < messageIds.length; i += 90) {
    const rows = await db
      .select({ fileKey: attachments.fileKey })
      .from(attachments)
      .where(inArray(attachments.messageId, messageIds.slice(i, i + 90)));
    keys.push(...rows.map((r) => r.fileKey));
  }
  return keys;
}

/** Deletes objects from R2, a thousand at a time. */
export async function deleteFiles(keys: string[]) {
  for (let i = 0; i < keys.length; i += 1000) {
    await env.files.delete(keys.slice(i, i + 1000));
  }
}
