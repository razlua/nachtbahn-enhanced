export const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
export const damp = (value, target, rate, dt) => target + (value - target) * Math.exp(-rate * dt)
export const speedFactor = speed => clamp((speed - 50) / 42, 0, 1.2)

const LEVELS = { Off: 0, Rare: 0.35, Normal: 1, Chaos: 5 }
const MIN_SPEED = 16
const DIRT_SPEED = 28
const random = (min, max) => min + (max - min) * Math.random()

export class Wobble {
  constructor() {
    this.reset()
  }

  reset() {
    this.active = false
    this.size = 0
    this.time = 0
    this.phase = 0
    this.pull = 0
    this.steer = 0
    this.throttle = 0
    this.wild = 0
    this.cooldown = 6
    this.maxedTime = 0
  }

  start(size, fast) {
    const type = Math.random()
    const bad = type < 0.05 + 0.1 * fast
    const mild = type > 0.75

    this.active = true
    this.time = 0
    this.maxedTime = 0
    this.target = Math.max(this.size, size)
    this.size = Math.max(this.size, 0.05)
    this.bad = bad
    this.growth = mild ? random(0, 0.1) : random(0.12, 0.25) + (bad ? 0.22 : 0)
    this.damping = bad ? random(0.36, 0.7) : random(0.8, 1.25)
    this.maxedLimit = random(1.8, 3.6)
    this.kickTimer = random(0.8, 2)
    this.pullSide = Math.random() < 0.5 ? -1 : 1
    this.pullTimer = random(1, 2)
  }

  chance(bike, level) {
    const speed = clamp((bike.v - 28) / 45, 0, 1.3)
    const chop = Math.max(0, this.throttle - bike.thr - 0.45)
    const riding = 0.12 * this.wild + 0.05 * bike.brk + 0.1 * chop
    return LEVELS[level] * speed * (0.008 * speed + riding)
  }

  land(bike, steer, level) {
    if (this.active || !LEVELS[level] || bike.land < 0.25) return

    const lean = Math.abs(bike.lean)
    const chance = clamp(0.05 + 0.1 * bike.land + 4 * lean + 0.35 * Math.abs(steer), 0, 0.88)
    const speed = clamp(bike.v / 30, 0.15, 1)
    if (Math.random() < chance * speed * Math.sqrt(LEVELS[level])) {
      this.start(clamp(0.18 + 0.08 * bike.land + 0.8 * lean, 0.18, 0.5), speedFactor(bike.v))
    }
  }

  update(dt, bike, steer, level) {
    this.throttle = damp(this.throttle, bike.thr, 3, dt)
    this.steer = damp(this.steer, Math.abs(steer), 3.2, dt)
    this.wild = damp(this.wild, Math.min(1, Math.abs(bike.lv) * 1.5 + bike.slip), 2, dt)

    if (!LEVELS[level]) this.active = false
    if (!this.active) this.idle(dt, bike, level)
    if (this.active) return this.shake(dt, bike)
  }

  idle(dt, bike, level) {
    const fast = speedFactor(bike.v)
    this.pull = damp(this.pull, 0, 5, dt)
    this.cooldown -= dt * Math.sqrt(LEVELS[level])

    if (this.size > 0.12 && bike.v > MIN_SPEED && LEVELS[level]) {
      this.start(this.size, fast)
      return
    }

    if (bike.rough > 0.3 && bike.v > DIRT_SPEED && LEVELS[level]) {
      this.start(random(0.4, 0.6), fast)
      return
    }

    const bump = Math.abs(bike.thump) > 0.5 ? 0.0008 * fast * fast * LEVELS[level] : 0
    if (this.cooldown <= 0 && Math.random() < this.chance(bike, level) * dt + bump) {
      this.start(random(0.2, 0.32), fast)
    } else {
      this.size = Math.max(0, this.size - dt * (0.42 + 0.5 * (1 - bike.thr)))
    }
  }

  shake(dt, bike) {
    const fast = speedFactor(bike.v)
    this.time += dt
    this.phase += dt * 2 * Math.PI * (7.2 - 2.4 * this.size)

    this.pullTimer -= dt
    if (this.pullTimer <= 0) {
      this.pullSide *= -1
      this.pullTimer = random(0.8, 2)
    }
    this.pull = damp(this.pull, this.pullSide, 3, dt)

    this.size += this.change(dt, bike, fast) * dt

    this.kickTimer -= dt * (0.5 + 0.5 * fast)
    if (this.kickTimer <= 0) {
      this.kickTimer = random(0.9, 2.5)
      if (this.time > 1) this.size += random(0.02, 0.08) * (this.bad ? 1.8 : 1) * clamp(this.size * 3, 0.2, 1)
    }

    if (this.size >= 0.98) {
      this.size = 0.98
      this.maxedTime += dt
    } else if (this.size < 0.85) {
      this.maxedTime = Math.max(0, this.maxedTime - dt)
    }

    if (this.maxedTime > this.maxedLimit) {
      this.active = false
      this.size = 1.05
      return 'crashed'
    }
    if (this.size < 0.05) {
      this.active = false
      this.cooldown = random(7, 12)
      if (bike.v >= MIN_SPEED && this.time > 1) return 'saved'
    }
  }

  change(dt, bike, fast) {
    if (bike.v < MIN_SPEED) return -0.8

    const fighting = clamp((this.steer - 0.24) / 0.3, 0, 1)
    const relaxed = 1 - fighting
    const offGas = clamp((0.5 - bike.thr) / 0.4, 0, 1)
    const onGas = clamp((bike.thr - 0.35) / 0.5, 0, 1)
    const slow = clamp((45 - bike.v) / 25, 0, 1)

    if (offGas > 0.5 && relaxed > 0.8) this.damping += 0.04 * dt

    const worse = this.growth + 0.1 * fast + 0.17 * onGas + 1.15 * bike.brk + 0.55 * fighting + 0.8 * bike.rough
    const better = 0.1 * relaxed
      + offGas * (0.252 + 0.468 * relaxed + 0.12 * bike.tuck * relaxed + 0.25 * bike.rear)
      + 0.9 * slow

    const change = this.size * (worse - better * this.damping)
    if (this.time < 0.9 && this.size < this.target) return Math.max(change, this.target / (bike.rough > 0.3 ? 0.3 : 0.7))
    return change
  }

  get swing() {
    const wave = Math.sin(this.phase) + 0.12 * Math.sin(this.phase * 1.63 + 1)
    return clamp(wave * (1 + 0.25 * this.size), -1, 1)
  }

  tip(bike) {
    if (bike.rough > 0.3) return 'Get off the dirt'
    if (bike.brk > 0.08) return 'Let go of the brake'
    if (bike.thr > 0.45) return 'Get off the gas'
    if (this.steer > 0.32) return 'Loosen up'
    return 'Ride it out'
  }
}
