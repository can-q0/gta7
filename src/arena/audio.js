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
    if (kind === 'carbine' || kind === 'pistol') {
      const rifle = kind === 'carbine'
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
      burst(0, rifle ? 0.105 : 0.075, rifle ? 2900 : 4300, rifle ? 0.49 : 0.38)
      tone(0, rifle ? 0.17 : 0.12, rifle ? 168 : 220, rifle ? 46 : 70, 0.25, 'triangle')
      burst(0.037, 0.035, 4800, 0.085)
      burst(0.082, 0.135, 1200, 0.07)
    } else if (kind === 'head') {
      tone(0, 0.09, 1280, 1760, 0.12)
      tone(0.042, 0.12, 1890, 2350, 0.075)
    } else if (kind === 'hit') tone(0, 0.085, 770, 1030, 0.11)
    else if (kind === 'hurt') tone(0, 0.16, 126, 46, 0.19, 'triangle')
    else tone(0, 0.14, 530, 745, 0.1)
  }
}
