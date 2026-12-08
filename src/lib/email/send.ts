// Outgoing email. Uses Resend's HTTP API when RESEND_API_KEY is set;
// otherwise (local development) prints the message to the server log so the
// links can still be followed.

export type Email = { to: string; subject: string; text: string; html: string };

export function appUrl(path = ""): string {
  const base = (process.env.APP_URL ?? "http://localhost:3000").replace(/\/$/, "");
  return `${base}${path}`;
}

export async function sendEmail(msg: Email): Promise<void> {
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    console.info(`[email:dev] to=${msg.to} subject="${msg.subject}"\n${msg.text}`);
    return;
  }
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM ?? "BTA Rankings <no-reply@example.com>",
      to: [msg.to],
      subject: msg.subject,
      text: msg.text,
      html: msg.html,
    }),
  });
  if (!res.ok) {
    throw new Error(`Email to ${msg.to} failed: ${res.status} ${await res.text()}`);
  }
}
