import { SteeringMotion, STEERING_LIMIT } from './steering.js'

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
export const near = (x, target, rate, dt) => target + (x - target) * Math.exp(-rate * dt)
export const LOCK = STEERING_LIMIT

export class Wobble {
  constructor() {
    this.motion = new SteeringMotion()
    this.reset()
  }

  reset() {
    this.motion.reset()
    this.on = false
    this.size = this.age = this.peak = 0
    this.practice = this.pressed = false
    this.shift = 0
    this.fight = this.pull = 0
  }

  start(size) {
    this.motion.angle = LOCK * size
    this.motion.velocity = 0
    this.size = this.motion.amplitude = Math.abs(size)
    this.on = true
    this.peak = this.size
    this.age = 0
  }

  landing(bike) {
    return Math.max(0, bike.land || 0)
  }

  step(dt, bike, rider, how, id, impact = 0, strength = 100, protect = false, trigger = false, roadMotion) {
    if (how === 'Off') {
      this.reset()
      return
    }
    const motion = this.motion
    const scale = clamp(strength / 100, 0.5, 1.5)
    if (trigger && !this.pressed && !this.on && bike.v > 8) {
      this.start(0.52 * scale)
      this.practice = true
    }
    this.pressed = trigger
    motion.step(dt, bike, rider, how, id, impact, this.landing(bike), scale, roadMotion)
    if (protect) motion.skid = 0
    this.fight = near(this.fight, Math.abs(rider.steer), 3.2, dt)
    this.pull = clamp(24 * motion.roll, -1, 1)
    this.size = Math.min(0.98, motion.amplitude)
    if (motion.skid >= 1) {
      this.on = false
      this.size = 1.05
      return 'lost'
    }
    if (!this.on && this.size >= 0.11) {
      this.on = true
      this.age = this.peak = 0
    }
    if (this.on) {
      if (protect) this.practice = true
      this.age += dt
      this.peak = Math.max(this.peak, this.size)
      if (this.size < 0.045) {
        this.on = false
        const bonus = !this.practice
        this.practice = false
        if (bonus && this.peak >= 0.22 && this.age > 1 && bike.v >= 16) return 'saved'
      }
    }
  }

  shake() {
    return this.swing
  }

  get swing() {
    return this.size ? clamp(this.motion.angle / (LOCK * this.size), -1, 1) : 0
  }

  get needsHelp() {
    return this.on && this.peak >= 0.22 && this.age > 0.25 && this.size > 0.08
  }

  control(steer) {
    const strength = this.size
    return clamp(steer * (1 - 0.75 * strength) + this.pull * 0.054 * strength * strength, -1, 1)
  }

  advice(bike, rider) {
    if (bike.rough > 0.3) return 'Get back on the road'
    if (rider.none > 0.2 || rider.one > 0.2) return 'Grab the bars'
    if (bike.brk > 0.08) return 'Let go of the brake'
    if (bike.thr > 0.45) return 'Get off the gas'
    if (this.fight > 0.32) return 'Loosen up'
    if (bike.v > 62 && bike.rear < 0.1) return 'Use the rear brake'
    return 'Ride it out'
  }
}

export function reach(c, wobble, rider, busy, dt = 1 / 120) {
  if (rider.none > 0.15) {
    c.gas = c.front = c.wheelie = 0
    wobble.shift = near(wobble.shift, c.steer, 4.5, dt)
    c.steer = wobble.shift * 0.58 * (1 - 0.65 * wobble.size)
  } else {
    wobble.shift = 0
    c.steer *= 1 - 0.25 * busy
  }
  c.steer = wobble.control(c.steer)
  return c
}
