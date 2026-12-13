import { createServerFn } from "@tanstack/react-start";
import { isAdmin } from "@every-app/sdk/server";
import { ensureUserMiddleware } from "@every-app/sdk/tanstack-start";
import * as addresses from "@/server/addresses";
import * as domains from "@/server/domains";
import { UserError } from "@/server/errors";
import * as messages from "@/server/messages";
import { ensureUser } from "@/server/users";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

/** A refusal the page shows; anything else stays an error. */
async function attempt<T>(work: () => Promise<T>): Promise<Result<T>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    if (error instanceof UserError) return { ok: false, error: error.message };
    throw error;
  }
}

function requireAdmin(user: Parameters<typeof isAdmin>[0]) {
  if (!isAdmin(user)) throw new Error("Only admins can change domains.");
}

// Home: the member's addresses and the domains they may use.
export const getHome = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(async ({ context: { user } }) => {
    await ensureUser(user);
    const [mine, active] = await Promise.all([
      addresses.listAddresses(user.id),
      domains.listActiveDomains(),
    ]);
    return { addresses: mine, domains: active, admin: isAdmin(user) };
  });

export const claimAddress = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => addresses.claimAddressInput.parse(data))
  .handler(({ data, context: { user } }) =>
    attempt(async () => {
      await ensureUser(user);
      return addresses.claimAddress(user.id, data);
    }),
  );

export const generateAddress = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .handler(({ context: { user } }) =>
    attempt(async () => {
      await ensureUser(user);
      return addresses.generateAddress(user.id);
    }),
  );

export const deleteAddress = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => addresses.addressIdInput.parse(data))
  .handler(({ data, context: { user } }) =>
    addresses.deleteAddress(user.id, data.id),
  );

// Mailbox
export const getMailbox = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => addresses.addressIdInput.parse(data))
  .handler(async ({ data, context: { user } }) => {
    const address = await addresses.getAddress(user.id, data.id);
    if (!address) return null;
    await addresses.markOpened(user.id, data.id);
    return { address, messages: await messages.listMessages(user.id, data.id) };
  });

export const clearMailbox = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => addresses.addressIdInput.parse(data))
  .handler(({ data, context: { user } }) =>
    messages.clearMailbox(user.id, data.id),
  );

export const openMessage = createServerFn()
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => messages.messageIdInput.parse(data))
  .handler(async ({ data, context: { user } }) => {
    const address = await addresses.getAddress(user.id, data.addressId);
    if (!address) return null;
    const message = await messages.openMessage(user.id, data);
    return message ? { address, message } : null;
  });

export const deleteMessage = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => messages.messageIdInput.parse(data))
  .handler(({ data, context: { user } }) =>
    messages.deleteMessage(user.id, data),
  );

// Domains: everyone reads the active ones; admins see and change all.
export const getDomains = createServerFn()
  .middleware([ensureUserMiddleware])
  .handler(async ({ context: { user } }) => {
    if (isAdmin(user)) return { admin: true, domains: await domains.listDomains() };
    const active = await domains.listActiveDomains();
    return { admin: false, domains: active.map((d) => ({ ...d, active: true })) };
  });

export const addDomain = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => domains.addDomainInput.parse(data))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return attempt(async () => {
      await ensureUser(user);
      return domains.addDomain(user.id, data);
    });
  });

export const setDomainActive = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => domains.setDomainActiveInput.parse(data))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return attempt(() => domains.setDomainActive(data));
  });

export const removeDomain = createServerFn({ method: "POST" })
  .middleware([ensureUserMiddleware])
  .validator((data: unknown) => domains.removeDomainInput.parse(data))
  .handler(({ data, context: { user } }) => {
    requireAdmin(user);
    return domains.removeDomain(data);
  });
