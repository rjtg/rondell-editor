import { fieldLayout, letteringArc, trackLabelSlots } from './arc-label'
import { stackElevation, trackBands, trackSegments, windowPose } from './assembly'
import { annularPath, polarPoint } from './geometry'
import { edgeGeometry, nodeRadius } from './graph-geometry'
import { groupBorders } from './group-borders'
import { groupLabelPose, labelAngle, windowLabelPose } from './label-orientation'
import { defaultGraphColor, type Disc, type DocumentConfig, type InspectionWindow, type Pattern, type Segment, type Track } from './model'
import { horizontalSection, sector, subtract, windowRegion } from './regions'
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

function appendSymbol(group: SVGElement, symbol: Segment['symbol'], size: number): void {
  const fill = '#172732'
  switch (symbol) {
    case 'circle': group.append(element('circle', { r: size * 0.35, fill })); break
    case 'square': group.append(element('rect', { x: -size / 3, y: -size / 3, width: size * 2 / 3, height: size * 2 / 3, fill })); break
    case 'triangle': group.append(element('path', { d: `M0,${-size / 2} L${size / 2},${size / 3} H${-size / 2}Z`, fill })); break
    case 'diamond': group.append(element('path', { d: `M0,${-size / 2} L${size / 3},0 L0,${size / 2} L${-size / 3},0 Z`, fill })); break
  }
}

function drawTrack(track: Track, pattern: Pattern, initialAngle: number, phase: number, ids: string, defs: SVGDefsElement): SVGGElement {
  const group = element('g', { 'data-track': track.id })
  const { inner, outer } = trackBands(track)
  const slices = trackSegments(track, pattern)
  const cells = slices.map(({ segment, start, sweep }) => {
    const path = annularPath(inner, outer, start, sweep)
    const cell = element('g', { 'data-segment': segment.id })
    cell.append(element('path', { d: path, fill: segment.color }))
    group.append(cell)
    return cell
  })
  const separateInk = track.labelPlacement?.mode === 'grid' || track.labelFont?.mode === 'fixed'
  for (const [index, { segment, start, sweep, sliceIndex }] of trackLabelSlots(track, slices).entries()) {
    const content = element('g', { 'pointer-events': 'none', 'data-label-segment': segment.id,
      'data-label-angle': start + sweep / 2 })
    for (const [fieldIndex, mark] of fieldLayout(track, segment, start, sweep, initialAngle, phase).entries()) {
      if (mark.field.symbol !== 'none') {
        const point = polarPoint(0, 0, mark.radius, mark.symbolAngle)
        const glyph = element('g', { transform: `translate(${point.x} ${point.y}) rotate(${mark.symbolAngle + (mark.direction < 0 ? 180 : 0)})` })
        appendSymbol(glyph, mark.field.symbol, mark.line)
        content.append(glyph)
      }
      if (!mark.text) continue
      const id = `rondell-label-${ids}-${index}-${fieldIndex}`
      defs.append(element('path', { id, d: letteringArc(mark.radius, mark.arcStart, mark.arcSweep, mark.direction), 'data-radius-mm': mark.radius }))
      const text = element('text', {
        fill: track.stroke, 'font-size': mark.fontSize,
        'font-family': 'sans-serif', 'text-anchor': 'middle', 'dominant-baseline': 'central',
      })
      const curved = element('textPath', { href: `#${id}`, startOffset: mark.textOffset,
        textLength: mark.textWidth, lengthAdjust: 'spacingAndGlyphs' })
      curved.textContent = mark.text
      text.append(curved)
      content.append(text)
    }
    if (content.childElementCount) (separateInk ? group : cells[sliceIndex]).append(content)
  }
  return group
}

export type AssemblyView = 'assembled' | 'construction' | 'exploded'

function drawLabel(
  name: string, { x, y, angle }: { x: number; y: number; angle: number }, attrs: Record<string, string | number>,
): SVGTextElement {
  const label = element('text', { x, y, transform: `rotate(${angle} ${x} ${y})`,
    'font-family': 'sans-serif', 'text-anchor': 'middle', 'font-size': 3, fill: '#172732', ...attrs })
  label.textContent = name
  return label
}

function drawDisc(
  disc: Disc, patterns: Map<string, Pattern>, phase: number, defs: SVGDefsElement, size: number, index: number,
  view: AssemblyView = 'assembled', printComponent = false,
): SVGGElement {
  const radius = disc.diameterMm / 2
  const layer = element('g', { opacity: disc.opacity, 'data-layer': disc.id })
  if (disc.windows.length || disc.groups.length) {
    const maskId = `rondell-cut-${index}`
    const mask = element('mask', {
      id: maskId, x: -size / 2, y: -size / 2, width: size, height: size,
      maskUnits: 'userSpaceOnUse', 'mask-type': 'luminance',
    })
    mask.append(element('circle', { r: radius, fill: '#ffffff' }))
    for (const window of disc.windows) mask.append(windowShape(windowPose(disc, window), { fill: '#000000' }))
    defs.append(mask)
    layer.setAttribute('mask', `url(#${maskId})`)
  }
  if (!printComponent && disc.substrate === 'opaque' && view !== 'construction') {
    layer.append(element('circle', { r: radius, fill: disc.color, opacity: disc.substrateOpacity, 'data-role': 'substrate' }))
  }
  const artwork = element('g', { transform: `rotate(${phase})`, opacity: disc.inkOpacity, 'data-role': 'ink' })
  for (const [trackIndex, track] of disc.tracks.entries()) {
    const pattern = patterns.get(track.patternId)
    if (pattern) artwork.append(drawTrack(track, pattern, disc.initialAngleDeg, phase, `${index}-${trackIndex}`, defs))
  }
  layer.append(artwork)
  const labels = element('g', { opacity: disc.inkOpacity, 'pointer-events': 'none' })
  for (const display of disc.groups) {
    const frame = element('g', { 'data-group-borders': display.id,
      transform: `translate(${display.xMm} ${display.yMm}) rotate(${display.angleDeg})` })
    for (const border of groupBorders(display)) frame.append(element('rect', {
      x: -border.width / 2, y: -border.height / 2, width: border.width, height: border.height,
      rx: border.radius, fill: 'none', stroke: border.color, 'stroke-width': border.widthMm,
    }))
    labels.append(frame)
    const pose = groupLabelPose(display)
    if (pose) labels.append(drawLabel(display.name, pose, { 'data-group-label': display.id }))
  }
  for (const window of disc.windows) {
    const pose = windowLabelPose(windowPose(disc, window))
    if (pose) labels.append(drawLabel(window.name, pose, { 'data-window-label': window.id }))
  }
  layer.append(labels)
  return layer
}

export function buildPreview(
  config: DocumentConfig, isolateId?: string, rotation = new RotationSystem(config.discs), view: AssemblyView = 'assembled',
): SVGSVGElement {
  const size = config.canvasDiameterMm
  const margin = 8
  const half = size / 2 + margin
  const svg = element('svg', {
    viewBox: `${-half} ${-half} ${2 * half} ${2 * half}`, role: 'img', 'aria-label': 'Concentric disc canvas',
  })
  const defs = element('defs')
  svg.append(defs, element('circle', { r: size / 2, fill: '#faf9f5', stroke: '#a3aab1', 'stroke-width': 0.35 }))
  if (!isolateId) svg.append(referenceImages(config))
  const patterns = new Map(config.patterns.map(pattern => [pattern.id, pattern]))
  const separation = size * Math.min(0.12, 0.65 / Math.max(1, config.discs.length - 1))
  config.discs.forEach((disc, index) => {
    if (isolateId ? disc.id !== isolateId : !disc.visible) return
    const offset = (index - (config.discs.length - 1) / 2) * separation
    const part = element('g', view === 'exploded' ? { transform: `translate(${offset} ${-offset})` } : {})
    part.append(drawDisc(disc, patterns, rotation.phase(disc.id, config.currentStep), defs, size, index, view))
    if (view !== 'assembled') {
      part.append(element('circle', { r: disc.diameterMm / 2, fill: 'none', stroke: '#647985', 'stroke-width': 0.5, 'pointer-events': 'none' }))
      for (const window of disc.windows) part.append(windowShape(windowPose(disc, window), { fill: 'none', stroke: '#176a81', 'stroke-width': 0.5, 'pointer-events': 'none' }))
    }
    svg.append(part)
  })
  if (!isolateId && view === 'assembled') svg.append(referenceGraph(config))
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
  const directedPairs = new Set(config.links.filter(link => link.directed).map(link => `${link.from}/${link.to}`))
  for (const link of config.links) {
    const from = nodes.get(link.from)
    const to = nodes.get(link.to)
    if (!from || !to) continue
    const geometry = edgeGeometry(from, to, link.directed ?? false, Boolean(link.directed && directedPairs.has(`${link.to}/${link.from}`)))
    if (!geometry) continue
    const { start, end, points } = geometry
    const color = link.color ?? defaultGraphColor
    const edge = element('g', { 'data-reference-link': link.id })
    edge.append(element('line', { x1: start.x, y1: start.y, x2: end.x, y2: end.y, stroke: color, 'stroke-width': 0.45 }))
    if (points) edge.append(element('polygon', { points: points.map(point => `${point.x},${point.y}`).join(' '), fill: color }))
    group.append(edge)
  }
  for (const node of config.nodes) {
    const strokeWidth = node.outline ? 0.45 : 0
    group.append(element('circle', { 'data-reference-node': node.id, cx: node.xMm, cy: node.yMm, r: nodeRadius - strokeWidth / 2,
      fill: node.fill ?? defaultGraphColor, stroke: node.outline ?? 'none', 'stroke-width': strokeWidth }))
    if (node.showLabel === false) continue
    const x = node.xMm + 2.5
    const y = node.yMm - 2
    group.append(drawLabel(node.name, { x, y, angle: labelAngle(node.labelOrientation ?? 'upright', x, y, 0) },
      { 'data-node-label': node.id, fill: '#0c5875', 'font-size': 4, 'text-anchor': 'start' }))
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
  if (options.references) svg.append(referenceImages(config))
  if (options.artwork) {
    const artwork = element('g', { id: 'printable-content' })
    const rotation = new RotationSystem(config.discs)
    const step = config.currentStep
    const patterns = new Map(config.patterns.map(pattern => [pattern.id, pattern]))
    discs.forEach((disc, index) => artwork.append(drawDisc(
      disc, patterns, component ? disc.initialAngleDeg : rotation.phase(disc.id, step), defs, pageSize, index, 'assembled', Boolean(component),
    )))
    svg.append(artwork)
  }
  if (options.references) {
    const references = element('g', { id: 'reference' })
    references.append(referenceGraph(config))
    svg.append(references)
  }
  if (options.cutting) {
    const cuts = element('g', { id: 'cutting-outlines', fill: 'none', stroke: '#c92d80', 'stroke-width': 0.12 })
    for (const disc of discs) {
      const group = element('g', { 'data-cut-layer': disc.id })
      group.append(element('circle', { r: disc.diameterMm / 2 }))
      for (const window of disc.windows) group.append(windowShape(windowPose(disc, window)))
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

export function crossSection(discs: Disc[]): SVGSVGElement {
  const layers = stackElevation(discs)
  const width = Math.max(20, ...discs.map(disc => disc.diameterMm))
  const height = Math.max(1, layers.at(-1)?.top ?? 0)
  const exaggeration = width * 0.33 / height
  const svg = element('svg', {
    viewBox: `${-width / 2 - 3} 0 ${width + 6} ${height * exaggeration + 8}`,
    'aria-label': 'Cross-section through the shared center with exaggerated vertical scale', role: 'img',
  })
  for (const { disc, base, top } of layers) {
    const surface = subtract(sector(0, disc.diameterMm / 2, 0, 360),
      ...disc.windows.map(window => windowRegion(windowPose(disc, window))))
    for (const [left, right] of horizontalSection(surface)) {
      const node = element('rect', {
        x: left, y: 3 + (height - top) * exaggeration,
        width: right - left, height: (top - base) * exaggeration,
        fill: disc.substrate === 'transparent' ? '#e5f6fa' : disc.color,
        stroke: '#526b78', 'stroke-width': 0.3,
      })
      const title = element('title')
      title.textContent = `${disc.name} · ${disc.thicknessMm} mm thick · ${disc.spacingMm} mm spacing below`
      node.append(title)
      svg.append(node)
    }

  }
  return svg
}
