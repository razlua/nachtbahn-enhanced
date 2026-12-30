export class Hud {
  constructor(layer) {
    this.root = this.add(layer, {
      position: 'absolute',
      top: '15%',
      width: '100%',
      textAlign: 'center',
      opacity: 0,
      transition: 'opacity 0.2s'
    })
    this.text = this.add(this.root, { fontSize: 'clamp(18px, 3.2vh, 40px)', fontWeight: 600 })
    this.track = this.add(this.root, {
      width: 'clamp(150px, 17vw, 330px)',
      height: '4px',
      margin: '9px auto 0',
      background: '#ffffff44'
    })
    this.bar = this.add(this.track, { height: '100%' })
  }

  add(parent, style) {
    const el = document.createElement('div')
    Object.assign(el.style, style)
    parent.append(el)
    return el
  }

  show(text, size) {
    this.root.style.opacity = 1
    this.text.textContent = text
    this.bar.style.width = Math.min(100, size * 100) + '%'
    this.bar.style.background = size > 0.7 ? '#ff4a30' : size > 0.4 ? '#ffb02e' : '#ffffff'
  }

  hide() {
    this.root.style.opacity = 0
  }
}
