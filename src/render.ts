import { angleAtStep, polarPoint } from './geometry'
import type { DocumentConfig } from './model'

const NS = 'http://www.w3.org/2000/svg'
const colors = ['#b2a074', '#629bb7', '#72a58f', '#b68191', '#9d8bcc', '#b89a6b']
const element = (tag: string, attrs: Record<string, string | number> = {}): SVGElement => {
  const el = document.createElementNS(NS, tag)
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v))
  return el
}

export function buildPreview(config: DocumentConfig): SVGSVGElement {
  const svg = element('svg', { viewBox: '0 0 640 640', xmlns: NS, role: 'img', 'aria-label': 'Rotating concentric disc preview' }) as SVGSVGElement
  const sorted = [...config.discs].sort((a, b) => b.diameterMm - a.diameterMm)
  const scale = 275 / (config.canvasDiameterMm / 2)
  const center = 320
  svg.append(element('circle', { cx: center, cy: center, r: 275, fill: '#f7f5ed', stroke: '#c7bfae', 'stroke-width': 2 }))
  sorted.forEach((disc, index) => {
    if (!disc.visible) return
    const radius = disc.diameterMm * scale / 2
    const group = element('g', { transform: `rotate(${angleAtStep(disc, config.currentStep)} ${center} ${center})` })
    group.append(element('circle', { cx: center, cy: center, r: radius, fill: colors[index % colors.length], 'fill-opacity': 0.8, stroke: '#273542', 'stroke-width': 1.5 }))
    for (let i = 0; i < disc.periodSteps; i++) {
      const p1 = polarPoint(center, center, Math.max(radius - 22, 0), i * 360 / disc.periodSteps)
      const p2 = polarPoint(center, center, radius, i * 360 / disc.periodSteps)
      group.append(element('line', { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, stroke: '#243642', 'stroke-opacity': 0.5 }))
    }
    const label = element('text', { x: center, y: center - Math.max(radius - 10, 0), 'text-anchor': 'middle', 'font-size': 14, fill: '#172732' })
    label.textContent = disc.name
    group.append(label)
    svg.append(group)
  })
  svg.append(element('circle', { cx: center, cy: center, r: 6, fill: '#172732' }))
  svg.append(element('path', { d: 'M 320 33 L 312 48 L 328 48 Z', fill: '#172732' }))
  return svg
}
