import { PLATES, plateSheet } from './plates.js'

const UNPACK = '(iLp.y-floor(iLp.y))/.9,floor(iLp.y)-1.,iLp.w);'
const UNPACKED = '(iLp.y-floor(iLp.y))/.9,mod(floor(iLp.y),4.)-1.,iLp.w);vPl=floor(iLp.y/4.);'
const DRAWN = /vec2 q=lu\*vec2\(5\.,1\.\);float ch=0\.;[\s\S]*?pl=mix\(pl,vec3\(\.02,\.05,\.25\),step\(q\.x,\.40\)\);/
const PLATE = 'float pn=floor(vPl+.5);vec3 pl=texture2D(tPl,vec2((mod(pn,4.)+.004+.992*lu.x)/4.,1.-(floor(pn/4.)+.08+.84*(1.-lu.y))/16.)).rgb*vec3(.34,.33,.30);'

export function addPlates(game, mod, traffic) {
  const sheet = new game.three.CanvasTexture(plateSheet())
  sheet.colorSpace = 'srgb'
  sheet.anisotropy = 8
  const uniform = { value: sheet }
  const seen = new WeakMap()
  let given = Math.floor(Math.random() * PLATES)

  function plateOf(car) {
    const age = car.age ?? 0
    const known = seen.get(car)
    if (known && age >= known.age) {
      known.age = age
      return known.plate
    }
    given = (given + 1) % PLATES
    seen.set(car, { age, plate: given })
    return given
  }

  const declare = (text, line) => text.replace(/void\s+main\s*\(/, start => line + '\n' + start)
  game.shader(text => {
    if (text.includes(UNPACK)) return declare(text.replace(UNPACK, UNPACKED), 'out float vPl;')
    if (DRAWN.test(text)) return declare(text.replace(DRAWN, PLATE), 'in float vPl;uniform sampler2D tPl;')
    return text
  })

  const materials = new Set()
  for (const [kind, mesh] of Object.entries(traffic.mesh)) {
    for (const material of [mesh.material].flat()) materials.add(material)
    const lamps = mesh.iLp
    const write = lamps.setXYZW
    lamps.setXYZW = function (i, x, y, z, w) {
      const car = traffic.shown.at(-1)?.q
      return write.call(this, i, x, car ? y + 4 * plateOf(car) : y, z, w)
    }
    mod.onOff(() => { delete lamps.setXYZW })
    if (/^(truck|semi)/.test(kind)) mod.onOff(signs(mesh.geometry))
  }
  for (const material of materials) {
    if (material.uniforms) material.uniforms.tPl = uniform
    const own = material.onBeforeCompile
    material.onBeforeCompile = function (shader, renderer) {
      own.call(this, shader, renderer)
      shader.uniforms.tPl = uniform
    }
    material.needsUpdate = true
  }
}

function signs(geometry) {
  const { position, normal, color, aEm } = geometry.attributes
  let back = -Infinity
  for (let i = 0; i < position.count; i++) back = Math.max(back, position.getZ(i))
  const sign = []
  for (let i = 0; i < position.count; i++) {
    const grey = Math.abs(color.getX(i) - 0.45) < 0.01 && Math.abs(color.getZ(i) - 0.5) < 0.01
    const edge = Math.abs(Math.abs(position.getX(i)) - 0.26) < 0.01
    if (grey && edge && normal.getZ(i) > 0.8 && position.getY(i) < 1.1 && position.getZ(i) > back - 0.2) sign.push(i)
  }
  const before = sign.map(i => [i, color.getX(i), color.getY(i), color.getZ(i), aEm.getX(i)])
  const heights = sign.map(i => position.getY(i))
  const low = Math.min(...heights), high = Math.max(...heights)
  for (const i of sign) {
    color.setXYZ(i, position.getX(i) / 0.52 + 0.5, (position.getY(i) - low) / (high - low), 4.7)
    aEm.setX(i, 7)
  }
  color.needsUpdate = aEm.needsUpdate = true
  return () => {
    for (const [i, r, g, b, glow] of before) {
      color.setXYZ(i, r, g, b)
      aEm.setX(i, glow)
    }
    color.needsUpdate = aEm.needsUpdate = true
  }
}
