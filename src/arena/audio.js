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
  alpineAmbience({ active = false, indoor = false, cableSpeed = 0, inCableCar = false } = {}) {
    const c = this.ctx
    if (!active || this.muted || c?.state !== 'running') {
      if (this.alpineBed) {
        const { wind, hvac, cable, windGain, hvacGain, cableGain } = this.alpineBed
        const t = c ? c.currentTime : 0
        windGain.gain.setTargetAtTime(0, t, 0.06)
        hvacGain.gain.setTargetAtTime(0, t, 0.06)
        cableGain.gain.setTargetAtTime(0, t, 0.06)
        try {
          wind.stop(t + 0.25)
          hvac.stop(t + 0.25)
          cable.stop(t + 0.25)
        } catch {}
        this.alpineBed = null
      }
      return
    }
    if (!this.alpineBed) {
      // 2-second seamless noise buffer for high-altitude mountain wind
      const len = Math.ceil(c.sampleRate * 2.0)
      const buf = c.createBuffer(1, len, c.sampleRate)
      const data = buf.getChannelData(0)
      let prev = 0
      for (let i = 0; i < len; i++) {
        prev = prev * 0.92 + (Math.random() * 2 - 1) * 0.08
        data[i] = prev * 3.5
      }
      const wind = c.createBufferSource()
      wind.buffer = buf
      wind.loop = true
      const windFilter = c.createBiquadFilter()
      windFilter.type = 'bandpass'
      windFilter.frequency.value = 420
      windFilter.Q.value = 1.6
      const windGain = c.createGain()
      windGain.gain.value = 0
      wind.connect(windFilter).connect(windGain).connect(c.destination)
      wind.start()

      // Subtle interior facility HVAC & electrical transformer hum
      const hvac = c.createOscillator()
      hvac.type = 'triangle'
      hvac.frequency.value = 64
      const hvacFilter = c.createBiquadFilter()
      hvacFilter.type = 'lowpass'
      hvacFilter.frequency.value = 130
      const hvacGain = c.createGain()
      hvacGain.gain.value = 0
      hvac.connect(hvacFilter).connect(hvacGain).connect(c.destination)
      hvac.start()

      // Industrial cable car haul wire & pulley rumble during ascent
      const cable = c.createOscillator()
      cable.type = 'sawtooth'
      cable.frequency.value = 46
      const cableFilter = c.createBiquadFilter()
      cableFilter.type = 'bandpass'
      cableFilter.frequency.value = 155
      cableFilter.Q.value = 2.2
      const cableGain = c.createGain()
      cableGain.gain.value = 0
      cable.connect(cableFilter).connect(cableGain).connect(c.destination)
      cable.start()

      this.alpineBed = {
        wind,
        windFilter,
        windGain,
        hvac,
        hvacGain,
        cable,
        cableGain
      }
    }
    const t = c.currentTime
    const gust = 0.8 + 0.25 * Math.sin(t * 0.42) + 0.15 * Math.sin(t * 1.13)
    const windLevel = indoor && !inCableCar ? 0.004 : inCableCar ? 0.022 : 0.017
    this.alpineBed.windFilter.frequency.setTargetAtTime(
      indoor && !inCableCar ? 230 : 410 + gust * 140,
      t,
      0.18
    )
    this.alpineBed.windGain.gain.setTargetAtTime(windLevel * gust, t, 0.2)
    this.alpineBed.hvacGain.gain.setTargetAtTime(indoor && !inCableCar ? 0.011 : 0.001, t, 0.22)
    const cableNorm = Math.min(1, cableSpeed / 12)
    this.alpineBed.cable.frequency.setTargetAtTime(34 + cableNorm * 24 + Math.sin(t * 6.5) * 1.2, t, 0.08)
    this.alpineBed.cableGain.gain.setTargetAtTime(
      cableNorm > 0.03 ? (inCableCar ? 0.022 : 0.007) * cableNorm : 0,
      t,
      0.1
    )
  }
  blackwaterAmbience({ active = false, indoor = false, zone = '', apcSpeed = 0, inApc = false } = {}) {
    const c = this.ctx
    if (!active || this.muted || c?.state !== 'running') {
      if (this.bwBed) {
        const { rain, water, hum, engine, tires, rainGain, waterGain, humGain, engineGain, tireGain } = this.bwBed
        const t = c ? c.currentTime : 0
        rainGain.gain.setTargetAtTime(0, t, 0.06)
        waterGain.gain.setTargetAtTime(0, t, 0.06)
        humGain.gain.setTargetAtTime(0, t, 0.06)
        engineGain.gain.setTargetAtTime(0, t, 0.06)
        tireGain.gain.setTargetAtTime(0, t, 0.06)
        try {
          rain.stop(t + 0.25)
          water.stop(t + 0.25)
          hum.stop(t + 0.25)
          engine.stop(t + 0.25)
          tires.stop(t + 0.25)
        } catch {}
        this.bwBed = null
      }
      return
    }
    if (!this.bwBed) {
      const len = Math.ceil(c.sampleRate * 2.0)
      const buf = c.createBuffer(1, len, c.sampleRate)
      const data = buf.getChannelData(0)
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1

      // 1. Light morning rainfall hiss
      const rain = c.createBufferSource()
      rain.buffer = buf
      rain.loop = true
      const rainFilter = c.createBiquadFilter()
      rainFilter.type = 'bandpass'
      rainFilter.frequency.value = 3400
      rainFilter.Q.value = 0.55
      const rainGain = c.createGain()
      rainGain.gain.value = 0
      rain.connect(rainFilter).connect(rainGain).connect(c.destination)
      rain.start()

      // 2. Distant hydroelectric dam spillway & river roar + forest wind
      const water = c.createBufferSource()
      water.buffer = buf
      water.loop = true
      const waterFilter = c.createBiquadFilter()
      waterFilter.type = 'lowpass'
      waterFilter.frequency.value = 260
      const waterGain = c.createGain()
      waterGain.gain.value = 0
      water.connect(waterFilter).connect(waterGain).connect(c.destination)
      water.start()

      // 3. Industrial turbine / ventilation mechanical interior hum
      const hum = c.createOscillator()
      hum.type = 'triangle'
      hum.frequency.value = 56
      const humFilter = c.createBiquadFilter()
      humFilter.type = 'lowpass'
      humFilter.frequency.value = 125
      const humGain = c.createGain()
      humGain.gain.value = 0
      hum.connect(humFilter).connect(humGain).connect(c.destination)
      hum.start()

      // 4. Heavy diesel APC armored convoy engine & interior cabin vibration
      const engine = c.createOscillator()
      engine.type = 'sawtooth'
      engine.frequency.value = 42
      const engineFilter = c.createBiquadFilter()
      engineFilter.type = 'lowpass'
      engineFilter.frequency.value = 155
      const engineGain = c.createGain()
      engineGain.gain.value = 0
      engine.connect(engineFilter).connect(engineGain).connect(c.destination)
      engine.start()

      // 5. Wet asphalt tire spray & suspension road hiss during convoy approach
      const tires = c.createBufferSource()
      tires.buffer = buf
      tires.loop = true
      const tireFilter = c.createBiquadFilter()
      tireFilter.type = 'bandpass'
      tireFilter.frequency.value = 1150
      tireFilter.Q.value = 0.85
      const tireGain = c.createGain()
      tireGain.gain.value = 0
      tires.connect(tireFilter).connect(tireGain).connect(c.destination)
      tires.start()

      this.bwBed = {
        rain,
        rainFilter,
        rainGain,
        water,
        waterFilter,
        waterGain,
        hum,
        humGain,
        engine,
        engineFilter,
        engineGain,
        tires,
        tireGain
      }
    }
    const t = c.currentTime
    const breeze = 0.85 + 0.18 * Math.sin(t * 0.36) + 0.1 * Math.sin(t * 0.94)
    const onTerrace = zone === 'Panoramic Terrace'
    const inOps = zone === 'Operations Building'
    this.bwBed.rainFilter.frequency.setTargetAtTime(indoor && !inApc ? 920 : inApc ? 1650 : 3500, t, 0.18)
    this.bwBed.rainGain.gain.setTargetAtTime(indoor && !inApc ? 0.0025 : inApc ? 0.0085 : 0.014 * breeze, t, 0.2)
    const waterLvl = onTerrace ? 0.022 : indoor && !inApc ? 0.004 : 0.013
    this.bwBed.waterFilter.frequency.setTargetAtTime(onTerrace ? 360 : indoor ? 155 : 265, t, 0.2)
    this.bwBed.waterGain.gain.setTargetAtTime(waterLvl * breeze, t, 0.2)
    this.bwBed.hum.frequency.setTargetAtTime(inOps ? 72 : 56, t, 0.2)
    this.bwBed.humGain.gain.setTargetAtTime(indoor && !inApc ? (inOps ? 0.006 : 0.0125) : 0.001, t, 0.22)

    const apcNorm = Math.min(1, apcSpeed / 18)
    this.bwBed.engine.frequency.setTargetAtTime(34 + apcNorm * 28 + Math.sin(t * 11) * 1.1, t, 0.07)
    this.bwBed.engineFilter.frequency.setTargetAtTime(inApc ? 145 : 210, t, 0.1)
    this.bwBed.engineGain.gain.setTargetAtTime(
      apcNorm > 0.02 || inApc ? (inApc ? 0.024 : 0.011) * Math.max(0.32, apcNorm) : 0,
      t,
      0.08
    )
    this.bwBed.tireGain.gain.setTargetAtTime(
      apcNorm > 0.04 ? (inApc ? 0.015 : 0.008) * apcNorm : 0,
      t,
      0.09
    )
  }
  footstep(surface = 'concrete') {
    const c = this.ctx
    if (this.muted || c?.state !== 'running') return
    if (!this.noise) {
      this.noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.24), c.sampleRate)
      const data = this.noise.getChannelData(0)
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
    }
    const t = c.currentTime
    const burst = (offset, length, hz, q, amount) => {
      const n = c.createBufferSource(),
        f = c.createBiquadFilter(),
        g = c.createGain(),
        at = t + offset
      n.buffer = this.noise
      f.type = 'bandpass'
      f.frequency.setValueAtTime(hz, at)
      f.Q.value = q
      g.gain.setValueAtTime(0.0001, at)
      g.gain.exponentialRampToValueAtTime(amount, at + 0.004)
      g.gain.exponentialRampToValueAtTime(0.0001, at + length)
      n.connect(f).connect(g).connect(c.destination)
      n.start(at)
      n.stop(at + length + 0.005)
    }
    if (surface === 'snow') {
      // Crisp crunchy snow footfall
      burst(0, 0.068, 2250, 0.8, 0.042)
      burst(0.024, 0.055, 1150, 1.1, 0.032)
    } else if (surface === 'wet-concrete' || surface === 'wet-asphalt') {
      // Damp rain-slick boot impact + subtle puddle splash hiss
      burst(0, 0.042, 760, 1.1, 0.034)
      burst(0.012, 0.058, 3600, 0.75, 0.028)
      const osc = c.createOscillator(),
        g = c.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(surface === 'wet-asphalt' ? 128 : 155, t)
      osc.frequency.exponentialRampToValueAtTime(56, t + 0.048)
      g.gain.setValueAtTime(0.026, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.052)
      osc.connect(g).connect(c.destination)
      osc.start(t)
      osc.stop(t + 0.058)
    } else if (surface === 'tile') {
      // Crisp clean administrative Operations Building boot tap
      burst(0, 0.034, 1480, 1.7, 0.032)
      const osc = c.createOscillator(),
        g = c.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(240, t)
      osc.frequency.exponentialRampToValueAtTime(105, t + 0.038)
      g.gain.setValueAtTime(0.024, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.042)
      osc.connect(g).connect(c.destination)
      osc.start(t)
      osc.stop(t + 0.048)
    } else if (surface === 'metal' || surface === 'grate') {
      // Hollow metallic walkway clang
      burst(0, 0.048, 1550, 2.4, 0.036)
      const osc = c.createOscillator(),
        g = c.createGain()
      osc.type = 'triangle'
      osc.frequency.setValueAtTime(surface === 'grate' ? 420 : 320, t)
      osc.frequency.exponentialRampToValueAtTime(160, t + 0.06)
      g.gain.setValueAtTime(0.028, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.065)
      osc.connect(g).connect(c.destination)
      osc.start(t)
      osc.stop(t + 0.07)
    } else {
      // Solid indoor concrete boot step
      burst(0, 0.042, 680, 1.2, 0.036)
      const osc = c.createOscillator(),
        g = c.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(145, t)
      osc.frequency.exponentialRampToValueAtTime(58, t + 0.05)
      g.gain.setValueAtTime(0.032, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.055)
      osc.connect(g).connect(c.destination)
      osc.start(t)
      osc.stop(t + 0.06)
    }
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
    } else if (kind === 'cable-door' || kind === 'apc-door') {
      // Pneumatic air-release hiss + heavy armored steel latch & hydraulic hinge swing
      if (!this.noise) {
        this.noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.24), c.sampleRate)
        const data = this.noise.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      const n = c.createBufferSource(),
        f = c.createBiquadFilter(),
        g = c.createGain()
      n.buffer = this.noise
      f.type = 'highpass'
      f.frequency.setValueAtTime(kind === 'apc-door' ? 1850 : 2400, t)
      g.gain.setValueAtTime(0.001, t)
      g.gain.exponentialRampToValueAtTime(0.095, t + 0.025)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.24)
      n.connect(f).connect(g).connect(c.destination)
      n.start(t)
      n.stop(t + 0.24)
      tone(0, 0.12, kind === 'apc-door' ? 165 : 210, 74, 0.12, 'triangle')
      tone(0.16, 0.11, kind === 'apc-door' ? 245 : 320, 118, 0.085, 'sine')
    } else if (kind === 'bomb-beep') {
      tone(0, 0.068, 1240, 1210, 0.092, 'square')
      tone(0, 0.055, 2480, 2440, 0.032, 'sine')
    } else if (kind === 'bomb-plant-start') {
      // Tactical satchel velcro pull + metallic housing latch click
      if (!this.noise) {
        this.noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.24), c.sampleRate)
        const data = this.noise.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      const n = c.createBufferSource(),
        f = c.createBiquadFilter(),
        g = c.createGain()
      n.buffer = this.noise
      f.type = 'bandpass'
      f.frequency.setValueAtTime(1650, t)
      f.Q.value = 1.1
      g.gain.setValueAtTime(0.001, t)
      g.gain.exponentialRampToValueAtTime(0.085 * level, t + 0.018)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
      n.connect(f).connect(g).connect(c.destination)
      n.start(t)
      n.stop(t + 0.13)
      tone(0.04, 0.045, 540, 320, 0.085, 'triangle')
      tone(0.085, 0.035, 1380, 1680, 0.055, 'sine')
    } else if (kind === 'bomb-key') {
      // Distinct 7-step tactical keypad DTMF chirp synced to code entry 7-3-5-5-6-0-8
      const keyPitches = [1336, 1477, 1390, 1390, 1520, 1209, 1440]
      const hz = keyPitches[(this._bombKeyIdx = ((this._bombKeyIdx || 0) + 1) % keyPitches.length)]
      tone(0, 0.044, hz, hz * 0.995, 0.075, 'sine')
      tone(0, 0.026, hz * 0.56, hz * 0.55, 0.038, 'triangle')
    } else if (kind === 'bomb-armed') {
      // Unmistakable armed confirmation double-chirp + satchel floor set-down thud
      tone(0, 0.095, 132, 46, 0.16, 'triangle')
      tone(0.02, 0.085, 1420, 1420, 0.11, 'square')
      tone(0.13, 0.125, 1880, 1840, 0.12, 'square')
      tone(0.13, 0.14, 940, 920, 0.06, 'sine')
    } else if (kind === 'bomb-defuse-start') {
      // Metallic multi-tool snap + magnetic bypass clamp lock-on
      tone(0, 0.032, 2350, 1640, 0.08, 'triangle')
      tone(0.042, 0.055, 620, 940, 0.075, 'sine')
      tone(0.09, 0.07, 1180, 1560, 0.068, 'sine')
    } else if (kind === 'bomb-defuse-tick') {
      // Precision insulated wire-cutter metallic snip + digital bypass pulse
      tone(0, 0.024, 3150, 1820, 0.082, 'triangle')
      tone(0.018, 0.038, 1640, 2180, 0.062, 'sine')
    } else if (kind === 'bomb-defused') {
      // Satisfying descending safe-disarm chime + wire snap release
      tone(0, 0.03, 2950, 1700, 0.09, 'triangle')
      tone(0.04, 0.11, 1320, 1280, 0.11, 'sine')
      tone(0.16, 0.12, 988, 960, 0.105, 'sine')
      tone(0.29, 0.22, 660, 620, 0.11, 'triangle')
    } else if (kind === 'bomb-blast') {
      tone(0, 0.95, 115, 24, 0.34, 'sawtooth')
      tone(0.04, 0.72, 72, 18, 0.28, 'triangle')
    } else if (kind === 'nade-pin') {
      // Crisp metallic safety pin pull + spoon click
      tone(0, 0.045, 2650, 3400, 0.075, 'triangle')
      tone(0.055, 0.04, 1820, 1150, 0.065, 'sine')
    } else if (kind === 'nade-bounce') {
      // Metallic canister bounce clink
      tone(0, 0.042, 1640, 920, 0.085, 'triangle')
      tone(0.015, 0.032, 2420, 1480, 0.045, 'sine')
    } else if (kind === 'nade-smoke') {
      // Pressurized smoke canister pop + rushing hiss
      if (!this.noise) {
        this.noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.24), c.sampleRate)
        const data = this.noise.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      tone(0, 0.14, 240, 72, 0.14, 'triangle')
      for (let i = 0; i < 4; i++) {
        const n = c.createBufferSource(),
          f = c.createBiquadFilter(),
          g = c.createGain(),
          at = t + i * 0.18
        n.buffer = this.noise
        f.type = 'bandpass'
        f.frequency.setValueAtTime(2200 - i * 280, at)
        f.Q.value = 0.7
        g.gain.setValueAtTime(0.001, at)
        g.gain.exponentialRampToValueAtTime(0.11 * level * (1 - i * 0.16), at + 0.03)
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.23)
        n.connect(f).connect(g).connect(c.destination)
        n.start(at)
        n.stop(at + 0.24)
      }
    } else if (kind === 'nade-flash') {
      // High-SPL percussive stun bang
      if (!this.noise) {
        this.noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.24), c.sampleRate)
        const data = this.noise.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      const n = c.createBufferSource(),
        f = c.createBiquadFilter(),
        g = c.createGain()
      n.buffer = this.noise
      f.type = 'highpass'
      f.frequency.setValueAtTime(1400, t)
      g.gain.setValueAtTime(0.38 * level, t)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22)
      n.connect(f).connect(g).connect(c.destination)
      n.start(t)
      n.stop(t + 0.23)
      tone(0, 0.18, 920, 140, 0.24, 'sawtooth')
    } else if (kind === 'nade-frag') {
      // Deep concussive frag blast + shrapnel crackle
      if (!this.noise) {
        this.noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.24), c.sampleRate)
        const data = this.noise.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      tone(0, 0.72, 138, 24, 0.36, 'sawtooth')
      tone(0.02, 0.56, 86, 20, 0.3, 'triangle')
      for (let i = 0; i < 2; i++) {
        const n = c.createBufferSource(),
          f = c.createBiquadFilter(),
          g = c.createGain(),
          at = t + i * 0.12
        n.buffer = this.noise
        f.type = 'lowpass'
        f.frequency.setValueAtTime(i === 0 ? 1850 : 950, at)
        f.frequency.exponentialRampToValueAtTime(220, at + 0.23)
        g.gain.setValueAtTime(0.32 * level * (1 - i * 0.4), at)
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.23)
        n.connect(f).connect(g).connect(c.destination)
        n.start(at)
        n.stop(at + 0.24)
      }
    } else if (kind === 'market-hover') {
      // Crisp, restrained mechanical UI tick on card/swatch hover
      tone(0, 0.024, 1480, 980, 0.032, 'triangle')
    } else if (kind === 'market-equip') {
      // Tactile metallic receiver/bolt lock-in clack on weapon or finish equip
      tone(0, 0.035, 340, 145, 0.11, 'triangle')
      tone(0.032, 0.048, 1920, 1180, 0.085, 'sine')
      tone(0.068, 0.03, 980, 620, 0.055, 'triangle')
    } else if (kind === 'knife-draw') {
      // Crisp 2-stage metallic sheath slide + resonant steel lock-click
      if (!this.noise) {
        this.noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.24), c.sampleRate)
        const data = this.noise.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      const n = c.createBufferSource(),
        f = c.createBiquadFilter(),
        g = c.createGain()
      n.buffer = this.noise
      f.type = 'bandpass'
      f.frequency.setValueAtTime(2800, t)
      f.frequency.exponentialRampToValueAtTime(6800, t + 0.16)
      f.Q.value = 3.4
      g.gain.setValueAtTime(0.001, t)
      g.gain.exponentialRampToValueAtTime(0.105 * level, t + 0.032)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19)
      n.connect(f).connect(g).connect(c.destination)
      n.start(t)
      n.stop(t + 0.2)
      tone(0.01, 0.15, 2450, 3260, 0.048, 'sine')
      tone(0.055, 0.09, 4350, 3780, 0.034, 'triangle')
      tone(0.145, 0.045, 3150, 2120, 0.036, 'triangle')
    } else if (kind === 'knife-slash' || kind === 'knife-heavy') {
      // Fast aerodynamic whip-whoosh with crisp leading edge transient
      if (!this.noise) {
        this.noise = c.createBuffer(1, Math.ceil(c.sampleRate * 0.24), c.sampleRate)
        const data = this.noise.getChannelData(0)
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
      }
      const isHeavy = kind === 'knife-heavy'
      const dur = isHeavy ? 0.22 : 0.14
      const n = c.createBufferSource(),
        f = c.createBiquadFilter(),
        g = c.createGain()
      n.buffer = this.noise
      f.type = 'bandpass'
      f.frequency.setValueAtTime(isHeavy ? 1040 : 1720, t)
      f.frequency.exponentialRampToValueAtTime(isHeavy ? 260 : 440, t + dur)
      f.Q.value = isHeavy ? 1.25 : 1.55
      g.gain.setValueAtTime(0.001, t)
      g.gain.exponentialRampToValueAtTime((isHeavy ? 0.24 : 0.165) * level, t + 0.022)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      n.connect(f).connect(g).connect(c.destination)
      n.start(t)
      n.stop(t + dur + 0.01)
      tone(0, dur * 0.85, isHeavy ? 235 : 350, isHeavy ? 68 : 115, isHeavy ? 0.098 : 0.058, 'triangle')
      tone(0.012, 0.065, isHeavy ? 1920 : 2840, isHeavy ? 960 : 1680, isHeavy ? 0.034 : 0.024, 'sine')
    } else if (kind === 'knife-hit' || kind === 'knife-backstab') {
      // Visceral tactile melee impact (extra resonant crunch on lethal backstab)
      const back = kind === 'knife-backstab'
      tone(0, back ? 0.16 : 0.1, back ? 210 : 185, 48, back ? 0.26 : 0.18, 'sawtooth')
      tone(0.01, back ? 0.18 : 0.09, back ? 1480 : 980, back ? 2120 : 620, back ? 0.12 : 0.08, 'triangle')
      if (back) tone(0.045, 0.16, 2320, 2740, 0.09, 'sine')
    } else if (kind === 'knife-wall') {
      // Metallic steel-on-concrete/metal scrape spark clang
      tone(0, 0.08, 2850, 1420, 0.11, 'triangle')
      tone(0.008, 0.11, 4620, 3150, 0.065, 'sine')
      tone(0, 0.055, 520, 190, 0.07, 'sawtooth')
    } else if (kind === 'knife-inspect') {
      // Rhythmic triple-beat balisong / ring spin flourish clicks & steel shimmer
      tone(0, 0.032, 2680, 1920, 0.054, 'triangle')
      tone(0.095, 0.045, 3560, 2940, 0.044, 'sine')
      tone(0.24, 0.036, 2980, 2240, 0.04, 'triangle')
      tone(0.46, 0.055, 3920, 3360, 0.036, 'sine')
    } else if (kind === 'head') {
      tone(0, 0.09, 1280, 1760, 0.12)
      tone(0.042, 0.12, 1890, 2350, 0.075)
    } else if (kind === 'hit') tone(0, 0.085, 770, 1030, 0.11)
    else if (kind === 'hurt') tone(0, 0.16, 126, 46, 0.19, 'triangle')
    else tone(0, 0.14, 530, 745, 0.1)
  }
  flashTinnitus(strength = 0.8) {
    const c = this.ctx
    if (this.muted || c?.state !== 'running' || strength < 0.25) return
    const t = c.currentTime
    const dur = 1.4 + strength * 3.4
    const osc = c.createOscillator(),
      gain = c.createGain()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(3450, t)
    osc.frequency.exponentialRampToValueAtTime(2850, t + dur)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.048 * strength, t + 0.04)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    osc.connect(gain).connect(c.destination)
    osc.onended = () => {
      osc.disconnect()
      gain.disconnect()
    }
    osc.start(t)
    osc.stop(t + dur + 0.02)
  }
}
