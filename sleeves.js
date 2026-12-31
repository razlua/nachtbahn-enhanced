export function addSleeves(game, mod, settings, bike, state, mount, free, menuOpen) {
  const sleeves = new Map()
  const clamp = x => Math.max(0, Math.min(1, x))
  const smooth = x => x * x * (3 - 2 * x)
  const approach = (x, y, speed, dt) => x + (y - x) * (1 - Math.exp(-speed * dt))
  let time = 0, load = 0, rise = 0, tuck = null

  game.shader((source, kind) => {
    if (kind !== 'vertex' || !source.includes('vec3 cloth()') || source.includes('sfLift')) return source
    const start = source.indexOf('vec3 cloth()')
    const end = source.indexOf('vCl=vec4(', start)
    const finish = source.indexOf('pSk=P;', end)
    if (end < 0 || finish < 0) return source
    const folds = `
      float sfPacked = position.z * 1024.0;
      float sfLift = max(0.0, (floor(sfPacked) - 1.0) / 512.0);
      float sfDrift = 0.0;
      if (sfLift > 0.0001) {
        float sfA = position.x * 6.2831853;
        float sfStart = smoothstep(uCuff + .004, uCuff + .056, s);
        float sfEnd = 1.0 - smoothstep(.225, .355, s);
        float sfMask = sfStart * sfEnd;
        float sfShelter = .70 + .30 * clamp(dot(N, uAir.xyz), -1.0, 1.0);
        float sfAngle = sfA + sd * 1.67;
        float sfOne = 65.0*s - 22.0*uT + 1.15*sin(sfAngle) + sd*1.9;
        float sfTwo = 113.0*s - 38.0*uT + 2.0*sfA + .72*sin(uT*4.4 + sd);
        float sfPulse = .78 + .22*sin(29.0*s - 8.6*uT + sd);
        float sfAmp = .012 * sfLift * sfMask * sfShelter * sfPulse;
        float sfWave = .72*sin(sfOne) + .28*sin(sfTwo);
        float sfSlope = sfAmp * (46.8*cos(sfOne) + 31.64*cos(sfTwo));
        float sfSide = sfAmp * (.828*cos(sfOne)*cos(sfAngle) + .56*cos(sfTwo));
        vec3 sfAcross = F[0]*cos(sfA) - F[1]*sin(sfA);
        P += N * sfAmp * (.46 + sfWave);
        P += uAir.xyz * sfAmp * (.25 + .16*sin(sfOne));
        N = normalize(N - T*sfSlope - sfAcross*sfSide*24.0);
        sfDrift = fract(sfPacked) - s + sfAmp * (.27*cos(sfOne) + .09*cos(sfTwo));
      }
    `
    const detail = `
      vCl.y += sfDrift * 1.6;
      vRe.z += sfDrift * 1.6;
    `
    return source.slice(0, end) + folds + source.slice(end, finish) + detail + source.slice(finish)
  })

  function prepare(geometry) {
    const position = geometry.attributes.position
    const rows = geometry.userData.s
    if (!rows?.length || position?.itemSize !== 3 || position.count % rows.length) return null
    const columns = position.count / rows.length
    if (columns < 3) return null
    const phase = new Float32Array(columns)
    for (let i = 0; i < columns; i++) phase[i] = Math.sin(i * 2 * Math.PI / (columns - 1))
    return { position, saved: position.array.slice(), rows, columns, phase, dirty: false }
  }

  function restore(panel) {
    if (!panel.dirty) return
    panel.position.array.set(panel.saved)
    panel.position.needsUpdate = true
    panel.dirty = false
  }

  function move(panel, side, cuff, amount) {
    const { position, rows, columns, phase } = panel
    const data = position.array
    const travel = .0065 * settings.foldTravel / 100 * Math.min(1.2, amount)
    const drift = time * 12.5 + side * 2.2 + .55 * Math.sin(time * 3.1 + side)
    const twist = .35 * Math.sin(time * 4.7 - side)
    const signal = 1 + Math.round(amount * 512)
    if (signal === 1 && panel.resting) return
    panel.resting = signal === 1
    for (let row = 0; row < rows.length; row++) {
      const s = rows[row]
      const free = smooth(clamp((s - cuff - .004) / .062)) * smooth(clamp((.36 - s) / .14))
      const pull = panel.resting ? 0 : travel * free
      const wave = .72 * Math.sin(s * 38 - drift) + .28 * Math.sin(s * 64 - time * 20 + side)
      const skew = .32 * Math.cos(s * 38 - drift + twist)
      let k = row * columns * 3
      for (let col = 0; col < columns; col++, k += 3) {
        data[k + 1] = s + pull * (wave + skew * phase[col])
        data[k + 2] = (signal + s) / 1024
      }
    }
    position.needsUpdate = true
    panel.dirty = true
  }

  function reset() {
    for (const panel of sleeves.values()) restore(panel)
    sleeves.clear()
    load = rise = time = 0
    tuck = null
  }
  game.on('start', reset)
  mod.onOff(reset)
  game.on('before', elapsed => {
    if (!settings.flutter || !free() || !mount.sleeve) return reset()
    if (state.mode === 'pause' || menuOpen()) return
    if (state.mode !== 'ride') return reset()
    const dt = Math.min(.05, elapsed)
    time += dt
    const low = clamp(bike.tuck || 0)
    const lift = Math.max(0, (tuck ?? low) - low)
    tuck = low
    rise = clamp(rise * Math.exp(-4.8 * dt) + lift * 1.5)
    const speed = Math.max(0, bike.v || 0) / 67
    const gust = clamp(Math.abs(bike.gust || 0) * 3)
    const wake = clamp((bike.tow || 0) * 3)
    const air = speed * speed * (1 - .52 * low) * (1 + .28 * gust + .32 * wake + .55 * rise)
    const target = 1 - Math.exp(-1.6 * air)
    load = approach(load, target, target > load ? 8 : 4.5, dt)
    const intensity = Math.min(settings.flutter / 150, 1 + (settings.flutter - 150) / 300)
    const cuff = mount.cloth?.uCuff?.value ?? 0
    const meshes = mount.sleeve
    for (const [geometry, panel] of sleeves) {
      if (meshes.some(mesh => mesh.geometry === geometry)) continue
      restore(panel)
      sleeves.delete(geometry)
    }
    for (let i = 0; i < meshes.length; i++) {
      const geometry = meshes[i].geometry
      if (!geometry) continue
      let panel = sleeves.get(geometry)
      if (!panel) {
        panel = prepare(geometry)
        if (!panel) continue
        sleeves.set(geometry, panel)
      }
      const side = i ? 1 : -1
      const pulse = .9 + .07 * Math.sin(time * 6.3 + side) + .03 * Math.sin(time * 11.7 - side)
      move(panel, side, cuff, load * intensity * pulse)
    }
  })
}
