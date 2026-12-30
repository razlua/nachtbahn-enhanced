export class Hud {
  constructor(parent) {
    this.el = this.add(parent, {
      position: 'fixed', zIndex: 2, left: 0, right: 0, top: '9%', textAlign: 'center', pointerEvents: 'none',
      opacity: 0, transition: 'opacity .2s',
      color: '#fff', fontFamily: 'Bahnschrift, "Segoe UI", sans-serif', textShadow: '0 1px 4px #000c, 0 0 14px #0008'
    })
    this.title = this.add(this.el, { fontSize: 'clamp(16px, 2.8vh, 34px)' })
    this.line = this.add(this.el, { fontSize: 'clamp(15px, 2.3vh, 28px)', marginTop: '4px' })
  }

  add(parent, style) {
    const el = document.createElement('div')
    Object.assign(el.style, style)
    parent.append(el)
    return el
  }

  text(el, x) { if (el.textContent !== x) el.textContent = x }

  show(wobble, trick) {
    const on = wobble || trick
    this.el.style.opacity = on ? 1 : 0
    if (!on) return
    this.text(this.title, wobble ? wobble.advice : trick.name)
    this.text(this.line, wobble ? '' : '+' + trick.points)
  }

  remove() { this.el.remove() }
}
