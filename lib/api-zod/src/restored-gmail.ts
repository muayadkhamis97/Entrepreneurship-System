// Validators recovered alongside the Gmail routes from the existing API build.
import { z } from "zod/v4";

export const ConnectGmailResponse = z.object({
  authorizationUrl: z.string(),
});
export const DisconnectGmailResponse = z.object({
  revocationConfirmed: z.boolean(),
});
export const GetGmailConnectionStatusResponse = z.object({
  status: z.enum(["ready", "quota", "needs_reconnect", "transient"]),
  configured: z.boolean(),
  email: z.string().nullable(),
});
