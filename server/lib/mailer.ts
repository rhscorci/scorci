/** Transactional email through Resend's REST API. No-op (logs) when RESEND_API_KEY is unset. */

const RESEND_ENDPOINT = "https://api.resend.com/emails"
const SEND_TIMEOUT_MS = 8_000

export type MailMessage = {
  to: string
  subject: string
  text: string
  html: string
}

export function mailerConfigured() {
  return Boolean(process.env.RESEND_API_KEY?.trim())
}

function fromAddress() {
  return process.env.EMAIL_FROM?.trim() || "Scorci <no-reply@scorci.cloud>"
}

export async function sendMail(message: MailMessage): Promise<boolean> {
  const key = process.env.RESEND_API_KEY?.trim()
  if (!key) {
    console.info(`[scorci:mail] not configured, skipped "${message.subject}"`)
    return false
  }
  try {
    const res = await fetch(RESEND_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ from: fromAddress(), ...message }),
      signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
    })
    if (!res.ok) {
      const detail = (await res.text()).slice(0, 300)
      console.error(`[scorci:mail] send failed ${res.status}: ${detail}`)
      return false
    }
    return true
  } catch (error) {
    console.error("[scorci:mail] send error", error)
    return false
  }
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

/** One calm layout for every message: serif heading, one paragraph, one ink button. */
export function renderMail(opts: {
  heading: string
  body: string
  action: string
  url: string
  footnote: string
}) {
  const h = escapeHtml(opts.heading)
  const b = escapeHtml(opts.body)
  const a = escapeHtml(opts.action)
  const u = escapeHtml(opts.url)
  const f = escapeHtml(opts.footnote)
  const html = `<!doctype html><html><body style="margin:0;background:#07131f;padding:40px 16px;font-family:-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#0c1a26">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#e4e7df;border-radius:6px;padding:36px 32px">
<tr><td style="font-size:13px;font-weight:700;letter-spacing:.18em;color:#0c1a26;padding-bottom:20px"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#f3c25a;border:1px solid #b9851b;vertical-align:-1px;margin-right:8px"></span>SCORCI</td></tr>
<tr><td style="font-family:'Arial Narrow',Arial,Helvetica,sans-serif;font-weight:700;font-size:28px;line-height:1.15;color:#0c1a26;padding-bottom:14px">${h}</td></tr>
<tr><td style="font-size:15px;line-height:1.6;color:#4d5f6b;padding-bottom:28px">${b}</td></tr>
<tr><td><a href="${u}" style="display:inline-block;background:#f3c25a;color:#2a1c00;font-weight:600;text-decoration:none;font-size:14px;padding:12px 22px;border-radius:6px">${a}</a></td></tr>
<tr><td style="font-size:12px;line-height:1.6;color:#4d5f6b;padding-top:28px">${f}<br><span style="word-break:break-all">${u}</span></td></tr>
</table></td></tr></table></body></html>`
  const text = `${opts.heading}\n\n${opts.body}\n\n${opts.action}: ${opts.url}\n\n${opts.footnote}`
  return { html, text }
}
