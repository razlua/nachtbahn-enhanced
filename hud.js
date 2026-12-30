export class Hud {
  constructor(layer) {
    this.text = document.createElement('div')
    Object.assign(this.text.style, {
      position: 'absolute',
      top: '9%',
      width: '100%',
      textAlign: 'center',
      fontSize: 'clamp(16px, 2.8vh, 34px)',
      opacity: 0,
      transition: 'opacity 0.2s'
    })
    layer.append(this.text)
  }

  show(text) {
    this.text.textContent = text
    this.text.style.opacity = 1
  }

  hide() {
    this.text.style.opacity = 0
  }
}
