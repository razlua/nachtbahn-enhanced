import { SteeringMotion, STEERING_LIMIT } from './steering.js'

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
export const damp = (x, target, rate, dt) => target + (x - target) * Math.exp(-rate * dt)
export const speedFactor = speed => clamp((speed - 50) / 42, 0, 1.2)

export class Wobble {
  constructor() {
    this.motion = new SteeringMotion()
    this.reset()
  }

  reset() {
    this.motion.reset()
    this.on = false
    this.size = this.age = this.peak = 0
    this.fight = this.pull = 0
  }

  start(size) {
    this.motion.angle = STEERING_LIMIT * size
    this.motion.velocity = 0
    this.size = this.motion.amplitude = Math.abs(size)
    this.on = true
    this.peak = this.size
    this.age = 0
  }

  landing(bike) {
    return Math.max(0, bike.land || 0)
  }

  step(dt, bike, rider, how, id, impact = 0) {
    if (how === 'Off') {
      this.reset()
      return
    }
    const motion = this.motion
    motion.step(dt, bike, rider, how, id, impact, this.landing(bike))
    this.fight = damp(this.fight, Math.abs(rider.steer), 3.2, dt)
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
      this.age += dt
      this.peak = Math.max(this.peak, this.size)
      if (this.size < 0.045) {
        this.on = false
        if (this.peak >= 0.22 && this.age > 1 && bike.v >= 16) return 'saved'
      }
    }
  }

  get active() {
    return this.on
  }

  get swing() {
    return this.size ? clamp(this.motion.angle / (STEERING_LIMIT * this.size), -1, 1) : 0
  }

  get needsHelp() {
    return this.on && this.peak >= 0.22 && this.age > 0.25 && this.size > 0.08
  }

  control(steer) {
    const strength = this.size
    return clamp(steer * (1 - 0.75 * strength) + this.pull * 0.054 * strength * strength, -1, 1)
  }

  tip(bike) {
    if (bike.rough > 0.3) return 'Get back on the road'
    if (bike.brk > 0.08) return 'Let go of the brake'
    if (bike.thr > 0.45) return 'Get off the gas'
    if (this.fight > 0.32) return 'Loosen up'
    if (bike.v > 62 && bike.rear < 0.1) return 'Use the rear brake'
    return 'Ride it out'
  }
}
