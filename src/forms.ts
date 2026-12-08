export function button(text: string, action: () => void): HTMLButtonElement {
  const node = document.createElement('button')
  node.type = 'button'
  node.textContent = text
  node.addEventListener('click', action)
  return node
}

function label(title: string, input: HTMLElement): HTMLLabelElement {
  const node = document.createElement('label')
  node.append(title, input)
  return node
}

export function field(
  title: string, value: string | number, change: (value: string) => void, type = 'text',
): HTMLLabelElement {
  const input = document.createElement('input')
  input.type = type
  input.value = String(value)
  if (type === 'number') input.step = 'any'
  input.addEventListener('change', () => change(input.value))
  return label(title, input)
}

export function numeric(title: string, value: number, change: (value: number) => void): HTMLLabelElement {
  return field(title, value, raw => change(raw.trim() ? Number(raw) : NaN), 'number')
}

export function toggle(title: string, value: boolean, change: (value: boolean) => void): HTMLLabelElement {
  const input = document.createElement('input')
  input.type = 'checkbox'
  input.checked = value
  input.addEventListener('change', () => change(input.checked))
  const node = label(title, input)
  node.className = 'toggle'
  return node
}

export function select<T extends string>(
  title: string, value: T, options: readonly (readonly [T, string])[], change: (value: T) => void,
): HTMLLabelElement {
  const node = document.createElement('select')
  for (const [key, name] of options) {
    const option = new Option(name, key, key === value, key === value)
    node.add(option)
  }
  node.addEventListener('change', () => {
    const selected = options.find(([key]) => key === node.value)
    if (selected) change(selected[0])
  })
  return label(title, node)
}

export function group(title: string, ...children: HTMLElement[]): HTMLFieldSetElement {
  const fieldset = document.createElement('fieldset')
  const legend = document.createElement('legend')
  legend.textContent = title
  fieldset.append(legend, ...children)
  return fieldset
}

export function row(...children: HTMLElement[]): HTMLDivElement {
  const node = document.createElement('div')
  node.className = 'row'
  node.append(...children)
  return node
}
export const labelOptions = [
  ['follow', 'Follow object'], ['upright', 'Upright'], ['outward', 'Outward (printed)'], ['inward', 'Inward (printed)'],
] as const
