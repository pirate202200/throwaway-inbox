import { env } from "cloudflare:workers";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { addresses, attachments, messages } from "@/db/schema";
import { attachmentRisk, type AttachmentRisk } from "@/shared/rules";
import {
  collectAddressFiles,
  collectAttachmentFiles,
  deleteFiles,
} from "./files";

export const messageIdInput = z
  .object({ addressId: z.string().uuid(), messageId: z.string().uuid() })
  .strict();

interface MessageSummary {
  id: string;
  fromAddress: string;
  fromName: string;
  subject: string;
  receivedAt: string;
  unread: boolean;
}

/** An address's messages, newest first, when the address is the member's. */
export async function listMessages(
  ownerId: string,
  addressId: string,
): Promise<MessageSummary[]> {
  const rows = await db
    .select({
      id: messages.id,
      fromAddress: messages.fromAddress,
      fromName: messages.fromName,
      subject: messages.subject,
      receivedAt: messages.receivedAt,
      readAt: messages.readAt,
    })
    .from(messages)
    .innerJoin(addresses, eq(addresses.id, messages.addressId))
    .where(and(eq(messages.addressId, addressId), eq(addresses.ownerId, ownerId)))
    .orderBy(desc(messages.receivedAt), desc(messages.id));
  return rows.map(({ readAt, ...row }) => ({ ...row, unread: readAt === null }));
}

async function ownedMessage(ownerId: string, addressId: string, messageId: string) {
  const [row] = await db
    .select({
      id: messages.id,
      fromAddress: messages.fromAddress,
      fromName: messages.fromName,
      subject: messages.subject,
      receivedAt: messages.receivedAt,
      readAt: messages.readAt,
      bodyKey: messages.bodyKey,
    })
    .from(messages)
    .innerJoin(addresses, eq(addresses.id, messages.addressId))
    .where(
      and(
        eq(messages.id, messageId),
        eq(messages.addressId, addressId),
        eq(addresses.ownerId, ownerId),
      ),
    );
  return row ?? null;
}

interface AttachmentSummary {
  id: string;
  filename: string;
  contentType: string;
  size: number;
  risk: AttachmentRisk;
}

/** One message with its body and attachments, marked read. Null when it isn't the member's. */
export async function openMessage(
  ownerId: string,
  { addressId, messageId }: z.infer<typeof messageIdInput>,
) {
  const message = await ownedMessage(ownerId, addressId, messageId);
  if (!message) return null;
  if (message.readAt === null) {
    await db
      .update(messages)
      .set({ readAt: new Date().toISOString() })
      .where(and(eq(messages.id, messageId), isNull(messages.readAt)));
  }
  const object = await env.files.get(message.bodyKey);
  const body = object
    ? ((await object.json()) as { text: string; html: string })
    : { text: "", html: "" };
  const files = await db
    .select({
      id: attachments.id,
      filename: attachments.filename,
      contentType: attachments.contentType,
      size: attachments.size,
    })
    .from(attachments)
    .where(eq(attachments.messageId, messageId))
    .orderBy(attachments.filename);
  const { bodyKey: _bodyKey, readAt: _readAt, ...shown } = message;
  return {
    ...shown,
    text: body.text,
    html: body.html,
    attachments: files.map(
      (file): AttachmentSummary => ({
        ...file,
        risk: attachmentRisk(file.filename, file.contentType),
      }),
    ),
  };
}

export async function deleteMessage(
  ownerId: string,
  { addressId, messageId }: z.infer<typeof messageIdInput>,
) {
  const message = await ownedMessage(ownerId, addressId, messageId);
  if (!message) return false;
  const keys = [message.bodyKey, ...(await collectAttachmentFiles([messageId]))];
  await db.batch([
    db.delete(attachments).where(eq(attachments.messageId, messageId)),
    db.delete(messages).where(eq(messages.id, messageId)),
  ]);
  await deleteFiles(keys);
  return true;
}

/** Deletes every message of the member's address. */
export async function clearMailbox(ownerId: string, addressId: string) {
  const [address] = await db
    .select({ id: addresses.id })
    .from(addresses)
    .where(and(eq(addresses.id, addressId), eq(addresses.ownerId, ownerId)));
  if (!address) return false;
  const keys = await collectAddressFiles([addressId]);
  await db.batch([
    db
      .delete(attachments)
      .where(
        inArray(
          attachments.messageId,
          db
            .select({ id: messages.id })
            .from(messages)
            .where(eq(messages.addressId, addressId)),
        ),
      ),
    db.delete(messages).where(eq(messages.addressId, addressId)),
  ]);
  await deleteFiles(keys);
  return true;
}

/** An attachment of one of the member's messages, or null. */
export async function getAttachment(ownerId: string, id: string) {
  const [row] = await db
    .select({
      filename: attachments.filename,
      fileKey: attachments.fileKey,
    })
    .from(attachments)
    .innerJoin(messages, eq(messages.id, attachments.messageId))
    .innerJoin(addresses, eq(addresses.id, messages.addressId))
    .where(and(eq(attachments.id, id), eq(addresses.ownerId, ownerId)));
  return row ?? null;
}
