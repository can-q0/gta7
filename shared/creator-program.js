// Clip & Post Real-Money Creator Program constants, payout math, and validators.

export const CREATOR_RATE_PER_1K_USD = 1
export const CREATOR_HEADLINE_VIEWS = 1_000_000
export const CREATOR_HEADLINE_PAYOUT_USD = 1000
export const CREATOR_MIN_CASHOUT_VIEWS = 10_000
export const CREATOR_MIN_CASHOUT_USD = 10

export const CREATOR_PLATFORMS = [
  { id: 'tiktok', label: 'TikTok', hosts: ['tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com'] },
  { id: 'youtube', label: 'YouTube / Shorts', hosts: ['youtube.com', 'youtu.be', 'm.youtube.com'] },
  { id: 'instagram', label: 'Instagram Reels', hosts: ['instagram.com', 'instagr.am'] },
  { id: 'x', label: 'X / Twitter', hosts: ['x.com', 'twitter.com'] },
  { id: 'twitch', label: 'Twitch Clips', hosts: ['twitch.tv', 'clips.twitch.tv', 'm.twitch.tv'] },
  { id: 'kick', label: 'Kick Clips', hosts: ['kick.com'] }
]

export const CREATOR_FORMATS = [
  { id: 'clip', label: 'Short-Form Clip / Reel' },
  { id: 'video', label: 'Full Video / Montage' }
]

export const CREATOR_VIEW_PRESETS = [
  { views: 10_000, label: '10K' },
  { views: 50_000, label: '50K' },
  { views: 250_000, label: '250K' },
  { views: 1_000_000, label: '1M' }
]

export function calculateCreatorPayout(views) {
  const cleanViews = Math.max(0, Math.min(50_000_000, Math.floor(Number(views) || 0)))
  const rawUsd = (cleanViews / 1000) * CREATOR_RATE_PER_1K_USD
  const payoutUsd = Math.floor(rawUsd * 100) / 100
  const eligible = cleanViews >= CREATOR_MIN_CASHOUT_VIEWS
  const viewsToMin = Math.max(0, CREATOR_MIN_CASHOUT_VIEWS - cleanViews)
  return {
    views: cleanViews,
    payoutUsd,
    formattedUsd: payoutUsd >= 100 ? `$${payoutUsd.toLocaleString('en-US', { minimumFractionDigits: payoutUsd % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 })}` : `$${payoutUsd.toFixed(2)}`,
    eligible,
    viewsToMin
  }
}

export function validateCreatorSubmission({ platform, format, url, views, payoutContact } = {}) {
  const plat = CREATOR_PLATFORMS.find((p) => p.id === String(platform || '').trim().toLowerCase())
  if (!plat) return { ok: false, error: 'Select a supported platform (TikTok, YouTube, Reels, Twitch, Kick, or X).' }

  const rawFormat = String(format || 'clip').trim().toLowerCase()
  const normFormat = rawFormat === 'live' ? 'video' : rawFormat
  const fmt = CREATOR_FORMATS.find((f) => f.id === normFormat)
  if (!fmt) return { ok: false, error: 'Select Short-Form Clip / Reel or Full Video / Montage.' }

  const rawUrl = String(url || '').trim()
  if (!rawUrl || rawUrl.length > 360) {
    return { ok: false, error: 'Paste the public link to your clip or video post.' }
  }
  let parsedUrl
  try {
    parsedUrl = new URL(rawUrl)
  } catch {
    return { ok: false, error: 'Enter a valid https:// clip or video link.' }
  }
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    return { ok: false, error: 'Video link must start with https://' }
  }
  const host = parsedUrl.hostname.toLowerCase().replace(/^www\./, '')
  const hostMatches = plat.hosts.some((allowed) => host === allowed || host.endsWith('.' + allowed))
  if (!hostMatches) {
    return { ok: false, error: `That link does not match ${plat.label}. Check the selected platform or URL.` }
  }

  const cleanViews = Math.floor(Number(String(views ?? '').replace(/[,_\s]/g, '')))
  if (!Number.isFinite(cleanViews) || cleanViews < 1000) {
    return { ok: false, error: 'Enter at least 1,000 views to submit a clip or video post.' }
  }
  if (cleanViews > 50_000_000) {
    return { ok: false, error: 'View count exceeds the per-clip verification cap (50M).' }
  }

  const contact = String(payoutContact || '').trim()
  if (contact.length < 3 || contact.length > 140) {
    return { ok: false, error: 'Enter your payout contact (PayPal email, Wise email, or Discord/wallet handle).' }
  }

  const payout = calculateCreatorPayout(cleanViews)
  return {
    ok: true,
    platform: plat.id,
    platformLabel: plat.label,
    format: fmt.id,
    url: parsedUrl.toString(),
    views: cleanViews,
    estimatedUsd: payout.payoutUsd,
    payoutContact: contact
  }
}
