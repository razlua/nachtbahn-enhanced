export class SteeringMotion {
  constructor() {
    this.reset()
  }

  reset() {
    this.kind = 'steady'
    this.phase = this.swing = this.roll = this.recoil = 0
    this.tag = this.tagSpeed = this.wrist = 0
    this.dip = this.dipSpeed = this.thump = 0
    this.previous = this.direction = this.knock = 0
    this.returning = false
  }

  begin(size, fast, draw, side, source, offset) {
    const brief = source !== 'dirt' && size < 0.34 && (source === 'bump' ? draw > 0.28 : draw > 0.75)
    this.kind = brief ? 'headshake' : size >= 0.55 || draw < 0.05 + 0.1 * fast ? 'slapper' : 'wobble'
    this.sign = Math.sign(offset) || side
    this.phase = this.swing = this.previous = this.direction = this.knock = 0
    this.attack = brief ? 0.055 : source === 'weave' ? 0.32 : source === 'dirt' ? 0.17 : 0.055
    this.frequency = 7.65 + 0.65 * draw
    this.returning = !brief && fast > 0.52 && draw < 0.42
    this.peak = 0
  }

  grow(size, target, time, change, bike, dt) {
    if (bike.v < 16) return size - 0.8 * dt
    if (this.kind === 'headshake') {
      if (bike.rough > 0.3 || size > 0.38) {
        this.kind = 'wobble'
        return Math.max(size, 0.4)
      }
      if (time > this.attack) return size * Math.exp(-5.3 * dt)
    }
    if (time <= this.attack && size < target) {
      size = Math.max(size + change * dt, target * Math.min(1, time / this.attack + 0.14))
    } else {
      size += change * dt
    }
    this.peak = Math.max(this.peak, size)
    if (this.returning && time > 0.85 && size < this.peak * 0.58) {
      this.returning = false
      if (bike.v > 48 && bike.rough < 0.3) size += Math.min(0.19, this.peak * 0.39) * (1 - 0.7 * bike.rear)
    }
    if (size >= 0.68) this.kind = 'slapper'
    return size
  }

  step(dt, bike, active, size, time) {
    const bump = Math.abs(bike.thump || 0)
    if (bump > 0.5 && this.thump <= 0.5) this.dipSpeed += Math.min(5, 3 * bump)
    this.thump = bump
    if (bike.land > 0.24) this.dipSpeed = Math.min(12, this.dipSpeed + 6 * bike.land)
    this.dipSpeed -= (700 * this.dip + 17 * this.dipSpeed) * dt
    this.dip += this.dipSpeed * dt

    let turn = 0
    if (active) {
      const rate = this.frequency - 1.55 * size + 0.18 * Math.sin(9 * time)
      this.phase += 2 * Math.PI * rate * dt
      const wave = Math.sin(this.phase) + 0.09 * Math.sin(this.phase * 1.71)
      const slap = this.kind === 'slapper'
      this.swing = this.sign * Math.max(-1, Math.min(1, wave * (slap ? 1.17 : 1)))
      turn = size * this.swing
      const direction = Math.sign(turn - this.previous)
      if (direction && direction !== this.direction) {
        const strength = Math.abs(this.previous)
        if (strength > 0.105) this.knock = Math.max(this.knock, strength * strength)
        this.direction = direction
      }
      this.roll = this.sign * size * (slap ? 0.036 : 0.021) * Math.sin(time * 13.5) * Math.min(1, time * 6)
    } else {
      this.kind = 'steady'
      this.swing = this.knock = 0
      this.roll *= Math.exp(-14 * dt)
    }
    const pull = active && time > 0.09 ? size * (this.kind === 'slapper' ? 0.10 : 0.055) : 0
    this.recoil += (pull - this.recoil) * (1 - Math.exp(-dt * (pull > this.recoil ? 10 : 5)))
    this.wrist += (turn - this.wrist) * (1 - Math.exp(-dt * 24))
    this.tagSpeed += ((turn - this.tag) * 410 - this.tagSpeed * 13) * dt
    this.tag += this.tagSpeed * dt
    this.previous = turn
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
