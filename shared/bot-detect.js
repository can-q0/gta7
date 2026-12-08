// Shared bot / crawler / automated-guest detection for telemetry Players Directory & Inspector.

const BOT_UA_RULES = [
  ['Googlebot', /googlebot|google-inspectiontool|googleother|adsbot-google|mediapartners-google|apis-google|feedfetcher-google/i],
  ['Bingbot', /bingbot|bingpreview|msnbot|adidxbot/i],
  ['Applebot', /applebot/i],
  ['GPTBot', /gptbot|chatgpt-user|oai-searchbot/i],
  ['ClaudeBot', /claudebot|claude-web|anthropic-ai/i],
  ['PerplexityBot', /perplexitybot/i],
  ['Bytespider', /bytespider/i],
  ['Discordbot', /discordbot/i],
  ['Twitterbot', /twitterbot/i],
  ['Slackbot', /slackbot|slack-imgproxy/i],
  ['FacebookBot', /facebookexternalhit|facebot|meta-externalagent/i],
  ['TelegramBot', /telegrambot/i],
  ['WhatsApp', /whatsapp/i],
  ['LinkedInBot', /linkedinbot/i],
  ['YandexBot', /yandexbot|yandex/i],
  ['Baiduspider', /baiduspider/i],
  ['DuckDuckBot', /duckduckbot/i],
  ['AhrefsBot', /ahrefsbot/i],
  ['SemrushBot', /semrushbot/i],
  ['PetalBot', /petalbot/i],
  ['HeadlessChrome', /headlesschrome/i],
  ['Playwright', /playwright/i],
  ['Puppeteer', /puppeteer/i],
  ['Selenium', /selenium|webdriver/i],
  ['PhantomJS', /phantomjs/i],
  ['Lighthouse', /chrome-lighthouse|lighthouse|pagespeed|gtmetrix/i],
  ['UptimeMonitor', /uptimerobot|pingdom|statuscake|datadog|newrelic|site24x7|betterstack|checkly|monitis|hetrixtools/i],
  ['HTTP Client', /\b(curl|wget|python-requests|python-urllib|httpx|aiohttp|scrapy|go-http-client|okhttp|libwww-perl|axios)\b/i],
  ['Web Crawler', /\b(bot|crawler|spider|slurp|archiver|indexer|scraper)\b/i]
]

const DATACENTER_ASN_RE =
  /\b(amazon|aws|google\s*(llc|cloud)?|microsoft|azure|digitalocean|hetzner|ovh|alibaba|aliyun|oracle|linode|akamai\s*connected|vultr|cloudflare|bytedance|openai|anthropic|tencent|huawei|leaseweb|scaleway|contabo|m247|choopa|datacamp|hostinger|fastly|fly\.io|render|vercel|railway)\b/i

const INTERACTIVE_EVENTS = new Set([
  'match_start',
  'match_complete',
  'round_end',
  'queue_join',
  'queue_matched',
  'match_found',
  'room_create',
  'room_join',
  'market_open',
  'weapon_buy',
  'map_select',
  'signup_start',
  'signup_complete',
  'login_start',
  'login_complete',
  'rewards_open',
  'creator_open',
  'creator_submit',
  'settings_change',
  'watch_match',
  'rage_click',
  'invite_sent',
  'invite_accepted'
])

export function detectBotUserAgent(ua = '') {
  const s = String(ua || '').trim()
  if (!s) return { matched: false, label: '' }
  for (const [label, re] of BOT_UA_RULES) {
    if (re.test(s)) return { matched: true, label }
  }
  return { matched: false, label: '' }
}

export function isDatacenterAsn(asnOrg = '') {
  const s = String(asnOrg || '').trim()
  if (!s) return false
  return DATACENTER_ASN_RE.test(s)
}

export function isInteractiveTelemetryEvent(eventName = '') {
  return INTERACTIVE_EVENTS.has(String(eventName || ''))
}

export function extractRequestBotSignals(req) {
  if (!req) {
    return { userAgent: '', asnOrg: '', cfBotScore: 0, cfVerifiedBot: false }
  }
  const userAgent = String(req.headers?.get?.('User-Agent') || '').trim().slice(0, 180)
  const asnOrg = String(req.cf?.asOrganization || '').trim().slice(0, 72)
  const bm = req.cf?.botManagement
  const cfVerifiedBot = Boolean(bm?.verifiedBot)
  const rawScore = Number(bm?.score)
  const cfBotScore = Number.isFinite(rawScore) && rawScore >= 1 && rawScore <= 99 ? Math.round(rawScore) : 0
  return { userAgent, asnOrg, cfBotScore, cfVerifiedBot }
}

export function classifyPlayerTraffic(ctx = {}) {
  const reasons = []
  let confirmed = false
  let score = 0

  const key = String(ctx.key || '')
  const hasAccount = Boolean(ctx.hasAccount)
  const matches = Math.max(0, Number(ctx.matches) || 0)
  const playtimeSec = Math.max(0, Number(ctx.playtimeSec) || 0)
  const gameplaySec = Math.max(0, Number(ctx.gameplaySec) || 0)
  const queueSec = Math.max(0, Number(ctx.queueSec) || 0)
  const sessionsCount = Math.max(0, Number(ctx.sessionsCount) || 0)
  const avgFps = Math.max(0, Number(ctx.avgFps) || 0)
  const interactiveEventsCount = Math.max(0, Number(ctx.interactiveEventsCount) || 0)
  const totalEventsCount = Math.max(0, Number(ctx.totalEventsCount) || 0)
  const automationFlags = Math.max(0, Number(ctx.automationFlags) || 0)

  const browser = String(ctx.browser || '')
  const os = String(ctx.os || '')
  const screen = String(ctx.screen || '')
  const userAgent = String(ctx.userAgent || '')
  const asnOrg = String(ctx.asnOrg || '')
  const cfVerifiedBot = Boolean(ctx.cfVerifiedBot)
  const cfBotScore = Number(ctx.cfBotScore) || 0
  const webdriver = Boolean(ctx.webdriver)
  const headless = Boolean(ctx.headless)
  const noLanguages = Boolean(ctx.noLanguages)
  const humanInput = Boolean(ctx.humanInput)
  const botChecked = Boolean(ctx.botChecked)

  const uaCheck = detectBotUserAgent(userAgent)

  // 1. Hard / Confirmed bot signals (work on any profile)
  if (ctx.explicitBot || /^bot[_:-]/i.test(key)) {
    confirmed = true
    score = Math.max(score, 100)
    reasons.push('Bot profile')
  }
  if (uaCheck.matched) {
    confirmed = true
    score = Math.max(score, 95)
    reasons.push(`Bot UA: ${uaCheck.label}`)
  }
  if (cfVerifiedBot) {
    confirmed = true
    score = Math.max(score, 95)
    reasons.push('Cloudflare verified bot')
  }
  if (webdriver) {
    confirmed = true
    score = Math.max(score, 92)
    reasons.push('navigator.webdriver')
  }
  if (headless) {
    confirmed = true
    score = Math.max(score, 90)
    reasons.push('Headless browser')
  }
  if (automationFlags > 0) {
    confirmed = true
    score = Math.max(score, 85)
    reasons.push('Flagged automation')
  }
  if (!hasAccount && matches === 0 && cfBotScore >= 1 && cfBotScore <= 25) {
    confirmed = true
    score = Math.max(score, 88)
    reasons.push(`CF bot score ${cfBotScore}/99`)
  }

  if (confirmed) {
    return {
      isBot: true,
      botStatus: 'bot',
      botLabel: 'BOT',
      botScore: Math.min(100, score),
      botReasons: reasons,
      botSummary: reasons.join(' · ')
    }
  }

  // 2. Real human fast-path: registered accounts or active/interactive guests are normal humans
  const hasRealActivity =
    hasAccount ||
    matches > 0 ||
    gameplaySec > 0 ||
    queueSec > 0 ||
    interactiveEventsCount > 0 ||
    humanInput

  if (hasRealActivity) {
    return {
      isBot: false,
      botStatus: 'human',
      botLabel: '',
      botScore: 0,
      botReasons: [],
      botSummary: ''
    }
  }

  // 3. Suspected bot heuristics for 0-match, 0-interaction Guests (catches crawlers & historical guest bots)
  const softReasons = []
  let softScore = 0

  if (isDatacenterAsn(asnOrg)) {
    softScore += 55
    softReasons.push(`Datacenter network (${asnOrg})`)
  }
  if (noLanguages) {
    softScore += 45
    softReasons.push('Empty browser languages')
  }
  if (sessionsCount === 0 && totalEventsCount === 0 && playtimeSec === 0) {
    softScore += 55
    softReasons.push('No browser session or events')
  }
  if (sessionsCount > 0 && avgFps === 0 && playtimeSec <= 10) {
    const linuxOrUnknownOs = os === 'Linux' || os === 'Other' || os === 'Unknown' || os === ''
    const otherOrUnknownBrowser = browser === 'Other' || browser === 'Unknown' || browser === ''
    const headlessViewport = /^800x600(@|$)/.test(screen)
    if (headlessViewport) {
      softScore += 55
      softReasons.push(`Headless viewport (${screen}) with 0 FPS`)
    } else if (otherOrUnknownBrowser) {
      softScore += 50
      softReasons.push(`Unrecognized browser (${browser || 'none'}) with 0 FPS`)
    } else if (linuxOrUnknownOs) {
      softScore += 50
      softReasons.push(`Headless pattern (${os || 'Unknown'}/${browser || 'Unknown'}, 0 FPS)`)
    } else if (botChecked && !humanInput && playtimeSec <= 2) {
      softScore += 50
      softReasons.push('Instant 0-FPS bounce with no input')
    }
  }
  if (cfBotScore >= 26 && cfBotScore <= 40) {
    softScore += 35
    softReasons.push(`Low CF trust score (${cfBotScore}/99)`)
  }

  if (softScore >= 50) {
    softReasons.push('0 matches & no interaction')
    return {
      isBot: true,
      botStatus: 'suspected',
      botLabel: 'LIKELY BOT',
      botScore: Math.min(84, softScore),
      botReasons: softReasons,
      botSummary: softReasons.join(' · ')
    }
  }

  return {
    isBot: false,
    botStatus: 'human',
    botLabel: '',
    botScore: softScore,
    botReasons: softReasons,
    botSummary: ''
  }
}
