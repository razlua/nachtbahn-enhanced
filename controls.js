export const buttons = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'L3', 'R3', 'Up', 'Down', 'Left', 'Right']
export const bindings = ['Off', ...buttons, ...buttons.filter(b => b !== 'LB').map(b => 'LB + ' + b)]
export const actions = ['look', 'one', 'none', 'knee', 'side', 'stand', 'back', 'tank', 'shake']
export const defaults = id => id === 'look' ? 'L3' : id === 'none' ? 'Down' : 'Off'

export function padActions(settings, down) {
  const active = new Set()
  const modifier = down(4)
  for (const id of actions) {
    const key = settings['pad_' + id] ?? defaults(id)
    if (!key.startsWith('LB + ') || !modifier) continue
    const index = buttons.indexOf(key.slice(5))
    if (index >= 0 && down(index)) active.add(id)
  }
  if (!active.size) for (const id of actions) {
    const index = buttons.indexOf(settings['pad_' + id] ?? defaults(id))
    if (index >= 0 && down(index)) active.add(id)
  }
  return active
}
