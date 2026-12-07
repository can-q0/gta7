// Dynamic browser loader for Clerk JS (zero npm bundle bloat, dark tactical theme).

const CLERK_APPEARANCE = {
  variables: {
    colorPrimary: '#e5a93c',
    colorTextOnPrimaryBackground: '#0b1016',
    colorBackground: '#0d141d',
    colorInputBackground: '#131d29',
    colorInputText: '#edf3fa',
    colorText: '#e6eef7',
    colorTextSecondary: '#97a7ba',
    colorNeutral: '#e6eef7',
    colorDanger: '#ef5b5b',
    borderRadius: '10px',
    fontFamily: 'inherit'
  },
  elements: {
    modalBackdrop: {
      zIndex: '99999',
      backgroundColor: 'rgba(5, 9, 14, 0.78)',
      backdropFilter: 'blur(6px)'
    },
    card: {
      border: '1px solid rgba(255, 255, 255, 0.12)',
      boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)'
    }
  }
}

function parseBrowserPublishableKey(rawKey) {
  const m = /(pk_(test|live)_([A-Za-z0-9+/=_-]+))/.exec(String(rawKey || '').trim())
  if (!m) return null
  try {
    const padded = m[3]
      .replace(/-/g, '+')
      .replace(/_/g, '/')
      .padEnd(Math.ceil(m[3].length / 4) * 4, '=')
    const frontendApi = atob(padded).replace(/[\$\0\s]+$/g, '').trim()
    if (!frontendApi || !/^[a-z0-9.-]+$/i.test(frontendApi) || !frontendApi.includes('.')) return null
    return { publishableKey: m[1], frontendApi }
  } catch {
    return null
  }
}

function loadScript(src, attrs = {}) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`)
    if (existing) {
      if (existing.dataset.loaded === '1') {
        resolve()
        return
      }
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true })
      return
    }
    const script = document.createElement('script')
    script.async = true
    script.crossOrigin = 'anonymous'
    for (const [k, v] of Object.entries(attrs)) script.setAttribute(k, v)
    script.src = src
    script.onload = () => {
      script.dataset.loaded = '1'
      resolve()
    }
    script.onerror = () => reject(new Error(`Failed to load ${src}`))
    document.head.appendChild(script)
  })
}

async function loadClerkScript(frontendApi, publishableKey) {
  const uiUrl = `https://${frontendApi}/npm/@clerk/ui@1/dist/ui.browser.js`
  const jsUrl = `https://${frontendApi}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`
  await Promise.all([
    loadScript(uiUrl).catch(() => {}),
    window.Clerk
      ? Promise.resolve()
      : loadScript(jsUrl, { 'data-clerk-publishable-key': publishableKey })
  ])
  return window.Clerk
}

export class ClerkBridge {
  constructor(baseUrl, { onSignedIn, onSignedOut } = {}) {
    this.baseUrl = baseUrl
    this.onSignedIn = onSignedIn
    this.onSignedOut = onSignedOut
    this.enabled = false
    this.ready = false
    this.clerk = null
    this.lastSyncSig = ''
    this.hadSession = false
    this.lastError = ''
    this.initPromise = null
  }

  init() {
    if (this.initPromise) return this.initPromise
    this.initPromise = this._boot()
    return this.initPromise
  }

  async _boot() {
    if (typeof window === 'undefined' || location.protocol === 'file:') {
      this.lastError = 'Clerk sign-in requires the hosted online game.'
      return false
    }
    try {
      let publishableKey = ''
      let frontendApi = ''
      try {
        const res = await fetch(this.baseUrl + '/api/hub/auth/config', { cache: 'no-store' })
        if (res.ok) {
          const cfg = await res.json()
          if (cfg?.clerkEnabled && cfg.publishableKey && cfg.frontendApi) {
            publishableKey = cfg.publishableKey
            frontendApi = cfg.frontendApi
          }
        }
      } catch {}

      if (!publishableKey || !frontendApi) {
        const buildRaw =
          typeof __BUILD_CLERK_PUBLISHABLE_KEY__ === 'string' ? __BUILD_CLERK_PUBLISHABLE_KEY__ : ''
        const parsed = parseBrowserPublishableKey(buildRaw)
        if (parsed) {
          publishableKey = parsed.publishableKey
          frontendApi = parsed.frontendApi
        }
      }

      if (!publishableKey || !frontendApi) {
        this.lastError =
          'Clerk publishable key not found on this deployment. Add CLERK_PUBLISHABLE_KEY in Cloudflare Variables & Secrets and deploy.'
        return false
      }

      this.enabled = true
      const clerk = await loadClerkScript(frontendApi, publishableKey)
      if (!clerk) {
        this.lastError = 'Clerk script loaded without initializing.'
        return false
      }
      await clerk.load({
        appearance: CLERK_APPEARANCE,
        ...(window.__internal_ClerkUICtor ? { ui: { ClerkUI: window.__internal_ClerkUICtor } } : {})
      })
      this.clerk = clerk
      this.ready = true
      this.lastError = ''

      const handleState = async (state) => {
        const session = state?.session ?? clerk.session
        const user = state?.user ?? clerk.user
        if (session && user) {
          this.hadSession = true
          const emailSig =
            (user.primaryEmailAddress?.emailAddress || '') +
            ':' +
            (user.primaryEmailAddress?.verification?.status || '')
          const sig = `${session.id}|${user.id}|${user.username || ''}|${emailSig}|${user.updatedAt || ''}`
          if (sig === this.lastSyncSig) return
          this.lastSyncSig = sig
          try {
            const token = await session.getToken()
            if (token && typeof this.onSignedIn === 'function') {
              await this.onSignedIn(token, user)
            }
          } catch {}
        } else if (this.hadSession) {
          this.hadSession = false
          this.lastSyncSig = ''
          if (typeof this.onSignedOut === 'function') this.onSignedOut()
        }
      }

      clerk.addListener((resources) => {
        handleState(resources)
      })
      await handleState({ session: clerk.session, user: clerk.user })
      return true
    } catch (err) {
      this.lastError = err?.message || 'Could not load Clerk authentication.'
      return false
    }
  }

  async waitReady(timeoutMs = 5000) {
    if (this.ready) return true
    if (!this.initPromise) return false
    try {
      await Promise.race([
        this.initPromise,
        new Promise((r) => setTimeout(r, timeoutMs))
      ])
    } catch {}
    return this.ready
  }

  openSignUp() {
    if (!this.ready || !this.clerk) return false
    this.clerk.openSignUp({
      appearance: CLERK_APPEARANCE,
      fallbackRedirectUrl: location.href,
      signInFallbackRedirectUrl: location.href
    })
    return true
  }

  openSignIn() {
    if (!this.ready || !this.clerk) return false
    this.clerk.openSignIn({
      appearance: CLERK_APPEARANCE,
      fallbackRedirectUrl: location.href,
      signUpFallbackRedirectUrl: location.href
    })
    return true
  }

  openUserProfile() {
    if (!this.ready || !this.clerk) return false
    this.clerk.openUserProfile({ appearance: CLERK_APPEARANCE })
    return true
  }

  async signOut() {
    this.hadSession = false
    this.lastSyncSig = ''
    if (this.ready && this.clerk?.session) {
      try {
        await this.clerk.signOut()
      } catch {}
    }
  }
}
