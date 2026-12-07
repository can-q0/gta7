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

function loadClerkScript(frontendApi, publishableKey) {
  return new Promise((resolve, reject) => {
    if (window.Clerk) {
      resolve(window.Clerk)
      return
    }
    const existing = document.querySelector('script[data-clerk-publishable-key]')
    if (existing) {
      existing.addEventListener('load', () => resolve(window.Clerk), { once: true })
      existing.addEventListener('error', () => reject(new Error('Clerk script failed to load')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.async = true
    script.crossOrigin = 'anonymous'
    script.dataset.clerkPublishableKey = publishableKey
    script.src = `https://${frontendApi}/npm/@clerk/clerk-js@5/dist/clerk.browser.js`
    script.onload = () => resolve(window.Clerk)
    script.onerror = () => reject(new Error('Clerk script failed to load'))
    document.head.appendChild(script)
  })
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
    this.initPromise = null
  }

  init() {
    if (this.initPromise) return this.initPromise
    this.initPromise = this._boot()
    return this.initPromise
  }

  async _boot() {
    if (typeof window === 'undefined' || location.protocol === 'file:') return false
    try {
      const res = await fetch(this.baseUrl + '/api/hub/auth/config', { cache: 'no-store' })
      if (!res.ok) return false
      const cfg = await res.json()
      if (!cfg?.clerkEnabled || !cfg.publishableKey || !cfg.frontendApi) return false
      this.enabled = true
      const clerk = await loadClerkScript(cfg.frontendApi, cfg.publishableKey)
      if (!clerk) return false
      await clerk.load({ appearance: CLERK_APPEARANCE })
      this.clerk = clerk
      this.ready = true

      const handleState = async (state) => {
        const session = state?.session ?? clerk.session
        const user = state?.user ?? clerk.user
        if (session && user) {
          this.hadSession = true
          const emailSig = (user.primaryEmailAddress?.emailAddress || '') + ':' + (user.primaryEmailAddress?.verification?.status || '')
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
    } catch {
      return false
    }
  }

  async waitReady(timeoutMs = 3500) {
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
