import { db, programBrandingTable } from "@workspace/db";
import { brandLogoIdFromReference } from "./brandLogoStorage";

export type ProgramEmailBranding = {
  brandName: string;
  logoUrl: string | null;
  primaryColor: string;
  accentColor: string;
};

export function visibleEmailBrandName(value: string | null | undefined): string {
  const configured = value?.trim();
  return configured || "Jusoor";
}

export async function loadProgramEmailBranding(): Promise<ProgramEmailBranding> {
  const [settings] = await db.select({
    brandName: programBrandingTable.brandName,
    logoUrl: programBrandingTable.logoUrl,
    primaryColor: programBrandingTable.primaryColor,
    accentColor: programBrandingTable.accentColor,
  }).from(programBrandingTable).limit(1);

  return resolveProgramEmailBranding(settings ?? null);
}

export function resolveProgramEmailBranding(
  settings: ProgramEmailBranding | null,
  appUrl = process.env.REPLIT_APP_URL,
): ProgramEmailBranding {
  if (!settings) {
    return {
      brandName: "Jusoor",
      logoUrl: emailLogoUrl("/jusoor-logo-color.png", appUrl),
      primaryColor: "#c0212e",
      accentColor: "#6e7073",
    };
  }

  return {
    brandName: visibleEmailBrandName(settings.brandName),
    logoUrl: emailLogoUrl(settings.logoUrl, appUrl),
    primaryColor: safeColor(settings.primaryColor, "#c0212e"),
    accentColor: safeColor(settings.accentColor, "#6e7073"),
  };
}

export function renderBrandedEmailHtml(
  contentHtml: string,
  branding: ProgramEmailBranding,
): string {
  const brandName = escapeHtml(visibleEmailBrandName(branding.brandName));
  const logoUrl = publicLogoUrl(branding.logoUrl);
  const primaryColor = safeColor(branding.primaryColor, "#c0212e");
  const accentColor = safeColor(branding.accentColor, "#6e7073");
  const officialWhiteLogo = logoUrl?.endsWith("/jusoor-logo-white.png") ?? false;
  const officialColorLogo = logoUrl?.endsWith("/jusoor-logo-color.png") ?? false;
  // Explicit dimensions preserve the supplied artwork's proportions in email
  // clients that do not support object-fit. Clear space is on the containing cell.
  const logoDimensions = officialWhiteLogo
    ? 'width="42" height="72" style="display:block;width:42px;height:72px;margin:0 auto;border:0"'
    : officialColorLogo
      ? 'width="39" height="72" style="display:block;width:39px;height:72px;margin:0 auto;border:0"'
      : 'width="42" style="display:block;width:42px;height:auto;margin:0 auto;border:0"';
  const logo = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" alt="${brandName}" ${logoDimensions}>`
    : `<span style="display:inline-block;width:42px;height:42px;line-height:42px;text-align:center;border-radius:8px;background:${primaryColor};color:${contrastColor(primaryColor)};font:700 20px Arial,sans-serif">${escapeHtml(firstCharacter(branding.brandName))}</span>`;

  return `<!doctype html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>${brandName}</title></head>
<body style="margin:0;padding:0;background:#f6f6f6;color:#27282a;font-family:Arial,Helvetica,sans-serif">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f6f6f6">
    <tr><td align="center" style="padding:28px 12px">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:620px">
        <tr><td align="center" style="padding:0 8px 16px;text-align:center">
          <table role="presentation" align="center" cellspacing="0" cellpadding="0" border="0" style="margin:0 auto;text-align:center">
            <tr><td align="center" style="padding:12px;vertical-align:middle;${officialWhiteLogo ? "background:#c0212e;" : ""}text-align:center">${logo}</td></tr>
            <tr><td align="center" style="vertical-align:middle;color:#27282a;font-size:18px;font-weight:700;text-align:center">${brandName}</td></tr>
          </table>
        </td></tr>
        <tr><td align="center" style="background:#ffffff;border:1px solid #dededf;border-top:4px solid ${primaryColor};border-radius:12px;padding:28px 30px;color:#27282a;font-size:15px;line-height:1.65;text-align:center">
          ${contentHtml}
        </td></tr>
        <tr><td align="center" style="padding:16px 8px 0;border-top:2px solid ${accentColor};color:#58595c;font-size:12px;line-height:1.5;text-align:center">
          <strong style="color:#27282a">${brandName}</strong><br>
          <span>Automated program message</span>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

export function renderBrandedEmailText(
  contentText: string,
  branding: ProgramEmailBranding,
): string {
  return `${contentText.trimEnd()}\n\n— ${visibleEmailBrandName(branding.brandName)}`;
}

function publicLogoUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function emailLogoUrl(value: string | null, appUrl: string | undefined): string | null {
  if (!value) return null; // Preserve an Admin's explicit removal of a saved logo.
  const absoluteUrl = publicLogoUrl(value);
  if (absoluteUrl) return absoluteUrl;

  const logoId = brandLogoIdFromReference(value);
  const path = logoId
    ? `/api/branding/logo/${logoId}`
    : ["/jusoor-logo-color.png", "/jusoor-logo-white.png"].includes(value) ? value : null;
  if (!path) return null;

  const invalidOrigin = () => new Error("REPLIT_APP_URL must be a valid HTTPS origin for email logos.");
  let origin: URL;
  try {
    origin = new URL(appUrl ?? "");
  } catch {
    throw invalidOrigin();
  }
  if (origin.protocol !== "https:" || origin.username || origin.password ||
      origin.pathname !== "/" || origin.search || origin.hash) throw invalidOrigin();
  return new URL(path, origin.origin).toString();
}

function safeColor(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback;
}

export function contrastColor(hex: string): string {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return "#ffffff";
  const luminance = (color: string) => {
    const channels = color.slice(1).match(/.{2}/g)!.map(channel => parseInt(channel, 16) / 255);
    const [red, green, blue] = channels.map(channel =>
      channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
    );
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const backgroundLuminance = luminance(hex);
  const darkLuminance = luminance("#17211f");
  const ratio = (foreground: number) =>
    (Math.max(foreground, backgroundLuminance) + 0.05) /
    (Math.min(foreground, backgroundLuminance) + 0.05);
  return ratio(darkLuminance) >= ratio(1) ? "#17211f" : "#ffffff";
}

function firstCharacter(value: string): string {
  return Array.from(value.trim())[0] ?? "P";
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, character => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character] ?? character;
  });
}
