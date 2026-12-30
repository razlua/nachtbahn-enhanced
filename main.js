import { Wobble, clamp, damp, speedFactor } from './wobble.js'
import { Bars } from './bars.js'
import { Hud } from './hud.js'

const MAX_ANGLE = 0.4

export default function (game, mod) {
  const settings = mod.settings({
    wobble: {
      name: 'Death wobbles',
      choice: ['Off', 'Rare', 'Normal', 'Chaos'],
      value: 'Normal',
      about: 'How often the bars start shaking.'
    },
    help: { name: 'Tips', switch: true, about: 'Tells you what to do when it starts shaking.' }
  })

  const bike = game.get('main.S')
  const state = game.get('main.G_')
  const mount = game.get('main.mount')
  const rig = game.get('main.rig')
  const sound = game.get('main.sound')
  const course = game.get('road.course')

  const wobble = new Wobble()
  const bars = new Bars(game.three)
  const hud = new Hud(game.screen.layer())

  const menuOpen = () => document.querySelector('#modm.on') !== null
  const enabled = () => settings.wobble !== 'Off' && !state.trial && !course() && !menuOpen()

  let lastLanding = 0
  let lastSide = 0
  let sway = 0

  game.on('start', () => {
    wobble.reset()
    sway = 0
  })

  game.change('bike.ride', ride => function (target, dt, input, cars, auto) {
    if (target !== bike || auto || !enabled()) return ride.apply(this, arguments)

    const steer = input[2]
    const controls = [...input]
    if (wobble.active) {
      const pull = wobble.pull * (0.004 + 0.022 * wobble.size)
      controls[2] = clamp(steer * (1 - 0.35 * wobble.size) + pull, -1, 1)
    }

    const before = bike.wob
    const inAir = bike.lift > 0
    const crash = ride.call(this, bike, dt, controls, cars, auto)
    if (crash) return crash

    const hit = Math.max(0, bike.wob - before)
    if (wobble.active) {
      if (before <= 0 && !hit && wobble.time > 0.05) wobble.reset()
      else wobble.size += hit * 0.6
    } else {
      const fade = dt * (0.42 + 0.5 * (1 - bike.thr)) * 1.2
      wobble.size = Math.max(0, before - fade, bike.wob)
    }

    if (inAir && bike.land > 0 && bike.land !== lastLanding) {
      if (!wobble.active) wobble.size = Math.min(wobble.size, 0.1)
      wobble.land(bike, steer, settings.wobble)
    }
    lastLanding = bike.land

    const result = wobble.update(dt, bike, steer, settings.wobble)
    bike.wob = wobble.size
    if (result === 'saved') game.score.points += 50 * Math.round(6 + 10 * speedFactor(bike.v))
    if (wobble.active) bike.psi += 0.3 * bike.wob * wobble.swing / Math.max(1, bike.v * 0.06) * dt
  })

  function withoutShake(fn) {
    const size = bike.wob
    bike.wob = 0
    try {
      return fn()
    } finally {
      bike.wob = size
    }
  }

  game.change('chain.bikeOn', bikeOn => function (target) {
    if (target !== bike || !enabled()) return bikeOn.apply(this, arguments)
    const pose = withoutShake(() => bikeOn.apply(this, arguments))
    const shake = 0.5 * bike.wob * wobble.swing + sway
    pose[4] += shake * 0.055
    pose[5] += shake * 0.05
    return pose
  })

  game.change('main.rideAngles', rideAngles => function (time, amount, crash) {
    if (crash || !enabled()) return rideAngles.apply(this, arguments)
    const angles = withoutShake(() => rideAngles.apply(this, arguments))
    const shake = amount * bike.wob * wobble.swing
    return [angles[0], angles[1], angles[2] + shake * (0.01 + 0.006 * bike.wob) - 0.05 * sway]
  })

  const hadPose = Object.hasOwn(rig, 'pose')
  const pose = rig.pose
  rig.pose = function (...args) {
    if (!bars.angle) return pose.apply(rig, args)
    const hands = rig.M
    rig.M = bars.moveHands(hands)
    try {
      return pose.apply(rig, args)
    } finally {
      rig.M = hands
    }
  }

  game.on('before', time => {
    const dt = Math.min(0.05, time)
    const active = state.mode === 'ride' && enabled() && wobble.active
    const paused = state.mode === 'pause'

    sway = damp(sway, active ? wobble.pull * (0.1 + 0.3 * bike.wob) : 0, 7, dt)
    if (!paused) bars.turn(mount.now?.meshes || [], active ? MAX_ANGLE * bike.wob * wobble.swing : 0)

    const side = Math.sign(wobble.swing)
    if (active && side !== lastSide && bike.wob > 0.1) {
      sound.do('hit', {
        low: 95,
        end: 55,
        len: 0.05,
        gain: 0.01 + 0.13 * bike.wob,
        body: 320,
        crack: 0.05 + 0.4 * bike.wob
      })
    }
    lastSide = side

    if (active && settings.help && wobble.size > 0.08) hud.show(wobble.tip(bike))
    else hud.hide()
  })

  mod.onOff(() => {
    bars.reset()
    if (hadPose) rig.pose = pose
    else delete rig.pose
  })
}
