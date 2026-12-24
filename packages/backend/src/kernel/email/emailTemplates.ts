export interface RenderedEmailTemplate {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function sanitizeUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl);
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString().replace(/\/+$/, "");
    }
  } catch {
    // fallback below
  }
  return "https://dropnote.ch";
}

export function wrapBrandedEmail(options: {
  eyebrow: string;
  heading: string;
  bodyHtml: string;
  footerNote?: string;
  appUrl?: string;
}): string {
  const safeAppUrl = sanitizeUrl(options.appUrl ?? "https://dropnote.ch");
  const footerExtra = options.footerNote
    ? `<p style="margin:0 0 8px 0;color:#6b7280;font-size:12px;line-height:1.5;">${escapeHtml(options.footerNote)}</p>`
    : "";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <title>${escapeHtml(options.heading)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f6f3ee;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#18181b;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f6f3ee;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e7e2d9;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="padding:28px 28px 20px 28px;">
              <p style="margin:0 0 8px 0;font-size:11px;font-weight:700;letter-spacing:0.18em;text-transform:uppercase;color:#d97706;">
                ${escapeHtml(options.eyebrow)}
              </p>
              <h1 style="margin:0 0 16px 0;font-size:22px;line-height:1.3;font-weight:700;color:#18181b;">
                ${escapeHtml(options.heading)}
              </h1>
              ${options.bodyHtml}
            </td>
          </tr>
          <tr>
            <td style="padding:18px 28px;background-color:#faf8f5;border-top:1px solid #e7e2d9;">
              ${footerExtra}
              <p style="margin:0;color:#71717a;font-size:11px;line-height:1.5;">
                DropNote (${escapeHtml(safeAppUrl)}) · Swiss-grade peer-blind connections.
                Never share verification codes with anyone.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

export function renderOtpLoginEmail(input: {
  code: string;
  expiresMinutes?: number;
  appUrl?: string;
}): RenderedEmailTemplate {
  const safeCode = escapeHtml(input.code.trim());
  const expiresMinutes = input.expiresMinutes ?? 10;

  const subject = `${input.code.trim()} is your DropNote verification code`;
  const text = [
    `Your DropNote verification code: ${input.code.trim()}`,
    "",
    `This code expires in ${expiresMinutes} minutes and can only be used once.`,
    "Only enter this code on dropnote.ch. DropNote support will never ask for this code.",
    "",
    "If you didn't request this code, you can safely ignore this email.",
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 16px 0;font-size:14px;line-height:1.6;color:#3f3f46;">
      Enter this 6-digit code to verify your email and continue on DropNote:
    </p>
    <div style="margin:0 0 20px 0;padding:18px 20px;border-radius:12px;background-color:#faf8f5;border:1px solid #e7e2d9;text-align:center;">
      <span style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:0.24em;color:#18181b;">
        ${safeCode}
      </span>
    </div>
    <p style="margin:0 0 10px 0;font-size:13px;line-height:1.55;color:#52525b;">
      Expires in <strong>${expiresMinutes} minutes</strong>. Only enter this code on <strong>dropnote.ch</strong>.
    </p>
    <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;">
      If you did not request this email, you can ignore it safely.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedEmail({
      eyebrow: "DropNote Verification",
      heading: "Your 6-digit login code",
      bodyHtml,
      footerNote: "Your email stays strictly private and is never shown to other DropNote users.",
      appUrl: input.appUrl,
    }),
  };
}

export function renderWelcomeEmail(input: { appUrl?: string } = {}): RenderedEmailTemplate {
  const safeAppUrl = sanitizeUrl(input.appUrl ?? "https://dropnote.ch");
  const subject = "Welcome to DropNote — peer-blind, strictly text-only";
  const text = [
    "Welcome to DropNote!",
    "",
    "Your account is verified. A few core promises & rules:",
    "- Peer-blind privacy: Strangers never see your email address or real name.",
    "- 1-Tap Passkey login: Add an on-device Passkey for instant passwordless sign-in (your biometrics stay on your device).",
    "- Strictly text-only: No links/URLs, photos, or videos in notes or chats.",
    "- Adults 18+ only: Leave and report immediately if something feels unsafe.",
    "",
    `Guide & safety info: ${safeAppUrl}/about`,
    `Terms: ${safeAppUrl}/terms | Privacy: ${safeAppUrl}/privacy`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#3f3f46;">
      Your verified email is now linked. Strangers on DropNote never see your email address or identity.
    </p>
    <ul style="margin:0 0 18px 0;padding-left:18px;font-size:13px;line-height:1.65;color:#3f3f46;">
      <li><strong>1-Tap Passkey:</strong> Use Face ID, Touch ID, or device unlock to sign in without waiting for codes.</li>
      <li><strong>Strictly text-only:</strong> Notes and chats block external URLs and media uploads for everyone's safety.</li>
      <li><strong>Auto-cleanup promise:</strong> Pending unjoined notes archive after 7 days and delete after 30 days; your joined chats and contacts stay until you delete them.</li>
    </ul>
    <p style="margin:0;font-size:12px;line-height:1.55;color:#52525b;">
      Learn more at <a href="${escapeHtml(safeAppUrl)}/about" style="color:#d97706;text-decoration:underline;">dropnote.ch/about</a>.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedEmail({
      eyebrow: "Welcome to DropNote",
      heading: "You're verified & ready.",
      bodyHtml,
      appUrl: safeAppUrl,
    }),
  };
}

export function renderPasskeyChangedEmail(input: {
  action: "added" | "removed";
  passkeyName?: string | null;
  timestampIso: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const safeAppUrl = sanitizeUrl(input.appUrl ?? "https://dropnote.ch");
  const label = input.passkeyName?.trim() || "Device Passkey";
  const isAdded = input.action === "added";

  const subject = isAdded
    ? "New Passkey added to your DropNote account"
    : "Passkey removed from your DropNote account";

  const text = [
    isAdded
      ? `A new Passkey ("${label}") was registered on your DropNote account at ${input.timestampIso}.`
      : `A Passkey ("${label}") was removed from your DropNote account at ${input.timestampIso}.`,
    "",
    `If this wasn't you, sign in via Email OTP at ${safeAppUrl}/profile/account and remove unrecognized passkeys immediately.`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#3f3f46;">
      ${
        isAdded
          ? `A new on-device Passkey (<strong>${escapeHtml(label)}</strong>) was added to your DropNote account.`
          : `An on-device Passkey (<strong>${escapeHtml(label)}</strong>) was removed from your DropNote account.`
      }
    </p>
    <p style="margin:0 0 14px 0;font-size:12px;color:#52525b;">
      Time (UTC): <code>${escapeHtml(input.timestampIso)}</code>
    </p>
    <p style="margin:0;font-size:13px;line-height:1.55;color:#52525b;">
      If you didn't make this change, sign in with a 6-digit Email OTP and review your passkeys in
      <a href="${escapeHtml(safeAppUrl)}/profile/account" style="color:#d97706;text-decoration:underline;">Account Settings</a>.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedEmail({
      eyebrow: "Security Notice",
      heading: isAdded ? "Passkey added" : "Passkey removed",
      bodyHtml,
      appUrl: safeAppUrl,
    }),
  };
}

export function renderAccountDeletedEmail(input: {
  timestampIso: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const subject = "Your DropNote account has been permanently deleted";
  const text = [
    `Your DropNote account, passkeys, active chats, contacts, and dropped notes were permanently deleted at ${input.timestampIso}.`,
    "",
    "Note: If any active safety/abuse legal hold applies under applicable law, minimal encrypted compliance records may remain isolated for up to 6 months before automatic shredding.",
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#3f3f46;">
      Your DropNote account, passkeys, chats, contacts, hosted Spaces, and dropped notes have been permanently deleted.
    </p>
    <p style="margin:0 0 12px 0;font-size:12px;color:#52525b;">
      Deleted at (UTC): <code>${escapeHtml(input.timestampIso)}</code>
    </p>
    <p style="margin:0;font-size:12px;line-height:1.55;color:#71717a;">
      Where required for safety investigations or legal holds, isolated encrypted compliance metadata may be retained for up to 6 months before automatic permanent deletion.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedEmail({
      eyebrow: "Account Deleted",
      heading: "Your data has been erased",
      bodyHtml,
      appUrl: input.appUrl,
    }),
  };
}

export function renderEnforcementNoticeEmail(input: {
  reason: string;
  appealEmail?: string;
  appUrl?: string;
}): RenderedEmailTemplate {
  const appealEmail = input.appealEmail ?? "safety@dropnote.ch";
  const subject = "Notice regarding your DropNote account";
  const text = [
    "Statement of Reasons (DropNote Safety Enforcement):",
    input.reason,
    "",
    `You may appeal this decision within 6 months by contacting ${appealEmail}.`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#3f3f46;">
      Access to DropNote has been restricted for the following reason:
    </p>
    <div style="margin:0 0 16px 0;padding:12px 14px;border-radius:10px;background-color:#fef2f2;border:1px solid #fecaca;font-size:13px;color:#991b1b;">
      ${escapeHtml(input.reason)}
    </div>
    <p style="margin:0;font-size:13px;line-height:1.55;color:#52525b;">
      You may submit an appeal within 6 months to <a href="mailto:${escapeHtml(appealEmail)}" style="color:#d97706;">${escapeHtml(appealEmail)}</a>.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedEmail({
      eyebrow: "Safety Notice",
      heading: "Statement of Reasons",
      bodyHtml,
      appUrl: input.appUrl,
    }),
  };
}

/**
 * Peer-blind unread reminder digest.
 * Privacy invariant: NEVER include message bodies, sender names, or peer handles.
 */
export function renderUnreadReminderEmail(input: {
  unreadChatCount: number;
  pendingRequestCount: number;
  appUrl?: string;
  unsubscribeUrl: string;
}): RenderedEmailTemplate {
  const safeAppUrl = sanitizeUrl(input.appUrl ?? "https://dropnote.ch");
  const safeUnsubUrl = sanitizeUrl(input.unsubscribeUrl);
  const chats = Math.max(0, Math.floor(input.unreadChatCount));
  const requests = Math.max(0, Math.floor(input.pendingRequestCount));

  const parts: string[] = [];
  if (chats > 0) {
    parts.push(`${chats} unread chat${chats === 1 ? "" : "s"}`);
  }
  if (requests > 0) {
    parts.push(`${requests} pending request${requests === 1 ? "" : "s"}`);
  }
  const summaryPhrase = parts.length > 0 ? parts.join(" and ") : "unread activity";

  const subject = `You have ${summaryPhrase} waiting on DropNote`;
  const text = [
    `You have ${summaryPhrase} waiting on DropNote.`,
    "",
    "For your privacy, message content and sender details are never included in emails.",
    `Open your inbox: ${safeAppUrl}/chats`,
    "",
    `Stop receiving unread reminder emails: ${safeUnsubUrl}`,
  ].join("\n");

  const bodyHtml = `
    <p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#3f3f46;">
      You have <strong>${escapeHtml(summaryPhrase)}</strong> waiting in your DropNote inbox.
    </p>
    <p style="margin:0 0 18px 0;font-size:13px;line-height:1.55;color:#52525b;">
      For your privacy, message text and sender identities are never included in emails.
    </p>
    <div style="margin:0 0 18px 0;">
      <a href="${escapeHtml(safeAppUrl)}/chats" style="display:inline-block;padding:11px 20px;border-radius:10px;background-color:#d97706;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">
        Open DropNote Inbox
      </a>
    </div>
    <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;">
      Don't want these reminders?
      <a href="${escapeHtml(safeUnsubUrl)}" style="color:#d97706;text-decoration:underline;">Unsubscribe in one click</a>.
    </p>
  `;

  return {
    subject,
    text,
    html: wrapBrandedEmail({
      eyebrow: "DropNote Reminder",
      heading: "Waiting in your inbox",
      bodyHtml,
      footerNote: "Sent only when you have been inactive with unread activity. You can turn these off anytime in Account Settings.",
      appUrl: safeAppUrl,
    }),
  };
}

export function renderAdminNoticeEmail(input: {
  subject: string;
  heading: string;
  message: string;
  eyebrow?: string;
  appUrl?: string;
  replyToEmail?: string;
}): RenderedEmailTemplate {
  const safeAppUrl = sanitizeUrl(input.appUrl ?? "https://dropnote.ch");
  const cleanSubject = input.subject.trim() || "Message from DropNote";
  const cleanHeading = input.heading.trim() || cleanSubject;
  const cleanEyebrow = input.eyebrow?.trim() || "DropNote Team";
  const replyEmail = input.replyToEmail?.trim() || "info@dropnote.ch";

  const paragraphs = input.message
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean);

  const bodyHtml = paragraphs
    .map(
      (p) =>
        `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#3f3f46;">${escapeHtml(p).replace(/\n/g, "<br />")}</p>`,
    )
    .join("\n");

  const text = [
    cleanHeading,
    "",
    input.message.trim(),
    "",
    `Need help? Reply to ${replyEmail} or visit ${safeAppUrl}.`,
  ].join("\n");

  return {
    subject: cleanSubject,
    text,
    html: wrapBrandedEmail({
      eyebrow: cleanEyebrow,
      heading: cleanHeading,
      bodyHtml:
        bodyHtml +
        `<p style="margin:8px 0 0 0;font-size:12px;line-height:1.5;color:#71717a;">Questions? Contact <a href="mailto:${escapeHtml(replyEmail)}" style="color:#d97706;">${escapeHtml(replyEmail)}</a>.</p>`,
      appUrl: safeAppUrl,
    }),
  };
}
