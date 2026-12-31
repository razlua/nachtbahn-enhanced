import { clamp, near } from './wobble.js'
import { Clamp } from './clamp.js'

const soft = x => x * x * (3 - 2 * x)
const POSE = {
  out: { at: [0.29, -0.072, -0.275], hold: [0.62, 0.72, 0.42], bend: 0.13 },
  low: { at: [0.285, -0.07, -0.255], hold: [0.38, 0.8, 0.25], bend: 0.22 },
  leg: { at: [0.19, -0.335, -0.075], hold: [-0.32, 0.12, 0.05], bend: 0.34 }
}
const REST_FINGERS = [
  { curl: [0.045, 0.21, 0.32], spread: -0.13 },
  { curl: [0.075, 0.27, 0.39], spread: -0.025 },
  { curl: [0.12, 0.36, 0.51], spread: 0.065 },
  { curl: [0.17, 0.45, 0.64], spread: 0.19 }
]
const THUMB = [0, 0, 0.3]
const REST_THUMB = [0.14, -0.38, 0.13]
const TIP = { joint: [0.0015, -0.0175, -0.0125], axis: [0.264, 0.373, 0.627], turn: -0.9 }
const AXIS = [0, 0.914, 0.406], STEM = [0, -0.17, -0.335], KEY = [0, -0.137, -0.25]

export class Hands {
  static POSE = POSE
  static THUMB = THUMB
  static TIP = TIP
  constructor(rig, turned) {
    this.e = turned.clone()
    this.now = [0, 0, 0]
    this.base = [0, 0, 0]
    this.body = [0, 0, 0]
    const V = rig.W[0].constructor, M = rig.M[0].constructor
    this.v = Array.from({ length: 9 }, () => new V())
    this.m = Array.from({ length: 9 }, () => new M())
    this.free = [0, 0]
    this.speed = [0, 0]
    this.low = this.leg = 0
    this.resetTank()
    this.swing = 0
    this.flex = new M()
    this.wrist = 0
    this.time = 0
    this.sway = [0, 0, 0]
    this.out = [new M(), new M()]
    this.turned = new Map()
    this.clamp = new Clamp()
    this.tag = new M()
  }

  resetTank() {
    this.rest = 0
    this.model = null
    this.tankHeight = -0.205
  }

  measureTank(mount) {
    if (!mount.now || mount.now === this.model) return
    this.model = mount.now
    const point = this.v[8]
    let top = -Infinity
    for (const mesh of mount.now.meshes) {
      if (mesh.name !== 'tank') continue
      const position = mesh.geometry.attributes.position
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(mesh.matrix)
        if (Math.abs(point.x + 0.055) < 0.016 && Math.abs(point.z + 0.135) < 0.02) top = Math.max(top, point.y)
      }
    }
    this.tankHeight = Number.isFinite(top) ? top : -0.205
  }

  move(dt, want, low, leg, wind, lean, rest, mount) {
    this.rest = soft(rest)
    if (rest) this.measureTank(mount)
    this.time += dt
    this.wind = wind
    for (const i of [0, 1]) {
      const pull = want[i] ? 62 : 95
      this.speed[i] += ((want[i] - this.free[i]) * pull - this.speed[i] * 2 * Math.sqrt(pull) * 0.92) * dt
      this.free[i] = clamp(this.free[i] + this.speed[i] * dt, 0, 1.03)
    }
    this.low = near(this.low, low, 7, dt)
    this.leg = near(this.leg, leg, 7, dt)
    this.lean = near(this.lean || 0, lean, 5, dt)
    for (const i of [0, 1, 2]) this.body[i] = near(this.body[i], this.base[i] * (i ? 0.45 : 1), 4, dt)
  }

  cockpit(a, yaw, roll) {
    this.now = [a[3], a[4], a[5]]
    this.base = [a[3], a[4] - yaw, a[5] - roll]
  }

  turn(meshes, angle, motion) {
    this.wrist = motion ? 0.10 * (motion.wrist - motion.previous) : 0
    this.swing = angle
    const swung = Math.abs(angle) > 1e-4 || !!motion
    if (swung) this.swingTag(angle, motion)
    const T = this.steer(angle)
    this.clamp.turn(meshes, swung ? T : null, this.tag)
    for (const m of meshes) {
      if (m.name != 'bars') continue
      let home = this.turned.get(m)
      if (!home) {
        if (Math.abs(angle) < 1e-5) continue
        m.updateMatrix()
        this.turned.set(m, (home = m.matrix.clone()))
        m.matrixAutoUpdate = false
      }
      m.matrix.multiplyMatrices(T, home)
      m.matrixWorldNeedsUpdate = true
    }
    if (this.turned.size > 40) this.turned.clear()
  }

  swingTag(angle, motion) {
    const [, p, u] = this.v
    const T = this.steer(angle)
    p.set(...KEY).applyMatrix4(T)
    const [x, y, z] = [p.x, p.y, p.z]
    this.tag.makeRotationAxis(u.set(...AXIS), angle * 0.35 + (motion ? 0.28 * motion.tag : 0))
    p.set(...KEY).applyMatrix4(this.tag)
    this.tag.setPosition(x - p.x, y - p.y, z - p.z)
  }

  steer(angle) {
    const [a, b] = this.m, [p, u] = this.v
    p.set(...STEM)
    a.makeRotationAxis(u.set(...AXIS), angle)
    p.applyMatrix4(a)
    a.setPosition(STEM[0] - p.x, STEM[1] - p.y, STEM[2] - p.z)
    return a
  }

  frames(rig, neck) {
    const T = this.steer(this.swing).clone()
    return [0, 1].map(i => {
      const M = this.out[i].multiplyMatrices(T, rig.M[i])
      const k = this.free[i]
      if (this.wrist && k < 0.1) M.multiply(this.flex.makeRotationX((i ? 1 : -1) * this.wrist * (1 - 10 * k)))
      const tank = i ? 0 : this.rest
      if (k < 0.002 && !tank) return M
      const go = soft(clamp((k - 0.1) / 0.9, 0, 1))
      const s = i ? 1 : -1
      const [, , from, to, aim, x, y, z] = this.v
      const [, , A, R, B] = this.m
      const low = i ? 0 : this.low, leg = i ? 0 : this.leg
      const mix = f => { const q = f(POSE.out) + (f(POSE.low) - f(POSE.out)) * low; return q + (f(POSE.leg) - q) * leg }
      const calm = 1 - 0.85 * leg, t = this.time, w = this.wind * calm

      R.makeRotationFromEuler(this.euler(...this.now)).invert()
      B.makeRotationFromEuler(this.euler(...this.body.map((c, n) => c + (this.base[n] - c) * leg)))
      R.multiply(B)

      const wave = 0.004 * Math.sin(t * 1.7 + i * 2) + w * (0.007 * Math.sin(t * 7.3 + i) + 0.005 * Math.sin(t * 11.9 + 2 * i))
      to.set(
        s * mix(p => p.at[0]) + 0.004 * Math.sin(t * 1.3 + i) * calm,
        mix(p => p.at[1]) + wave + 0.09 * s * this.lean * calm,
        mix(p => p.at[2]) + w * 0.006 * Math.sin(t * 5.1 + 3 * i)
      ).applyMatrix4(R).add(neck)

      x.setFromMatrixColumn(M, 0); const size = x.length()
      A.makeRotationFromEuler(this.euler(mix(p => p.hold[0]) + 0.05 * w * Math.sin(t * 8.7 + i), -s * mix(p => p.hold[1]), -s * mix(p => p.hold[2]) - s * 0.06 * w * Math.sin(t * 6.1 + i)))
      A.premultiply(R)
      B.makeBasis(x.set(s, 0, 0), y.set(0, 0, -1), z.set(0, 1, 0))
      A.multiply(B)

      from.setFromMatrixPosition(M)
      aim.copy(from).lerp(to, go)
      aim.y += 0.05 * Math.sin(Math.PI * go)
      aim.z += 0.03 * Math.sin(Math.PI * go)
      this.blend(M, A, go)
      if (tank) {
        const arc = Math.sin(Math.PI * tank)
        to.set(-0.036, this.tankHeight + 0.023, -0.135)
        aim.lerp(to, tank)
        aim.y += 0.061 * arc
        aim.x -= 0.009 * arc
        A.makeRotationFromEuler(this.euler(0.21, -0.42, 0.12))
        A.multiply(B.makeBasis(x.set(-1, 0, 0), y.set(0, 0, -1), z.set(0, 1, 0)))
        this.blend(M, A, tank)
      }
      M.setPosition(aim)
      if (Math.abs(size - 1) > 1e-4) M.scale(x.set(size, size, size))
      return M
    })
  }

  euler(a, b, c) { return this.e.set(a, b, c, 'YXZ') }

  blend(M, A, k) {
    const [, , , , , x, y, z] = this.v, g = this.v[8]
    const pull = (o, n) => { o.setFromMatrixColumn(M, n).normalize(); return o.lerp(g.setFromMatrixColumn(A, n), k).normalize() }
    pull(y, 1); pull(z, 2)
    z.addScaledVector(y, -y.dot(z)).normalize()
    const hand = Math.sign(M.determinant())
    x.crossVectors(y, z).multiplyScalar(hand)
    M.makeBasis(x, y, z)
  }

  open(rig, frames) {
    for (const i of [0, 1]) {
      const tank = i ? 0 : this.rest
      const k = soft(clamp(Math.max(this.free[i], tank) * 3.2, 0, 1))
      if (k < 0.01) continue
      const bend = i ? POSE.out.bend : (POSE.out.bend + (POSE.low.bend - POSE.out.bend) * this.low) * (1 - this.leg) + POSE.leg.bend * this.leg
      const [, , , , , , J, N, d] = this.v
      const [, , , , B, W, H, F, S] = this.m
      H.copy(frames[i]).invert()
      const bones = rig.bones[i], bind = rig.bind[i]
      bind.forEach((finger, e) => {
        const sway = 0.05 * (1 - tank) * this.wind * Math.sin(this.time * 9 + e * 1.3 + i)
        const joint = [], load = n => {
          const [a, b, c] = [0, 1, 2].map(r => bones[(2 + e * 3 + n) * 3 + r])
          return new B.constructor().set(a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w, c.x, c.y, c.z, c.w, 0, 0, 0, 1).premultiply(H)
        }
        const L = [load(0), load(1), load(2)]
        for (let n = 0; n < 3; n++) joint.push(new J.constructor().copy(finger[n].o).applyMatrix4(L[n]))
        J.copy(joint[0])
        const rest = REST_FINGERS[e]
        const spread = [-0.1, -0.02, 0.07, 0.17][e]
        let should = 0.06 + bend * 0.7 + 0.05 * e + sway
        for (let n = 0; n < 3; n++) {
          if (n < 2) d.copy(joint[n + 1]).sub(joint[n])
          else d.copy(finger[2].X).transformDirection(L[2]).multiplyScalar(this.along(finger))
          const is = Math.atan2(-d.z, d.y)
          let turn = should + (rest.curl[n] - should) * tank - is
          while (turn > Math.PI) turn -= 2 * Math.PI
          while (turn < -Math.PI) turn += 2 * Math.PI
          turn *= k
          should += bend * (1 + 0.16 * e) + 0.04 * e
          S.makeRotationX(-turn)
          F.makeRotationZ((spread + (rest.spread - spread) * tank) * -k)
          S.premultiply(F)
          N.copy(joint[n]).applyMatrix4(S)
          S.setPosition(J.x - N.x, J.y - N.y, J.z - N.z)
          if (n < 2) J.copy(joint[n + 1]).applyMatrix4(S)
          W.multiplyMatrices(S, L[n]).premultiply(frames[i])
          this.store(bones, 2 + e * 3 + n, W)
        }
      })
      for (const n of [14, 15]) {
        const [a, b, c] = [0, 1, 2].map(r => bones[n * 3 + r])
        W.set(a.x, a.y, a.z, a.w, b.x, b.y, b.z, b.w, c.x, c.y, c.z, c.w, 0, 0, 0, 1).premultiply(H)
        S.makeRotationFromEuler(this.euler(...THUMB.map((a, j) => (a + (REST_THUMB[j] - a) * tank) * k)))
        J.set(0.0165 + 0.019, -0.052, 0.004)
        N.copy(J).applyMatrix4(S)
        S.setPosition(J.x - N.x, J.y - N.y, J.z - N.z)
        W.premultiply(S)
        if (n == 15) {
          J.set(...TIP.joint).applyMatrix4(S)
          F.makeRotationAxis(d.set(...TIP.axis).normalize(), (TIP.turn + (-0.1 - TIP.turn) * tank) * k)
          N.copy(J).applyMatrix4(F)
          F.setPosition(J.x - N.x, J.y - N.y, J.z - N.z)
          W.premultiply(F)
        }
        W.premultiply(frames[i])
        this.store(bones, n, W)
      }
    }
  }

  along(finger) {
    const d = this.v[7].copy(finger[1].o).sub(finger[0].o)
    return Math.sign(d.dot(finger[0].X)) || 1
  }

  store(bones, n, W) {
    const e = W.elements
    for (let r = 0; r < 3; r++) bones[n * 3 + r].set(e[r], e[r + 4], e[r + 8], e[r + 12])
  }

  restore() {
    for (const [m, home] of this.turned) {
      m.matrixAutoUpdate = true
      home.decompose(m.position, m.quaternion, m.scale)
    }
    this.turned.clear()
    this.clamp.reset()
  }
}
