import { TensionScore } from './tension-score.js'

// Noise pitch, transient length, low tone and tail for each family.
const shotVoices = {
  'Main rifle': [2900, 0.105, 168, 46, 0.17],
  Sidearm: [4300, 0.075, 220, 70, 0.12],
  SMG: [3650, 0.061, 197, 65, 0.095],
  'Semi-auto': [3250, 0.087, 158, 60, 0.145],
  Sniper: [1950, 0.18, 127, 32, 0.31]
}

export class ArenaAudio {
  constructor() {
    try {
      this.muted = localStorage.getItem('nightshift.drydock.mute') === '1'
    } catch {
      this.muted = false
    }
    this.score = new TensionScore()
    this.score.setMuted(this.muted)
  }
  get musicEnabled() {
    return this.score.active
  }
  get trackTitle() {
    return this.score.track.title
  }
  unlock() {
    if (this.muted) return
    try {
      this.ctx ||= new (window.AudioContext || window.webkitAudioContext)()
      this.score.attach(this.ctx)
      if (this.ctx.state === 'suspended') {
        this.ctx
          .resume()
          .then(() => this.score.applyLevel())
          .catch(() => {})
      } else {
        this.score.applyLevel()
      }
    } catch {
      /* Audio is optional. */
    }
  }
  toggle() {
    this.muted = !this.muted
    try {
      localStorage.setItem('nightshift.drydock.mute', this.muted ? '1' : '0')
    } catch {}
    this.score.setMuted(this.muted)
    this.unlock()
  }
  toggleMusic() {
    if (!this.musicEnabled) {
      if (this.muted) {
        this.muted = false
        try {
          localStorage.setItem('nightshift.drydock.mute', '0')
        } catch {}
        this.score.setMuted(false)
      }
      this.score.setEnabled(true)
      this.unlock()
      return true
    }
    this.score.setEnabled(false)
    return false
  }
  nextTrack() {
    if (this.muted) {
      this.muted = false
      try {
        localStorage.setItem('nightshift.drydock.mute', '0')
      } catch {}
      this.score.setMuted(false)
    }
    this.score.setEnabled(true)
    const tr = this.score.next()
    this.unlock()
    return tr
  }
  updateMusic(state) {
    this.score.update(state)
  }
  roundSting(won) {
    this.score.roundSting(won)
  }
  boatEngine(throttle) {
    const c = this.ctx
    if (!throttle || this.muted || c?.state !== 'running') {
      if (this.engine) {
        const { motor, gain } = this.engine
        gain.gain.setTargetAtTime(0, c.currentTime, 0.04)
        motor.stop(c.currentTime + 0.2)
        this.engine = null
      }
      return
    }
    if (!this.engine) {
      const motor = c.createOscillator(),
        filter = c.createBiquadFilter(),
        gain = c.createGain()
      motor.type = 'sawtooth'
      filter.type = 'lowpass'
      filter.frequency.value = 195
      gain.gain.value = 0
      motor.connect(filter).connect(gain).connect(c.destination)
      motor.onended = () => {
        motor.disconnect()
        filter.disconnect()
        gain.disconnect()
      }
      motor.start()
      this.engine = { motor, gain }
    }
    const t = c.currentTime
    this.engine.motor.frequency.setTargetAtTime(
      40 + throttle * 22 + Math.sin(t * 8) * 0.85,
      t,
      0.09
    )
    this.engine.gain.gain.setTargetAtTime(0.043 * throttle, t, 0.12)
  }
  heliRotor(rpm, aboard = false) {
    const c = this.ctx
    if (!rpm || this.muted || c?.state !== 'running') {
      if (this.rotor) {
        const { motor, lfo, gain } = this.rotor
        gain.gain.setTargetAtTime(0, c.currentTime, 0.05)
        motor.stop(c.currentTime + 0.25)
        lfo.stop(c.currentTime + 0.25)
        this.rotor = null
      }
      return
    }
    if (!this.rotor) {
      const motor = c.createOscillator(),
        lfo = c.createOscillator(),
        lfoGain = c.createGain(),
        filter = c.createBiquadFilter(),
        gain = c.createGain()
      motor.type = 'sawtooth'
      filter.type = 'lowpass'
      filter.frequency.value = 115
      lfo.type = 'sine'
      lfo.frequency.value = 14
      lfoGain.gain.value = 0.008
      gain.gain.value = 0
      lfo.connect(lfoGain).connect(gain.gain)
      motor.connect(filter).connect(gain).connect(c.destination)
      motor.onended = () => {
        motor.disconnect()
        lfo.disconnect()
        lfoGain.disconnect()
        filter.disconnect()
        gain.disconnect()
      }
      motor.start()
      lfo.start()
      this.rotor = { motor, lfo, gain }
    }
    const t = c.currentTime
    this.rotor.motor.frequency.setTargetAtTime(28 + rpm * 24, t, 0.08)
    this.rotor.lfo.frequency.setTargetAtTime(8 + rpm * 10, t, 0.08)
    this.rotor.gain.gain.setTargetAtTime((aboard ? 0.024 : 0.012) * rpm, t, 0.1)
  }
  play(kind, remote = false) {
    const c = this.ctx
    if (this.muted || c?.state !== 'running') return
    const t = c.currentTime,
      level = remote ? 0.3 : 1
    const tone = (offset, length, start, end, amount, wave = 'sine') => {
      const osc = c.createOscillator(),
        envelope = c.createGain(),
        at = t + offset
      osc.type = wave
      osc.frequency.setValueAtTime(start, at)
      osc.frequency.exponentialRampToValueAtTime(end, at + length)
      envelope.gain.setValueAtTime(0.0001, at)
      envelope.gain.exponentialRampToValueAtTime(amount * level, at + 0.003)
      envelope.gain.exponentialRampToValueAtTime(0.0001, at + length)
      osc.connect(envelope).connect(c.destination)
      osc.start(at)
      osc.stop(at + length + 0.003)
    }
    if (shotVoices[kind]) {
      const [pitch, attack, start, end, tail] = shotVoices[kind]
      if (!this.noise) {
        this.noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.24), c.sampleRate)
        const data = this.noise.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      const burst = (offset, length, hz, amount) => {
        const noise = c.createBufferSource(),
          filter = c.createBiquadFilter(),
          env = c.createGain(),
          at = t + offset
        noise.buffer = this.noise
        filter.type = 'bandpass'
        filter.Q.value = 0.64
        filter.frequency.setValueAtTime(hz, at)
        filter.frequency.exponentialRampToValueAtTime(hz * 0.31, at + length)
        env.gain.setValueAtTime(amount * level, at)
        env.gain.exponentialRampToValueAtTime(0.0001, at + length)
        noise.connect(filter).connect(env).connect(c.destination)
        noise.start(at)
        noise.stop(at + length)
      }
      burst(0, attack, pitch, 0.45)
      tone(0, tail, start, end, 0.25, 'triangle')
      burst(0.037, 0.035, 4800, 0.085)
      burst(tail * 0.5, Math.min(0.23, tail * 0.8), pitch * 0.42, 0.07)
    } else if (kind === 'harbor horn') {
      tone(0, 0.72, 132, 129, 0.115, 'sawtooth')
      tone(0.035, 0.79, 198, 194, 0.068, 'triangle')
    } else if (kind === 'bomb-beep') {
      tone(0, 0.075, 1180, 1180, 0.09, 'square')
    } else if (kind === 'bomb-blast') {
      tone(0, 0.95, 115, 24, 0.34, 'sawtooth')
      tone(0.04, 0.72, 72, 18, 0.28, 'triangle')
    } else if (kind === 'head') {
      tone(0, 0.09, 1280, 1760, 0.12)
      tone(0.042, 0.12, 1890, 2350, 0.075)
    } else if (kind === 'hit') tone(0, 0.085, 770, 1030, 0.11)
    else if (kind === 'hurt') tone(0, 0.16, 126, 46, 0.19, 'triangle')
    else tone(0, 0.14, 530, 745, 0.1)
  }
}
