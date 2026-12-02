export const tracks = [
  {
    title: 'Ultraviolet',
    artist: 'LUX VECTOR',
    bpm: 126,
    root: 130.813,
    bass: [0, 0, 3, -2],
    lead: [7, 12, 15, 10, 7, 3, 5, 10],
    color: '#fa42ac',
  },
  {
    title: 'Chrome Mirage',
    artist: 'MIDNIGHT ARRAY',
    bpm: 118,
    root: 110,
    bass: [0, -2, 3, 5],
    lead: [12, 7, 10, 7, 5, 12, 15, 10],
    color: '#00dfce',
  },
  {
    title: 'Redline',
    artist: 'ION THEORY',
    bpm: 136,
    root: 146.832,
    bass: [0, 3, 0, 5],
    lead: [0, 7, 12, 3, 10, 7, 15, 12],
    color: '#ff8147',
  },
]
const freq = (root, semitones) => root * 2 ** (semitones / 12)

export class Soundtrack {
  constructor(track = 0) {
    this.index = track
    this.beat = 0
    this.dropBeat = null
    this.enabled = false
    this.paused = false
    this.outside = false
    this.step = 0
    this.volume = 0.52
  }
  get track() {
    return tracks[this.index]
  }
  advance(dt) {
    if (!this.paused) this.beat += (dt * this.track.bpm) / 60
  }
  open() {
    if (this.ctx) return
    const ctx = (this.ctx = new (window.AudioContext || window.webkitAudioContext)())
    this.mix = ctx.createBiquadFilter()
    this.mix.type = 'lowpass'
    this.gain = ctx.createGain()
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -17
    comp.ratio.value = 4
    this.mix.connect(comp).connect(this.gain).connect(ctx.destination)
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 0.4, ctx.sampleRate)
    const data = this.noise.getChannelData(0)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    this.timer = setInterval(() => this.schedule(), 35)
    this.level()
  }
  level() {
    if (!this.ctx) return
    this.gain.gain.setTargetAtTime(
      this.enabled && !this.paused ? this.volume * 0.6 : 0,
      this.ctx.currentTime,
      0.04
    )
    this.mix.frequency.setTargetAtTime(this.outside ? 1050 : 14500, this.ctx.currentTime, 0.14)
  }
  enable(on) {
    if (on) {
      try {
        this.open()
        this.ctx.resume().catch(() => {})
      } catch {
        return false
      }
    }
    this.enabled = on
    this.sync()
    this.level()
    return this.enabled
  }
  sync() {
    if (!this.ctx) return
    const fractional = this.beat * 4
    this.step = Math.ceil(fractional)
    this.next = this.ctx.currentTime + ((this.step - fractional) * 15) / this.track.bpm + 0.014
  }
  choose(index) {
    this.index = (index + tracks.length) % tracks.length
    this.beat = 0
    this.dropBeat = null
    this.sync()
  }
  tone(t, duration, f, type, vol, cutoff = 0, endFreq = 0) {
    const ctx = this.ctx
    const o = ctx.createOscillator(),
      env = ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(f, t)
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + duration * 0.76)
    env.gain.setValueAtTime(0.0001, t)
    env.gain.exponentialRampToValueAtTime(vol, t + 0.006)
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    if (cutoff) {
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.setValueAtTime(cutoff, t)
      filter.frequency.exponentialRampToValueAtTime(Math.max(f * 0.9, 110), t + duration)
      o.connect(filter).connect(env)
    } else o.connect(env)
    env.connect(this.mix)
    o.start(t)
    o.stop(t + duration + 0.01)
  }
  hat(t, duration, highpass, volume) {
    const ctx = this.ctx,
      n = ctx.createBufferSource(),
      f = ctx.createBiquadFilter(),
      env = ctx.createGain()
    n.buffer = this.noise
    f.type = 'highpass'
    f.frequency.value = highpass
    env.gain.setValueAtTime(volume, t)
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    n.connect(f).connect(env).connect(this.mix)
    n.start(t)
    n.stop(t + duration)
  }
  schedule() {
    if (!this.enabled || this.paused || this.ctx?.state !== 'running') return
    if (this.next < this.ctx.currentTime) this.sync()
    const tr = this.track,
      div = 15 / tr.bpm
    while (this.next < this.ctx.currentTime + 0.13) {
      const s = this.step % 16,
        bar = Math.floor(this.step / 16)
      const t = this.next,
        root = freq(tr.root, tr.bass[bar % 4])
      if (!this.outside && this.dropBeat != null) {
        const offset = this.step - this.dropBeat * 4
        if (offset >= -16 && offset < 0) {
          // The snare roll doubles twice before the downbeat.
          const spacing = offset < -8 ? 4 : offset < -4 ? 2 : 1
          if (offset % spacing === 0) this.hat(t, 0.1, 850 + (16 + offset) * 155, 0.16)
          if (offset === -4) this.tone(t, div * 3.5, tr.root * 2, 'sawtooth', 0.09, 2100, tr.root * 8)
        }
        if (offset === 0) {
          this.tone(t, 0.85, tr.root, 'sine', 0.88, 0, tr.root / 3)
          this.hat(t, 0.38, 3100, 0.31)
        }
      }
      if (s % 4 === 0) this.tone(t, 0.29, 145, 'sine', 0.88, 0, 43)
      if (s === 4 || s === 12) {
        this.hat(t, 0.13, 1150, 0.25)
        this.hat(t + 0.013, 0.095, 1900, 0.2)
      }
      if (s % 4 === 2) this.hat(t, s === 14 ? 0.15 : 0.07, 7200, 0.17)
      else if ((s + bar) % 4 === 1) this.hat(t, 0.04, 9200, 0.07)
      if ([2, 6, 9, 10, 14].includes(s)) this.tone(t, div * 1.65, root / 2, 'sawtooth', 0.21, 620)
      if (s === 2 || s === 10) {
        for (const note of [0, 3, 7, 10])
          this.tone(t, div * 3, freq(root, note + 12), 'triangle', 0.048, 2100)
      }
      if ((s + (bar % 2)) % (this.index === 2 ? 2 : 4) === 0) {
        const n = tr.lead[(Math.floor(this.step / 4) + bar) % tr.lead.length]
        this.tone(t, 0.21, freq(tr.root, n + 12), 'triangle', 0.105, 2600)
        this.tone(t + div * 1.5, 0.19, freq(tr.root, n + 12), 'sine', 0.029)
      }
      this.next += div
      this.step++
    }
  }
  motor(speed) {
    const ctx = this.ctx
    if (!ctx) return
    if (speed === null || !this.enabled) {
      if (this.engine) {
        this.engine.osc.stop()
        this.engine = null
      }
      return
    }
    if (!this.engine) {
      const osc = ctx.createOscillator(),
        filter = ctx.createBiquadFilter(),
        env = ctx.createGain()
      osc.type = 'sawtooth'
      filter.type = 'lowpass'
      env.gain.value = 0.105
      osc.connect(filter).connect(env).connect(this.mix)
      osc.start()
      osc.onended = () => {
        osc.disconnect()
        filter.disconnect()
        env.disconnect()
      }
      this.engine = { osc, filter }
    }
    const rev = Math.abs(speed)
    this.engine.osc.frequency.setTargetAtTime(37 + rev * 3.35, ctx.currentTime, 0.09)
    this.engine.filter.frequency.setTargetAtTime(180 + rev * 18, ctx.currentTime, 0.12)
  }
  cue(kind) {
    if (!this.enabled || !this.ctx || this.paused) return
    const t = this.ctx.currentTime + 0.01
    if (['pulse', 'ion', 'nova', 'tag'].includes(kind)) {
      const freq = { pulse: 830, ion: 1040, nova: 340, tag: 1210 }[kind]
      this.tone(
        t,
        kind === 'nova' ? 0.29 : 0.13,
        freq,
        'triangle',
        0.18,
        2400,
        kind === 'tag' ? freq * 1.45 : freq * 0.31
      )
    } else if (kind === 'clap') {
      this.hat(t, 0.068, 1050, 0.4)
      this.tone(t, 0.052, 245, 'triangle', 0.17, 1200, 130)
    } else if (kind === 'cheer') {
      for (const [i, n] of [270, 335, 417].entries())
        this.tone(t + i * 0.047, 0.43, n, 'triangle', 0.085, 1550, n * 1.48)
      this.hat(t, 0.3, 850, 0.11)
    } else if (kind === 'horn') {
      this.tone(t, 0.28, 235, 'sawtooth', 0.19, 1300)
      this.tone(t, 0.28, 296, 'sawtooth', 0.16, 1400)
    } else if (kind === 'card') this.hat(t, 0.075, 1400, 0.24)
    else
      for (const [i, n] of (kind === 'win' ? [0, 4, 7, 12] : [0, 7]).entries())
        this.tone(t + 0.065 * i, 0.18, freq(440, n), 'sine', 0.105)
  }
  setPaused(paused) {
    this.paused = paused
    this.sync()
    this.level()
  }
  place(outside) {
    this.outside = outside
    this.level()
  }
}
