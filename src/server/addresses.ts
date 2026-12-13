import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { addresses, attachments, domains, messages } from "@/db/schema";
import { checkLocalPart, randomItem, randomLocalPart } from "@/shared/rules";
import { listActiveDomains } from "./domains";
import { UserError } from "./errors";
import { collectAddressFiles, deleteFiles } from "./files";

export const claimAddressInput = z
  .object({ localPart: z.string().max(200), domainId: z.string().uuid() })
  .strict();
export const addressIdInput = z.object({ id: z.string().uuid() }).strict();

interface Address {
  id: string;
  address: string;
  domainActive: boolean;
  createdAt: string;
  unread: number;
}

const shown = {
  id: addresses.id,
  address: sql<string>`${addresses.localPart} || '@' || ${domains.name}`,
  domainActive: domains.active,
  createdAt: addresses.createdAt,
};

/** The member's own addresses, newest first, with unread counts. */
export async function listAddresses(ownerId: string): Promise<Address[]> {
  return db
    .select({
      ...shown,
      unread: sql<number>`count(${messages.id})`,
    })
    .from(addresses)
    .innerJoin(domains, eq(domains.id, addresses.domainId))
    .leftJoin(
      messages,
      and(eq(messages.addressId, addresses.id), isNull(messages.readAt)),
    )
    .where(eq(addresses.ownerId, ownerId))
    .groupBy(addresses.id)
    .orderBy(desc(addresses.createdAt), desc(addresses.id));
}

/** One of the member's addresses, or null. */
export async function getAddress(ownerId: string, id: string) {
  const [row] = await db
    .select(shown)
    .from(addresses)
    .innerJoin(domains, eq(domains.id, addresses.domainId))
    .where(and(eq(addresses.id, id), eq(addresses.ownerId, ownerId)));
  return row ?? null;
}

export async function claimAddress(
  ownerId: string,
  input: z.infer<typeof claimAddressInput>,
) {
  const checked = checkLocalPart(input.localPart);
  if (!checked.ok) throw new UserError(checked.error);
  const [domain] = await db
    .select({ id: domains.id, name: domains.name })
    .from(domains)
    .where(and(eq(domains.id, input.domainId), eq(domains.active, true)));
  if (!domain) throw new UserError("Pick a domain from the list.");
  const row = await insert(ownerId, checked.value, domain.id);
  if (!row) throw new UserError(`${checked.value}@${domain.name} is taken. Try another name.`);
  return { id: row.id, address: `${checked.value}@${domain.name}` };
}

/** A random readable name on a random active domain. */
export async function generateAddress(ownerId: string) {
  const active = await listActiveDomains();
  if (active.length === 0) throw new UserError("No domain is available yet.");
  for (let attempt = 0; attempt < 8; attempt++) {
    const domain = randomItem(active);
    const localPart = randomLocalPart();
    const row = await insert(ownerId, localPart, domain.id);
    if (row) return { id: row.id, address: `${localPart}@${domain.name}` };
  }
  throw new UserError("Couldn't find a free name. Try again.");
}

async function insert(ownerId: string, localPart: string, domainId: string) {
  const [row] = await db
    .insert(addresses)
    .values({ id: crypto.randomUUID(), localPart, domainId, ownerId })
    .onConflictDoNothing()
    .returning({ id: addresses.id });
  return row ?? null;
}

export async function markOpened(ownerId: string, id: string) {
  await db
    .update(addresses)
    .set({ lastOpenedAt: new Date().toISOString() })
    .where(and(eq(addresses.id, id), eq(addresses.ownerId, ownerId)));
}

/** Deletes the member's address and all of its mail. False when it isn't theirs. */
export async function deleteAddress(ownerId: string, id: string) {
  const address = await getAddress(ownerId, id);
  if (!address) return false;
  const keys = await collectAddressFiles([id]);
  await db.batch([
    db
      .delete(attachments)
      .where(
        inArray(
          attachments.messageId,
          db
            .select({ id: messages.id })
            .from(messages)
            .where(eq(messages.addressId, id)),
        ),
      ),
    db.delete(messages).where(eq(messages.addressId, id)),
    db
      .delete(addresses)
      .where(and(eq(addresses.id, id), eq(addresses.ownerId, ownerId))),
  ]);
  await deleteFiles(keys);
  return true;
}
