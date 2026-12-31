export const mounts = {
  'Helmet top': { height: 0.225, back: 0.075, angle: 0.235, lean: 0.34, turn: 0.105, vibration: 1.16, spring: 8 },
  Chin: { height: -0.022, back: -0.015, angle: 0.115, lean: 0.29, turn: 0.095, vibration: 1, spring: 11 },
  Chest: { height: -0.235, back: 0.145, angle: 0.035, lean: 0.68, turn: 0.018, vibration: 0.45, spring: 17 }
}

export class ActionCamera {
  constructor(game, mod, settings, active) {
    this.settings = settings
    this.mix = 0
    this.roll = this.pitch = this.yaw = 0
    this.lens = { value: 0 }
    this.enabled = true
    this.held = false
    this.active = active
    game.change('main.WF', old => () => {
      const base = old()
      return base + (settings.actionFov - base) * this.mix
    })
    const film = game.get('main.post').mFin
    this.film = film
    film.nachtbahnGoPro = this.enabled
    mod.onOff(() => { delete film.nachtbahnGoPro })
    const base = film.fragmentShader
    const sample = 'vec2 u=q*.5+.5;u+=roll'
    if (base.includes(sample)) {
      film.uniforms.actionLens = this.lens
      const shader = 'uniform float actionLens;\n' + base.replace(sample, `
        vec2 actionPlane = p * vec2(1., 1. / asp);
        float corner = 1. + 1. / (asp * asp);
        float radius = dot(actionPlane, actionPlane);
        vec2 wide = p * (1. + .24 * radius) / (1. + .24 * corner);
        q = mix(q, wide, actionLens);
        vec2 u=q*.5+.5;u+=roll`)
      film.fragmentShader = shader
      film.needsUpdate = true
      mod.onOff(() => {
        this.lens.value = 0
        if (film.fragmentShader === shader) {
          film.fragmentShader = base
          delete film.uniforms.actionLens
          film.needsUpdate = true
        }
      })
    }
  }

  update(dt, bike, pressed, paused, resting) {
    if (pressed && !this.held && this.active()) this.enabled = !this.enabled
    this.film.nachtbahnGoPro = this.enabled
    this.held = pressed
    if (paused) return
    if (!this.active()) {
      this.mix = this.roll = this.pitch = this.yaw = this.lens.value = 0
      return
    }
    const follow = (value, target, rate) => value + (target - value) * (1 - Math.exp(-rate * dt))
    this.mix = follow(this.mix, +this.enabled, 9)
    if (Math.abs(this.mix - this.enabled) < 0.001) this.mix = +this.enabled
    this.lens.value = this.mix * this.settings.curve / 100
    const mount = this.mount
    const steady = this.settings.stabilize / 100
    const lean = Math.max(-1, Math.min(1, bike.lean))
    const tuck = bike.tuck || 0
    const chest = mount === mounts.Chest
    this.height = mount.height + (chest ? 0.19 * tuck : 0)
    this.back = mount.back + (chest ? 0.065 * tuck : 0)
    this.side = Math.sin(lean) * this.height * 0.32
    this.roll = follow(this.roll, -lean * mount.lean * (1 - 0.93 * steady), mount.spring + steady * 9)
    this.yaw = follow(this.yaw, -lean * mount.turn, mount.spring)
    this.pitch = follow(this.pitch, -(mount.angle + 0.048 * tuck + 0.065 * resting), mount.spring)
  }

  get mount() {
    return mounts[this.settings.cameraMount] || mounts['Helmet top']
  }

  pose(to, look, motion, amount) {
    const k = this.mix * (1 - look)
    if (k) {
      to[0] += this.side * k
      to[1] += this.height * k
      to[2] += this.back * k
      to[3] += this.pitch * k
      to[4] += this.yaw * k
      to[5] += this.roll * k
    }
    const scale = 1 + (this.mount.vibration - 1) * k
    if (amount) motion.camera(to, amount * (1 - look) * scale)
  }
}
