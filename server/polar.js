// Polar.sh Merchant-of-Record integration (Checkout Sessions, Customer Portal, Standard Webhooks)
// Zero third-party SDK dependencies — pure Web Crypto + fetch for Cloudflare Workers.

import { PREMIUM_PLAN_NAME, PREMIUM_PRICE_CENTS, PREMIUM_PRICE_LABEL, PREMIUM_PRICE_USD } from '../shared/premium.js'

export const POLAR_PROD_API = 'https://api.polar.sh'
export const POLAR_SANDBOX_API = 'https://sandbox-api.polar.sh'
const WEBHOOK_TOLERANCE_SEC = 300

function trimStr(v) {
  return typeof v === 'string' ? v.trim() : ''
}

function cleanEnvVal(raw, keyNames = []) {
  let s = trimStr(raw)
  if (!s) return ''
  for (const k of keyNames) {
    const prefix = `${k}=`
    if (s.startsWith(prefix)) {
      s = s.slice(prefix.length).trim()
      break
    }
  }
  if ((s.startsWith('"') && s.endsWith('"')) || (s.startsWith("'") && s.endsWith("'"))) {
    s = s.slice(1, -1).trim()
  }
  return s
}

export function polarConfig(env = {}) {
  const buildAccessToken =
    typeof __BUILD_POLAR_ACCESS_TOKEN__ === 'string' ? __BUILD_POLAR_ACCESS_TOKEN__ : ''
  const buildProductId =
    typeof __BUILD_POLAR_PRODUCT_ID__ === 'string' ? __BUILD_POLAR_PRODUCT_ID__ : ''
  const buildWebhookSecret =
    typeof __BUILD_POLAR_WEBHOOK_SECRET__ === 'string' ? __BUILD_POLAR_WEBHOOK_SECRET__ : ''
  const buildEnvFlag = typeof __BUILD_POLAR_ENV__ === 'string' ? __BUILD_POLAR_ENV__ : ''
  const buildSandbox = typeof __BUILD_POLAR_SANDBOX__ === 'string' ? __BUILD_POLAR_SANDBOX__ : ''

  const accessToken = cleanEnvVal(
    env?.POLAR_ACCESS_TOKEN ||
      env?.POLAR_ORGANIZATION_ACCESS_TOKEN ||
      env?.POLAR_API_KEY ||
      buildAccessToken,
    ['POLAR_ACCESS_TOKEN', 'POLAR_ORGANIZATION_ACCESS_TOKEN', 'POLAR_API_KEY']
  )
  const productId = cleanEnvVal(
    env?.POLAR_PRODUCT_ID || env?.NEXT_PUBLIC_POLAR_PRODUCT_ID || buildProductId,
    ['POLAR_PRODUCT_ID', 'NEXT_PUBLIC_POLAR_PRODUCT_ID']
  )
  const webhookSecret = cleanEnvVal(env?.POLAR_WEBHOOK_SECRET || buildWebhookSecret, [
    'POLAR_WEBHOOK_SECRET'
  ])
  const envFlag = cleanEnvVal(env?.POLAR_ENV || buildEnvFlag, ['POLAR_ENV']).toLowerCase()
  const sandboxRaw = cleanEnvVal(env?.POLAR_SANDBOX || buildSandbox, ['POLAR_SANDBOX']).toLowerCase()
  const sandbox =
    envFlag === 'sandbox' || sandboxRaw === '1' || sandboxRaw === 'true'
  const apiBase = cleanEnvVal(env?.POLAR_API_BASE) || (sandbox ? POLAR_SANDBOX_API : POLAR_PROD_API)
  const priceLabel = cleanEnvVal(env?.POLAR_PRICE_LABEL) || PREMIUM_PRICE_LABEL
  const configured = Boolean(accessToken && productId)
  const webhookConfigured = Boolean(webhookSecret)
  return {
    provider: 'polar',
    configured,
    webhookConfigured,
    hasAccessToken: Boolean(accessToken),
    hasProductId: Boolean(productId),
    hasWebhookSecret: Boolean(webhookSecret),
    sandbox,
    apiBase: apiBase.replace(/\/+$/, ''),
    accessToken,
    productId,
    webhookSecret,
    priceUsd: PREMIUM_PRICE_USD,
    priceCents: PREMIUM_PRICE_CENTS,
    priceLabel,
    planName: PREMIUM_PLAN_NAME
  }
}

export function publicPolarConfig(env = {}) {
  const cfg = polarConfig(env)
  return {
    provider: cfg.provider,
    configured: cfg.configured,
    webhookConfigured: cfg.webhookConfigured,
    hasAccessToken: cfg.hasAccessToken,
    hasProductId: cfg.hasProductId,
    hasWebhookSecret: cfg.hasWebhookSecret,
    sandbox: cfg.sandbox,
    priceUsd: cfg.priceUsd,
    priceCents: cfg.priceCents,
    priceLabel: cfg.priceLabel,
    planName: cfg.planName
  }
}

function base64ToBytes(b64) {
  const clean = String(b64 || '').replaceAll('-', '+').replaceAll('_', '/').trim()
  const pad = clean.length % 4 === 0 ? clean : clean + '='.repeat(4 - (clean.length % 4))
  const bin = atob(pad)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function bytesToBase64(bytes) {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin)
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function deriveSecretKeyCandidates(secret) {
  const raw = trimStr(secret)
  if (!raw) return []
  const enc = new TextEncoder()
  const candidates = []

  // 1. Standard Webhooks spec (Polar endpoints created on/after Sep 8, 2026):
  //    strip `whsec_` or `polar_whs_` prefix and base64-decode key bytes.
  const stripped = raw.startsWith('whsec_')
    ? raw.slice(6)
    : raw.startsWith('polar_whs_')
      ? raw.slice(10)
      : ''
  if (stripped) {
    try {
      const decoded = base64ToBytes(stripped)
      if (decoded.length >= 8) candidates.push(decoded)
    } catch {
      /* ignore non-base64 legacy secret */
    }
  } else {
    try {
      const decoded = base64ToBytes(raw)
      if (decoded.length >= 8) candidates.push(decoded)
    } catch {
      /* ignore non-base64 secret */
    }
  }

  // 2. Polar legacy/raw UTF-8 secret key bytes (endpoints created before Sep 8, 2026
  //    or plain UTF-8 polar_whs_* secrets).
  candidates.push(enc.encode(raw))
  if (stripped) candidates.push(enc.encode(stripped))
  return candidates
}

async function hmacSha256Base64(keyBytes, message) {
  const key = await crypto.subtle.importKey(
    'raw',
    keyBytes,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sigBuf = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(message))
  return bytesToBase64(new Uint8Array(sigBuf))
}

function readHeader(headers, name) {
  if (!headers) return ''
  if (typeof headers.get === 'function') return trimStr(headers.get(name) || '')
  const lower = name.toLowerCase()
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === lower) return trimStr(Array.isArray(v) ? v[0] : v)
  }
  return ''
}

export async function signPolarWebhook({
  rawBody,
  id = 'msg_test',
  timestamp = Math.floor(Date.now() / 1000),
  secret,
  format = 'standard'
}) {
  const raw = trimStr(secret)
  if (!raw) throw new Error('Webhook secret required.')
  let keyBytes
  if (format === 'utf8') {
    keyBytes = new TextEncoder().encode(raw)
  } else {
    const stripped = raw.startsWith('whsec_')
      ? raw.slice(6)
      : raw.startsWith('polar_whs_')
        ? raw.slice(10)
        : raw
    keyBytes = base64ToBytes(stripped)
  }
  const signedPayload = `${id}.${timestamp}.${rawBody}`
  const sig = await hmacSha256Base64(keyBytes, signedPayload)
  return {
    'webhook-id': String(id),
    'webhook-timestamp': String(timestamp),
    'webhook-signature': `v1,${sig}`
  }
}

export async function verifyPolarWebhookSignature({
  rawBody,
  headers,
  secret,
  now = Date.now(),
  toleranceSec = WEBHOOK_TOLERANCE_SEC
}) {
  const cleanSecret = trimStr(secret)
  if (!cleanSecret) return { ok: false, status: 503, error: 'Polar webhook secret is not configured.' }
  if (typeof rawBody !== 'string' || !rawBody.length) {
    return { ok: false, status: 400, error: 'Empty webhook payload.' }
  }
  const id = readHeader(headers, 'webhook-id')
  const tsRaw = readHeader(headers, 'webhook-timestamp')
  const sigHeader = readHeader(headers, 'webhook-signature')
  if (!id || !tsRaw || !sigHeader) {
    return { ok: false, status: 403, error: 'Missing Standard Webhooks signature headers.' }
  }
  const ts = Number(tsRaw)
  if (!Number.isFinite(ts) || ts <= 0) {
    return { ok: false, status: 403, error: 'Invalid webhook timestamp.' }
  }
  const nowSec = Math.floor(now / 1000)
  if (Math.abs(nowSec - ts) > toleranceSec) {
    return { ok: false, status: 403, error: 'Webhook timestamp outside replay tolerance window.' }
  }

  // Standard Webhooks header format: space-separated entries like "v1,<base64> v1,<base64>"
  const providedSigs = sigHeader
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.indexOf(',')
      if (idx <= 0) return null
      return { ver: part.slice(0, idx), sig: part.slice(idx + 1) }
    })
    .filter((entry) => entry && entry.ver === 'v1' && entry.sig)

  if (!providedSigs.length) {
    return { ok: false, status: 403, error: 'No v1 webhook signature present.' }
  }

  const signedContent = `${id}.${tsRaw}.${rawBody}`
  const candidates = deriveSecretKeyCandidates(cleanSecret)
  for (const keyBytes of candidates) {
    try {
      const expected = await hmacSha256Base64(keyBytes, signedContent)
      for (const entry of providedSigs) {
        if (timingSafeEqualStr(expected, entry.sig)) {
          return { ok: true, id, timestamp: ts }
        }
      }
    } catch {
      /* try next candidate */
    }
  }
  return { ok: false, status: 403, error: 'Invalid Polar webhook signature.' }
}

export function extractPolarPlayerKey(data = {}) {
  if (!data || typeof data !== 'object') return ''
  const candidates = [
    data.metadata?.playerKey,
    data.metadata?.player_key,
    data.customer?.external_id,
    data.external_customer_id,
    data.customer_external_id
  ]
  for (const c of candidates) {
    if (typeof c === 'string' && /^[a-f0-9]{16,64}$/i.test(c.trim())) {
      return c.trim()
    }
  }
  return ''
}

async function polarFetch(cfg, path, { method = 'GET', body = null } = {}, fetchImpl = fetch) {
  const headers = {
    Authorization: `Bearer ${cfg.accessToken}`,
    Accept: 'application/json'
  }
  if (body != null) headers['Content-Type'] = 'application/json'
  let res
  try {
    res = await fetchImpl(`${cfg.apiBase}${path}`, {
      method,
      headers,
      body: body != null ? JSON.stringify(body) : undefined
    })
  } catch (err) {
    return { ok: false, status: 502, error: `Could not reach Polar API: ${err?.message || 'network error'}` }
  }
  const text = await res.text().catch(() => '')
  let data = null
  try {
    data = text ? JSON.parse(text) : {}
  } catch {
    data = { detail: text }
  }
  if (!res.ok) {
    const detail =
      typeof data?.detail === 'string'
        ? data.detail
        : Array.isArray(data?.detail)
          ? data.detail.map((d) => d?.msg || JSON.stringify(d)).join('; ')
          : data?.error_description || data?.error || `Polar API error (${res.status})`
    return { ok: false, status: res.status, error: detail, data }
  }
  return { ok: true, status: res.status, data }
}

export async function createPolarCheckout(
  env,
  { playerKey, username = '', email = '', accountId = '', successUrl = '', returnUrl = '' } = {},
  fetchImpl = fetch
) {
  const cfg = polarConfig(env)
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      code: 'polar-not-configured',
      error: 'Polar.sh checkout is not configured yet (missing POLAR_ACCESS_TOKEN or POLAR_PRODUCT_ID).'
    }
  }
  const payload = {
    products: [cfg.productId],
    success_url: successUrl,
    external_customer_id: playerKey,
    metadata: {
      playerKey: String(playerKey || ''),
      username: String(username || '').slice(0, 64),
      ...(accountId ? { accountId: String(accountId).slice(0, 64) } : {}),
      source: 'nightshift_arena'
    }
  }
  if (returnUrl) payload.return_url = returnUrl
  if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    payload.customer_email = email
  }
  if (username) {
    payload.customer_name = String(username).slice(0, 64)
  }
  const res = await polarFetch(cfg, '/v1/checkouts/', { method: 'POST', body: payload }, fetchImpl)
  if (!res.ok) return res
  const checkout = res.data || {}
  if (!checkout.url) {
    return { ok: false, status: 502, error: 'Polar API did not return a checkout URL.' }
  }
  return {
    ok: true,
    status: 200,
    checkoutId: checkout.id || '',
    url: checkout.url,
    checkoutStatus: checkout.status || 'open'
  }
}

export async function getPolarCheckout(env, checkoutId, fetchImpl = fetch) {
  const cfg = polarConfig(env)
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      code: 'polar-not-configured',
      error: 'Polar.sh is not configured.'
    }
  }
  const cleanId = trimStr(checkoutId)
  if (!cleanId || !/^[a-zA-Z0-9_-]{8,128}$/.test(cleanId)) {
    return { ok: false, status: 400, error: 'Invalid checkout ID.' }
  }
  return polarFetch(cfg, `/v1/checkouts/${encodeURIComponent(cleanId)}`, { method: 'GET' }, fetchImpl)
}

export async function createPolarCustomerPortal(
  env,
  { externalCustomerId = '', customerId = '', returnUrl = '' } = {},
  fetchImpl = fetch
) {
  const cfg = polarConfig(env)
  if (!cfg.configured) {
    return {
      ok: false,
      status: 503,
      code: 'polar-not-configured',
      error: 'Polar.sh billing is not configured.'
    }
  }
  const payload = {}
  if (customerId) payload.customer_id = customerId
  else if (externalCustomerId) payload.external_customer_id = externalCustomerId
  else return { ok: false, status: 400, error: 'Customer identifier required.' }
  if (returnUrl) payload.return_url = returnUrl

  let res = await polarFetch(cfg, '/v1/customer-sessions/', { method: 'POST', body: payload }, fetchImpl)
  // Fallback to external_customer_id if stored customer_id wasn't found (e.g. sandbox/prod switch)
  if (!res.ok && customerId && externalCustomerId) {
    const fallback = { external_customer_id: externalCustomerId, ...(returnUrl ? { return_url: returnUrl } : {}) }
    res = await polarFetch(cfg, '/v1/customer-sessions/', { method: 'POST', body: fallback }, fetchImpl)
  }
  if (!res.ok) return res
  const url = res.data?.customer_portal_url || ''
  if (!url) return { ok: false, status: 502, error: 'Polar API did not return a customer portal URL.' }
  return { ok: true, status: 200, url, customerId: res.data?.customer_id || customerId || '' }
}
