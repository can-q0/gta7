const RESEND_ENDPOINT = 'https://api.resend.com/emails'
const DEFAULT_FROM = 'Port Calder Arena <onboarding@resend.dev>'

function escHtml(text) {
  return String(text ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

function formatCode(code) {
  const s = String(code || '').trim()
  return s.length === 6 ? `${s.slice(0, 3)} ${s.slice(3)}` : s
}

export function emailConfig(env = {}) {
  const apiKey = typeof env?.RESEND_API_KEY === 'string' ? env.RESEND_API_KEY.trim() : ''
  const from = (typeof env?.EMAIL_FROM === 'string' && env.EMAIL_FROM.trim()) || DEFAULT_FROM
  const endpoint =
    (typeof env?.RESEND_ENDPOINT === 'string' && env.RESEND_ENDPOINT.trim()) || RESEND_ENDPOINT
  return { apiKey, from, endpoint, configured: Boolean(apiKey) }
}

async function sendResendEmail(env, { to, subject, html, text }) {
  const { apiKey, from, endpoint, configured } = emailConfig(env)
  if (!configured) {
    return { sent: false, configured: false, error: 'Email service is not configured yet.' }
  }
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ from, to: [to], subject, html, text })
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      return {
        sent: false,
        configured: true,
        error: data?.message || data?.error || `Resend rejected request (${res.status}).`
      }
    }
    return { sent: true, configured: true, id: data?.id || '' }
  } catch {
    return { sent: false, configured: true, error: 'Could not reach email provider.' }
  }
}

export async function sendVerificationEmail(env, { to, username, code, verifyUrl }) {
  const spaced = formatCode(code)
  const safeUser = escHtml(username)
  const safeUrl = escHtml(verifyUrl)
  const subject = `${spaced} is your Port Calder Arena verification code`
  const text = [
    `Hi ${username},`,
    '',
    'Confirm your email to unlock Competitive Ranked matchmaking and monthly Top 10 cash prizes.',
    '',
    `Verification code: ${spaced}`,
    '',
    `Or confirm in one click: ${verifyUrl}`,
    '',
    'This code and link expire in 15 minutes. If you did not create this account, you can ignore this email.'
  ].join('\n')

  const html = `
<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#0d1518;color:#fff5e4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#132024;border:1px solid #2b3c41;border-top:3px solid #ffb875;border-radius:6px;overflow:hidden;">
      <tr>
        <td style="padding:26px 28px;">
          <div style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#ffb875;font-weight:700;">PORT CALDER ARENA · NIGHTSHIFT</div>
          <h1 style="margin:10px 0 8px;font-size:24px;line-height:1.2;color:#fff5e4;">Confirm your email, ${safeUser}</h1>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.55;color:#cfd9d3;">Verify your email address to unlock Competitive Ranked matchmaking and eligibility for monthly Top 10 cash prizes.</p>
          <div style="margin:0 0 20px;padding:16px 18px;background:#0b1316;border:1px solid #394d52;border-radius:4px;text-align:center;">
            <div style="font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:#a8b8b2;margin-bottom:6px;">6-DIGIT VERIFICATION CODE</div>
            <div style="font-size:32px;font-weight:800;letter-spacing:0.18em;color:#ffd882;font-variant-numeric:tabular-nums;">${escHtml(spaced)}</div>
          </div>
          <div style="text-align:center;margin:0 0 22px;">
            <a href="${safeUrl}" style="display:inline-block;padding:12px 24px;background:#ffb875;color:#161b1c;text-decoration:none;font-weight:800;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;border-radius:3px;">Confirm Email Address</a>
          </div>
          <p style="margin:0 0 10px;font-size:12px;line-height:1.5;color:#9eb0a8;">Or copy this link into your browser:<br><a href="${safeUrl}" style="color:#ffd899;word-break:break-all;">${safeUrl}</a></p>
          <p style="margin:16px 0 0;padding-top:14px;border-top:1px solid #243439;font-size:11px;color:#83968e;">Expires in 15 minutes. If you did not create a Port Calder Arena account, you can safely ignore this message.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim()

  return sendResendEmail(env, { to, subject, html, text })
}

export async function sendPasswordResetEmail(env, { to, username, code }) {
  const spaced = formatCode(code)
  const safeUser = escHtml(username)
  const subject = `${spaced} — Port Calder Arena password reset code`
  const text = [
    `Hi ${username},`,
    '',
    'We received a request to reset your Port Calder Arena password.',
    '',
    `Reset code: ${spaced}`,
    '',
    'Enter this code in the Sign In → Forgot password screen to choose a new password.',
    'This code expires in 15 minutes. If you did not request a reset, ignore this email.'
  ].join('\n')

  const html = `
<!doctype html>
<html>
  <body style="margin:0;padding:24px;background:#0d1518;color:#fff5e4;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#132024;border:1px solid #2b3c41;border-top:3px solid #ffb875;border-radius:6px;overflow:hidden;">
      <tr>
        <td style="padding:26px 28px;">
          <div style="font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#ffb875;font-weight:700;">PORT CALDER ARENA · PASSWORD RESET</div>
          <h1 style="margin:10px 0 8px;font-size:24px;line-height:1.2;color:#fff5e4;">Reset your password, ${safeUser}</h1>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.55;color:#cfd9d3;">Use this 6-digit code in the password reset screen to choose a new password.</p>
          <div style="margin:0 0 20px;padding:16px 18px;background:#0b1316;border:1px solid #394d52;border-radius:4px;text-align:center;">
            <div style="font-size:10px;letter-spacing:0.16em;text-transform:uppercase;color:#a8b8b2;margin-bottom:6px;">6-DIGIT RESET CODE</div>
            <div style="font-size:32px;font-weight:800;letter-spacing:0.18em;color:#ffd882;font-variant-numeric:tabular-nums;">${escHtml(spaced)}</div>
          </div>
          <p style="margin:16px 0 0;padding-top:14px;border-top:1px solid #243439;font-size:11px;color:#83968e;">Expires in 15 minutes. If you did not request a password reset, you can safely ignore this message.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`.trim()

  return sendResendEmail(env, { to, subject, html, text })
}
