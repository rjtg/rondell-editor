import { annularPath, polarPoint } from './geometry'
import type { Disc, DocumentConfig, InspectionWindow, Segment, Track } from './model'
import { RotationSystem } from './rotation'

const NS = 'http://www.w3.org/2000/svg'

export function element<K extends keyof SVGElementTagNameMap>(
  tag: K, attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(NS, tag)
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value))
  return el
}

export function windowShape(window: InspectionWindow, attrs: Record<string, string | number> = {}): SVGElement {
  const { shape, xMm, yMm, angleDeg } = window
  const transform = `translate(${xMm} ${yMm}) rotate(${angleDeg})`
  switch (shape.kind) {
    case 'rectangle':
      return element('rect', {
        ...attrs, transform, x: -shape.widthMm / 2, y: -shape.heightMm / 2, width: shape.widthMm, height: shape.heightMm,
      })
    case 'circle':
      return element('circle', { ...attrs, transform, r: shape.radiusMm })
    case 'sector':
      return element('path', { ...attrs, transform, d: annularPath(shape.innerMm, shape.outerMm, 0, shape.sweepDeg) })
  }
}

function appendSymbol(group: SVGElement, segment: Segment, size: number): void {
  const fill = '#172732'
  switch (segment.symbol) {
    case 'circle': group.append(element('circle', { r: size * 0.35, fill })); break
    case 'square': group.append(element('rect', { x: -size / 3, y: -size / 3, width: size * 2 / 3, height: size * 2 / 3, fill })); break
    case 'triangle': group.append(element('path', { d: `M0,${-size / 2} L${size / 2},${size / 3} H${-size / 2}Z`, fill })); break
    case 'diamond': group.append(element('path', { d: `M0,${-size / 2} L${size / 3},0 L0,${size / 2} L${-size / 3},0 Z`, fill })); break
  }
}

function drawTrack(track: Track): SVGGElement {
  const group = element('g', { 'data-track': track.id })
  const inner = Math.max(0, track.radiusMm - track.widthMm / 2)
  const outer = track.radiusMm + track.widthMm / 2
  let start = track.startDeg
  for (const segment of track.segments) {
    const sweep = track.uniform ? 360 / track.segments.length : segment.sweepDeg
    const path = annularPath(inner, outer, start, sweep)
    const cell = element('g', { 'data-segment': segment.id })
    cell.append(element('path', { d: path, fill: segment.color, stroke: track.stroke, 'stroke-width': Math.min(0.35, track.widthMm / 12) }))
    const label = [segment.text, segment.value === null ? '' : String(segment.value)].filter(Boolean).join(' · ')
    const center = polarPoint(0, 0, track.radiusMm, start + sweep / 2)
    const content = element('g', { transform: `translate(${center.x} ${center.y})`, 'pointer-events': 'none' })
    const available = Math.min(track.widthMm, track.radiusMm * Math.PI * Math.min(sweep, 180) / 180)
    const fontSize = Math.min(9, available * 0.32, available / Math.max(1, label.length * 0.65))
    appendSymbol(content, segment, Math.min(available * 0.38, 6))
    if (label) {
      const text = element('text', {
        y: segment.symbol === 'none' ? 0 : fontSize + Math.min(available * 0.12, 2), fill: '#172732',
        'font-size': fontSize, 'font-family': 'sans-serif', 'text-anchor': 'middle', 'dominant-baseline': 'central',
      })
      text.textContent = label
      content.append(text)
    }
    cell.append(content)
    group.append(cell)
    start += sweep
  }
  return group
}

function drawDisc(
  disc: Disc, phase: number, defs: SVGDefsElement, size: number, index: number, bleed = 0, printComponent = false,
): SVGGElement {
  const radius = disc.diameterMm / 2
  const layer = element('g', { opacity: disc.opacity, 'data-layer': disc.id })
  if (disc.windows.length && !printComponent) {
    const maskId = `rondell-cut-${index}`
    const mask = element('mask', {
      id: maskId, x: -size / 2, y: -size / 2, width: size, height: size,
      maskUnits: 'userSpaceOnUse', 'mask-type': 'luminance',
    })
    mask.append(element('circle', { r: radius, fill: '#ffffff' }))
    for (const window of disc.windows) mask.append(windowShape(window, { fill: '#000000' }))
    defs.append(mask)
    layer.setAttribute('mask', `url(#${maskId})`)
  }
  const artwork = element('g', { transform: `rotate(${phase})` })
  artwork.append(element('circle', {
    r: radius + bleed, fill: disc.color, stroke: printComponent ? 'none' : '#273542', 'stroke-width': 0.35,
  }))
  for (const track of disc.tracks) artwork.append(drawTrack(track))
  layer.append(artwork)
  return layer
}

export function buildPreview(config: DocumentConfig, isolateId?: string, rotation = new RotationSystem(config.discs)): SVGSVGElement {
  const size = config.canvasDiameterMm
  const margin = 8
  const half = size / 2 + margin
  const svg = element('svg', {
    viewBox: `${-half} ${-half} ${2 * half} ${2 * half}`, role: 'img', 'aria-label': 'Concentric disc canvas',
  })
  const defs = element('defs')
  svg.append(defs, element('circle', { r: size / 2, fill: '#faf9f5', stroke: '#a3aab1', 'stroke-width': 0.35 }))
  if (!isolateId) svg.append(referenceImages(config))
  config.discs.forEach((disc, index) => {
    if (isolateId ? disc.id !== isolateId : !disc.visible) return
    svg.append(drawDisc(disc, rotation.phase(disc.id, config.currentStep), defs, size, index))
  })
  if (!isolateId) svg.append(referenceGraph(config))
  svg.append(element('path', { d: 'M-2,0 H2 M0,-2 V2', stroke: '#172732', 'stroke-width': 0.4, 'pointer-events': 'none' }))
  return svg
}

function referenceImages(config: DocumentConfig): SVGGElement {
  const group = element('g', { 'data-role': 'reference-images', 'pointer-events': 'none' })
  for (const reference of config.references) {
    if (!reference.visible) continue
    group.append(element('image', {
      href: `data:${reference.type};base64,${reference.data}`,
      x: reference.xMm - reference.widthMm / 2, y: reference.yMm - reference.heightMm / 2,
      width: reference.widthMm, height: reference.heightMm, opacity: reference.opacity,
    }))
  }
  return group
}

function referenceGraph(config: DocumentConfig): SVGGElement {
  const group = element('g', { 'data-role': 'reference-graph', 'pointer-events': 'none' })
  const nodes = new Map(config.nodes.map(node => [node.id, node]))
  for (const link of config.links) {
    const from = nodes.get(link.from)
    const to = nodes.get(link.to)
    if (!from || !to) continue
    group.append(element('line', { x1: from.xMm, y1: from.yMm, x2: to.xMm, y2: to.yMm, stroke: '#0c6788', 'stroke-width': 0.45 }))
  }
  for (const node of config.nodes) {
    group.append(element('circle', { cx: node.xMm, cy: node.yMm, r: 1.5, fill: '#0c6788' }))
    const label = element('text', { x: node.xMm + 2.5, y: node.yMm - 2, fill: '#0c5875', 'font-size': 4, 'font-family': 'sans-serif' })
    label.textContent = node.name
    group.append(label)
  }
  return group
}

export interface ExportOptions {
  layerId?: string
  artwork: boolean
  cutting: boolean
  alignment: boolean
  references: boolean
  bleedMm: number
}

export function buildExport(config: DocumentConfig, options: ExportOptions): SVGSVGElement {
  const component = options.layerId ? config.discs.find(disc => disc.id === options.layerId) : undefined
  if (options.layerId && !component) throw new Error('Choose a layer to export.')
  const discs = component ? [component] : config.discs.filter(disc => disc.visible)
  if (!discs.length) throw new Error('There are no visible layers to export.')
  const bleed = options.bleedMm
  if (!Number.isFinite(bleed) || bleed < 0 || bleed > 20) throw new Error('Bleed must be between 0 and 20 mm.')
  if (!options.artwork && !options.cutting && !options.alignment && !options.references) throw new Error('Choose at least one SVG group.')
  const contentSize = component?.diameterMm ?? config.canvasDiameterMm
  const pageSize = contentSize + 2 * bleed + (options.alignment ? 16 : 0)
  const half = pageSize / 2
  const svg = element('svg', {
    width: `${pageSize}mm`, height: `${pageSize}mm`, viewBox: `${-half} ${-half} ${pageSize} ${pageSize}`,
  })
  const defs = element('defs')
  svg.append(defs)
  if (options.references) {
    const group = element('g', { id: 'reference' })
    group.append(referenceImages(config), referenceGraph(config))
    svg.append(group)
  }
  if (options.artwork) {
    const artwork = element('g', { id: 'printable-content' })
    const rotation = new RotationSystem(config.discs)
    const step = config.currentStep
    discs.forEach((disc, index) => artwork.append(drawDisc(
      disc, component ? disc.initialAngleDeg : rotation.phase(disc.id, step), defs, pageSize, index, component ? bleed : 0, Boolean(component),
    )))
    svg.append(artwork)
  }
  if (options.cutting) {
    const cuts = element('g', { id: 'cutting-outlines', fill: 'none', stroke: '#c92d80', 'stroke-width': 0.12 })
    for (const disc of discs) {
      const group = element('g', { 'data-cut-layer': disc.id })
      group.append(element('circle', { r: disc.diameterMm / 2 }))
      for (const window of disc.windows) group.append(windowShape(window))
      cuts.append(group)
    }
    svg.append(cuts)
  }
  if (options.alignment) {
    const marks = element('g', { id: 'alignment-markers', fill: 'none', stroke: '#172732', 'stroke-width': 0.2 })
    marks.append(element('path', { d: 'M-3,0 H3 M0,-3 V3' }))
    const edge = contentSize / 2 + bleed + 4
    for (const angle of [0, 90, 180, 270]) {
      marks.append(element('path', { d: `M-2,${-edge} H2 M0,${-edge - 2} V${-edge + 2}`, transform: `rotate(${angle})` }))
    }
    const y = edge
    marks.append(element('path', { d: `M-5,${y - 1} v2 m0,-1 h10 m0,-1 v2`, 'data-length-mm': 10 }))
    const label = element('text', { x: 0, y: y + 3, 'text-anchor': 'middle', 'font-size': 2, stroke: 'none', fill: '#172732' })
    label.textContent = '10 mm'
    marks.append(label)
    svg.append(marks)
  }
  return svg
}
