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
    const shot = kind === 'carbine' || kind === 'pistol'
    const t = c.currentTime,
      osc = c.createOscillator(),
      vol = c.createGain()
    osc.type = shot ? 'triangle' : 'sine'
    const start = { carbine: 245, pistol: 370, hit: 880, round: 530, reload: 185 }[kind]
    osc.frequency.setValueAtTime(start, t)
    osc.frequency.exponentialRampToValueAtTime(shot ? 41 : start * 1.4, t + 0.1)
    vol.gain.setValueAtTime(remote ? 0.045 : 0.12, t)
    vol.gain.exponentialRampToValueAtTime(0.0001, t + 0.14)
    osc.connect(vol).connect(c.destination)
    osc.start(t)
    osc.stop(t + 0.15)
    if (shot) {
      if (!this.noise) {
        this.noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.085), c.sampleRate)
        const data = this.noise.getChannelData(0)
        for (let i = 0; i < data.length; i++)
          data[i] = (Math.random() * 2 - 1) * (1 - i / data.length) ** 3
      }
      const source = c.createBufferSource()
      source.buffer = this.noise
      source.connect(vol)
      source.start(t)
    }
  }
}
