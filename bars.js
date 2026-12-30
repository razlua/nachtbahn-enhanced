import { Clamp } from './clamp.js'

export class Bars {
  constructor(THREE) {
    this.axis = new THREE.Vector3(0, 0.914, 0.406)
    this.stem = new THREE.Vector3(0, -0.17, -0.335)
    this.offset = new THREE.Vector3()
    this.matrix = new THREE.Matrix4()
    this.hands = [new THREE.Matrix4(), new THREE.Matrix4()]
    this.key = new THREE.Vector3(0, -0.137, -0.25)
    this.tag = new THREE.Matrix4()
    this.clamp = new Clamp()
    this.original = new Map()
    this.angle = 0
    this.flex = new THREE.Matrix4()
    this.wrist = 0
  }

  turn(meshes, angle, motion) {
    this.wrist = motion ? 0.10 * (motion.wrist - motion.previous) : 0
    this.angle = angle
    this.matrix.makeRotationAxis(this.axis, angle)
    this.offset.copy(this.stem).applyMatrix4(this.matrix)
    this.matrix.setPosition(this.stem.clone().sub(this.offset))

    const keyAt = this.key.clone().applyMatrix4(this.matrix)
    this.tag.makeRotationAxis(this.axis, angle * 0.35 + (motion ? 0.28 * motion.tag : 0))
    this.tag.setPosition(keyAt.sub(this.key.clone().applyMatrix4(this.tag)))
    this.clamp.turn(meshes, angle || motion ? this.matrix : null, this.tag)

    for (const mesh of meshes) {
      if (mesh.name !== 'bars') continue
      if (!this.original.has(mesh)) {
        if (!angle) continue
        mesh.updateMatrix()
        mesh.matrixAutoUpdate = false
        this.original.set(mesh, mesh.matrix.clone())
      }
      mesh.matrix.multiplyMatrices(this.matrix, this.original.get(mesh))
      mesh.matrixWorldNeedsUpdate = true
    }
    if (!angle && this.original.size) this.reset()
  }

  moveHands(hands) {
    return this.hands.map((matrix, i) => {
      matrix.multiplyMatrices(this.matrix, hands[i])
      if (this.wrist) matrix.multiply(this.flex.makeRotationX((i ? 1 : -1) * this.wrist))
      return matrix
    })
  }

  reset() {
    for (const [mesh, matrix] of this.original) {
      mesh.matrixAutoUpdate = true
      matrix.decompose(mesh.position, mesh.quaternion, mesh.scale)
    }
    this.original.clear()
  }

  remove() {
    this.reset()
    this.clamp.reset()
  }
}
