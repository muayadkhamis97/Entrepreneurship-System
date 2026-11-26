import { createHash, randomBytes } from "node:crypto";
import { Router, type Request, type Response } from "express";
import { and, eq, gt, lt } from "drizzle-orm";
import { db, gmailConnectionTable, gmailOAuthAttemptsTable, gmailDisconnectEventsTable, staffMembersTable } from "@workspace/db";
import { ConnectGmailResponse, DisconnectGmailResponse } from "@workspace/api-zod";
import { requireCoordinator, requireStaff, type StaffAccess } from "../middlewares/staffAccess";
import { sealGoogleCalendarOAuthState, openGoogleCalendarOAuthState, isGoogleCalendarOAuthStateValid } from "../lib/googleCalendarOAuthState";
import { decryptGmailToken, encryptGmailToken, gmailCallbackPath, gmailOAuthConfigured, gmailScopes } from "../lib/gmail-account";
import { fetchWithTimeout } from "../lib/outbound-http";

const cookieName = "jusoor_gmail_oauth";
const lifetimeMs = 10 * 60_000;
const hash = (state: string) => createHash("sha256").update(state).digest("hex");

export function approvedGmailOrigin(candidate: string): string | null {
  try {
    const url = new URL(candidate);
    if (url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
    const hosts = [process.env.REPLIT_DEV_DOMAIN, ...(process.env.REPLIT_DOMAINS ?? "").split(",")].filter(Boolean);
    const configured = process.env.GOOGLE_GMAIL_REDIRECT_URI;
    const canonical = configured ? new URL(configured).origin : null;
    const loopback = process.env.NODE_ENV !== "production" && ["localhost", "127.0.0.1"].includes(url.hostname);
    if (url.protocol !== "https:" && !(loopback && url.protocol === "http:")) return null;
    if (url.origin !== canonical && !hosts.includes(url.host) && !loopback) return null;
    return url.origin;
  } catch { return null; }
}

function requestOrigin(req: Request) {
  return approvedGmailOrigin(req.get("origin") ??
    `${(req.get("x-forwarded-proto") ?? req.protocol).split(",")[0].trim()}://${req.get("host") ?? ""}`);
}

function stateCookie(req: Request) {
  const cookie = req.get("cookie")?.split(";").map(value => value.trim())
    .find(value => value.startsWith(`${cookieName}=`));
  try { return cookie ? decodeURIComponent(cookie.slice(cookieName.length + 1)) : undefined; }
  catch { return undefined; }
}

function clearCookie(res: Response, secure: boolean) {
  res.clearCookie(cookieName, { httpOnly: true, secure, sameSite: "lax", path: gmailCallbackPath });
}

export function createGmailOAuthRouter() {
  const router = Router();
  router.post("/connect", requireStaff, requireCoordinator, async (req, res): Promise<void> => {
    if (!gmailOAuthConfigured()) {
      res.status(503).json({ error: "Google Gmail OAuth is not configured." });
      return;
    }
    const origin = requestOrigin(req);
    if (!origin) {
      res.status(400).json({ error: "This app address is not approved for Google authorization." });
      return;
    }
    const staff = res.locals.staff as StaffAccess;
    const state = randomBytes(32).toString("base64url");
    const codeVerifier = randomBytes(32).toString("base64url");
    const payload = { state, staffId: staff.id, codeVerifier, origin, redirectUri: `${origin}${gmailCallbackPath}`, expiresAt: Date.now() + lifetimeMs };
    await db.delete(gmailOAuthAttemptsTable).where(lt(gmailOAuthAttemptsTable.expiresAt, new Date()));
    await db.insert(gmailOAuthAttemptsTable).values({ stateHash: hash(state), staffId: staff.id, expiresAt: new Date(payload.expiresAt) });
    const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
    for (const [key, value] of Object.entries({
      client_id: process.env.GOOGLE_GMAIL_CLIENT_ID!, response_type: "code",
      redirect_uri: payload.redirectUri, scope: gmailScopes.join(" "), state,
      code_challenge: createHash("sha256").update(codeVerifier).digest("base64url"),
      code_challenge_method: "S256", prompt: "select_account consent", access_type: "offline",
    })) url.searchParams.set(key, value);
    res.cookie(cookieName, sealGoogleCalendarOAuthState(payload), {
      httpOnly: true, secure: origin.startsWith("https:"), sameSite: "lax", path: gmailCallbackPath, maxAge: lifetimeMs,
    });
    res.set("Cache-Control", "no-store");
    res.json(ConnectGmailResponse.parse({ authorizationUrl: url.toString() }));
  });

  // Google returns a browser redirect, without the frontend's Clerk bearer token.
  // The encrypted cookie and single-use server-side claim bind it to the admin
  // who started authorization. Recheck that admin's access before saving.
  router.get("/callback", async (req, res): Promise<void> => {
    res.set("Cache-Control", "no-store");
    res.set("Referrer-Policy", "no-referrer");
    const payload = openGoogleCalendarOAuthState(stateCookie(req));
    const state = typeof req.query.state === "string" ? req.query.state : undefined;
    clearCookie(res, payload?.origin.startsWith("https:") ?? req.secure);
    if (!isGoogleCalendarOAuthStateValid(payload, state) ||
      approvedGmailOrigin(payload.origin) !== payload.origin ||
      payload.redirectUri !== `${payload.origin}${gmailCallbackPath}`) {
      res.status(400).send("Google authorization expired or could not be verified. Return to admin settings and try again.");
      return;
    }
    const finish = (status: string) => res.redirect(302, `${payload.origin}/api-integrations?gmail=${status}`);
    try {
      const [attempt] = await db.delete(gmailOAuthAttemptsTable).where(and(
        eq(gmailOAuthAttemptsTable.stateHash, hash(payload.state)),
        eq(gmailOAuthAttemptsTable.staffId, payload.staffId),
        gt(gmailOAuthAttemptsTable.expiresAt, new Date()),
      )).returning();
      if (!attempt) { res.status(400).send("Google authorization was already used or expired."); return; }
      const [admin] = await db.select({ id: staffMembersTable.id }).from(staffMembersTable).where(and(
        eq(staffMembersTable.id, payload.staffId), eq(staffMembersTable.role, "coordinator"), eq(staffMembersTable.status, "active"),
      )).limit(1);
      if (!admin) { finish("error"); return; }
      if (typeof req.query.error === "string") { finish("cancelled"); return; }
      if (typeof req.query.code !== "string" || !gmailOAuthConfigured()) { finish("error"); return; }
      const tokenResponse = await fetchWithTimeout("https://oauth2.googleapis.com/token", {
        method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({
          grant_type: "authorization_code", code: req.query.code, redirect_uri: payload.redirectUri,
          client_id: process.env.GOOGLE_GMAIL_CLIENT_ID!, client_secret: process.env.GOOGLE_GMAIL_CLIENT_SECRET!, code_verifier: payload.codeVerifier,
        }),
      }, 10_000);
      const token = await tokenResponse.json() as { access_token?: unknown; refresh_token?: unknown; expires_in?: unknown; scope?: unknown };
      if (!tokenResponse.ok || typeof token.access_token !== "string" || !token.access_token ||
        typeof token.refresh_token !== "string" || !token.refresh_token || typeof token.expires_in !== "number" ||
        !Number.isFinite(token.expires_in) || token.expires_in <= 0 ||
        typeof token.scope !== "string" || !gmailScopes.filter(scope => scope.startsWith("https:")).every(scope => (token.scope as string).split(" ").includes(scope))) {
        finish("permissions"); return;
      }
      const profileResponse = await fetchWithTimeout("https://openidconnect.googleapis.com/v1/userinfo", {
        headers: { Authorization: `Bearer ${token.access_token}`, Accept: "application/json" },
      }, 10_000);
      const profile = await profileResponse.json() as { email?: unknown; email_verified?: unknown };
      if (!profileResponse.ok || typeof profile.email !== "string" || !profile.email.trim() || profile.email_verified !== true) {
        finish("error"); return;
      }
      // Confirm the authorized account actually has a Gmail mailbox.
      const mailbox = await fetchWithTimeout("https://gmail.googleapis.com/gmail/v1/users/me/profile", {
        headers: { Authorization: `Bearer ${token.access_token}`, Accept: "application/json" },
      }, 10_000);
      const mailboxProfile = await mailbox.json() as { emailAddress?: unknown };
      if (!mailbox.ok || typeof mailboxProfile.emailAddress !== "string" ||
        mailboxProfile.emailAddress.toLowerCase() !== profile.email.toLowerCase()) { finish("error"); return; }
      const values = {
        email: profile.email.trim().toLowerCase(), refreshTokenEncrypted: encryptGmailToken(token.refresh_token),
        accessTokenEncrypted: encryptGmailToken(token.access_token), accessTokenExpiresAt: new Date(Date.now() + token.expires_in * 1000),
        connectedBy: admin.id, connectedAt: new Date(),
      };
      await db.insert(gmailConnectionTable).values({ id: 1, ...values }).onConflictDoUpdate({ target: gmailConnectionTable.id, set: values });
      finish("connected");
    } catch {
      // Never include token response bodies, authorization codes or cookies in logs.
      finish("error");
    }
  });

  router.delete("/disconnect", requireStaff, requireCoordinator, async (_req, res): Promise<void> => {
    const actor = res.locals.staff as StaffAccess;
    const result = await db.transaction(async tx => {
      const [account] = await tx.select().from(gmailConnectionTable).where(eq(gmailConnectionTable.id, 1)).for("update");
      if (!account) return { revocationConfirmed: true };
      let confirmed = false;
      try {
        const response = await fetchWithTimeout("https://oauth2.googleapis.com/revoke", {
          method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token: decryptGmailToken(account.refreshTokenEncrypted) }),
        }, 10_000);
        // An explicit refusal must leave the local authorization intact.
        if (!response.ok) return null;
        confirmed = true;
      } catch { /* Clear local authorization on timeout; report unconfirmed revocation. */ }
      await tx.insert(gmailDisconnectEventsTable).values({
        actorStaffId: actor.id, accountEmail: account.email, revocationConfirmed: confirmed,
      });
      await tx.delete(gmailConnectionTable).where(eq(gmailConnectionTable.id, 1));
      return { revocationConfirmed: confirmed };
    });
    if (!result) { res.status(502).json({ error: "Google refused revocation. The connection was kept. Try again." }); return; }
    res.json(DisconnectGmailResponse.parse(result));
  });
  return router;
}

export default createGmailOAuthRouter();
