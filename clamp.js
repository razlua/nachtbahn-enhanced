export class Clamp {
  constructor() {
    this.parts = new WeakMap()
    this.changed = new Map()
    this.copies = new Map()
    this.meshes = null
  }

  turn(meshes, turned, tagTurned) {
    if (meshes !== this.meshes) {
      this.reset()
      this.meshes = meshes
    }
    const front = meshes.filter(mesh => mesh.name === 'front')

    if (!turned) {
      this.rest()
      const next = front.find(mesh => !this.parts.has(mesh.geometry))
      if (next) this.split(next)
      return
    }

    for (const mesh of front) {
      const geometry = mesh.geometry
      if (!this.parts.has(geometry)) this.split(mesh)
      const part = this.parts.get(geometry)
      if (this.changed.has(mesh) && this.changed.get(mesh) !== geometry) this.whole(mesh)
      const copy = this.copyOf(mesh)
      copy.visible = mesh.visible && !!part
      if (!part) continue

      geometry.setIndex(part.still)
      this.changed.set(mesh, geometry)
      copy.geometry = part.moving
      copy.material = mesh.material
      copy.matrix.multiplyMatrices(turned, mesh.matrix)
      copy.matrixWorldNeedsUpdate = true
    }
    this.place('phone', turned)
    this.place('tag', tagTurned)
  }

  copyOf(mesh) {
    let copy = this.copies.get(mesh)
    if (!copy) {
      copy = new mesh.constructor(mesh.geometry, mesh.material)
      copy.name = 'clamp'
      copy.frustumCulled = false
      copy.renderOrder = mesh.renderOrder
      copy.matrixAutoUpdate = false
      mesh.parent.add(copy)
      this.copies.set(mesh, copy)
    }
    return copy
  }

  place(name, matrix) {
    const object = this.meshes[0]?.parent?.children.find(child => child.name === name)
    if (!object) return
    object.matrixAutoUpdate = false
    if (matrix) object.matrix.copy(matrix)
    else object.matrix.identity()
    object.matrixWorldNeedsUpdate = true
  }

  split(mesh) {
    const geometry = mesh.geometry
    const position = geometry.attributes.position
    const index = geometry.index.array
    mesh.updateMatrix()
    const m = mesh.matrix.elements

    const points = new Float32Array(position.count * 3)
    const group = new Uint32Array(position.count)
    const seen = new Map()
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i)
      let key = 0
      for (let axis = 0; axis < 3; axis++) {
        const value = m[axis] * x + m[4 + axis] * y + m[8 + axis] * z + m[12 + axis]
        points[i * 3 + axis] = value
        key = key * 65536 + Math.round(value * 20000) + 32768
      }
      if (!seen.has(key)) seen.set(key, i)
      group[i] = seen.get(key)
    }

    const find = i => {
      while (group[i] !== i) i = group[i] = group[group[i]]
      return i
    }
    for (let i = 0; i < index.length; i += 3) {
      const first = find(index[i])
      group[find(index[i + 1])] = first
      group[find(index[i + 2])] = first
    }

    const boxes = new Map()
    for (const i of index) {
      const id = find(i)
      let box = boxes.get(id)
      if (!box) boxes.set(id, box = [9, 9, 9, -9, -9, -9])
      for (let axis = 0; axis < 3; axis++) {
        box[axis] = Math.min(box[axis], points[i * 3 + axis])
        box[axis + 3] = Math.max(box[axis + 3], points[i * 3 + axis])
      }
    }

    const still = [], moving = []
    for (let i = 0; i < index.length; i += 3) {
      const list = this.belongs(boxes.get(find(index[i])), mesh.material.name0) ? moving : still
      list.push(index[i], index[i + 1], index[i + 2])
    }
    if (!moving.length) return this.parts.set(geometry, null)

    const Index = geometry.index.constructor
    const Numbers = index.constructor
    const copy = new geometry.constructor()
    for (const name in geometry.attributes) copy.setAttribute(name, geometry.attributes[name])
    copy.setIndex(new Index(new Numbers(moving), 1))
    this.parts.set(geometry, { whole: geometry.index, still: new Index(new Numbers(still), 1), moving: copy })
  }

  belongs([x1, y1, z1, x2, y2, z2], material) {
    const x = (x1 + x2) / 2, y = (y1 + y2) / 2, z = (z1 + z2) / 2
    const forkTube = Math.abs(x) > 0.09 && y1 < -0.35 && y2 > -0.2 && z1 < -0.42
    if (forkTube) return true
    if (material === 'rubber' || z < -0.39 || z > -0.245) return false
    const height = (y + 0.142) * 0.914 + (z + 0.315) * 0.406
    return height > (material === 'hose' ? -0.016 : -0.027)
  }

  whole(mesh) {
    const geometry = this.changed.get(mesh)
    geometry.setIndex(this.parts.get(geometry).whole)
    this.changed.delete(mesh)
  }

  rest() {
    if (!this.changed.size) return
    for (const mesh of [...this.changed.keys()]) this.whole(mesh)
    for (const copy of this.copies.values()) copy.visible = false
    this.place('phone')
    this.place('tag')
  }

  reset() {
    if (this.meshes) this.rest()
    for (const copy of this.copies.values()) copy.parent?.remove(copy)
    this.copies.clear()
    this.changed.clear()
  }
}
