import { SteeringMotion } from './steering.js'

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value))
export const damp = (value, target, rate, dt) => target + (value - target) * Math.exp(-rate * dt)
export const speedFactor = speed => clamp((speed - 50) / 42, 0, 1.2)
const highSpeed = speed => clamp((speed - 55) / 30, 0, 1.2)

const LEVELS = { Off: 0, Rare: 0.35, Normal: 1, Chaos: 5 }
const MIN_SPEED = 16
const DIRT_SPEED = 28
const random = (min, max) => min + (max - min) * Math.random()

export class Wobble {
  constructor() {
    this.motion = new SteeringMotion()
    this.reset()
  }

  reset() {
    this.active = false
    this.size = 0
    this.time = 0
    this.motion.reset()
    this.pull = 0
    this.steer = 0
    this.throttle = 0
    this.weave = 0
    this.leanSide = 0
    this.sinceLean = 9
    this.wheelie = 0
    this.cooldown = 6
    this.maxedTime = 0
  }

  start(size, fast = 0.5, source = 'hit', offset = 0) {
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
    this.motion.begin(this.target, fast, type, this.pullSide, source, offset)
  }

  chance(bike, level) {
    const speed = clamp((bike.v - 28) / 45, 0, 1.3)
    const chop = Math.max(0, this.throttle - bike.thr - 0.45)
    const weaving = (0.12 + 0.15 * highSpeed(bike.v)) * this.weaving
    return LEVELS[level] * speed * (0.004 * speed + weaving + 0.1 * bike.slip + 0.015 * bike.brk + 0.04 * chop)
  }

  get weaving() {
    return clamp((this.weave - 0.3) / 0.7, 0, 1)
  }

  watchLean(dt, bike, level) {
    const side = Math.sign(bike.lean)
    this.sinceLean += dt
    this.weave = Math.max(0, this.weave - 0.15 * dt)
    if (Math.abs(bike.lean) > 0.07 && side !== this.leanSide) {
      if (this.sinceLean < 1.8) this.weave = Math.min(1, this.weave + 0.3 * Math.sqrt(LEVELS[level]))
      this.leanSide = side
      this.sinceLean = 0
    }
    this.wheelie = bike.lift > 0 ? this.wheelie + dt : 0
  }

  land(bike, steer, level) {
    if (this.active || !LEVELS[level] || bike.land < 0.25) return

    const lean = Math.abs(bike.lean)
    const long = clamp((this.wheelie - 1) / 3, 0, 1) * clamp((bike.v - 55) / 10, 0, 1)
    const chance = clamp(0.05 + 0.1 * bike.land + 4 * lean + 0.35 * Math.abs(steer) + 0.45 * long, 0, 0.9)
    const speed = clamp(bike.v / 30, 0.15, 1)
    if (Math.random() < chance * speed * Math.sqrt(LEVELS[level])) {
      const size = clamp(0.18 + 0.08 * bike.land + 0.8 * lean, 0.18, 0.5) + 0.35 * long
      this.start(Math.min(0.8, size), speedFactor(bike.v), 'landing', steer + 2 * bike.lean)
    }
  }

  update(dt, bike, steer, level) {
    const result = this.advance(dt, bike, steer, level)
    this.motion.step(dt, bike, this.active, this.size, this.time)
    return result
  }

  advance(dt, bike, steer, level) {
    this.throttle = damp(this.throttle, bike.thr, 3, dt)
    this.steer = damp(this.steer, Math.abs(steer), 3.2, dt)
    this.watchLean(dt, bike, level)

    if (!LEVELS[level]) this.active = false
    if (!this.active) this.idle(dt, bike, level)
    if (this.active) return this.shake(dt, bike)
  }

  idle(dt, bike, level) {
    const fast = speedFactor(bike.v)
    this.pull = damp(this.pull, 0, 5, dt)
    this.cooldown -= dt * Math.sqrt(LEVELS[level])

    if (this.size > 0.12 && bike.v > MIN_SPEED && LEVELS[level]) {
      this.start(this.size, fast, 'hit', bike.lean)
      return
    }

    if (bike.rough > 0.3 && bike.v > DIRT_SPEED && LEVELS[level]) {
      this.start(random(0.4, 0.6), fast, 'dirt', bike.lean)
      return
    }

    const bump = Math.abs(bike.thump) > 0.5 ? 0.0008 * fast * fast * LEVELS[level] : 0
    if (this.cooldown <= 0 && Math.random() < this.chance(bike, level) * dt + bump) {
      this.start(random(0.2, 0.32) + 0.35 * this.weaving * clamp((bike.v - 62) / 15, 0, 1), fast, bump ? 'bump' : 'weave', bike.lean)
    } else {
      this.size = Math.max(0, this.size - dt * (0.42 + 0.5 * (1 - bike.thr)))
    }
  }

  shake(dt, bike) {
    const fast = speedFactor(bike.v)
    this.time += dt

    this.pullTimer -= dt
    if (this.pullTimer <= 0) {
      this.pullSide *= -1
      this.pullTimer = random(0.8, 2)
    }
    this.pull = damp(this.pull, this.pullSide, 3, dt)

    const change = this.change(dt, bike, fast)
    this.size = this.motion.grow(this.size, this.target, this.time, change, bike, dt)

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
    const hard = highSpeed(bike.v)
    const onRoad = 1 - bike.rough
    const offGas = clamp((0.5 - bike.thr) / 0.4, 0, 1) * onRoad
    const onGas = clamp((bike.thr - 0.35) / 0.5, 0, 1)
    const slow = clamp((45 - bike.v) / 25, 0, 1)

    if (offGas > 0.5 && relaxed > 0.8) this.damping += 0.04 * dt

    const worse = this.growth + 0.1 * fast + (0.17 + 0.18 * hard) * onGas + 1.15 * bike.brk + 0.55 * fighting + 0.8 * bike.rough
    const settle = 0.252 + 0.468 * relaxed + 0.12 * bike.tuck * relaxed
    const rearBrake = (0.25 + 0.35 * hard) * bike.rear
    const better = 0.1 * relaxed * onRoad + offGas * (settle * (1 - 0.65 * hard) + rearBrake) + 0.9 * slow * (1 - 0.8 * bike.rough)

    return this.size * (worse - better * this.damping)
  }

  control(steer) {
    if (!this.active) return steer
    return clamp(steer * (1 - 0.75 * this.size) + this.pull * (0.004 + 0.05 * this.size * this.size), -1, 1)
  }

  get swing() {
    return this.motion.swing
  }

  tip(bike) {
    if (bike.rough > 0.3) return 'Get back on the road'
    if (bike.brk > 0.08) return 'Let go of the brake'
    if (bike.thr > 0.45) return 'Get off the gas'
    if (this.steer > 0.32) return 'Loosen up'
    if (bike.v > 62 && bike.rear < 0.1) return 'Use the rear brake'
    return 'Ride it out'
  }
}
