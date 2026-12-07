// Adaptive cinematic tension soundtrack for Port Calder Arena.
// Pure Web Audio synthesis (analog Phrygian bass, ticking clock percussion,
// war drums, detuned brass swells, formant-filtered dark choir) + subtle
// radio-squelch spoken tactical words on high-tension transitions.

export const TENSION_TRACKS = [
  {
    id: 'protocol-zero',
    title: 'Protocol Zero',
    bpm: 114,
    criticalBpm: 132,
    root: 73.416, // D2 — dark D Phrygian
    bass: [0, 0, 1, 0, -2, 0, 3, 1],
    arp: [0, 1, 7, 8, 7, 1, 0, 5],
    chords: [
      [0, 7, 13], // D - A - Eb (Phrygian tension)
      [1, 8, 12], // Eb - Bb - D
      [-2, 5, 12], // C - G - D
      [-5, 0, 7] // A - D - A
    ],
    choirVowels: ['oh', 'ah', 'oo', 'ah'],
    cues: {
      infil: 'Protocol zero. Stay sharp.',
      combat: 'Weapons hot. Watch every angle.',
      bomb: 'Charge is live. Move to extraction.',
      clutch: 'Last one standing. Hold your nerve.',
      extract: 'Airspace clear. Pull out.'
    }
  },
  {
    id: 'dead-drop',
    title: 'Dead Drop',
    bpm: 106,
    criticalBpm: 126,
    root: 92.499, // F#2 — stalking F# minor / Locrian noir
    bass: [0, 0, -2, 0, 1, 0, -4, -2],
    arp: [0, 3, 6, 7, 6, 3, 1, 0],
    chords: [
      [0, 6, 12], // F# - C (tritone) - F#
      [1, 7, 12], // G - C# - F#
      [-2, 5, 10], // E - B - E
      [-4, 3, 7] // D - A - C#
    ],
    choirVowels: ['oo', 'oh', 'ah', 'oo'],
    cues: {
      infil: 'Eyes up. Target compound ahead.',
      combat: 'Stay low. Clear the corners.',
      bomb: 'Clock is bleeding. Move now.',
      clutch: 'No backup. Finish it.',
      extract: 'Bird is clear. Leave the zone.'
    }
  },
  {
    id: 'airspace-critical',
    title: 'Airspace Critical',
    bpm: 122,
    criticalBpm: 140,
    root: 65.406, // C2 — urgent C Phrygian Dominant extraction rush
    bass: [0, 1, 0, 0, 4, 1, 0, -2],
    arp: [0, 1, 4, 7, 8, 7, 4, 1],
    chords: [
      [0, 7, 13], // C - G - Db
      [1, 7, 12], // Db - G - C
      [4, 8, 12], // E - Ab - C
      [-2, 5, 12] // Bb - F - C
    ],
    choirVowels: ['ah', 'oh', 'ah', 'oo'],
    cues: {
      infil: 'Inbound hot. Watch the rooftops.',
      combat: 'Contact ahead. Push the line.',
      bomb: 'Core is armed. Thirty seconds. Move.',
      clutch: 'Final stand. Don’t blink.',
      extract: 'Extraction window open. Fly out.'
    }
  }
]

// Human vowel formant centers [F1, F2, F3] in Hz for eerie dark choir synthesis.
const VOWEL_FORMANTS = {
  ah: [660, 1120, 2450],
  oh: [500, 820, 2380],
  oo: [310, 860, 2240]
}

const semi = (root, n) => root * 2 ** (n / 12)

export function classifyTension(match, me, now, playing) {
  if (!playing || !match) return { mode: 'lobby', urgency: 0, cue: null }
  if (match.phase === 'result' || match.phase === 'finished') {
    return { mode: 'result', urgency: 0.2, cue: null }
  }
  const bomb =
    match.map === 'blacktop' || match.map === 'alpine' || match.map === 'blackwater' ? match.bomb : null
  if (bomb?.state === 'planted') {
    const left = Math.max(0, ((bomb.detonateAt || now) - now) / 1000)
    const urgency = Math.min(1, Math.max(0.35, 1 - left / 35))
    return {
      mode: 'critical',
      urgency,
      cue: match.heli?.extracted ? 'extract' : 'bomb'
    }
  }
  if (match.phase === 'countdown') {
    return {
      mode: 'approach',
      urgency: match.map === 'alpine' || match.map === 'blackwater' ? 0.36 : 0.3,
      cue: 'infil'
    }
  }
  if (match.phase === 'live') {
    // Check if local player is still airborne in helicopter or inbound on boat
    const airborne = match.map === 'blacktop' && me?.inHeli && !match.heli?.landed
    const boatRide = match.map === 'breakwater' && me?.riding
    const timeLeft = match.until ? Math.max(0, (match.until - now) / 1000) : 60
    const myAlive = me
      ? match.players.filter((p) => p.team === me.team && p.hp > 0).length
      : 2
    const foeAlive = me
      ? match.players.filter((p) => p.team !== me.team && p.hp > 0).length
      : 2
    const clutch = !!me?.hp && myAlive === 1 && foeAlive >= 1 && match.players.length >= 4
    if (timeLeft <= 20 || clutch) {
      const urgency = clutch
        ? Math.max(0.7, 1 - timeLeft / 45)
        : Math.min(1, Math.max(0.45, 1 - timeLeft / 20))
      return {
        mode: 'critical',
        urgency,
        cue: clutch ? 'clutch' : null
      }
    }
    if (airborne || boatRide) {
      return { mode: 'approach', urgency: 0.42, cue: 'infil' }
    }
    return { mode: 'combat', urgency: 0.52, cue: 'combat' }
  }
  return { mode: 'lobby', urgency: 0, cue: null }
}

export class TensionScore {
  constructor() {
    this.ctx = null
    this.enabled = true
    this.muted = false
    this.index = 0
    this.mode = 'lobby'
    this.urgency = 0
    this.step = 0
    this.nextAt = 0
    this.timer = null
    this.lastSpeechAt = 0
    this.lastCueKey = ''
    this.drone = null
    this.riser = null
    this.noise = null
    try {
      const savedOn = localStorage.getItem('nightshift.arena.music')
      if (savedOn === '0') this.enabled = false
      const savedIdx = Number(localStorage.getItem('nightshift.arena.track'))
      if (Number.isInteger(savedIdx) && savedIdx >= 0 && savedIdx < TENSION_TRACKS.length)
        this.index = savedIdx
    } catch {
      /* Storage optional. */
    }
  }

  get track() {
    return TENSION_TRACKS[this.index]
  }

  get active() {
    return this.enabled && !this.muted
  }

  attach(ctx) {
    if (!ctx || this.ctx === ctx) return
    this.ctx = ctx
    // Build dark cinematic master bus: dynamic lowpass + dotted echo bus + glue compressor
    this.filter = ctx.createBiquadFilter()
    this.filter.type = 'lowpass'
    this.filter.frequency.value = 3200
    this.filter.Q.value = 0.75

    this.delay = ctx.createDelay(1.2)
    this.delay.delayTime.value = 0.37
    this.delayTone = ctx.createBiquadFilter()
    this.delayTone.type = 'lowpass'
    this.delayTone.frequency.value = 2600
    this.delayFeedback = ctx.createGain()
    this.delayFeedback.gain.value = 0.36
    this.delayWet = ctx.createGain()
    this.delayWet.gain.value = 0.32

    this.comp = ctx.createDynamicsCompressor()
    this.comp.threshold.value = -14
    this.comp.ratio.value = 3.2

    this.master = ctx.createGain()
    this.master.gain.value = 0

    this.filter.connect(this.comp)
    this.filter.connect(this.delay)
    this.delay.connect(this.delayTone).connect(this.delayFeedback).connect(this.delay)
    this.delayTone.connect(this.delayWet).connect(this.comp)
    this.comp.connect(this.master).connect(ctx.destination)

    // Pre-generate white noise buffer for ticking clock, snare & radio squelch
    this.noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.4), ctx.sampleRate)
    const buf = this.noise.getChannelData(0)
    for (let i = 0; i < buf.length; i++) buf[i] = Math.random() * 2 - 1

    this.startDrone()
    this.nextAt = ctx.currentTime + 0.04
    this.timer = setInterval(() => this.schedule(), 35)
    ctx.addEventListener?.('statechange', () => {
      if (ctx.state === 'running') {
        this.nextAt = ctx.currentTime + 0.03
        this.applyLevel()
        this.schedule()
      }
    })
    this.applyLevel()
  }

  startDrone() {
    const c = this.ctx
    if (!c || this.drone) return
    const oscA = c.createOscillator(),
      oscB = c.createOscillator(),
      lfo = c.createOscillator(),
      lfoGain = c.createGain(),
      lp = c.createBiquadFilter(),
      gain = c.createGain()
    oscA.type = 'sawtooth'
    oscB.type = 'triangle'
    oscA.frequency.value = this.track.root * 0.5
    oscB.frequency.value = this.track.root * 0.749
    lp.type = 'lowpass'
    lp.frequency.value = 140
    lp.Q.value = 1.6
    lfo.type = 'sine'
    lfo.frequency.value = 0.16
    lfoGain.gain.value = 55
    lfo.connect(lfoGain).connect(lp.frequency)
    gain.gain.value = 0.16
    oscA.connect(lp)
    oscB.connect(lp)
    lp.connect(gain).connect(this.filter)
    oscA.start()
    oscB.start()
    lfo.start()
    this.drone = { oscA, oscB, lfo, lp, gain }

    // Continuous tension string riser (audible only in critical mode)
    const rOsc = c.createOscillator(),
      rOsc2 = c.createOscillator(),
      rBand = c.createBiquadFilter(),
      rGain = c.createGain()
    rOsc.type = 'sawtooth'
    rOsc2.type = 'sawtooth'
    rOsc.frequency.value = this.track.root * 4
    rOsc2.frequency.value = this.track.root * 4.02
    rBand.type = 'bandpass'
    rBand.frequency.value = 1350
    rBand.Q.value = 2.4
    rGain.gain.value = 0.0001
    rOsc.connect(rBand)
    rOsc2.connect(rBand)
    rBand.connect(rGain).connect(this.filter)
    rOsc.start()
    rOsc2.start()
    this.riser = { rOsc, rOsc2, rBand, rGain }
  }

  setMuted(muted) {
    this.muted = !!muted
    if (this.muted) this.cancelSpeech()
    this.applyLevel()
  }

  setEnabled(on) {
    this.enabled = !!on
    try {
      localStorage.setItem('nightshift.arena.music', this.enabled ? '1' : '0')
    } catch {}
    if (!this.enabled) {
      this.cancelSpeech()
    } else if (this.ctx) {
      this.nextAt = this.ctx.currentTime + 0.03
    }
    this.applyLevel()
    if (this.active && this.ctx?.state === 'running') this.schedule()
    return this.enabled
  }

  toggleEnabled() {
    return this.setEnabled(!this.enabled)
  }

  next() {
    this.index = (this.index + 1) % TENSION_TRACKS.length
    this.step = 0
    this.lastCueKey = ''
    try {
      localStorage.setItem('nightshift.arena.track', String(this.index))
    } catch {}
    if (this.ctx) {
      this.nextAt = this.ctx.currentTime + 0.05
      this.retuneDrone()
      if (this.active && this.ctx.state === 'running') {
        this.radioSquelch(this.ctx.currentTime + 0.02)
      }
    }
    return this.track
  }

  retuneDrone() {
    if (!this.ctx || !this.drone) return
    const t = this.ctx.currentTime
    const root = this.track.root
    this.drone.oscA.frequency.setTargetAtTime(root * 0.5, t, 0.25)
    this.drone.oscB.frequency.setTargetAtTime(root * 0.749, t, 0.25)
    if (this.delay) {
      const bpm = this.mode === 'critical' ? this.track.criticalBpm : this.track.bpm
      this.delay.delayTime.setTargetAtTime((60 / bpm) * 0.75, t, 0.2)
    }
  }

  applyLevel() {
    const c = this.ctx
    if (!c || !this.master) return
    const t = c.currentTime
    if (!this.active || c.state !== 'running') {
      this.master.gain.setTargetAtTime(0, t, 0.06)
      return
    }
    const targetGain =
      this.mode === 'critical'
        ? 0.56
        : this.mode === 'combat'
          ? 0.48
          : this.mode === 'approach'
            ? 0.46
            : this.mode === 'result'
              ? 0.36
              : 0.34
    const cutoff =
      this.mode === 'critical'
        ? 9000 + this.urgency * 4500
        : this.mode === 'combat'
          ? 7600
          : this.mode === 'approach'
            ? 5600
            : 2600
    this.master.gain.setTargetAtTime(targetGain, t, 0.1)
    this.filter.frequency.setTargetAtTime(cutoff, t, 0.16)
    if (this.drone) {
      const droneVol = this.mode === 'lobby' ? 0.26 : this.mode === 'critical' ? 0.32 : 0.22
      this.drone.gain.gain.setTargetAtTime(droneVol, t, 0.16)
    }
    if (this.riser) {
      const u = this.mode === 'critical' ? this.urgency : 0
      const base = this.track.root * 4 * (1 + u * 0.62)
      this.riser.rOsc.frequency.setTargetAtTime(base, t, 0.22)
      this.riser.rOsc2.frequency.setTargetAtTime(base * 1.009, t, 0.22)
      this.riser.rBand.frequency.setTargetAtTime(1100 + u * 2600, t, 0.2)
      this.riser.rGain.gain.setTargetAtTime(u > 0.15 ? 0.05 + u * 0.095 : 0.0001, t, 0.25)
    }
  }

  update(state) {
    if (!state) return
    const changedMode = state.mode !== this.mode
    this.mode = state.mode
    this.urgency = state.urgency || 0
    if (changedMode) this.retuneDrone()
    this.applyLevel()

    // Trigger spoken tactical tension phrase once per unique round/event cue
    if (state.cue && this.active && this.ctx?.state === 'running') {
      const key = `${state.round || 0}:${state.cue}:${this.index}`
      if (key !== this.lastCueKey) {
        this.lastCueKey = key
        this.speakCue(state.cue)
      }
    }
  }

  roundSting(won) {
    const c = this.ctx
    if (!c || !this.active || c.state !== 'running') return
    const t = c.currentTime + 0.02
    const root = this.track.root
    if (won) {
      this.brass(t, 1.45, root, 0.24)
      this.brass(t + 0.08, 1.35, semi(root, 7), 0.16)
      this.warDrum(t, 0.34)
    } else {
      this.brass(t, 1.55, semi(root, 1), 0.22)
      this.brass(t + 0.22, 1.6, semi(root, -2), 0.24)
      this.warDrum(t, 0.36)
    }
  }

  // --- Instrument Voices ---

  bassPulse(t, dur, hz, vol, accent = false) {
    const c = this.ctx
    const o1 = c.createOscillator(),
      o2 = c.createOscillator(),
      lp = c.createBiquadFilter(),
      env = c.createGain()
    o1.type = 'sawtooth'
    o2.type = 'triangle'
    o1.frequency.setValueAtTime(hz, t)
    o2.frequency.setValueAtTime(hz * 0.5, t)
    o1.detune.value = -5
    lp.type = 'lowpass'
    lp.Q.value = accent ? 3.8 : 2.1
    const peak = accent ? 1750 : 980
    lp.frequency.setValueAtTime(peak, t)
    lp.frequency.exponentialRampToValueAtTime(Math.max(120, hz * 1.8), t + dur)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(vol, t + 0.008)
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o1.connect(lp)
    o2.connect(lp)
    lp.connect(env).connect(this.filter)
    o1.start(t)
    o2.start(t)
    o1.stop(t + dur + 0.02)
    o2.stop(t + dur + 0.02)
  }

  warDrum(t, vol = 0.68) {
    const c = this.ctx
    const osc = c.createOscillator(),
      env = c.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(148, t)
    osc.frequency.exponentialRampToValueAtTime(42, t + 0.24)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(vol, t + 0.004)
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
    osc.connect(env).connect(this.filter)
    osc.start(t)
    osc.stop(t + 0.32)

    // Layered low-mid drum skin impact
    const n = c.createBufferSource(),
      lp = c.createBiquadFilter(),
      ne = c.createGain()
    n.buffer = this.noise
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(760, t)
    lp.frequency.exponentialRampToValueAtTime(140, t + 0.15)
    ne.gain.setValueAtTime(vol * 0.45, t)
    ne.gain.exponentialRampToValueAtTime(0.0001, t + 0.15)
    n.connect(lp).connect(ne).connect(this.filter)
    n.start(t)
    n.stop(t + 0.16)
  }

  tickClock(t, accent = false, vol = 0.12) {
    const c = this.ctx
    const n = c.createBufferSource(),
      bp = c.createBiquadFilter(),
      env = c.createGain()
    n.buffer = this.noise
    bp.type = 'bandpass'
    bp.frequency.value = accent ? 4100 : 2550
    bp.Q.value = accent ? 4.5 : 3.2
    const dur = accent ? 0.028 : 0.018
    env.gain.setValueAtTime(vol, t)
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    n.connect(bp).connect(env).connect(this.filter)
    n.start(t)
    n.stop(t + dur + 0.005)
  }

  snareHit(t, vol = 0.18) {
    const c = this.ctx
    const n = c.createBufferSource(),
      hp = c.createBiquadFilter(),
      env = c.createGain()
    n.buffer = this.noise
    hp.type = 'bandpass'
    hp.frequency.value = 1480
    hp.Q.value = 1.1
    env.gain.setValueAtTime(vol, t)
    env.gain.exponentialRampToValueAtTime(0.0001, t + 0.13)
    n.connect(hp).connect(env).connect(this.filter)
    n.start(t)
    n.stop(t + 0.14)
  }

  brass(t, dur, hz, vol = 0.14) {
    const c = this.ctx
    const lp = c.createBiquadFilter(),
      env = c.createGain()
    lp.type = 'lowpass'
    lp.Q.value = 1.4
    lp.frequency.setValueAtTime(160, t)
    lp.frequency.exponentialRampToValueAtTime(1280, t + Math.min(0.45, dur * 0.35))
    lp.frequency.exponentialRampToValueAtTime(210, t + dur)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(vol, t + 0.14)
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    lp.connect(env).connect(this.filter)
    for (const det of [-9, 0, 9]) {
      const o = c.createOscillator()
      o.type = 'sawtooth'
      o.frequency.setValueAtTime(hz, t)
      o.detune.value = det
      o.connect(lp)
      o.start(t)
      o.stop(t + dur + 0.04)
    }
  }

  // Formant-filtered eerie vocal choir chord (gives human cinematic tension everywhere!)
  choirChord(t, dur, notes, vowel = 'ah', vol = 0.2) {
    const c = this.ctx
    const formants = VOWEL_FORMANTS[vowel] || VOWEL_FORMANTS.ah
    const sum = c.createGain(),
      env = c.createGain()
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.45, dur * 0.34))
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    env.connect(this.filter)
    for (let i = 0; i < formants.length; i++) {
      const bp = c.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.value = formants[i]
      bp.Q.value = i === 0 ? 2.8 : i === 1 ? 3.8 : 4.8
      const g = c.createGain()
      g.gain.value = i === 0 ? 1 : i === 1 ? 0.75 : 0.42
      sum.connect(bp).connect(g).connect(env)
    }
    for (const hz of notes) {
      for (const det of [-6, 6]) {
        const o = c.createOscillator()
        o.type = 'sawtooth'
        o.frequency.setValueAtTime(hz, t)
        o.detune.value = det
        o.connect(sum)
        o.start(t)
        o.stop(t + dur + 0.06)
      }
    }
  }

  arpStab(t, dur, hz, vol = 0.085) {
    const c = this.ctx
    const o = c.createOscillator(),
      bp = c.createBiquadFilter(),
      env = c.createGain()
    o.type = 'triangle'
    o.frequency.setValueAtTime(hz, t)
    bp.type = 'lowpass'
    bp.frequency.setValueAtTime(2900, t)
    bp.frequency.exponentialRampToValueAtTime(520, t + dur)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(vol, t + 0.005)
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(bp).connect(env).connect(this.filter)
    o.start(t)
    o.stop(t + dur + 0.02)
  }

  radioSquelch(t) {
    const c = this.ctx
    if (!c || !this.noise) return
    const osc = c.createOscillator(),
      g = c.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(1420, t)
    osc.frequency.exponentialRampToValueAtTime(1180, t + 0.032)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(0.045, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.038)
    osc.connect(g).connect(c.destination)
    osc.start(t)
    osc.stop(t + 0.045)

    const n = c.createBufferSource(),
      bp = c.createBiquadFilter(),
      ng = c.createGain()
    n.buffer = this.noise
    bp.type = 'bandpass'
    bp.frequency.value = 2100
    bp.Q.value = 1.8
    ng.gain.setValueAtTime(0.04, t)
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.09)
    n.connect(bp).connect(ng).connect(c.destination)
    n.start(t)
    n.stop(t + 0.1)
  }

  speakCue(cueName) {
    const line = this.track.cues?.[cueName]
    if (!line || !this.active) return
    const nowMs = Date.now()
    if (nowMs - this.lastSpeechAt < 18000) return
    this.lastSpeechAt = nowMs
    if (this.ctx?.state === 'running') this.radioSquelch(this.ctx.currentTime + 0.01)
    try {
      const synth = typeof window !== 'undefined' ? window.speechSynthesis : null
      if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return
      synth.cancel()
      const utt = new SpeechSynthesisUtterance(line)
      utt.lang = 'en-US'
      utt.rate = 0.9
      utt.pitch = 0.74
      utt.volume = 0.42
      const voices = synth.getVoices?.() || []
      const pick =
        voices.find((v) => /en[-_](US|GB)/i.test(v.lang) && /(daniel|alex|samantha|google us|david)/i.test(v.name)) ||
        voices.find((v) => /en[-_](US|GB)/i.test(v.lang))
      if (pick) utt.voice = pick
      synth.speak(utt)
    } catch {
      /* Speech synthesis is optional. */
    }
  }

  cancelSpeech() {
    try {
      if (typeof window !== 'undefined' && window.speechSynthesis) window.speechSynthesis.cancel()
    } catch {}
  }

  // --- Step Sequencer ---

  schedule() {
    const c = this.ctx
    if (!c || !this.active || c.state !== 'running') return
    if (this.nextAt < c.currentTime - 0.1) this.nextAt = c.currentTime + 0.04
    const tr = this.track
    const bpm =
      this.mode === 'critical'
        ? tr.bpm + (tr.criticalBpm - tr.bpm) * (0.55 + this.urgency * 0.45)
        : this.mode === 'combat'
          ? tr.bpm + 6
          : this.mode === 'approach'
            ? tr.bpm
            : tr.bpm * 0.84
    const div = 15 / bpm // 16th note duration in seconds

    while (this.nextAt < c.currentTime + 0.14) {
      const s = this.step % 16
      const bar = Math.floor(this.step / 16)
      const t = this.nextAt
      const bassNote = semi(tr.root, tr.bass[bar % tr.bass.length])

      if (this.mode === 'lobby' || this.mode === 'result') {
        // Clear brooding stealth pulse, ticking suspense, dark bass & eerie choir
        if (s === 0 || (bar % 2 === 1 && s === 10)) this.warDrum(t, 0.48)
        if (s % 4 === 0 || s === 14) this.tickClock(t, s === 0, 0.19)
        if ([0, 4, 8, 12].includes(s)) {
          this.bassPulse(t, div * 1.9, bassNote, 0.28, s === 0)
        }
        if (s === 2 || s === 10) {
          const ping = semi(tr.root * 4, tr.arp[(Math.floor(this.step / 4) + bar) % tr.arp.length])
          this.arpStab(t, div * 2.6, ping, 0.14)
        }
        if (s === 0 && bar % 2 === 0) {
          const ci = Math.floor(bar / 2) % tr.chords.length
          const chord = tr.chords[ci].map((n) => semi(tr.root * 2, n))
          this.choirChord(t, div * 26, chord, tr.choirVowels[ci], 0.17)
        }
      } else {
        // Active tactical tension (approach, combat, critical)
        const critical = this.mode === 'critical'
        const combat = this.mode === 'combat' || critical

        // 1. Zimmer-style pocket-watch / tactical ticking 16th ostinato
        if (critical || s % 2 === 0 || s === 11 || s === 15) {
          this.tickClock(t, s % 4 === 0, critical ? 0.34 : 0.26)
        }

        // 2. Driving 16th-note analog Phrygian synth bass
        const bassPattern = critical
          ? [0, 2, 3, 4, 6, 8, 10, 11, 12, 14, 15]
          : combat
            ? [0, 2, 4, 6, 8, 10, 12, 14]
            : [0, 2, 4, 6, 8, 10, 12, 14]
        if (bassPattern.includes(s)) {
          const stepOffset = s === 6 || s === 14 ? 1 : s === 11 ? -2 : 0
          this.bassPulse(
            t,
            div * (critical ? 1.15 : 1.45),
            semi(bassNote, stepOffset),
            critical ? 0.44 : 0.36,
            s === 0 || s === 6 || s === 12
          )
        }

        // 3. War drums / heartbeat kick & dark metallic snare
        if (s === 0 || s === 10 || (critical && (s === 3 || s === 8 || s === 14))) {
          this.warDrum(t, s === 0 ? 0.74 : critical ? 0.58 : 0.5)
        }
        if ((combat || s === 12) && (s === 4 || s === 12)) {
          this.snareHit(t, critical ? 0.38 : 0.28)
        }

        // 4. Cinematic brass braaam swells on phrase downbeats
        if (s === 0 && bar % (critical ? 2 : 4) === 0) {
          this.brass(t, div * (critical ? 14 : 20), bassNote, critical ? 0.32 : 0.25)
        }

        // 5. Eerie dark formant choir pad holding minor-second tension chords
        if (s === 0 && bar % 2 === 0) {
          const ci = Math.floor(bar / 2) % tr.chords.length
          const notes = tr.chords[ci].map((n) => semi(tr.root * 2, n))
          this.choirChord(t, div * 26, notes, tr.choirVowels[ci], critical ? 0.24 : 0.19)
        }

        // 6. Iconic Phrygian suspense melody / arpeggio motif cutting through the mix
        if ((critical && s % 2 === 0) || s === 0 || s === 2 || s === 6 || s === 10 || s === 14) {
          const idx = (Math.floor(this.step / 2) + bar) % tr.arp.length
          const oct = critical && s % 4 === 2 ? 4 : 4
          const hz = semi(tr.root * oct, tr.arp[idx])
          this.arpStab(t, div * 1.8, hz, critical ? 0.22 : 0.16)
        }
      }

      this.nextAt += div
      this.step++
    }
  }
}
