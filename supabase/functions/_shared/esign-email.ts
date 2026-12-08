import { escapeHtml } from "./esign-http.ts";

export type EmailResult =
  | { status: "sent"; id?: string }
  | { status: "not_configured"; missing: string[] }
  | { status: "failed"; error: string };

interface EmailInput {
  to: string;
  subject: string;
  html: string;
  text: string;
}

export async function sendEsignEmail(input: EmailInput): Promise<EmailResult> {
  const apiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  const from = Deno.env.get("ESIGN_FROM_EMAIL")?.trim();
  const missing = [
    ...(!apiKey ? ["RESEND_API_KEY"] : []),
    ...(!from ? ["ESIGN_FROM_EMAIL"] : []),
  ];
  if (missing.length > 0) return { status: "not_configured", missing };
  if (!from || from.length > 320 || /[\r\n]/.test(from)) {
    return { status: "failed", error: "ESIGN_FROM_EMAIL is invalid" };
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from, to: [input.to], subject: input.subject, html: input.html, text: input.text }),
    });
    if (!response.ok) {
      return { status: "failed", error: `Resend ${response.status}: ${(await response.text()).slice(0, 1000)}` };
    }
    const data = await response.json() as { id?: string };
    return { status: "sent", id: data.id };
  } catch (error) {
    return { status: "failed", error: error instanceof Error ? error.message : "Email request failed" };
  }
}

export function signingEmail(input: {
  recipientName: string;
  organizationName: string;
  title: string;
  message?: string | null;
  signingUrl: string;
  reminder?: boolean;
}): EmailInput {
  const heading = input.reminder ? "Reminder: your signature is needed" : "Your signature is requested";
  const safeLink = escapeHtml(input.signingUrl);
  const message = input.message?.trim();
  return {
    to: "",
    subject: `${input.reminder ? "Reminder: " : ""}${input.title} — signature requested`,
    text: `${heading}\n\n${input.organizationName} requested your signature for "${input.title}".\n${message ? `\n${message}\n` : ""}\nReview and sign: ${input.signingUrl}\n`,
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px;color:#18181b"><h1 style="font-size:22px">${heading}</h1><p>Hi ${escapeHtml(input.recipientName)},</p><p><strong>${escapeHtml(input.organizationName)}</strong> requested your signature for <strong>${escapeHtml(input.title)}</strong>.</p>${message ? `<p style="white-space:pre-wrap">${escapeHtml(message)}</p>` : ""}<p><a href="${safeLink}" style="display:inline-block;padding:12px 20px;background:#b91c1c;color:#fff;text-decoration:none;border-radius:6px">Review &amp; Sign</a></p><p style="font-size:12px;color:#71717a;word-break:break-all">Or copy this link: ${safeLink}</p></div>`,
  };
}

export function noticeEmail(input: {
  title: string;
  heading: string;
  detail: string;
  downloadUrl?: string;
}): EmailInput {
  const link = input.downloadUrl
    ? `<p><a href="${escapeHtml(input.downloadUrl)}" style="display:inline-block;padding:12px 20px;background:#b91c1c;color:#fff;text-decoration:none;border-radius:6px">View Document</a></p>`
    : "";
  return {
    to: "",
    subject: `${input.heading}: ${input.title}`,
    text: `${input.heading}\n\n${input.detail}${input.downloadUrl ? `\n\nDocument: ${input.downloadUrl}` : ""}`,
    html: `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;padding:24px;color:#18181b"><h1 style="font-size:22px">${escapeHtml(input.heading)}</h1><p>${escapeHtml(input.detail)}</p>${link}</div>`,
  };
}
