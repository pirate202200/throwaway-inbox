import { asc, count, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/db";
import { addresses, attachments, domains, messages } from "@/db/schema";
import { checkDomain } from "@/shared/rules";
import { UserError } from "./errors";
import { collectAddressFiles, deleteFiles } from "./files";

export const addDomainInput = z.object({ name: z.string().max(300) }).strict();
export const setDomainActiveInput = z
  .object({ id: z.string().uuid(), active: z.boolean() })
  .strict();
export const removeDomainInput = z.object({ id: z.string().uuid() }).strict();

interface Domain {
  id: string;
  name: string;
  active: boolean;
  createdAt: string;
  addressCount: number;
}

/** Every domain, with how many addresses each holds. */
export async function listDomains(): Promise<Domain[]> {
  return db
    .select({
      id: domains.id,
      name: domains.name,
      active: domains.active,
      createdAt: domains.createdAt,
      addressCount: count(addresses.id),
    })
    .from(domains)
    .leftJoin(addresses, eq(addresses.domainId, domains.id))
    .groupBy(domains.id)
    .orderBy(asc(domains.name));
}

/** The domains new addresses may use. */
export function listActiveDomains(): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: domains.id, name: domains.name })
    .from(domains)
    .where(eq(domains.active, true))
    .orderBy(asc(domains.name));
}

export async function addDomain(
  userId: string,
  input: z.infer<typeof addDomainInput>,
) {
  const checked = checkDomain(input.name);
  if (!checked.ok) throw new UserError(checked.error);
  const [row] = await db
    .insert(domains)
    .values({ id: crypto.randomUUID(), name: checked.value, createdBy: userId })
    .onConflictDoNothing()
    .returning({ id: domains.id, name: domains.name });
  if (!row) throw new UserError(`${checked.value} is already on the list.`);
  return row;
}

export async function setDomainActive(
  input: z.infer<typeof setDomainActiveInput>,
) {
  const [row] = await db
    .update(domains)
    .set({ active: input.active })
    .where(eq(domains.id, input.id))
    .returning({ id: domains.id });
  if (!row) throw new UserError("That domain no longer exists.");
}

/** Removes a domain with every address on it and all of their mail. */
export async function removeDomain(input: z.infer<typeof removeDomainInput>) {
  const held = await db
    .select({ id: addresses.id })
    .from(addresses)
    .where(eq(addresses.domainId, input.id));
  const keys = await collectAddressFiles(held.map((a) => a.id));
  const onDomain = db
    .select({ id: addresses.id })
    .from(addresses)
    .where(eq(addresses.domainId, input.id));
  const mail = db
    .select({ id: messages.id })
    .from(messages)
    .where(inArray(messages.addressId, onDomain));
  await db.batch([
    db.delete(attachments).where(inArray(attachments.messageId, mail)),
    db.delete(messages).where(inArray(messages.addressId, onDomain)),
    db.delete(addresses).where(eq(addresses.domainId, input.id)),
    db.delete(domains).where(eq(domains.id, input.id)),
  ]);
  await deleteFiles(keys);
}
