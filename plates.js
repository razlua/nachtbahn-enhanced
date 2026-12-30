export const PLATES = 64
const COLUMNS = 4
const ROWS = 16

const CITIES = `B B B HH HH M M K K F F S S D L H H H HB N E DO DD BO DU BS BS WOB WOB GÖ GÖ HI KS KS GS GS HZ HZ NOM HM CE
PE SZ OHZ HOL EIC NDH MD MD HAL J EF WE GTH ERZ C Z P PM CB OHV TF SN HRO HGW KI HL FL NF OD PI SE WL LG ROW VER OL OS EL LER AUR
MS BI PB HX GT LIP MI UN HAM HA MK SO OE SI W ME NE AC DN BN SU GL EU DAU KO AW MYK WW WIL TR MZ WI DA OF MTK HG FB GI MR FD HEF
KL SB LU MA HD KA PF HN LB ES GP TÜ RT UL AA FR OG VS KN RV A AIC DLG IN R RO TS LA PA BT BA WÜ AB SW FÜ ER`.split(/\s+/)
const LETTERS = 'ABCDEFGHJKLMNPRSTUVWXYZ'
const BANNED = /HJ|KZ|NS|SA|SS|HH|AH|SD/
const STICKERS = ['#2f6fb5', '#e8c21c', '#8a5a34', '#d77fa0']

const SHAPES = {
  A: 'M5 75 L18 5 H29 L42 75 M10 52 H37',
  B: 'M5 5 H27 Q40 5 40 20 Q40 36 27 36 H5 M27 36 Q42 36 42 53 Q42 70 27 70 H5 M5 0 V75',
  C: 'M42 22 Q42 5 24 5 Q5 5 5 25 V50 Q5 70 24 70 Q42 70 42 53',
  D: 'M5 5 H21 Q42 5 42 28 V47 Q42 70 21 70 H5 M5 0 V75',
  E: 'M43 5 H5 V70 H43 M5 37 H37',
  F: 'M43 5 H5 V75 M5 38 H37',
  G: 'M42 21 Q42 5 24 5 Q5 5 5 25 V50 Q5 70 24 70 Q42 70 42 52 V42 H25',
  H: 'M5 0 V75 M42 0 V75 M5 37 H42',
  J: 'M13 5 H37 V51 Q37 70 21 70 Q5 70 5 53',
  K: 'M5 0 V75 M41 0 L10 41 M19 30 L42 75',
  L: 'M5 0 V70 H43',
  M: 'M5 75 V6 L23.5 44 L42 6 V75',
  N: 'M5 75 V7 L42 68 V0',
  O: 'M23.5 5 Q42 5 42 26 V49 Q42 70 23.5 70 Q5 70 5 49 V26 Q5 5 23.5 5 Z',
  P: 'M5 75 V5 H25 Q42 5 42 23 Q42 41 25 41 H5',
  R: 'M5 75 V5 H25 Q42 5 42 21 Q42 38 25 38 H5 M23 38 L42 75',
  S: 'M41 20 Q41 5 24 5 Q6 5 6 20 Q6 32 24 37 Q42 42 42 55 Q42 70 24 70 Q5 70 5 55',
  T: 'M1 5 H46 M23.5 5 V75',
  U: 'M5 0 V50 Q5 70 23.5 70 Q42 70 42 50 V0',
  V: 'M5 0 L23.5 66 L42 0',
  W: 'M4 0 L13 66 L23.5 22 L34 66 L43 0',
  X: 'M5 0 L42 75 M42 0 L5 75',
  Y: 'M4 0 L23.5 39 L43 0 M23.5 38 V75',
  Z: 'M4 5 H40 L7 70 H43',
  I: 'M9 5 H38 M23.5 5 V70 M9 70 H38',
  0: 'M22 5 Q39 5 39 26 V49 Q39 70 22 70 Q5 70 5 49 V26 Q5 5 22 5 Z',
  1: 'M9 23 L26 6 V75',
  2: 'M6 23 Q6 5 23 5 Q39 5 39 21 Q39 32 28 44 L7 67 V70 H41',
  3: 'M5 5 H36 L20 31 Q39 31 39 50 Q39 70 21 70 Q5 70 5 54',
  4: 'M23 0 L6 48 V54 H42 M31 33 V75',
  5: 'M38 5 H9 L7 36 Q13 30 22 30 Q39 30 39 50 Q39 70 21 70 Q5 70 5 56',
  6: 'M32 1 Q6 28 5 49 Q5 70 22 70 Q39 70 39 50 Q39 31 22 31 Q10 31 6 43',
  7: 'M4 5 H38 L17 75',
  8: 'M22 5 Q37 5 37 20 Q37 35 22 35 Q7 35 7 20 Q7 5 22 5 Z M22 35 Q39 35 39 52 Q39 70 22 70 Q5 70 5 52 Q5 35 22 35 Z',
  9: 'M12 74 Q38 47 39 26 Q39 5 22 5 Q5 5 5 25 Q5 44 22 44 Q34 44 38 32'
}
const UMLAUTS = { Ä: 'A', Ö: 'O', Ü: 'U' }

const pick = list => list[Math.floor(Math.random() * list.length)]

export function randomPlate() {
  const city = pick(CITIES)
  let letters
  do {
    letters = pick(LETTERS) + (Math.random() < 0.8 ? pick(LETTERS) : '')
  } while (BANNED.test(letters) || BANNED.test(city.slice(-1) + letters[0]))

  const room = Math.min(4, 8 - city.length - letters.length)
  const digits = Math.max(1, room - Math.floor(Math.random() * 2))
  const number = Math.floor(10 ** (digits - 1) * (1 + Math.random() * 9))
  const electric = digits < room && Math.random() < 0.4 ? 'E' : ''
  return [city, letters, number + electric]
}

function drawCharacter(ctx, character, x, stretch) {
  const base = UMLAUTS[character]
  ctx.save()
  ctx.translate(x, 17.5)
  ctx.scale(stretch, 1)
  if (base) {
    ctx.fillRect(7, 0, 11, 11)
    ctx.fillRect(29, 0, 11, 11)
    ctx.translate(0, 17)
    ctx.scale(1, 58 / 75)
  }
  ctx.beginPath()
  ctx.rect(-2, 0, 52, 75)
  ctx.clip()
  ctx.lineWidth = 10
  ctx.stroke(new Path2D(SHAPES[base || character]))
  ctx.restore()
}

function drawBand(ctx) {
  ctx.fillStyle = '#0b3d91'
  ctx.fillRect(0, 0, 42, 110)
  ctx.fillStyle = '#ffd500'
  for (let i = 0; i < 12; i++) {
    const angle = i / 12 * Math.PI * 2
    ctx.beginPath()
    ctx.arc(22 + 13 * Math.sin(angle), 32 + 13 * Math.cos(angle), 2.1, 0, 7)
    ctx.fill()
  }
  ctx.strokeStyle = '#fff'
  ctx.lineWidth = 5
  ctx.stroke(new Path2D('M15 71 V95 H21 Q30 95 30 86 V80 Q30 71 21 71 Z'))
}

function drawSeals(ctx, x) {
  const disc = (y, size, color) => {
    ctx.fillStyle = color
    ctx.beginPath()
    ctx.arc(x, y, size, 0, 7)
    ctx.fill()
  }
  disc(31, 17, '#222')
  disc(31, 16, pick(STICKERS))
  disc(31, 7, '#f4f4f0')
  ctx.fillStyle = '#222'
  ctx.fillRect(x - 1.5, 15, 3, 7)

  disc(77, 21, '#8d9094')
  disc(77, 19.5, '#d5d7d8')
  ctx.fillStyle = pick(['#b3202a', '#1d1d1d', '#2458a6', '#2c7a3f'])
  ctx.fill(new Path2D(`M${x - 8} 67 h16 v11 q0 8 -8 12 q-8 -4 -8 -12 Z`))
}

export function drawPlate(ctx, [city, letters, number]) {
  ctx.fillStyle = '#f3f3ee'
  ctx.fillRect(-10, -20, 540, 150)
  drawBand(ctx)
  ctx.strokeStyle = '#0c0c0c'
  ctx.lineWidth = 3.5
  ctx.beginPath()
  ctx.roundRect(3, 3, 514, 104, 9)
  ctx.stroke()

  const width = character => (/\d/.test(character) ? 44.5 : 47.5)
  const all = [...city + letters + number]
  const gaps = (all.length - 3) * 7 + 2 * 7 + 44 + 22
  const wide = all.reduce((sum, character) => sum + width(character), 0)
  const stretch = Math.min(1, (450 - gaps) / wide)

  let x = 48 + (464 - gaps - wide * stretch) / 2
  const write = text => {
    for (const character of text) {
      ctx.fillStyle = ctx.strokeStyle = '#0c0c0c'
      drawCharacter(ctx, character, x, stretch)
      x += width(character) * stretch + 7
    }
  }
  write(city)
  drawSeals(ctx, x + 22)
  x += 51
  write(letters)
  x += 15
  write(number)
}

export function plateSheet() {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 2048
  const ctx = canvas.getContext('2d')
  for (let i = 0; i < PLATES; i++) {
    ctx.save()
    ctx.beginPath()
    ctx.rect(i % COLUMNS * 512, Math.floor(i / COLUMNS) * 128, 512, 128)
    ctx.clip()
    ctx.translate(i % COLUMNS * 512, Math.floor(i / COLUMNS) * 128 + 10)
    ctx.scale(512 / 520, 108 / 110)
    drawPlate(ctx, randomPlate())
    ctx.restore()
  }
  return canvas
}
