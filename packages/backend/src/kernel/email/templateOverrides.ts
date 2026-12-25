import {
  escapeHtml,
  sanitizeUrl,
  wrapBrandedEmail,
  type RenderedEmailTemplate,
} from "./emailTemplates";

export type ManagedEmailTemplateKey =
  | "otp_login"
  | "welcome"
  | "passkey_changed"
  | "account_deleted"
  | "enforcement_notice"
  | "unread_reminder";

export interface EmailTemplateFields {
  subject: string;
  eyebrow: string;
  heading: string;
  bodyText: string;
  footerNote: string | null;
}

export interface EmailTemplateOverrideRecord extends EmailTemplateFields {
  templateKey: ManagedEmailTemplateKey;
  updatedByEmail: string | null;
  updatedAt: string;
}

export interface EmailTemplateOverrideProvider {
  getOverride(key: ManagedEmailTemplateKey): Promise<EmailTemplateOverrideRecord | null>;
}

export interface EmailTemplateSpec {
  key: ManagedEmailTemplateKey;
  label: string;
  description: string;
  requiredTokens: string[];
  allowedTokens: string[];
  forbiddenTokens: string[];
  sampleVariables: Record<string, string>;
  defaults: EmailTemplateFields;
}

export const EMAIL_TEMPLATE_SPECS: Record<ManagedEmailTemplateKey, EmailTemplateSpec> = {
  otp_login: {
    key: "otp_login",
    label: "Login OTP Code",
    description:
      "6-digit passwordless verification code sent for Consumer and Host Portal sign-in (Admin Console OTP remains built-in for operator safety).",
    requiredTokens: ["code"],
    allowedTokens: ["code", "expiresMinutes", "appUrl"],
    forbiddenTokens: [],
    sampleVariables: {
      code: "482910",
      expiresMinutes: "10",
      appUrl: "https://dropnote.ch",
    },
    defaults: {
      subject: "{{code}} is your DropNote verification code",
      eyebrow: "DropNote Verification",
      heading: "Your 6-digit login code",
      bodyText: [
        "Enter this 6-digit code to verify your email and continue on DropNote: {{code}}",
        "Expires in {{expiresMinutes}} minutes. Only enter this code on dropnote.ch.",
        "If you did not request this email, you can ignore it safely.",
      ].join("\n\n"),
      footerNote: "Your email stays strictly private and is never shown to other DropNote users.",
    },
  },
  welcome: {
    key: "welcome",
    label: "Welcome Email",
    description: "Sent once after a consumer account verifies for the first time.",
    requiredTokens: [],
    allowedTokens: ["appUrl"],
    forbiddenTokens: [],
    sampleVariables: {
      appUrl: "https://dropnote.ch",
    },
    defaults: {
      subject: "Welcome to DropNote — peer-blind, strictly text-only",
      eyebrow: "Welcome to DropNote",
      heading: "You're verified & ready.",
      bodyText: [
        "Your verified email is now linked. Strangers on DropNote never see your email address or identity.",
        [
          "- 1-Tap Passkey: Use Face ID, Touch ID, or device unlock to sign in without waiting for codes.",
          "- Strictly text-only: Notes and chats block external URLs and media uploads for everyone's safety.",
          "- Auto-cleanup promise: Pending unjoined notes archive after 7 days and delete after 30 days; your joined chats and contacts stay until you delete them.",
        ].join("\n"),
        "Learn more at {{appUrl}}/about.",
      ].join("\n\n"),
      footerNote: null,
    },
  },
  passkey_changed: {
    key: "passkey_changed",
    label: "Passkey Changed Notice",
    description: "Security alert sent whenever a Passkey is added or removed on a consumer account.",
    requiredTokens: ["action", "timestampIso"],
    allowedTokens: ["action", "passkeyName", "timestampIso", "appUrl"],
    forbiddenTokens: [],
    sampleVariables: {
      action: "added",
      passkeyName: "iPhone Passkey",
      timestampIso: "2026-12-24T12:00:00.000Z",
      appUrl: "https://dropnote.ch",
    },
    defaults: {
      subject: "Passkey {{action}} on your DropNote account",
      eyebrow: "Security Notice",
      heading: "Passkey {{action}}",
      bodyText: [
        "An on-device Passkey ({{passkeyName}}) was {{action}} on your DropNote account.",
        "Time (UTC): {{timestampIso}}",
        "If you didn't make this change, sign in with a 6-digit Email OTP and review your passkeys at {{appUrl}}/profile/account.",
      ].join("\n\n"),
      footerNote: null,
    },
  },
  account_deleted: {
    key: "account_deleted",
    label: "Account Deleted Confirmation",
    description: "Sent after a consumer permanently deletes their account and operational data.",
    requiredTokens: ["timestampIso"],
    allowedTokens: ["timestampIso", "appUrl"],
    forbiddenTokens: [],
    sampleVariables: {
      timestampIso: "2026-12-24T12:00:00.000Z",
      appUrl: "https://dropnote.ch",
    },
    defaults: {
      subject: "Your DropNote account has been permanently deleted",
      eyebrow: "Account Deleted",
      heading: "Your data has been erased",
      bodyText: [
        "Your DropNote account, passkeys, chats, contacts, hosted Spaces, and dropped notes have been permanently deleted.",
        "Deleted at (UTC): {{timestampIso}}",
        "Where required for safety investigations or legal holds, isolated encrypted compliance metadata may be retained for up to 6 months before automatic permanent deletion.",
      ].join("\n\n"),
      footerNote: null,
    },
  },
  enforcement_notice: {
    key: "enforcement_notice",
    label: "Safety Enforcement Notice",
    description: "Statement of reasons sent on auto-suspension or manual admin suspension.",
    requiredTokens: ["reason"],
    allowedTokens: ["reason", "appealEmail", "appUrl"],
    forbiddenTokens: [],
    sampleVariables: {
      reason: "Repeated community safety reports.",
      appealEmail: "safety@dropnote.ch",
      appUrl: "https://dropnote.ch",
    },
    defaults: {
      subject: "Notice regarding your DropNote account",
      eyebrow: "Safety Notice",
      heading: "Statement of Reasons",
      bodyText: [
        "Access to DropNote has been restricted for the following reason:",
        "{{reason}}",
        "You may submit an appeal within 6 months by contacting {{appealEmail}}.",
      ].join("\n\n"),
      footerNote: null,
    },
  },
  unread_reminder: {
    key: "unread_reminder",
    label: "Unread Activity Reminder",
    description: "Peer-blind digest sent to inactive registered users with unread chats or pending requests.",
    requiredTokens: ["summaryPhrase", "unsubscribeUrl"],
    allowedTokens: [
      "summaryPhrase",
      "unreadChatCount",
      "pendingRequestCount",
      "appUrl",
      "unsubscribeUrl",
    ],
    forbiddenTokens: [
      "messageBody",
      "body",
      "message",
      "senderName",
      "peerName",
      "sender",
      "peer",
    ],
    sampleVariables: {
      summaryPhrase: "2 unread chats and 1 pending request",
      unreadChatCount: "2",
      pendingRequestCount: "1",
      appUrl: "https://dropnote.ch",
      unsubscribeUrl: "https://dropnote.ch/api/email/unsubscribe?token=preview-token",
    },
    defaults: {
      subject: "You have {{summaryPhrase}} waiting on DropNote",
      eyebrow: "DropNote Reminder",
      heading: "Waiting in your inbox",
      bodyText: [
        "You have {{summaryPhrase}} waiting in your DropNote inbox.",
        "For your privacy, message text and sender identities are never included in emails.",
        "Stop receiving unread reminder emails: {{unsubscribeUrl}}",
      ].join("\n\n"),
      footerNote:
        "Sent only when you have been inactive with unread activity. You can turn these off anytime in Account Settings.",
    },
  },
};

export interface EmailTokenMetadata {
  token: string;
  label: string;
  description: string;
  sampleValue: string;
  required: boolean;
}

export const EMAIL_TOKEN_DESCRIPTIONS: Record<
  string,
  { label: string; description: string }
> = {
  code: {
    label: "OTP Verification Code",
    description: "6-digit one-time sign-in code generated automatically by auth.",
  },
  expiresMinutes: {
    label: "Expiry (minutes)",
    description: "How long the OTP code stays valid before expiring.",
  },
  appUrl: {
    label: "App Base URL",
    description: "Canonical DropNote URL (e.g. https://dropnote.ch).",
  },
  action: {
    label: "Passkey Action",
    description: "Whether the passkey was 'added' or 'removed'.",
  },
  passkeyName: {
    label: "Passkey Nickname",
    description: "Descriptive label of the affected passkey or authenticator.",
  },
  timestampIso: {
    label: "UTC Timestamp",
    description: "ISO-8601 UTC timestamp of when the security event happened.",
  },
  reason: {
    label: "Enforcement Reason",
    description: "Statement of reasons shown inside the safety notice callout.",
  },
  appealEmail: {
    label: "Safety Appeal Email",
    description: "Live appeal inbox resolved from Email Settings or env.",
  },
  summaryPhrase: {
    label: "Unread Summary Phrase",
    description: "Peer-blind count summary (e.g. '2 unread chats and 1 pending request').",
  },
  unreadChatCount: {
    label: "Unread Chat Count",
    description: "Number of chats with unread peer messages (no message text).",
  },
  pendingRequestCount: {
    label: "Pending Request Count",
    description: "Number of pending contact requests waiting for the user.",
  },
  unsubscribeUrl: {
    label: "One-Click Unsubscribe URL",
    description: "HMAC-signed RFC 8058 unsubscribe link for this recipient.",
  },
};

export function getEmailTemplateTokenMeta(
  key: ManagedEmailTemplateKey,
  sampleOverrides?: Record<string, string>,
): EmailTokenMetadata[] {
  const spec = EMAIL_TEMPLATE_SPECS[key];
  const requiredSet = new Set(spec.requiredTokens);
  const samples = { ...spec.sampleVariables, ...(sampleOverrides ?? {}) };
  return spec.allowedTokens.map((token) => {
    const desc = EMAIL_TOKEN_DESCRIPTIONS[token];
    return {
      token,
      label: desc?.label ?? token,
      description: desc?.description ?? `Auto-filled value for {{${token}}}.`,
      sampleValue: samples[token] ?? "",
      required: requiredSet.has(token),
    };
  });
}

export const MANAGED_EMAIL_TEMPLATE_KEYS = Object.keys(
  EMAIL_TEMPLATE_SPECS,
) as ManagedEmailTemplateKey[];

const TOKEN_RE = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

function extractTokens(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(TOKEN_RE)) {
    const token = match[1];
    if (token) found.push(token);
  }
  return found;
}

export function validateEmailTemplateFields(
  key: ManagedEmailTemplateKey,
  fields: EmailTemplateFields,
): { ok: true } | { ok: false; message: string } {
  const spec = EMAIL_TEMPLATE_SPECS[key];
  const combined = [
    fields.subject,
    fields.eyebrow,
    fields.heading,
    fields.bodyText,
    fields.footerNote ?? "",
  ].join("\n");

  const tokens = new Set(extractTokens(combined));
  const forbiddenSet = new Set(spec.forbiddenTokens);
  const allowedSet = new Set(spec.allowedTokens);

  for (const token of tokens) {
    if (forbiddenSet.has(token)) {
      return {
        ok: false,
        message: `Placeholder "{{${token}}}" is forbidden in "${spec.label}" to protect peer-blind privacy.`,
      };
    }
    if (!allowedSet.has(token)) {
      return {
        ok: false,
        message: `Unknown placeholder "{{${token}}}" in "${spec.label}". Allowed: ${spec.allowedTokens.map((t) => `{{${t}}}`).join(", ")}.`,
      };
    }
  }

  const requiredScope = `${fields.subject}\n${fields.bodyText}`;
  const requiredFound = new Set(extractTokens(requiredScope));
  for (const req of spec.requiredTokens) {
    if (!requiredFound.has(req)) {
      return {
        ok: false,
        message: `Placeholder "{{${req}}}" is required in subject or body for "${spec.label}".`,
      };
    }
  }

  return { ok: true };
}

export function interpolateEmailTokens(
  template: string,
  variables: Record<string, string>,
): string {
  return template.replace(TOKEN_RE, (_full, rawToken: string) => {
    return Object.prototype.hasOwnProperty.call(variables, rawToken)
      ? (variables[rawToken] ?? "")
      : "";
  });
}

function interpolateTokens(template: string, variables: Record<string, string>): string {
  return interpolateEmailTokens(template, variables);
}

function renderInlineEscapedHtml(rawLine: string, variables: Record<string, string>): string {
  let out = "";
  let lastIndex = 0;
  for (const match of rawLine.matchAll(TOKEN_RE)) {
    const idx = match.index ?? 0;
    const rawToken = match[1] ?? "";
    out += escapeHtml(rawLine.slice(lastIndex, idx));
    const value = Object.prototype.hasOwnProperty.call(variables, rawToken)
      ? (variables[rawToken] ?? "")
      : "";
    if (rawToken === "timestampIso") {
      out += `<code style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:12px;background-color:#f4f4f5;padding:1px 5px;border-radius:4px;">${escapeHtml(value)}</code>`;
    } else {
      out += escapeHtml(value);
    }
    lastIndex = idx + match[0].length;
  }
  out += escapeHtml(rawLine.slice(lastIndex));
  return out;
}

export function renderManagedEmailTemplate(
  key: ManagedEmailTemplateKey,
  fields: EmailTemplateFields,
  variables: Record<string, string>,
): RenderedEmailTemplate {
  const safeAppUrl = sanitizeUrl(variables.appUrl ?? "https://dropnote.ch");
  const subject = interpolateTokens(fields.subject, variables).trim();
  const eyebrow = interpolateTokens(fields.eyebrow, variables).trim();
  const heading = interpolateTokens(fields.heading, variables).trim();
  const footerRaw = fields.footerNote ? interpolateTokens(fields.footerNote, variables).trim() : "";
  const footerNote = footerRaw.length > 0 ? footerRaw : undefined;

  const renderedBodyText = interpolateTokens(fields.bodyText, variables).trim();
  const rawBlocks = fields.bodyText
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  let extraHtml = "";
  if (key === "otp_login" && variables.code) {
    extraHtml = `
      <div style="margin:0 0 20px 0;padding:18px 20px;border-radius:12px;background-color:#faf8f5;border:1px solid #e7e2d9;text-align:center;">
        <span style="font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;font-size:32px;font-weight:700;letter-spacing:0.24em;color:#18181b;">
          ${escapeHtml(variables.code.trim())}
        </span>
      </div>`;
  } else if (key === "unread_reminder") {
    const safeUnsubUrl = sanitizeUrl(
      variables.unsubscribeUrl ?? `${safeAppUrl}/profile/account`,
    );
    extraHtml = `
      <div style="margin:18px 0 18px 0;">
        <a href="${escapeHtml(safeAppUrl)}/chats" style="display:inline-block;padding:11px 20px;border-radius:10px;background-color:#d97706;color:#ffffff;font-size:14px;font-weight:700;text-decoration:none;">
          Open DropNote Inbox
        </a>
      </div>
      <p style="margin:0;font-size:12px;line-height:1.5;color:#71717a;">
        Don't want these reminders?
        <a href="${escapeHtml(safeUnsubUrl)}" style="color:#d97706;text-decoration:underline;">Unsubscribe in one click</a>.
      </p>`;
  }

  const bodyBlocksHtml = rawBlocks
    .map((rawBlock) => {
      if (key === "enforcement_notice" && /^\{\{\s*reason\s*\}\}$/.test(rawBlock)) {
        const renderedReason = interpolateTokens(rawBlock, variables).trim();
        return `<div style="margin:0 0 16px 0;padding:12px 14px;border-radius:10px;background-color:#fef2f2;border:1px solid #fecaca;font-size:13px;line-height:1.55;color:#991b1b;">${escapeHtml(renderedReason).replace(/\n/g, "<br />")}</div>`;
      }

      const lines = rawBlock
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);

      if (lines.length > 0 && lines.every((l) => /^-\s+/.test(l))) {
        const itemsHtml = lines
          .map((line) => {
            const itemRaw = line.replace(/^-\s+/, "");
            const prefixMatch = itemRaw.match(/^([^:\n]{1,40}):\s+(.+)$/);
            if (prefixMatch) {
              const labelRaw = prefixMatch[1] ?? "";
              const restRaw = prefixMatch[2] ?? "";
              const interpolatedLabel = interpolateTokens(labelRaw, variables).trim();
              if (!/^https?$/i.test(interpolatedLabel)) {
                return `<li style="margin:0 0 6px 0;"><strong>${escapeHtml(interpolatedLabel)}:</strong> ${renderInlineEscapedHtml(restRaw, variables)}</li>`;
              }
            }
            return `<li style="margin:0 0 6px 0;">${renderInlineEscapedHtml(itemRaw, variables)}</li>`;
          })
          .join("\n");
        return `<ul style="margin:0 0 16px 0;padding-left:18px;font-size:13px;line-height:1.65;color:#3f3f46;">\n${itemsHtml}\n</ul>`;
      }

      const paragraphHtml = lines
        .map((line) => renderInlineEscapedHtml(line, variables))
        .join("<br />");
      return `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#3f3f46;">${paragraphHtml}</p>`;
    })
    .join("\n");

  const bodyHtml =
    key === "otp_login"
      ? `${extraHtml}\n${bodyBlocksHtml}`
      : `${bodyBlocksHtml}\n${extraHtml}`;

  const textParts = [renderedBodyText];
  if (key === "unread_reminder") {
    textParts.push(`Open your inbox: ${safeAppUrl}/chats`);
  }

  return {
    subject,
    text: textParts.join("\n\n"),
    html: wrapBrandedEmail({
      eyebrow,
      heading,
      bodyHtml,
      footerNote,
      appUrl: safeAppUrl,
    }),
  };
}

export async function resolveManagedEmailTemplate(input: {
  key: ManagedEmailTemplateKey;
  variables: Record<string, string>;
  templateStore?: EmailTemplateOverrideProvider;
  fallback: () => RenderedEmailTemplate;
}): Promise<RenderedEmailTemplate> {
  if (!input.templateStore) {
    return input.fallback();
  }
  try {
    const override = await input.templateStore.getOverride(input.key);
    if (!override) {
      return input.fallback();
    }
    const validation = validateEmailTemplateFields(input.key, override);
    if (!validation.ok) {
      return input.fallback();
    }
    return renderManagedEmailTemplate(input.key, override, input.variables);
  } catch {
    return input.fallback();
  }
}
