import { createInsertSchema } from "drizzle-zod";
import { boolean, integer, pgTable, serial, text, timestamp, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { z } from "zod/v4";

export const gmailConnectionTable = pgTable("jusoor_gmail_connection", {
  id: integer("id").primaryKey().default(1),
  email: text("email").notNull(),
  refreshTokenEncrypted: text("refresh_token_encrypted").notNull(),
  accessTokenEncrypted: text("access_token_encrypted").notNull(),
  accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }).notNull(),
  connectedBy: integer("connected_by").notNull(),
  connectedAt: timestamp("connected_at", { withTimezone: true }).notNull().defaultNow(),
}, table => [check("jusoor_gmail_single_sender", sql`${table.id} = 1`)]);

export const gmailOAuthAttemptsTable = pgTable("jusoor_gmail_oauth_attempts", {
  stateHash: text("state_hash").primaryKey(),
  staffId: integer("staff_id").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});

export const gmailDisconnectEventsTable = pgTable("jusoor_gmail_disconnect_events", {
  id: serial("id").primaryKey(),
  actorStaffId: integer("actor_staff_id").notNull(),
  accountEmail: text("account_email").notNull(),
  revocationConfirmed: boolean("revocation_confirmed").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const insertGmailConnectionSchema = createInsertSchema(gmailConnectionTable);
export type GmailConnection = typeof gmailConnectionTable.$inferSelect;
export type InsertGmailConnection = z.infer<typeof insertGmailConnectionSchema>;
export const insertGmailOAuthAttemptSchema = createInsertSchema(gmailOAuthAttemptsTable);
export type GmailOAuthAttempt = typeof gmailOAuthAttemptsTable.$inferSelect;
export const insertGmailDisconnectEventSchema = createInsertSchema(gmailDisconnectEventsTable).omit({ id: true, createdAt: true });
export type GmailDisconnectEvent = typeof gmailDisconnectEventsTable.$inferSelect;
