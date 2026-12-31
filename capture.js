export const resolutions = { Native: 0, '1080p': 1080, '720p': 720, '480p': 480 }
const profiles = ['Clean', 'Vivid', 'Early HD', 'Budget cam']
const lenses = ['Wide', 'Linear', 'Superwide', 'Fisheye']

export const captureSettings = {
  capture: { name: 'GoPro resolution', choice: Object.keys(resolutions), value: 'Native', about: 'Simulates a lower capture resolution in GoPro view. Does not change the display or recording settings.' },
  profile: { name: 'GoPro filter', choice: profiles, value: 'Clean', about: 'Vivid boosts colour. Early HD softens detail. Budget cam adds noise, colour bleed and compression.' },
  optics: { name: 'GoPro lens', choice: lenses, value: 'Wide', about: 'Linear straightens the edges. Superwide stretches the sides. Fisheye curves the whole frame.' },
  filterMix: { name: 'Filter strength', slider: [0, 100, 5], value: 75, unit: '%', about: 'Mix the filter with the clean image. Lens and resolution stay independent.' }
}

const sensor = `
  vec2 nbSize = vec2(1.0) / px;
  float nbRows = actionRows > 0.0 ? min(actionRows, nbSize.y) : nbSize.y;
  vec2 nbGrid = vec2(max(1.0, floor(nbRows * asp + .5)), nbRows);
  vec2 nbCell = floor(v * nbGrid);
  bool nbReduce = actionRows > 0.0 && nbRows < nbSize.y - .5;
  vec2 nbUV = nbReduce ? (nbCell + .5) / nbGrid : v;
`

const optics = `
  vec2 nbPlane = p * vec2(1.0, 1.0 / asp);
  float nbCorner = 1.0 + 1.0 / (asp * asp);
  float nbRadius = dot(nbPlane, nbPlane);
  vec2 nbWide = p * (1.0 + .24 * nbRadius) / (1.0 + .24 * nbCorner);
  if (actionOptics == 1) {
    q = mix(q, p, actionView);
  } else {
    if (actionOptics == 2) {
      nbWide = p * vec2(.64 + .36 * p.x * p.x, .85 + .15 * p.y * p.y);
    } else if (actionOptics == 3) {
      float nbR = sqrt(nbRadius / nbCorner);
      nbWide = p * (1.0 + .72 * nbR * nbR + .32 * pow(nbR, 4.0)) / 2.04;
    }
    q = mix(q, nbWide, actionLens);
  }
`

const sampling = `
  float nbAge = actionProfile == 3 ? actionMix : (actionProfile == 2 ? .55 * actionMix : 0.0);
  if (nbReduce || nbAge > 0.0) {
    vec2 nbStep = nbReduce ? 1.0 / nbGrid : px;
    vec2 nbTap = nbStep * (.25 + nbAge * (.18 + .19 * nbRadius));
    vec3 nbAvg = .25 * (
      textureLod(t, u + nbTap, 0.0).rgb + textureLod(t, u - nbTap, 0.0).rgb +
      textureLod(t, u + vec2(nbTap.x, -nbTap.y), 0.0).rgb +
      textureLod(t, u + vec2(-nbTap.x, nbTap.y), 0.0).rgb);
    float nbWeight = nbReduce ? clamp(1.6 * (1.0 - nbRows * px.y), .0, 1.0) : .0;
    c = mix(c, nbAvg, max(nbWeight, nbAge * .84));
    if (nbAge > 0.0) {
      vec2 nbShift = nbStep * (p * nbRadius * 1.5 + vec2(.65, 0.0));
      c.r = mix(c.r, textureLod(t, u + nbShift, 0.0).r, nbAge * .47);
      c.b = mix(c.b, textureLod(t, u - nbShift, 0.0).b, nbAge * .47);
    }
  }
`

const grade = `
  if (actionMix > 0.0 && actionProfile > 0) {
    vec3 nbRGB = c;
    float nbLuma = dot(c, vec3(.2126, .7152, .0722));
    if (actionProfile == 1) {
      nbRGB = (mix(vec3(nbLuma), c, 1.22) - .45) * 1.09 + .45;
    } else {
      bool nbCheap = actionProfile == 3;
      float nbFrame = floor(time * 30.0);
      float nbNoise = h(nbCell + mod(nbFrame, 127.0) * vec2(19.0, 43.0)) - .5;
      nbRGB = mix(vec3(nbLuma), c, nbCheap ? .74 : .92);
      nbRGB = nbCheap ? nbRGB * vec3(.94, 1.0, 1.04) + .018 : nbRGB * vec3(1.035, 1.0, .94) + .012;
      nbRGB *= 1.0 - (nbCheap ? .28 : .13) * smoothstep(.16, 1.32, nbRadius);
      nbRGB += nbNoise * (nbCheap ? .085 : .039) * (1.25 - clamp(nbLuma, .0, 1.0));
      if (nbCheap) {
        float nbBlock = h(floor(nbCell / 8.0) + floor(nbFrame / 4.0)) - .5;
        nbRGB = floor(max(nbRGB + nbBlock * .023, vec3(0.0)) * 63.0 + .5) / 63.0;
      }
    }
    c = mix(c, clamp(nbRGB, 0.0, 1.0), actionMix);
  }
`

export function capture(film, mod, settings) {
  const base = film.fragmentShader
  const start = /vec2\s+p\s*=\s*v(?=\s*\*\s*2\.\s*-\s*1\.)/
  const lens = 'vec2 u=q*.5+.5;u+=roll'
  const light = /c\s*\+=\s*texture2D\(tB,\s*u\)/
  const finish = 'vec3 n8='
  if (!base.includes(lens)) return () => {}
  const full = start.test(base) && light.test(base) && base.includes(finish)
  const uniforms = {
    actionLens: { value: 0 }, actionView: { value: 0 }, actionRows: { value: 0 },
    actionOptics: { value: 0 }, actionProfile: { value: 0 }, actionMix: { value: 0 }
  }
  const header = 'uniform float actionLens, actionView, actionRows, actionMix;\nuniform int actionOptics, actionProfile;\n'
  let shader = base.replace(lens, optics + lens)
  if (full) {
    shader = shader.replace(start, sensor + 'vec2 p=nbUV')
      .replace(light, sampling + '$&')
      .replace(finish, grade + finish)
  }
  shader = header + shader
  Object.assign(film.uniforms, uniforms)
  film.fragmentShader = shader
  film.needsUpdate = true
  mod.onOff(() => {
    for (const uniform of Object.values(uniforms)) uniform.value = 0
    if (film.fragmentShader !== shader) return
    film.fragmentShader = base
    for (const name of Object.keys(uniforms)) delete film.uniforms[name]
    film.needsUpdate = true
  })
  return (blend, enabled) => {
    uniforms.actionView.value = blend
    uniforms.actionLens.value = blend * settings.curve / 100
    uniforms.actionRows.value = enabled ? resolutions[settings.capture] || 0 : 0
    uniforms.actionOptics.value = Math.max(0, lenses.indexOf(settings.optics))
    uniforms.actionProfile.value = Math.max(0, profiles.indexOf(settings.profile))
    uniforms.actionMix.value = enabled ? blend * settings.filterMix / 100 : 0
  }
}
