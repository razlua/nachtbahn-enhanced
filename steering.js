export const STEERING_LIMIT = 0.4

const chassis = {
  harz:    { inertia: 1.07, front: 0.52, spring: 635, damping: 1.08 },
  eifel:   { inertia: 0.96, front: 0.50, spring: 715, damping: 1.00 },
  solling: { inertia: 1.01, front: 0.51, spring: 670, damping: 1.04 },
  deister: { inertia: 0.90, front: 0.48, spring: 565, damping: 0.96 }
}
const setup = {
  Rare: { damper: 0.65, road: 0.85 },
  Normal: { damper: 0, road: 1 },
  Chaos: { damper: -0.46, road: 1.7 }
}
const limit = (x, lo, hi) => Math.max(lo, Math.min(hi, x))
const follow = (x, target, rate, dt) => x + (target - x) * (1 - Math.exp(-rate * dt))

export class SteeringMotion {
  constructor() {
    this.reset()
  }

  reset() {
    this.angle = this.velocity = this.amplitude = 0
    this.roll = this.rollSpeed = this.recoil = 0
    this.tag = this.tagSpeed = this.wrist = 0
    this.dip = this.dipSpeed = this.skid = 0
    this.previous = this.direction = this.knock = 0
    this.rollRate = this.agitation = this.unloaded = this.jolt = 0
    this.load = this.grip = 1
    this.contact = 1
  }

  step(dt, bike, rider, level, id, impact, strike, strength = 1, roadMotion) {
    const model = chassis[id] || chassis.eifel
    const tune = setup[level] || setup.Normal
    const speed = limit(bike.v / 75, 0, 1.5)
    const pressure = speed * speed
    const ground = 1 / (1 + (bike.lift * 120) ** 2)
    const touchdown = Math.max(0, ground - this.contact)
    const rough = limit(bike.rough, 0, 1)
    const bump = ground * limit(bike.thump || 0, -2, 2)
    const lean = bike.lean
    const steer = rider.steer
    const hands = 1 - 0.35 * rider.one - rider.none
    const slip = Math.max(bike.sf || 0, 0.5 * bike.slip)
    const rollRate = bike.lv || 0
    this.rollRate = follow(this.rollRate, rollRate, 3.2, dt)
    const change = rollRate - this.rollRate
    this.agitation = follow(this.agitation, change * change, 1.65, dt)
    const weaving = this.agitation / (0.59 + this.agitation)

    const gravity = limit((bike.gz ?? 9.81) / 9.81, 0.35, 1.65)
    const transfer = limit((bike.ax || 0) / 9.81, -1.5, 1.3) * 0.38 / model.front
    const fork = limit(-(bike.ff || 0) * 4 - (bike.fv || 0) * 0.05, -0.35, 0.45)
    const load = ground * limit(gravity - transfer + fork - 0.5 * (bike.light || 0), 0, 1.85)
    this.dipSpeed += dt * 32 * (roadMotion?.bump || 0) + 3 * bump + Math.min(12, 6 * strike)
    this.dipSpeed += (model.spring * (0.08 * (load - 1) - this.dip) - 17 * model.damping * this.dipSpeed) * dt
    this.dip = limit(this.dip + this.dipSpeed * dt, -0.55, 0.55)
    this.load = limit(load + ground * (0.6 * this.dip + 0.025 * this.dipSpeed), 0, 1.9)
    const light = Math.max(0, 1 - this.load)
    const tyre = limit((bike.sk ?? 1) * (1 - 0.57 * rough) * (1 - 0.65 * slip), 0.14, 1)
    this.grip = tyre * Math.sqrt(this.load) * (1 - 0.38 * lean * lean)

    const speedWeight = pressure / (0.27 + pressure)
    const distance = bike.s || 0
    const track = bike.u || 0
    const surface = Math.sin(0.73 * distance + track) * Math.sin(0.33 * distance - track) +
      0.65 * Math.sin(1.82 * distance + 2.8 * track) + 0.43 * Math.sin(3.21 * distance) + 0.5 * rough * Math.sin(1.16 * distance + 1.5 * Math.sin(0.36 * distance))
    const road = surface * tune.road * (0.00055 + 0.17 * rough * Math.sqrt(this.load)) * pressure * ground
    const alignment = 0.68 * steer + 1.6 * lean + 0.11 * rollRate
    const landing = strike * (alignment + surface * (0.09 + 0.45 * this.unloaded * pressure))
    const seam = bump * tune.road * (0.012 + 0.018 * Math.abs(lean) + 0.035 * light) * (surface + alignment)
    const hit = impact * (Math.sign(bike.psi || alignment) || 1)
    const kick = hit + speedWeight * (landing + seam + 0.12 * touchdown * alignment)
    this.contact = ground
    this.unloaded = follow(this.unloaded, 1 - ground, ground * 16 + 0.37, dt)

    const resistance = Math.abs(steer) * Math.max(0, hands)
    const excitation = speedWeight * (1.08 * bike.thr + 1.14 * bike.brk + 0.54 * resistance +
      1.1 * (1 - hands) + 0.92 * slip + 0.9 * light + 1.8 * rough)
    const small = 1 / (1 + (this.amplitude / 0.115) ** 4)
    const settle = 0.24 + 0.64 * (1 - speedWeight) + 0.16 * bike.tuck + 0.47 * bike.rear
    const shock = Math.abs(bump) + 0.4 * Math.abs(roadMotion?.bump || 0) + strike * ground
    this.jolt = Math.max(this.jolt * Math.exp(-9 * dt), Math.min(1, shock))
    const disturbance = limit(0.8 * light + (1 - tyre) + this.jolt, 0, 1)
    const windLoad = (roadMotion?.exposure || 0) * disturbance
    const windLoss = 1.3 * Math.tanh(windLoad) * (0.2 + 0.8 * small)
    const damping = (settle + 2.5 * small) * model.damping + tune.damper + 2.1 / (1 + 20 * pressure) -
      excitation - windLoss - 6.35 * weaving * pressure * tune.road * (0.29 + 0.71 * small) - rough * speedWeight * (3.2 * small + 2.45)
    const decay = ground * limit(damping + (1 - strength) * 0.8, -2.8, 8) + (1 - ground) * 4
    const omega = 47 * Math.sqrt((0.63 + 0.37 * this.grip) / model.inertia)
    const turbulence = (roadMotion?.buffeting || 0) * (1 + 3 * disturbance)
    const input = road + ground * ((roadMotion?.steer || 0) + turbulence + 0.0045 * change * pressure)
    this.velocity += STEERING_LIMIT * omega * kick * strength / model.inertia

    const half = dt * 0.5
    const stiffness = omega * omega
    const midpoint = (this.velocity + half * stiffness * (STEERING_LIMIT * input * strength - this.angle)) /
      (1 + dt * decay + half * half * stiffness)
    this.angle += dt * midpoint
    this.velocity = 2 * midpoint - this.velocity
    if (Math.abs(this.angle) > STEERING_LIMIT) {
      this.angle = Math.sign(this.angle) * STEERING_LIMIT
      this.velocity *= -0.56
    }
    this.amplitude = Math.min(1, Math.hypot(this.angle, this.velocity / omega) / STEERING_LIMIT)

    const demand = this.amplitude ** 2 * (0.6 + 0.6 * pressure + 0.40 * rough + 0.34 * bike.brk + 0.22 * slip)
    const margin = 0.65 * this.grip + 0.18
    this.skid = limit(this.skid + dt * (ground * speedWeight * (demand - margin) * 2.4 / (1 + rough * 0.38) - (1 - ground) * 2), 0, 1)
    this.respond(dt, this.angle / STEERING_LIMIT, this.amplitude)
  }

  respond(dt, turn, size) {
    const direction = Math.sign(turn - this.previous)
    if (direction && direction !== this.direction) {
      const strength = Math.abs(this.previous)
      if (strength > 0.105) this.knock = Math.max(this.knock, strength * strength)
      this.direction = direction
    }
    this.rollSpeed += (54 * turn - 182 * this.roll - 7 * this.rollSpeed) * dt
    this.roll += this.rollSpeed * dt
    const pull = size * size * 0.105
    this.recoil = follow(this.recoil, pull, pull > this.recoil ? 8 : 5, dt)
    this.wrist = follow(this.wrist, turn, 24, dt)
    this.tagSpeed += ((turn - this.tag) * 410 - this.tagSpeed * 13) * dt
    this.tag += this.tagSpeed * dt
    this.previous = turn
  }

  get barAngle() {
    return this.angle * limit((this.amplitude - 0.01) / 0.025, 0, 1)
  }

  sound(sound) {
    const hit = this.knock
    this.knock = 0
    if (hit) sound.do('hit', {
      low: 105 - 30 * hit,
      end: 55,
      len: 0.032 + 0.024 * hit,
      gain: 0.012 + 0.13 * hit,
      body: 320,
      crack: 0.05 + 0.46 * hit
    })
  }
}
