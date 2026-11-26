import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer, { type Transporter, type SendMailOptions } from 'nodemailer';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SMTP_HOST = process.env.SMTP_HOST || '127.0.0.1';
const SMTP_PORT = parseInt(process.env.SMTP_PORT || '1025', 10);
const SMTP_USER = process.env.SMTP_USER || '';
const SMTP_PASS = process.env.SMTP_PASS || '';
const FROM_EMAIL = process.env.FROM_EMAIL || 'Smaran <no-reply@smaran.app>';
const SECURITY_EMAIL = process.env.SECURITY_FROM_EMAIL || 'Smaran Security <security@smaran.app>';
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';

const defaultTransporter = nodemailer.createTransport({
  host: SMTP_HOST,
  port: SMTP_PORT,
  secure: SMTP_PORT === 465,
  auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS } : undefined,
  tls: {
    rejectUnauthorized: false,
  },
});

let customTransporter: Transporter | null = null;

export function setTransporter(t: Transporter | null): void {
  customTransporter = t;
}

export function getTransporter(): Transporter {
  return customTransporter || defaultTransporter;
}

export const EMAIL_LOGO_CID = 'smaran-logo';
export const EMAIL_LOGO_FILENAME = 'smaran_logo.png';

// In-memory cache for the logo buffer and path
let cachedLogoBuffer: Buffer | null = null;
let cachedLogoPath: string | null = null;
let hasLoggedMissingLogoWarn = false;

// Test seam: allows overriding candidate paths without touching real files
let customLogoCandidates: string[] | null = null;

export function setLogoPathCandidates(candidates: string[] | null): void {
  customLogoCandidates = candidates;
  cachedLogoBuffer = null;
  cachedLogoPath = null;
  hasLoggedMissingLogoWarn = false;
}

/**
 * Loads the logo PNG file, caching it in memory.
 * Never throws: if no candidate file exists or read throws, returns null and warns once.
 */
export function getEmailLogoData(): { path: string; buffer: Buffer } | null {
  if (cachedLogoBuffer && cachedLogoPath) {
    return { path: cachedLogoPath, buffer: cachedLogoBuffer };
  }

  const candidates = customLogoCandidates || [
    // Relative to __dirname (works from both apps/api/src/services and apps/api/dist/services)
    path.resolve(__dirname, '..', '..', 'assets', 'email', 'smaran_logo.png'),
    // Relative to repo root
    path.resolve(process.cwd(), 'apps', 'api', 'assets', 'email', 'smaran_logo.png'),
    // Relative to api root
    path.resolve(process.cwd(), 'assets', 'email', 'smaran_logo.png'),
  ];

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const buf = fs.readFileSync(candidate);
        cachedLogoBuffer = buf;
        cachedLogoPath = candidate;
        return { path: candidate, buffer: buf };
      }
    } catch {
      // Continue to next candidate
    }
  }

  if (!hasLoggedMissingLogoWarn) {
    console.warn(`[WARN] Email logo PNG not found. Checked candidate paths: ${candidates.join(', ')}`);
    hasLoggedMissingLogoWarn = true;
  }
  return null;
}

/**
 * Resolves the path to the email logo PNG file, or default primary path if not found.
 */
export function getEmailLogoPath(): string {
  const logoData = getEmailLogoData();
  if (logoData) {
    return logoData.path;
  }
  return path.resolve(__dirname, '..', '..', 'assets', 'email', 'smaran_logo.png');
}

/**
 * Returns inline attachment metadata for nodemailer with cid:smaran-logo.
 * Returns null if the logo PNG cannot be found or read.
 */
export function getEmailLogoAttachment(): {
  filename: string;
  path: string;
  content: Buffer;
  cid: string;
  contentDisposition: 'inline';
} | null {
  const logoData = getEmailLogoData();
  if (!logoData) {
    return null;
  }
  return {
    filename: EMAIL_LOGO_FILENAME,
    path: logoData.path,
    content: logoData.buffer,
    cid: EMAIL_LOGO_CID,
    contentDisposition: 'inline',
  };
}

/**
 * Returns a styled plain-text header fallback ("Smaran स्मरण") with no <img> and no cid.
 */
export function getEmailLogoFallbackHeaderHtml(): string {
  return `<div class="logo" style="margin-bottom: 24px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-size: 24px; font-weight: 700; color: #171214; letter-spacing: -0.5px;">Smaran <span style="font-family: 'Baloo 2', 'Noto Sans Devanagari', 'Devanagari MT', 'Mangal', sans-serif; color: #E39AAD; font-weight: 700;">स्मरण</span></div>`;
}

/**
 * Returns the HTML block for the email logo header.
 * If logoSrc is explicitly empty, or if logo cannot be loaded, falls back to styled text.
 */
export function getEmailLogoHeaderHtml(logoSrc?: string): string {
  if (logoSrc === '') {
    return getEmailLogoFallbackHeaderHtml();
  }

  if (logoSrc) {
    return `<div class="logo" style="margin-bottom: 24px;"><img src="${logoSrc}" alt="Smaran स्मरण" width="160" style="display:block;border:0;height:auto;max-width:160px;"></div>`;
  }

  const logoData = getEmailLogoData();
  if (!logoData) {
    return getEmailLogoFallbackHeaderHtml();
  }
  return `<div class="logo" style="margin-bottom: 24px;"><img src="cid:${EMAIL_LOGO_CID}" alt="Smaran स्मरण" width="160" style="display:block;border:0;height:auto;max-width:160px;"></div>`;
}

/**
 * Returns the base64 data URI of the logo PNG for use in admin previews.
 * Returns null if the logo cannot be loaded.
 */
export function getEmailLogoBase64DataUri(): string | null {
  const logoData = getEmailLogoData();
  if (!logoData) {
    return null;
  }
  return `data:image/png;base64,${logoData.buffer.toString('base64')}`;
}

export interface SendOtpEmailParams {
  to: string;
  name?: string;
  otp: string;
}

export interface SendPasswordResetEmailParams {
  to: string;
  name?: string;
  resetToken: string;
}

export interface SendNewLoginAlertEmailParams {
  to: string;
  name?: string;
  timeIst: string;
  deviceType: string;
  browser: string;
  os: string;
  city: string;
  country: string;
  ip: string;
}

/**
 * Screen E1: OTP Verification Email Template Builders
 */
export function buildOtpEmailHtml({
  name,
  otp,
  logoSrc,
}: {
  name?: string;
  otp: string;
  logoSrc?: string;
}): string {
  const greeting = name ? `Hello ${name},` : 'Hello,';
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #FFFFFF; color: #171214; margin: 0; padding: 24px; }
    .container { max-width: 560px; margin: 0 auto; background-color: #FFFFFF; border: 1px solid #EADEDE; border-radius: 12px; padding: 32px; box-shadow: 0 4px 12px rgba(36,27,29,0.05); }
    .logo { margin-bottom: 24px; }
    .title { font-size: 20px; font-weight: 600; margin-bottom: 12px; color: #171214; }
    .text { font-size: 15px; line-height: 1.6; color: #6B5A5C; margin-bottom: 24px; }
    .otp-box { background: #FFF8FA; border: 2px dashed #FFB7C5; border-radius: 8px; padding: 18px; text-align: center; font-size: 32px; font-weight: 700; letter-spacing: 12px; color: #171214; margin: 24px 0; font-family: monospace; }
    .note { font-size: 13px; color: #8A4F0B; background: #FFF8E6; border: 1px solid #FFE1B3; border-radius: 6px; padding: 12px; margin-bottom: 24px; }
    .footer { font-size: 12px; color: #A69698; text-align: center; margin-top: 32px; border-top: 1px solid #EADEDE; padding-top: 16px; }
  </style>
</head>
<body style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #FFFFFF; color: #171214; margin: 0; padding: 24px;">
  <div class="container" style="max-width: 560px; margin: 0 auto; background-color: #FFFFFF; border: 1px solid #EADEDE; border-radius: 12px; padding: 32px; box-shadow: 0 4px 12px rgba(36,27,29,0.05);">
    ${getEmailLogoHeaderHtml(logoSrc)}
    <div class="title">Verify your email</div>
    <p class="text">${greeting}</p>
    <p class="text">Your 6-digit verification code to activate your Smaran account is:</p>
    <div class="otp-box">${otp}</div>
    <div class="note">This code will expire in 10 minutes. Smaran will never ask for your OTP over phone or WhatsApp.</div>
    <p class="text">If you didn't create a Smaran account, you can safely ignore this email. Someone may have mistyped their email address.</p>
    <div class="footer">Smaran (स्मरण) — Built for Indian students preparing for JEE, NEET, Boards, SSC & Banking.</div>
  </div>
</body>
</html>`;
}

export function buildOtpEmailText({ otp }: { otp: string }): string {
  return `Your Smaran verification code is ${otp}. It expires in 10 minutes.`;
}

export function buildOtpEmailOptions({
  to,
  name,
  otp,
  logoSrc,
}: SendOtpEmailParams & { logoSrc?: string }): SendMailOptions {
  const logoAttachment = getEmailLogoAttachment();
  const effectiveLogoSrc = logoSrc !== undefined ? logoSrc : (logoAttachment ? `cid:${EMAIL_LOGO_CID}` : '');
  const attachments = logoAttachment ? [logoAttachment] : [];

  return {
    from: FROM_EMAIL,
    to,
    subject: `Your Smaran verification code is ${otp}`,
    html: buildOtpEmailHtml({ name, otp, logoSrc: effectiveLogoSrc }),
    text: buildOtpEmailText({ otp }),
    attachments,
  };
}

export async function sendOtpEmail(params: SendOtpEmailParams): Promise<void> {
  const mailOptions = buildOtpEmailOptions(params);
  await getTransporter().sendMail(mailOptions);
}

/**
 * Screen E2: Password Reset Email Template Builders
 */
export function buildPasswordResetEmailHtml({
  to,
  name,
  resetLink,
  logoSrc,
}: {
  to: string;
  name?: string;
  resetLink: string;
  logoSrc?: string;
}): string {
  const greeting = name ? `Hello ${name},` : 'Hello,';
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #FFFFFF; color: #171214; margin: 0; padding: 24px; }
    .container { max-width: 560px; margin: 0 auto; background-color: #FFFFFF; border: 1px solid #EADEDE; border-radius: 12px; padding: 32px; box-shadow: 0 4px 12px rgba(36,27,29,0.05); }
    .logo { margin-bottom: 24px; }
    .title { font-size: 20px; font-weight: 600; margin-bottom: 12px; color: #171214; }
    .text { font-size: 15px; line-height: 1.6; color: #6B5A5C; margin-bottom: 24px; }
    .btn-container { text-align: center; margin: 28px 0; }
    .btn { display: inline-block; background-color: #FFB7C5; color: #171214; font-weight: 600; font-size: 15px; padding: 14px 28px; text-decoration: none; border-radius: 8px; border: 1px solid #EADEDE; }
    .link-fallback { font-size: 12px; color: #6B5A5C; word-break: break-all; margin-top: 16px; background: #FFF8FA; padding: 12px; border-radius: 6px; }
    .footer { font-size: 12px; color: #A69698; text-align: center; margin-top: 32px; border-top: 1px solid #EADEDE; padding-top: 16px; }
  </style>
</head>
<body style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #FFFFFF; color: #171214; margin: 0; padding: 24px;">
  <div class="container" style="max-width: 560px; margin: 0 auto; background-color: #FFFFFF; border: 1px solid #EADEDE; border-radius: 12px; padding: 32px; box-shadow: 0 4px 12px rgba(36,27,29,0.05);">
    ${getEmailLogoHeaderHtml(logoSrc)}
    <div class="title">Reset your Smaran password</div>
    <p class="text">${greeting}</p>
    <p class="text">We received a request to reset the password for your Smaran account (${to}). Click the button below to set a new password:</p>
    <div class="btn-container">
      <a href="${resetLink}" class="btn">Reset Password</a>
    </div>
    <p class="text">Or copy and paste this link in your browser:</p>
    <div class="link-fallback">${resetLink}</div>
    <p class="text" style="margin-top: 24px; font-size: 13px;">This link will expire in 30 minutes. If you did not request a password reset, your account is still secure — no changes were made.</p>
    <div class="footer">Smaran Security — Protected by end-to-end sessions and encryption.</div>
  </div>
</body>
</html>`;
}

export function buildPasswordResetEmailText({ resetLink }: { resetLink: string }): string {
  return `Reset your Smaran password: ${resetLink}. This link expires in 30 minutes.`;
}

export function buildPasswordResetEmailOptions({
  to,
  name,
  resetToken,
  logoSrc,
}: SendPasswordResetEmailParams & { logoSrc?: string }): SendMailOptions {
  const resetLink = `${FRONTEND_URL}/auth/reset-password?token=${encodeURIComponent(resetToken)}`;
  const logoAttachment = getEmailLogoAttachment();
  const effectiveLogoSrc = logoSrc !== undefined ? logoSrc : (logoAttachment ? `cid:${EMAIL_LOGO_CID}` : '');
  const attachments = logoAttachment ? [logoAttachment] : [];

  return {
    from: SECURITY_EMAIL,
    to,
    subject: 'Reset your Smaran password',
    html: buildPasswordResetEmailHtml({ to, name, resetLink, logoSrc: effectiveLogoSrc }),
    text: buildPasswordResetEmailText({ resetLink }),
    attachments,
  };
}

export async function sendPasswordResetEmail(params: SendPasswordResetEmailParams): Promise<void> {
  const mailOptions = buildPasswordResetEmailOptions(params);
  await getTransporter().sendMail(mailOptions);
}

/**
 * Screen E4: New-Login Alert Email Template Builders
 */
export function buildNewLoginAlertEmailHtml({
  to,
  name,
  timeIst,
  deviceType,
  browser,
  os,
  locationDisplay,
  ip,
  secureLink,
  logoSrc,
}: {
  to: string;
  name?: string;
  timeIst: string;
  deviceType: string;
  browser: string;
  os: string;
  locationDisplay: string;
  ip: string;
  secureLink: string;
  logoSrc?: string;
}): string {
  const greeting = name ? `Hello ${name},` : 'Hello,';
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #FFFFFF; color: #171214; margin: 0; padding: 24px; }
    .container { max-width: 560px; margin: 0 auto; background-color: #FFFFFF; border: 1px solid #EADEDE; border-radius: 12px; padding: 32px; box-shadow: 0 4px 12px rgba(36,27,29,0.05); }
    .logo { margin-bottom: 24px; }
    .title { font-size: 20px; font-weight: 600; margin-bottom: 12px; color: #B42318; }
    .text { font-size: 15px; line-height: 1.6; color: #6B5A5C; margin-bottom: 20px; }
    .details-card { background: #FFF8FA; border: 1px solid #EADEDE; border-radius: 8px; padding: 18px; margin: 20px 0; }
    .row { display: flex; justify-content: space-between; margin-bottom: 10px; font-size: 14px; }
    .row:last-child { margin-bottom: 0; }
    .label { color: #6B5A5C; font-weight: 500; }
    .val { color: #171214; font-weight: 600; text-align: right; }
    .btn-container { text-align: center; margin: 28px 0; }
    .alert-btn { display: inline-block; background-color: #B42318; color: #FFFFFF; font-weight: 600; font-size: 15px; padding: 14px 28px; text-decoration: none; border-radius: 8px; }
    .ignore-text { font-size: 13px; color: #6B5A5C; text-align: center; margin-top: 16px; }
    .footer { font-size: 12px; color: #A69698; text-align: center; margin-top: 32px; border-top: 1px solid #EADEDE; padding-top: 16px; }
  </style>
</head>
<body style="font-family: Inter, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; background-color: #FFFFFF; color: #171214; margin: 0; padding: 24px;">
  <div class="container" style="max-width: 560px; margin: 0 auto; background-color: #FFFFFF; border: 1px solid #EADEDE; border-radius: 12px; padding: 32px; box-shadow: 0 4px 12px rgba(36,27,29,0.05);">
    ${getEmailLogoHeaderHtml(logoSrc)}
    <div class="title">New login to your Smaran account</div>
    <p class="text">${greeting}</p>
    
    <div style="background: #FFF8FA; border-left: 4px solid #B42318; padding: 14px 16px; margin: 18px 0; border-radius: 4px; font-size: 14px; font-weight: 600; color: #171214; line-height: 1.5;">
      New login to your account from ${deviceType} (${browser}), ${locationDisplay}, ${timeIst}. Not you? Reset your password.
    </div>

    <p class="text">We noticed a new login to your Smaran account (${to}) from an unrecognized device or location:</p>
    
    <div class="details-card">
      <table style="width: 100%; border-collapse: collapse;">
        <tr>
          <td style="padding: 6px 0; color: #6B5A5C; font-size: 14px;">Time (IST):</td>
          <td style="padding: 6px 0; color: #171214; font-weight: 600; font-size: 14px; text-align: right;">${timeIst}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #6B5A5C; font-size: 14px;">Device:</td>
          <td style="padding: 6px 0; color: #171214; font-weight: 600; font-size: 14px; text-align: right;">${deviceType} (${browser} on ${os})</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #6B5A5C; font-size: 14px;">Approximate Location:</td>
          <td style="padding: 6px 0; color: #171214; font-weight: 600; font-size: 14px; text-align: right;">${locationDisplay}</td>
        </tr>
        <tr>
          <td style="padding: 6px 0; color: #6B5A5C; font-size: 14px;">IP Address:</td>
          <td style="padding: 6px 0; color: #171214; font-weight: 600; font-size: 14px; text-align: right;">${ip}</td>
        </tr>
      </table>
    </div>

    <div class="btn-container">
      <a href="${secureLink}" class="alert-btn">If this wasn't you, secure your account immediately</a>
    </div>

    <p class="ignore-text">If this was you, you can safely ignore this message.</p>

    <div class="footer">Smaran Security Team — Keeping your study data and accounts safe.</div>
  </div>
</body>
</html>`;
}

export function buildNewLoginAlertEmailText({
  deviceType,
  browser,
  city,
  timeIst,
  secureLink,
}: {
  deviceType: string;
  browser: string;
  city: string;
  timeIst: string;
  secureLink: string;
}): string {
  return `New login to your account from ${deviceType} (${browser}), ${city}, ${timeIst}. Not you? Reset your password: ${secureLink}`;
}

export function buildNewLoginAlertEmailOptions(
  params: SendNewLoginAlertEmailParams & { logoSrc?: string }
): SendMailOptions {
  const { to, timeIst, deviceType, browser, city, country, logoSrc } = params;
  const locationDisplay = city === 'Location unavailable' ? 'Location unavailable' : (country ? `${city}, ${country}` : city);
  const secureLink = `${FRONTEND_URL}/auth/forgot-password`;
  const logoAttachment = getEmailLogoAttachment();
  const effectiveLogoSrc = logoSrc !== undefined ? logoSrc : (logoAttachment ? `cid:${EMAIL_LOGO_CID}` : '');
  const attachments = logoAttachment ? [logoAttachment] : [];

  return {
    from: SECURITY_EMAIL,
    to,
    subject: 'New login to your Smaran account',
    html: buildNewLoginAlertEmailHtml({ ...params, locationDisplay, secureLink, logoSrc: effectiveLogoSrc }),
    text: buildNewLoginAlertEmailText({ deviceType, browser, city: locationDisplay, timeIst, secureLink }),
    attachments,
  };
}

export async function sendNewLoginAlertEmail(params: SendNewLoginAlertEmailParams): Promise<void> {
  const mailOptions = buildNewLoginAlertEmailOptions(params);
  await getTransporter().sendMail(mailOptions);
}
