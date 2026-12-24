import process from "node:process";
import { getQuery, setResponseHeader } from "h3";
import { verifyUnsubscribeToken } from "@dropnote/backend";
import { getDbPool, hasConfiguredDatabase } from "../../utils/db";

function renderPage(title: string, message: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${title} — DropNote</title>
</head>
<body style="margin:0;padding:48px 16px;background:#f6f3ee;color:#18181b;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <main style="max-width:460px;margin:0 auto;padding:28px;background:#fff;border:1px solid #e7e2d9;border-radius:16px;">
    <p style="margin:0 0 8px;font-size:11px;font-weight:700;letter-spacing:0.16em;text-transform:uppercase;color:#d97706;">DropNote Email Preferences</p>
    <h1 style="margin:0 0 12px;font-size:20px;line-height:1.3;">${title}</h1>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#52525b;">${message}</p>
    <a href="https://dropnote.ch/profile/account" style="display:inline-block;padding:10px 16px;border-radius:10px;background:#18181b;color:#fff;font-size:13px;font-weight:600;text-decoration:none;">Open DropNote</a>
  </main>
</body>
</html>`;
}

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, "email:unsubscribe:get", 30, 60_000);
  setResponseHeader(event, "content-type", "text/html; charset=utf-8");
  setResponseHeader(event, "cache-control", "no-store");

  const query = getQuery(event);
  const token = typeof query.token === "string" ? query.token.trim() : "";
  const secret =
    process.env.EMAIL_HMAC_PEPPER ||
    process.env.BETTER_AUTH_SECRET ||
    process.env.AUTH_SECRET ||
    "dropnote-dev-unsub-secret";

  const userId = verifyUnsubscribeToken(token, secret);
  if (!userId || !hasConfiguredDatabase()) {
    event.node.res.statusCode = 400;
    return renderPage(
      "Link invalid or expired",
      "We could not verify this unsubscribe link. You can also turn off unread email reminders anytime in Account Settings.",
    );
  }

  await getDbPool().query(
    `UPDATE public.users SET email_reminders_enabled = false WHERE id = $1::uuid`,
    [userId],
  );

  return renderPage(
    "You're unsubscribed",
    "Unread email reminders are now turned off for your DropNote account. Essential login and security emails are unaffected.",
  );
});
