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
  }
  unlock() {
    if (this.muted) return
    try {
      this.ctx ||= new (window.AudioContext || window.webkitAudioContext)()
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {})
    } catch {
      /* Audio is optional. */
    }
  }
  toggle() {
    this.muted = !this.muted
    try {
      localStorage.setItem('nightshift.drydock.mute', this.muted ? '1' : '0')
    } catch {}
    this.unlock()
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
    } else if (kind === 'head') {
      tone(0, 0.09, 1280, 1760, 0.12)
      tone(0.042, 0.12, 1890, 2350, 0.075)
    } else if (kind === 'hit') tone(0, 0.085, 770, 1030, 0.11)
    else if (kind === 'hurt') tone(0, 0.16, 126, 46, 0.19, 'triangle')
    else tone(0, 0.14, 530, 745, 0.1)
  }
}
