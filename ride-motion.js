export class RideMotion {
  constructor() {
    this.reset()
  }

  reset() {
    this.lastTuck = null
    this.rise = this.buffeting = this.exposure = 0
    this.pitch = this.pitchRate = this.roll = this.rollRate = 0
    this.travel = this.travelRate = this.steer = this.bump = this.wind = 0
  }

  step(bike, dt, set) {
    const s = bike.s || 0
    const u = bike.u || 0
    const speed = Math.min(1.35, bike.v / 75)
    const pressure = speed * speed
    const tuck = Math.max(0, Math.min(1, bike.tuck || 0))
    const upright = 1 - tuck
    const exposed = 1 - 0.48 * tuck
    const riseRate = Math.max(0, (this.lastTuck ?? tuck) - tuck) / Math.max(dt, 0.001)
    this.lastTuck = tuck
    this.rise += (Math.tanh(riseRate * 0.42) - this.rise) * (1 - Math.exp(-dt * 10))
    const wake = Math.min(1, (bike.tow || 0) * 3)
    const gust = Math.tanh((bike.gust || 0) * 3)
    const buffet = Math.sin(s * 0.31 + u) * Math.sin(s * 0.53)
    const air = set.windForce / 100 * exposed * pressure
    this.wind = air * (gust + (0.06 + wake * 0.55 + Math.abs(gust) * 0.3) * buffet)
    const turbulence = 1 + 0.55 * wake + 0.45 * Math.abs(gust)
    const pulse = Math.sin(s * 0.55 + 1.8 * Math.sin(s * 0.072) + u * 0.23)
    const flutter = 0.7 * pulse + 0.3 * Math.sin(s * 0.66 - u + Math.sin(s * 0.11))
    const liftOff = air * this.rise * turbulence
    this.exposure = air * upright * turbulence
    this.buffeting = (0.0012 * this.exposure + 0.012 * liftOff) * flutter
    const road = set.roadWear / 100 * pressure * (1 - (bike.rough || 0)) / (1 + (bike.lift * 90) ** 2)
    const lane = u - 3.75 * (Math.floor(u / 3.75) + 0.5)
    const rut = Math.abs(lane) - 0.78 - 0.07 * Math.sin(s * 0.12)
    const groove = -Math.sign(lane) * rut * Math.exp(-32 * rut * rut)
    const joint = Math.sin(s * 0.103 + 0.4 * Math.sin(s * 0.037) + u * 0.025)
    const edge = Math.exp(-210 * joint * joint)
    const patch = Math.max(0, Math.sin(s * 0.071 + u * 1.7)) ** 8 * Math.sin(s * 1.37)
    this.bump = road * (0.7 * edge + 0.32 * patch)
    this.steer = road * (0.026 * groove + 0.003 * patch) + 0.002 * this.wind
    bike.lv += dt * (0.24 * this.wind + 2 * this.steer)
    bike.psi += dt * (0.003 * this.wind + 0.12 * this.steer)

    const force = Math.tanh((bike.ax || 0) / 8)
    const helmet = Math.sin(s * 0.14 + 0.7 * Math.sin(s * 0.061)) * Math.cos(s * 0.043 + u)
    const vibration = air * (0.09 + 0.24 * wake) * Math.sin(s * 0.42) +
      0.22 * this.exposure * helmet + (0.26 * this.exposure + 0.33 * liftOff) * flutter + 0.44 * liftOff
    this.pitchRate += dt * (145 * (0.035 * force + 0.035 * vibration - this.pitch) - 18 * this.pitchRate)
    this.pitch += this.pitchRate * dt
    this.rollRate += dt * (220 * (0.024 * this.wind - this.roll) - 19 * this.rollRate)
    this.roll += this.rollRate * dt
    this.travelRate += dt * (490 * (0.033 * this.bump - this.travel) - 24 * this.travelRate)
    this.travel += this.travelRate * dt
  }

  camera(to, amount) {
    const scale = amount / 100
    to[0] += this.roll * scale
    to[1] += (this.travel - Math.abs(this.pitch) * 0.4) * scale
    to[2] += this.pitch * 1.7 * scale
    to[3] += (this.pitch - this.travel * 0.45) * scale
    to[5] += this.roll * scale
  }
}
