// Zero-dependency Clerk JWT (RS256 + JWKS) verification and user lookup for Cloudflare Workers.

const JWKS_TTL_MS = 10 * 60 * 1000
const CLOCK_SKEW_SEC = 15

const jwksCache = new Map()

function decodeBase64UrlToBytes(b64url) {
  const padded = String(b64url || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(String(b64url || '').length / 4) * 4, '=')
  const bin = atob(padded)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

function decodeBase64UrlJson(b64url) {
  try {
    const text = new TextDecoder().decode(decodeBase64UrlToBytes(b64url))
    return JSON.parse(text)
  } catch {
    return null
  }
}

export function parseClerkPublishableKey(rawKey) {
  const raw = String(rawKey || '').trim()
  const m = /(pk_(test|live)_([A-Za-z0-9+/=_-]+))/.exec(raw)
  if (!m) return null
  const key = m[1]
  try {
    const decoded = new TextDecoder().decode(decodeBase64UrlToBytes(m[3]))
    const frontendApi = decoded.replace(/[\$\0\s]+$/g, '').trim()
    if (!frontendApi || !/^[a-z0-9.-]+$/i.test(frontendApi) || !frontendApi.includes('.')) return null
    return {
      env: m[2],
      publishableKey: key,
      frontendApi
    }
  } catch {
    return null
  }
}

export function clerkConfig(env) {
  const buildPubKey =
    typeof __BUILD_CLERK_PUBLISHABLE_KEY__ === 'string' ? __BUILD_CLERK_PUBLISHABLE_KEY__ : ''
  const rawPubKey = String(
    env?.CLERK_PUBLISHABLE_KEY ||
      env?.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY ||
      env?.VITE_CLERK_PUBLISHABLE_KEY ||
      buildPubKey ||
      ''
  ).trim()
  const parsed = parseClerkPublishableKey(rawPubKey)
  const rawSecret = String(env?.CLERK_SECRET_KEY || '').trim()
  const sm = /(sk_(test|live)_[A-Za-z0-9._-]+)/.exec(rawSecret)
  const secretKey = sm ? sm[1] : rawSecret.replace(/^['"]+|['"]+$/g, '').trim()
  const jwksUrl = String(
    env?.CLERK_JWKS_URL || (parsed ? `https://${parsed.frontendApi}/.well-known/jwks.json` : '')
  ).trim()
  const issuer = String(
    env?.CLERK_ISSUER || (parsed ? `https://${parsed.frontendApi}` : '')
  )
    .trim()
    .replace(/\/+$/, '')
  const apiBase = String(env?.CLERK_API_BASE || 'https://api.clerk.com')
    .trim()
    .replace(/\/+$/, '')
  return {
    enabled: Boolean(parsed),
    hasPubKey: Boolean(rawPubKey),
    publishableKey: parsed?.publishableKey || '',
    frontendApi: parsed?.frontendApi || '',
    secretKey,
    hasSecretKey: Boolean(secretKey),
    jwksUrl,
    issuer,
    apiBase
  }
}

async function fetchJwks(jwksUrl, forceRefresh = false) {
  const now = Date.now()
  const cached = jwksCache.get(jwksUrl)
  if (!forceRefresh && cached && cached.expiresAt > now) return cached.keys
  const res = await fetch(jwksUrl, {
    headers: { Accept: 'application/json' }
  })
  if (!res.ok) throw new Error(`Failed to fetch Clerk JWKS (${res.status})`)
  const data = await res.json()
  const keys = Array.isArray(data?.keys) ? data.keys : []
  jwksCache.set(jwksUrl, { keys, expiresAt: now + JWKS_TTL_MS })
  return keys
}

async function importRsaVerifyKey(jwk) {
  return crypto.subtle.importKey(
    'jwk',
    {
      kty: jwk.kty || 'RSA',
      n: jwk.n,
      e: jwk.e,
      alg: 'RS256',
      ext: true
    },
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['verify']
  )
}

async function fetchClerkUserProfile(cfg, userId) {
  if (!cfg.secretKey || !userId) return null
  try {
    const res = await fetch(`${cfg.apiBase}/v1/users/${encodeURIComponent(userId)}`, {
      headers: {
        Authorization: `Bearer ${cfg.secretKey}`,
        Accept: 'application/json'
      }
    })
    if (!res.ok) return null
    const u = await res.json()
    const emails = Array.isArray(u.email_addresses) ? u.email_addresses : []
    const primary =
      emails.find((e) => e.id === u.primary_email_address_id) ||
      emails.find((e) => e?.verification?.status === 'verified') ||
      emails[0] ||
      null
    return {
      id: u.id || userId,
      username: typeof u.username === 'string' ? u.username.trim() : '',
      firstName: typeof u.first_name === 'string' ? u.first_name.trim() : '',
      lastName: typeof u.last_name === 'string' ? u.last_name.trim() : '',
      email: typeof primary?.email_address === 'string' ? primary.email_address.trim() : '',
      emailVerified: primary?.verification?.status === 'verified',
      imageUrl: typeof u.image_url === 'string' ? u.image_url : ''
    }
  } catch {
    return null
  }
}

export async function verifyClerkToken(env, rawToken, hint = {}) {
  const cfg = clerkConfig(env)
  if (!cfg.enabled || !cfg.jwksUrl) {
    return { ok: false, status: 503, error: 'Clerk authentication is not configured.' }
  }
  const token = String(rawToken || '').trim()
  const parts = token.split('.')
  if (parts.length !== 3) {
    return { ok: false, status: 401, error: 'Invalid Clerk session token.' }
  }
  const [headerB64, payloadB64, sigB64] = parts
  const header = decodeBase64UrlJson(headerB64)
  const payload = decodeBase64UrlJson(payloadB64)
  if (!header || !payload || header.alg !== 'RS256' || typeof payload.sub !== 'string' || !payload.sub) {
    return { ok: false, status: 401, error: 'Invalid Clerk token format.' }
  }

  const nowSec = Math.floor(Date.now() / 1000)
  if (typeof payload.exp !== 'number' || payload.exp + CLOCK_SKEW_SEC < nowSec) {
    return { ok: false, status: 401, error: 'Clerk session expired. Please sign in again.' }
  }
  if (typeof payload.nbf === 'number' && payload.nbf - CLOCK_SKEW_SEC > nowSec) {
    return { ok: false, status: 401, error: 'Clerk token is not valid yet.' }
  }
  const tokenIss = String(payload.iss || '').replace(/\/+$/, '')
  if (cfg.issuer && tokenIss !== cfg.issuer) {
    return { ok: false, status: 401, error: 'Clerk token issuer mismatch.' }
  }

  let keys
  try {
    keys = await fetchJwks(cfg.jwksUrl, false)
  } catch {
    return { ok: false, status: 502, error: 'Could not reach Clerk key server.' }
  }
  let jwk = keys.find((k) => (!header.kid || k.kid === header.kid) && k.kty === 'RSA')
  if (!jwk) {
    try {
      keys = await fetchJwks(cfg.jwksUrl, true)
      jwk = keys.find((k) => (!header.kid || k.kid === header.kid) && k.kty === 'RSA')
    } catch {
      jwk = null
    }
  }
  if (!jwk) {
    return { ok: false, status: 401, error: 'Unknown Clerk signing key.' }
  }

  let valid = false
  try {
    const key = await importRsaVerifyKey(jwk)
    const signingInput = new TextEncoder().encode(`${headerB64}.${payloadB64}`)
    const signature = decodeBase64UrlToBytes(sigB64)
    valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, signature, signingInput)
  } catch {
    valid = false
  }
  if (!valid) {
    return { ok: false, status: 401, error: 'Invalid Clerk token signature.' }
  }

  const fetched = await fetchClerkUserProfile(cfg, payload.sub)
  const fallbackEmail =
    typeof payload.email === 'string' && payload.email.trim()
      ? payload.email.trim()
      : typeof hint?.email === 'string'
        ? hint.email.trim()
        : ''
  const user = fetched
    ? { ...fetched, emailAuthoritative: true }
    : {
        id: payload.sub,
        username:
          (typeof payload.username === 'string' && payload.username.trim()) ||
          (typeof hint?.username === 'string' ? hint.username.trim() : ''),
        firstName:
          (typeof payload.first_name === 'string' && payload.first_name.trim()) ||
          (typeof hint?.firstName === 'string' ? hint.firstName.trim() : ''),
        lastName: typeof payload.last_name === 'string' ? payload.last_name.trim() : '',
        email: fallbackEmail,
        emailVerified: true,
        emailAuthoritative: false,
        imageUrl: ''
      }

  return { ok: true, user, claims: payload }
}
