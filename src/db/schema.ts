import { sql } from "drizzle-orm";
import {
  index,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const createdAt = () =>
  text("created_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`);

// The app's record of each member, keyed by the Gateway's user id and made
// the first time they use the app.
export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  createdAt: createdAt(),
});

// Domains mail is received on. Shared by the organization; admins edit them.
export const domains = sqliteTable("domains", {
  id: text("id").primaryKey(),
  name: text("name").notNull().unique(),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdBy: text("created_by").notNull(),
  createdAt: createdAt(),
});

// One address belongs to one member.
export const addresses = sqliteTable(
  "addresses",
  {
    id: text("id").primaryKey(),
    localPart: text("local_part").notNull(),
    domainId: text("domain_id")
      .notNull()
      .references(() => domains.id, { onDelete: "cascade" }),
    ownerId: text("owner_id").notNull(),
    createdAt: createdAt(),
    lastOpenedAt: text("last_opened_at"),
  },
  (table) => [
    uniqueIndex("addresses_local_domain").on(table.localPart, table.domainId),
    index("addresses_owner").on(table.ownerId, table.createdAt),
  ],
);

// Bodies live in R2 under bodyKey; the row keeps what lists need.
export const messages = sqliteTable(
  "messages",
  {
    id: text("id").primaryKey(),
    addressId: text("address_id")
      .notNull()
      .references(() => addresses.id, { onDelete: "cascade" }),
    fromAddress: text("from_address").notNull(),
    fromName: text("from_name").notNull().default(""),
    subject: text("subject").notNull().default(""),
    receivedAt: text("received_at").notNull(),
    readAt: text("read_at"),
    size: integer("size").notNull(),
    bodyKey: text("body_key").notNull(),
  },
  (table) => [index("messages_address").on(table.addressId, table.receivedAt)],
);

export const attachments = sqliteTable(
  "attachments",
  {
    id: text("id").primaryKey(),
    messageId: text("message_id")
      .notNull()
      .references(() => messages.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    fileKey: text("file_key").notNull(),
  },
  (table) => [index("attachments_message").on(table.messageId)],
);
