export const PLACE = { y: -1.27, z: 0.24, cut: 0.02 }
const AS = { bikepaint: 'body', chrome: 'alloy', metal: 'cast' }

export class Tail {
  static PLACE = PLACE

  constructor(mount, whole, forms) {
    Object.assign(this, { mount, whole, forms, own: {}, on: null })
  }

  show(visible, light = 0) {
    const now = this.mount.now
    if (this.on && this.on.bike !== now) this.drop()
    if (!this.on && visible && now?.meshes?.length) this.build(now)
    if (!this.on) return
    for (const m of this.on.meshes) m.visible = visible
    if (this.own.lamp) this.own.lamp.emissiveIntensity = 1.5 + 6 * light
  }

  build(now) {
    this.on = { bike: now, meshes: [] }
    const Mesh = now.meshes[0].constructor, leg = this.mount.legs[0].geometry, form = this.forms?.[now.id]
    const Geometry = leg.constructor, Attribute = leg.attributes.position.constructor
    this.whole.updateMatrixWorld(true)
    this.whole.traverse(m => {
      const name = m.isMesh && m.material.name
      if (!name || name == 'glass') return
      const from = m.geometry, { position: P, normal: N, color: C } = from.attributes, n = P.count
      const p = m.position.clone(), turn = m.matrixWorld
      const soft = name == 'bikepaint' ? 0.8 : 0.5
      const at = new Float32Array(n * 3), up = new Float32Array(n * 3), shade = new Float32Array(n * 3)
      for (let i = 0; i < n; i++) {
        p.fromBufferAttribute(P, i).applyMatrix4(turn)
        const [x, y, z] = form ? form(p.x, p.y, p.z) : [p.x, p.y, p.z]
        at.set([x, y + PLACE.y, z + PLACE.z], i * 3)
        up.set(p.fromBufferAttribute(N, i).transformDirection(turn).toArray(), i * 3)
        shade.fill(C ? soft + (1 - soft) * C.getX(i) : 1, i * 3, i * 3 + 3)
      }
      const all = from.index.array, keep = []
      const cut = PLACE.z + (name == 'bikepaint' ? 0.12 : PLACE.cut)
      const behind = i => at[i * 3 + 2] > cut && (name != 'bikepaint' || Math.abs(at[i * 3]) < 0.16)
      for (let i = 0; i < all.length; i += 3) if (behind(all[i]) && behind(all[i + 1]) && behind(all[i + 2])) keep.push(all[i], all[i + 1], all[i + 2])
      if (!keep.length) return
      const g = new Geometry()
      g.setAttribute('position', new Attribute(at, 3))
      g.setAttribute('normal', new Attribute(up, 3))
      g.setAttribute('color', new Attribute(shade, 3))
      g.setAttribute('uv', new Attribute(new Float32Array(n * 2), 2))
      g.setIndex(keep)
      const t = new Mesh(g, this.paint(name, now))
      t.name = 'tail'
      t.frustumCulled = false
      t.renderOrder = -4.8
      this.mount.bike.add(t)
      this.on.meshes.push(t)
    })
  }

  paint(name, now) {
    if (name != 'lamp') return this.mount.steelOf(AS[name] || name, now.B)
    if (!this.own.lamp) {
      const from = this.mount.steelOf('red', now.B), m = (this.own.lamp = from.clone())
      m.onBeforeCompile = from.onBeforeCompile
      m.customProgramCacheKey = from.customProgramCacheKey
      m.emissive.setRGB(1, 0.035, 0.015)
    }
    return this.own.lamp
  }

  drop() {
    for (const m of this.on?.meshes || []) {
      m.removeFromParent()
      m.geometry.dispose()
    }
    this.on = null
  }
}
