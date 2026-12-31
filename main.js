import { Wobble, clamp, near, reach } from './wobble.js'
import { actions, bindings, defaults, padActions } from './controls.js'
import { RideMotion } from './ride-motion.js'
import { ActionCamera } from './camera.js'
import { Hands } from './hands.js'
import { Tail } from './tail.js'
import { Hud } from './hud.js'
import { addPlates } from './traffic-plates.js'

const LANE = 3.75
const TOP = { harz: 320, eifel: 330, solling: 325 }
const TRICKS = [
  { id: 'one', name: 'One hand', points: 40, takes: 0.55 },
  { id: 'none', name: 'No hands', points: 120, takes: 0.65 },
  { id: 'knee', name: 'Knee knocker', points: 50, takes: 0.7 },
  { id: 'side', name: 'Side saddle', points: 100, takes: 1.1 },
  { id: 'stand', name: 'Stand up', points: 80, takes: 0.85 },
  { id: 'back', name: 'Lay back', points: 90, takes: 0.95 }
]
const soft = x => x * x * (3 - 2 * x)

export default function (game, mod) {
  const padSettings = {}
  for (const id of actions) {
    const name = TRICKS.find(t => t.id === id)?.name ?? (id === 'look' ? 'Look back' : id === 'tank' ? 'Hand on tank' : 'Start wobble')
    padSettings['pad_' + id] = { name: 'Pad · ' + name, choice: bindings, value: defaults(id), about: 'Choose a free button. Riding controls still work.' }
  }
  const set = mod.settings({
    camera: { name: 'GoPro view', key: 'KeyJ', about: 'Tap to switch between the selected mount and your normal view.' },
    cameraMount: { name: 'GoPro mount', choice: ['Helmet top', 'Chin', 'Chest'], value: 'Helmet top', about: 'Helmet top looks down over the bike. Chin follows your head. Chest leans with the bike.' },
    actionFov: { name: 'GoPro field of view', slider: [80, 120, 1], value: 100, unit: '°' },
    curve: { name: 'Lens curvature', slider: [0, 100, 5], value: 55, unit: '%' },
    stabilize: { name: 'Horizon stabilization', slider: [0, 100, 5], value: 70, unit: '%', about: 'Higher values keep the horizon steadier in a bend.' },
    tank: { name: 'Hand on tank', key: 'KeyB', about: 'Hold to rest your left hand on the tank. Release to grip the bar again.' },
    flutter: { name: 'Sleeve flutter', slider: [0, 300, 10], value: 150, unit: '%', about: 'How hard wind shakes your sleeves. Zero keeps the original fabric.' },
    windForce: { name: 'Wind and slipstream', slider: [0, 200, 5], value: 100, unit: '%', about: 'Sitting up catches more wind. Bumps and low grip let it shake the bars.' },
    headMotion: { name: 'Helmet movement', slider: [0, 200, 5], value: 80, unit: '%', about: 'How much your head moves under braking, acceleration and bumps.' },
    roadWear: { name: 'Road imperfections', slider: [0, 200, 5], value: 100, unit: '%', about: 'How much joints, patches and grooves disturb the bike.' },
    strength: { name: 'Wobble strength', slider: [50, 150, 5], value: 100, unit: '%', about: 'How hard the bars kick and how quickly they settle.' },
    protect: { name: 'Wobble protection', switch: false, about: 'Prevents wobble crashes. You can still hit traffic or lose grip.' },
    shake: { name: 'Start wobble', key: 'KeyX', about: 'Tap while riding to practise. No save bonus.' },
    wobble: { name: 'Death wobbles', choice: ['Off', 'Rare', 'Normal', 'Chaos'], value: 'Normal', about: 'How strongly the steering damps out a shake.' },
    help: { name: 'Tips', switch: true, about: 'Tells you what to do when it starts shaking, and shows trick points.' },
    fast: { name: 'Longer gears', switch: true, about: 'The three big bikes reach 320 to 330 km/h.' },
    lanes: { name: 'Five lanes', switch: true, about: 'A wide American highway with more traffic.' },
    look: { name: 'Look back', key: 'KeyF' },
    one: { name: 'One hand', key: 'Digit1' },
    none: { name: 'No hands', key: 'Digit2' },
    knee: { name: 'Knee knocker', key: 'Digit3' },
    side: { name: 'Side saddle', key: 'Digit4' },
    stand: { name: 'Stand up', key: 'Digit5' },
    back: { name: 'Lay back', key: 'Digit6' },
    ...padSettings
  })

  const bike = game.get('main.S')
  const unpoweredWheelie = new Proxy(bike, {
    set(target, key, value) {
      target[key] = key === 'thr' ? 0 : value
      return true
    }
  })
  const state = game.get('main.G_')
  const mount = game.get('main.mount')
  const rig = game.get('main.rig')
  const head = game.get('main.HD')
  const traffic = game.get('main.traffic')
  const road = game.get('main.roadM')
  const sound = game.get('main.sound')
  const free = () => !state.trial && !game.get('road.course')()

  const wrap = (object, name, make) => {
    const own = Object.hasOwn(object, name), old = object[name]
    object[name] = make(old.bind(object))
    mod.onOff(() => { if (own) object[name] = old; else delete object[name] })
  }

  const T = { one: 0, none: 0, knee: 0, side: 0, stand: 0, back: 0 }
  const rider = { one: 0, none: 0, steer: 0 }
  game.shader((text, kind) => {
    if (kind !== 'vertex' || !text.includes('vec3 cloth()') || !text.includes('uSoft')) return text
    return text.replace('if(uAir.w>.01){', `
      if (uSoft > 1.0) {
        float loose = smoothstep(uCuff + 0.002, uCuff + 0.036, s) * (1.0 - smoothstep(0.24, 0.35, s));
        float angle = position.x * 6.283185;
        float phase = sd * 1.93 + 0.75 * sin(uT * 5.3 + sd);
        float fold = s * 80.0 - uT * (46.0 + 2.0 * sd) + phase + 1.1 * cos(angle);
        float crease = s * 133.0 - uT * 71.0 + 2.0 * angle - phase;
        float side = clamp(0.72 + 0.28 * dot(N, uAir.xyz), 0.4, 1.0);
        float amp = min(0.021, 0.0032 * (uSoft - 1.0)) * loose * side;
        float wave = 0.68 * sin(fold) + 0.32 * sin(crease);
        P += N * amp * (0.38 + wave);
        P += uAir.xyz * amp * (0.22 + 0.16 * sin(fold));
        float slope = amp * (54.4 * cos(fold) + 42.56 * cos(crease));
        N = normalize(N - T * clamp(slope, -0.85, 0.85));
      }
      if(uAir.w>.01){`).replace('A=uAir.w*uSoft*cu_', 'A=uAir.w*min(uSoft,2.0)*cu_')
  })

  const rideMotion = new RideMotion()
  let flutter = 0
  function sleeves(dt, ride) {
    const cloth = mount.cloth?.uSoft
    if (!cloth || state.mode === 'pause') return
    if (!ride || !set.flutter || menuOpen()) {
      flutter = 0
      cloth.value = 1
      return
    }
    const speed = clamp(bike.v / 72, 0, 1.25)
    const exposure = 1.12 - 0.58 * (bike.tuck || 0)
    const gust = Math.min(1, Math.abs(rideMotion.wind) + 0.4 * rideMotion.rise)
    const wake = Math.min(1, (bike.tow || 0) * 3)
    const force = speed * speed * exposure * (1 + 0.45 * gust + 0.35 * wake)
    flutter = near(flutter, Math.min(6.5, set.flutter * 0.032 * force), 12, dt)
    cloth.value = 1 + flutter
  }
  mod.onOff(() => { if (mount.cloth?.uSoft) mount.cloth.uSoft.value = 1 })
  const wobble = new Wobble()
  const motion = wobble.motion
  const menuOpen = () => document.querySelector('#modm.on') !== null
  const riding = () => state.mode === 'ride' && free() && !menuOpen()
  const camera = new ActionCamera(game, mod, set, riding)
  game.change('settings.actionOf', old => code => {
    const action = old(code)
    return code === set.tank && action === 'mprev' && riding() ? undefined : action
  })
  const own = () => set.wobble != 'Off' && free() && !menuOpen()
  let rest = 0, look = 0, hang = 0, trick = null, held = 0, points = 0, lean = 1, scrape = 0
  const eye = [0, 0, 0], gaze = [0, 0, 0]
  const moved = () => look > 0 || eye.some(x => Math.abs(x) > 1e-3)
  let pad = new Set()
  const looking = () => state.mode == 'ride' && free() && (game.keys.down(set.look) || pad.has('look'))

  game.change('bike.ride', old => function (e, dt, input, cars, auto) {
    if (e !== bike || auto || !free()) return old.apply(this, arguments)
    const [gas, front, steer, rear, , , wheelie] = input
    Object.assign(rider, { steer, one: Math.max(T.one, rest), none: T.none })
    const c = reach({ gas, front, steer, wheelie }, wobble, rider, Math.max(T.one, T.side, T.back, rest), dt)
    const mine = [...input]
    mine[0] = c.gas; mine[1] = c.front; mine[2] = c.steer; mine[3] = rear; mine[6] = c.wheelie

    const dynamic = own()
    if (dynamic) e.wob = 0
    else if (wobble.size) wobble.reset()
    const handsOff = rider.none > 0.15
    const target = handsOff && e.wy ? unpoweredWheelie : e
    const crash = old.call(this, target, dt, mine, cars, auto)
    if (crash && (!dynamic || crash.why !== 'wobble')) return crash
    if (state.mode === 'ride' && !menuOpen()) rideMotion.step(e, dt, set)
    else rideMotion.reset()
    if (!dynamic) return crash
    const impact = e.land > 0 ? 0 : e.wob
    const result = wobble.step(dt, e, rider, set.wobble, game.bike.name, impact, set.strength, set.protect,
      state.mode === 'ride' && (game.keys.down(set.shake) || pad.has('shake')), rideMotion)
    e.wob = wobble.size
    if (result == 'lost') return { type: 'slide', why: 'wobble', n: Math.sign(e.lean || motion.angle || 1) }
    if (result == 'saved') game.score.points += Math.round(6 + 10 * clamp((e.v - 50) / 42, 0, 1.2)) * 50
    e.psi += 0.6 * e.wob * wobble.swing / Math.max(1, e.v * 0.06) * dt
    e.v = Math.max(0, e.v - 3 * e.wob * Math.min(1, e.wob / 0.1) * dt)
  })
  game.on('start', () => {
    wobble.reset()
    rideMotion.reset()
    flutter = 0
    trick = null
    hands.resetTank()
    rest = look = hang = held = points = 0
    for (const k in T) T[k] = 0
    eye.fill(0)
    gaze.fill(0)
  })

  const still = (e, f) => {
    const w = e.wob
    e.wob = 0
    try { return f() } finally { e.wob = w }
  }
  game.change('chain.bikeOn', old => function (e) {
    if (e !== bike || !free()) return old.apply(this, arguments)
    const a = still(e, () => old.apply(this, arguments))
    const s = own() ? 0.16 * e.wob * wobble.swing + motion.roll * 14 + hang : e.wob * Math.sin(e.time * 21)
    a[0] -= eye[0] / 3
    a[1] -= eye[1] / 3
    a[2] -= eye[2] / 3
    if (own()) {
      a[1] -= motion.dip * 0.033
      a[2] -= motion.recoil / 3
      a[3] -= motion.dip * 0.055
    }
    a[4] += s * 0.055
    a[5] += s * 0.05
    hands.cockpit(a, s * 0.055, s * 0.05)
    return a
  })
  game.change('main.rideAngles', old => function (time, amount, crash) {
    if (crash || !free()) return old.apply(this, arguments)
    const a = still(bike, () => old.apply(this, arguments))
    const s = amount * bike.wob * (own() ? wobble.swing : Math.sin(bike.time * 21))
    return [a[0] + gaze[0], a[1] + gaze[1], a[2] + gaze[2] + s * (own() ? 0.004 : 0.014)]
  })

  let place = false
  game.change('main.eyeH', old => function (crash) {
    place = !crash && moved() && free()
    return old.apply(this, arguments) + (place ? eye[1] : 0)
  })
  game.change('road.place', old => function (s, u, h) {
    if (!place || s !== bike.s || u !== bike.u) return old.apply(this, arguments)
    place = false
    return old.call(this, s - eye[2], u + eye[0], h)
  })
  game.change('materials.cockpitNear', old => function (n, far) { return old.call(this, moved() ? 0.045 : n, far) })
  wrap(mount, 'whole', old => (bikeToo, legs) => old(bikeToo || moved(), legs || T.side > 0.02 || T.back > 0.02 || look > 0.02))

  const hands = new Hands(rig, mount.bike.rotation)
  wrap(rig, 'pose', old => (...a) => {
    if (!free() || state.mode == 'crash') return old(...a)
    const own = rig.M, mine = hands.frames(rig, a[0])
    rig.M = mine
    try { old(...a); hands.open(rig, mine) } finally { rig.M = own }
  })
  mod.onOff(() => hands.restore())

  let was = false
  wrap(head, 'limit', old => (...a) => {
    old(...a)
    const now = looking()
    if (now) { head.gy = -2.75; head.gp = -0.34; head.idle = 0 }
    else if (was) head.gy = head.gp = 0
    was = now
  })
  mod.onOff(() => { if (was) head.gy = head.gp = 0 })
  game.set('road.BEHIND', 8)

  let gone = []
  wrap(traffic, 'step', old => (dt, me) => {
    if (free()) {
      const stay = []
      for (const c of traffic.opp) if (c.on && c.s < me.s - 55 && c.s > me.s - 260) gone.push(c); else stay.push(c)
      const back = []
      gone = gone.filter(c => { c.s -= c.v * dt; if (c.s > me.s - 260 && c.s < me.s) return true; back.push(c); return false })
      traffic.opp.length = 0
      traffic.opp.push(...stay, ...back)
    } else if (gone.length) traffic.opp.push(...gone.splice(0))
    old(dt, me)
  })
  mod.onOff(() => traffic.opp.push(...gone.splice(0)))
  for (const name of ['level', 'reset', 'lay']) wrap(traffic, name, old => (...a) => { traffic.opp.push(...gone.splice(0)); return old(...a) })
  wrap(traffic, 'draw', old => (from, me) => {
    if (look < 0.05 || !free()) return old(from, me)
    const n = traffic.opp.length
    traffic.opp.push(...gone)
    try { old(from, { ...me, s: me.s - 200 }) } finally { traffic.opp.length = n }
    for (const c of traffic.shown) if (c.q.s < me.s - 5) c.front = !c.front
  })

  const tail = new Tail(mount, game.get('main.gK').scene.getObjectByName('bike'), game.get('outside.FORM'))
  mod.onOff(() => tail.drop())
  function body() {
    const s = soft(T.side)
    mount.legs?.forEach((leg, i) => {
      const a = -(i ? 1.2 : 1.25) * s, c = Math.cos(a), n = Math.sin(a)
      leg.rotation.y = a
      leg.position.set(-n * 0.3 + (i ? 0.06 : 0.12) * s, 0.13 * s, 0.3 - c * 0.3 - (i ? 0.36 : 0.24) * s)
    })
    tail.show(look > 0.02, Math.max(bike.brk, bike.rear))
  }
  mod.onOff(() => mount.legs?.forEach(leg => { leg.rotation.y = 0; leg.position.set(0, 0, 0) }))

  let tuned = 0
  const hud = new Hud(game.screen.layer())
  mod.onOff(() => hud.remove())
  const NORMAL = game.get('traffic.LEVELS').normal
  const usual = NORMAL.n
  const crowd = n => {
    NORMAL.n = n
    if (traffic.lv == 'normal' && traffic.list.length != n) {
      traffic.lv = ''
      traffic.level('normal', bike.s)
    }
  }
  mod.onOff(() => { if (!state.trial) crowd(usual); else NORMAL.n = usual })
  game.on('before', real => {
    const dt = Math.min(0.05, real)
    const ride = state.mode == 'ride' && free()
    const down = state.mode == 'crash'
    const shaking = ride && own()
    sleeves(dt, ride)
    if (!shaking && state.mode != 'pause' && (wobble.size || motion.recoil || motion.dip || motion.tag)) wobble.reset()

    pad = ride && !menuOpen() ? padActions(set, i => game.keys.pad(i)) : new Set()
    let want = null
    if (ride && bike.v > 8) for (const t of TRICKS) if (game.keys.down(set[t.id]) || pad.has(t.id)) want = t
    const resting = riding() && !want && !looking() && (game.keys.down(set.tank) || pad.has('tank'))
    if (state.mode !== 'pause') rest = clamp(rest + (resting ? dt / 0.62 : -dt / 0.43), 0, 1)
    camera.update(dt, bike, game.keys.down(set.camera), state.mode === 'pause', soft(rest))
    if (want !== trick) {
      if (trick && held > 0.6 && ride) game.score.points += Math.round(points / 5) * 5
      trick = want
      held = points = 0
    }
    for (const t of TRICKS) T[t.id] = clamp(T[t.id] + (t === want ? dt / t.takes : -dt / (down ? 0.05 : t.takes * 0.8)), 0, 1)
    look = clamp(look + (looking() ? dt : -dt) / 0.4, 0, 1)
    if (Math.abs(bike.lean) > 0.05) lean = near(lean, Math.sign(bike.lean), 8, dt)
    hang = near(hang, shaking && wobble.on ? wobble.pull * (0.1 + 0.3 * bike.wob) : 0, 7, dt)

    if (want) {
      held += dt
      let more = want.points * clamp(bike.v / 40, 0, 2.2) * (bike.wp > 0.5 ? 2 : 1)
      if (want.id == 'knee') {
        const touch = clamp((Math.abs(bike.lean) - 0.42) / 0.2, 0, 1) * T.knee
        more *= 0.4 + 5 * touch
        scrape -= dt
        if (touch > 0.05 && scrape <= 0) {
          scrape = 0.09
          bike.shud = Math.max(bike.shud, 0.25 * touch)
          sound.do('rub', 0.3 + 0.35 * touch)
        }
      }
      points += more * dt
    }

    const side = soft(T.side), knee = soft(T.knee) * lean, back = soft(T.back), up = soft(T.stand), none = soft(T.none)
    const to = [
      0.26 * side + 0.17 * knee - 0.1 * soft(look),
      0.3 * up + 0.1 * none + 0.04 * side - 0.09 * Math.abs(knee) - 0.02 * back,
      0.08 * up + 0.12 * none + 0.34 * back + 0.05 * side,
      -0.1 * up + 0.07 * back - 0.27 * side,
      -0.38 * side,
      -0.07 * side - 0.08 * knee - 0.05 * hang
    ]
    camera.pose(to, look, rideMotion, ride && !menuOpen() ? set.headMotion : 0)
    if (shaking) {
      to[3] += motion.recoil * 0.22
      to[5] += motion.roll * 0.4
    }
    for (let i = 0; i < 3; i++) {
      eye[i] = near(eye[i], to[i], 11, dt)
      gaze[i] = near(gaze[i], to[i + 3], 11, dt)
      if (Math.abs(eye[i]) < 1e-4) eye[i] = 0
    }
    const id = want?.id, behind = looking() && id != 'one' && id != 'none'
    if (state.mode !== 'pause') hands.move(dt, [ride && (id == 'one' || id == 'none' || id == 'side' || behind), ride && id == 'none'].map(Number),
      +(id == 'one'), +(id == 'side' || behind), clamp(bike.v / 60, 0, 1.3), bike.lean, rest, mount)
    if (state.mode != 'pause') hands.turn(mount.now?.meshes || [], ride ? (shaking ? motion.barAngle : 0) - 0.02 * bike.steer : 0,
      shaking && (wobble.on || Math.abs(motion.tag) > 0.01) ? motion : null)
    body()

    if (shaking) motion.sound(sound)
    hud.show(shaking && set.help && wobble.needsHelp ? { size: wobble.size, advice: wobble.advice(bike, rider) } : null,
      ride && set.help && trick && held > 0.15 ? { name: trick.name, points: Math.round(points / 5) * 5 } : null)

    const top = (set.fast && free() && TOP[game.bike.name]) || 299
    if (tuned != top) game.tune({ topSpeed: tuned = top })
    if (free()) crowd(set.lanes ? 34 : usual)
    else NORMAL.n = usual
    if (free() && wide != set.lanes) {
      wide = set.lanes
      road.rebuild()
      traffic.reset(bike.s)
    }
  })

  let wide = set.lanes
  game.change('road.width', old => function (s) {
    const w = old.apply(this, arguments)
    return wide && free() ? LANE * 5 : w
  })
  game.change('traffic.laneOf', old => function (r, n) {
    return n > 3 ? (r < 0.12 ? 0 : r < 0.34 ? 1 : r < 0.6 ? 2 : r < 0.82 ? 3 : 4) : old.apply(this, arguments)
  })
  const FULL = { fg: 0, fv: 0, bg: 0, bv: 0, bp: false }
  wrap(traffic, 'gaps', old => (car, lane, others) =>
    wide && free() && car.next < 0 && lane == car.lane + 1 && car.lane > 0 ? FULL : old(car, lane, others))
  wrap(traffic, 'spawn', old => (car, ...rest) => {
    const ok = old(car, ...rest)
    if (ok && wide && free() && car.hl > 5 && car.lane == 4 && Math.random() < 0.4) {
      if (!traffic.list.some(c => c !== car && c.on && traffic.near(c, 3) && Math.abs(c.s - car.s) < c.hl + car.hl + 30)) {
        car.lane = 3
        car.u = car.ru = LANE * 3.5
      }
    }
    return ok
  })
  game.shader(text => text
    .replaceAll('W=clamp(vA.z,7.,12.)', 'W=clamp(vA.z,7.,19.)')
    .replaceAll('for(int i=1;i<3;i++){float c=float(i)*3.75;', 'for(int i=1;i<5;i++){float c=float(i)*3.75;')
    .replaceAll('vec3(.40,.395,.375)*pore', 'mix(vec3(.40,.395,.375),vec3(.42,.25,.025),step(abs(u),.6)*step(16.,W))*pore'))
  addPlates(game, mod, traffic)
  if (wide) road.rebuild()
  mod.onOff(() => { wide = false; road.rebuild() })

}
