import { button, field, row } from './forms'
import type { Band } from './radial-layout'
import { element } from './render'

const bandColors = ['#286c87', '#bd633e', '#48815c', '#8e609c', '#796431']

export const mm = (value: number): string =>
  value.toLocaleString('en', { maximumFractionDigits: 4, useGrouping: false })

export function liveNumber(label: string, value: number, set: (value: number) => void): HTMLElement {
  const wrapper = field(label, value, () => {}, 'number')
  const input = wrapper.querySelector('input')!
  input.addEventListener('input', () => set(input.valueAsNumber))
  return wrapper
}

export function previewBands(radius: number, bands: (Band & { colorIndex?: number })[], edges: number[] = []): SVGSVGElement {
  const span = (Math.max(radius, ...edges) || 1) + 1
  const svg = element('svg', { viewBox: `${-span} ${-span} ${span * 2} ${span * 2}`,
    role: 'img', 'aria-label': 'Proposed radial track layout' })
  svg.append(element('circle', { r: radius, fill: '#f0f3f5' }))
  bands.forEach((band, index) => svg.append(element('circle', {
    r: band.radiusMm, fill: 'none', stroke: bandColors[(band.colorIndex ?? index) % bandColors.length], 'stroke-width': band.widthMm,
  })))
  for (const edge of edges) svg.append(element('circle', { r: edge, fill: 'none',
    stroke: '#273542', 'stroke-width': span / 180, 'stroke-dasharray': `${span / 24} ${span / 40}` }))
  return svg
}

export function layoutAction(label: string, draw: (close: () => void) => HTMLElement, disabled = false): HTMLElement {
  const holder = document.createElement('span')
  const launch = button(label, () => {
    const dialog = document.createElement('dialog')
    dialog.className = 'layout-dialog'
    dialog.setAttribute('aria-label', label)
    const heading = document.createElement('h2')
    heading.textContent = label
    const close = () => dialog.close()
    const header = row(heading, button('Cancel', close))
    header.classList.add('layout-dialog-header')
    dialog.append(header, draw(close))
    dialog.addEventListener('close', () => dialog.remove(), { once: true })
    holder.append(dialog)
    dialog.showModal()
  })
  launch.disabled = disabled
  holder.append(launch)
  return holder
}
