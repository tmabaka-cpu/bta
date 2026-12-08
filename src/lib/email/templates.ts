import type { Email } from "./send";

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

function layout(paragraphs: string[], button?: { label: string; url: string }, after: string[] = []): string {
  const p = (t: string) => `<p style="margin:0 0 14px">${esc(t)}</p>`;
  const btn = button
    ? `<p style="margin:20px 0"><a href="${esc(button.url)}" style="background:#1f5fa8;color:#fff;padding:10px 18px;border-radius:6px;text-decoration:none;font-weight:600">${esc(button.label)}</a></p>`
    : "";
  return `<div style="font-family:system-ui,sans-serif;font-size:15px;color:#1b1f24;max-width:520px">
<p style="font-weight:600;color:#1f5fa8;margin:0 0 18px">Botswana Tennis Association</p>
${paragraphs.map(p).join("\n")}${btn}${after.map(p).join("\n")}</div>`;
}

export function inviteEmail(to: string, firstName: string, playerCode: string, url: string): Email {
  const lines = [
    `Dumela ${firstName},`,
    `The Botswana Tennis Association has set up your player account (${playerCode}). You can see your player file, tournament history, ranking points and current ranking, and enter tournaments online.`,
    "To start, choose a password:",
  ];
  const after = [
    "The link works for 7 days. After that, ask BTA to send a new one.",
    `You can sign in with this email address or your player code ${playerCode}.`,
  ];
  return {
    to,
    subject: "Your BTA player account",
    text: [...lines, url, "", ...after].join("\n\n"),
    html: layout(lines, { label: "Set my password", url }, after),
  };
}

export function resetEmail(to: string, name: string, url: string): Email {
  const lines = [`Dumela ${name},`, "Someone asked to reset the password for your BTA account. If it was you, choose a new password:"];
  const after = ["The link works for 1 hour. If you didn't ask for this, ignore this email; your password stays the same."];
  return {
    to,
    subject: "Reset your BTA password",
    text: [...lines, url, "", ...after].join("\n\n"),
    html: layout(lines, { label: "Choose a new password", url }, after),
  };
}

export function entryDecisionEmail(
  to: string,
  firstName: string,
  decision: "APPROVED" | "REJECTED",
  tournament: string,
  event: string,
  reason: string | null,
  url: string,
): Email {
  const lines =
    decision === "APPROVED"
      ? [`Dumela ${firstName},`, `Your entry to ${event} at ${tournament} has been accepted. You are on the entry list.`]
      : [
          `Dumela ${firstName},`,
          `Your entry request for ${event} at ${tournament} was not accepted.`,
          ...(reason ? [`Reason: ${reason}`] : []),
        ];
  return {
    to,
    subject: `${tournament}: entry ${decision === "APPROVED" ? "accepted" : "not accepted"}`,
    text: [...lines, url].join("\n\n"),
    html: layout(lines, { label: "See my entries", url }),
  };
}
