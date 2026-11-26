import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, gmailConnectionTable } from "@workspace/db";
import { fetchWithTimeout } from "./outbound-http";
import type { ConnectorClient } from "./platform-email";

export const gmailCallbackPath = "/api/communications/gmail/callback";
export const gmailScopes = [
  "openid", "email",
  "https://www.googleapis.com/auth/gmail.send",
  // Required for the existing Message-ID duplicate-send protection.
  "https://www.googleapis.com/auth/gmail.readonly",
] as const;

export class GmailAuthorizationError extends Error {}

function tokenKey() {
  if (!process.env.SESSION_SECRET) throw new GmailAuthorizationError("Gmail encryption is unavailable.");
  return createHash("sha256").update(`${process.env.SESSION_SECRET}:gmail-token`).digest();
}

export function encryptGmailToken(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", tokenKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map(part => part.toString("base64url")).join(".");
}

export function decryptGmailToken(value: string): string {
  try {
    const parts = value.split(".");
    if (parts.length !== 3) throw new Error("Invalid encrypted token");
    const [iv, tag, encrypted] = parts.map(part => Buffer.from(part, "base64url"));
    const decipher = createDecipheriv("aes-256-gcm", tokenKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
  } catch {
    throw new GmailAuthorizationError("Gmail authorization must be renewed.");
  }
}

export function gmailOAuthConfigured(): boolean {
  return Boolean(process.env.GOOGLE_GMAIL_CLIENT_ID && process.env.GOOGLE_GMAIL_CLIENT_SECRET && process.env.SESSION_SECRET);
}

export async function gmailAccount() {
  const [account] = await db.select().from(gmailConnectionTable).where(eq(gmailConnectionTable.id, 1)).limit(1);
  return account ?? null;
}

export async function gmailAccessToken(expectedConnection?: string): Promise<string> {
  if (!gmailOAuthConfigured()) throw new GmailAuthorizationError("Gmail OAuth is not configured.");
  // Serialize refreshes across workers and account changes.
  return db.transaction(async tx => {
    const [account] = await tx.select().from(gmailConnectionTable)
      .where(eq(gmailConnectionTable.id, 1)).for("update");
    if (!account) throw new GmailAuthorizationError("No Gmail account is connected.");
    if (expectedConnection && account.connectedAt.toISOString() !== expectedConnection) {
      throw new GmailAuthorizationError("The Gmail sender changed. This attempt was stopped.");
    }
    if (account.accessTokenExpiresAt.getTime() > Date.now() + 60_000) {
      return decryptGmailToken(account.accessTokenEncrypted);
    }
    const response = await fetchWithTimeout("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: decryptGmailToken(account.refreshTokenEncrypted),
        client_id: process.env.GOOGLE_GMAIL_CLIENT_ID!,
        client_secret: process.env.GOOGLE_GMAIL_CLIENT_SECRET!,
      }),
    }, 10_000);
    if ([400, 401, 403].includes(response.status)) throw new GmailAuthorizationError("Gmail authorization must be renewed.");
    if (!response.ok) throw new Error("Gmail token refresh is temporarily unavailable.");
    const data = await response.json() as { access_token?: unknown; expires_in?: unknown; refresh_token?: unknown };
    if (typeof data.access_token !== "string" || !data.access_token ||
      typeof data.expires_in !== "number" || !Number.isFinite(data.expires_in) || data.expires_in <= 0) {
      throw new Error("Gmail token refresh returned an invalid response.");
    }
    await tx.update(gmailConnectionTable).set({
      accessTokenEncrypted: encryptGmailToken(data.access_token),
      accessTokenExpiresAt: new Date(Date.now() + data.expires_in * 1000),
      ...(typeof data.refresh_token === "string" && data.refresh_token
        ? { refreshTokenEncrypted: encryptGmailToken(data.refresh_token) } : {}),
    }).where(eq(gmailConnectionTable.id, 1));
    return data.access_token;
  });
}

// A separate identity distinguishes the native sender from explicitly injected
// connector clients used by integrations and existing transport tests.
export const nativeGmailClient: ConnectorClient = {
  proxy: async () => { throw new Error("Native Gmail requests must use nativeGmailRequest."); },
};

const nativeClients = new WeakMap<ConnectorClient, string | undefined>([[nativeGmailClient, undefined]]);
export const isNativeGmailClient = (client: ConnectorClient) => nativeClients.has(client);
export const nativeGmailConnectionVersion = (client: ConnectorClient) => nativeClients.get(client);

export async function createNativeGmailSession(): Promise<ConnectorClient> {
  const account = await gmailAccount();
  const client: ConnectorClient = { proxy: nativeGmailClient.proxy };
  nativeClients.set(client, account?.connectedAt.toISOString() ?? "disconnected");
  return client;
}

export async function nativeGmailRequest(path: string, options: { method: string; body?: unknown }, timeoutMs: number, expectedConnection?: string) {
  if (!path.startsWith("/gmail/v1/users/me/")) throw new Error("Unsupported Gmail request path.");
  const token = await gmailAccessToken(expectedConnection);
  return fetchWithTimeout(`https://gmail.googleapis.com${path}`, {
    method: options.method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      ...(options.body === undefined ? {} : { "Content-Type": "application/json" }),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  }, timeoutMs);
}
