export interface Segment {
  id: string
  sweepDeg: number
  color: string
  text: string
  value: number | null
  symbol: 'none' | 'circle' | 'square' | 'triangle' | 'diamond'
}

export interface Track {
  id: string
  name: string
  radiusMm: number
  widthMm: number
  startDeg: number
  uniform: boolean
  stroke: string
  segments: Segment[]
}

export interface InspectionWindow {
  id: string
  name: string
  targetId: string
  xMm: number
  yMm: number
  angleDeg: number
  shape:
    | { kind: 'rectangle'; widthMm: number; heightMm: number }
    | { kind: 'circle'; radiusMm: number }
    | { kind: 'sector'; innerMm: number; outerMm: number; sweepDeg: number }
}

export interface Disc {
  id: string
  name: string
  diameterMm: number
  periodSteps: number
  initialAngleDeg: number
  direction: 1 | -1
  visible: boolean
  rotating: boolean
  opacity: number
  color: string
  tracks: Track[]
  windows: InspectionWindow[]
}

export const imageTypes = ['image/svg+xml', 'image/png', 'image/jpeg', 'image/webp'] as const
export type ImageType = typeof imageTypes[number]

export interface ReferenceImage {
  id: string
  name: string
  type: ImageType
  data: string
  xMm: number
  yMm: number
  widthMm: number
  heightMm: number
  opacity: number
  visible: boolean
}

export interface ReferenceNode { id: string; name: string; xMm: number; yMm: number }
export interface ReferenceLink { id: string; from: string; to: string }

export interface DocumentConfig {
  schemaVersion: 2
  canvasDiameterMm: number
  stepsPerCycle: number
  stepUnit: string
  currentStep: number
  discs: Disc[]
  references: ReferenceImage[]
  nodes: ReferenceNode[]
  links: ReferenceLink[]
}

export const MAX_STEP = Number.MAX_SAFE_INTEGER
export const MAX_SEGMENTS = 360
export const symbols = ['none', 'circle', 'square', 'triangle', 'diamond'] as const
const palette = ['#d7e6ea', '#b9d1c5', '#f4d5a5', '#dacde6', '#eabfb0']

export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), word => word.toString(16).padStart(8, '0')).join('')
}

export function makeSegment(id: string, index = 0): Segment {
  return { id, sweepDeg: 30, color: palette[index % palette.length], text: '', value: null, symbol: 'none' }
}

export function makeTrack(id: string, discRadius: number, count = 12): Track {
  return {
    id, name: 'Track', radiusMm: discRadius * 0.81, widthMm: discRadius * 0.28,
    startDeg: 0, uniform: true, stroke: '#273542',
    segments: Array.from({ length: count }, (_, index) => makeSegment(`segment-${index + 1}`, index)),
  }
}

export function makeDisc(id: string, name: string, diameterMm: number, rotating = true): Disc {
  return {
    id, name, diameterMm, periodSteps: 24, initialAngleDeg: 0, direction: 1, visible: true,
    rotating, opacity: 1, color: rotating ? '#dce4e6' : '#e1e4eb', tracks: [], windows: [],
  }
}

export function blankDocument(): DocumentConfig {
  return {
    schemaVersion: 2, canvasDiameterMm: 400, stepsPerCycle: 24, stepUnit: 'step', currentStep: 0,
    discs: [], references: [], nodes: [], links: [],
  }
}

export function defaultDocument(): DocumentConfig {
  const config = blankDocument()
  const discA = makeDisc('disc-a', 'Disc A', 360)
  const discB = makeDisc('disc-b', 'Disc B', 290)
  const discC = makeDisc('disc-c', 'Disc C', 215)
  discB.periodSteps = 22
  discC.periodSteps = 26
  for (const disc of [discA, discB, discC]) {
    const track = makeTrack('track-1', disc.diameterMm / 2)
    track.name = 'Track 1'
    track.segments.forEach((segment, index) => { segment.value = index + 1 })
    disc.tracks.push(track)
  }
  config.discs.push(discA, discB, discC)
  return config
}

function record(value: unknown, label: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new Error(`Invalid ${label}`)
  return value as Record<string, unknown>
}

function number(value: unknown, min: number, max: number, label: string, integer = false): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    throw new Error(`${label} must be ${integer ? 'an integer ' : ''}between ${min} and ${max}`)
  }
  return value
}

function string(value: unknown, min: number, max: number, label: string): string {
  if (typeof value !== 'string' || value.length < min || value.length > max ||
      /[^\u0009\u000a\u000d\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/u.test(value)) {
    throw new Error(`Invalid ${label}`)
  }
  return value
}

function boolean(value: unknown, label: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`Invalid ${label}`)
  return value
}

function color(value: unknown): string {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error('Colors must use six-digit hex notation')
  return value
}

function list<T extends { id: string }>(
  value: unknown, min: number, max: number, label: string, parse: (item: Record<string, unknown>) => T,
): T[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) throw new Error(`Expected ${min}–${max} ${label}`)
  const seen = new Set<string>()
  return value.map(item => {
    const parsed = parse(record(item, label))
    if (seen.has(parsed.id)) throw new Error(`Duplicate ID in ${label}`)
    seen.add(parsed.id)
    return parsed
  })
}

function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(value)) throw new Error('Invalid ID')
  return value
}

function parseSegment(raw: Record<string, unknown>): Segment {
  const symbol = symbols.find(candidate => candidate === raw.symbol)
  if (!symbol) throw new Error('Invalid segment symbol')
  return {
    id: id(raw.id),
    sweepDeg: number(raw.sweepDeg, 0.001, 360, 'Segment sweep'),
    color: color(raw.color),
    text: string(raw.text, 0, 100, 'segment text'),
    value: raw.value === null ? null : number(raw.value, -MAX_STEP, MAX_STEP, 'Segment value'),
    symbol,
  }
}

function parseTrack(raw: Record<string, unknown>, discRadius: number): Track {
  const radiusMm = number(raw.radiusMm, 0.01, discRadius - 0.005, 'Track radius')
  const widthMm = number(raw.widthMm, 0.01, 2 * Math.min(radiusMm, discRadius - radiusMm) + 1e-9, 'Track width')
  const segments = list(raw.segments, 1, MAX_SEGMENTS, 'segments', parseSegment)
  const uniform = boolean(raw.uniform, 'track distribution')
  if (!uniform && segments.reduce((total, segment) => total + segment.sweepDeg, 0) > 360 + 1e-9) {
    throw new Error('Variable segment sweeps must total at most 360°')
  }
  return {
    id: id(raw.id), name: string(raw.name, 1, 80, 'track name'), radiusMm, widthMm,
    startDeg: number(raw.startDeg, -36000, 36000, 'Track start angle'), uniform, stroke: color(raw.stroke), segments,
  }
}

function parseWindow(raw: Record<string, unknown>, size: number): InspectionWindow {
  const shape = record(raw.shape, 'window shape')
  let parsed: InspectionWindow['shape']
  switch (shape.kind) {
    case 'rectangle':
      parsed = {
        kind: shape.kind,
        widthMm: number(shape.widthMm, 0.01, size * 2, 'Window width'),
        heightMm: number(shape.heightMm, 0.01, size * 2, 'Window height'),
      }
      break
    case 'circle':
      parsed = { kind: shape.kind, radiusMm: number(shape.radiusMm, 0.01, size, 'Window radius') }
      break
    case 'sector': {
      const outerMm = number(shape.outerMm, 0.01, size, 'Window outer radius')
      parsed = {
        kind: shape.kind, outerMm,
        innerMm: number(shape.innerMm, 0, outerMm - 0.01, 'Window inner radius'),
        sweepDeg: number(shape.sweepDeg, 0.001, 360, 'Window sweep'),
      }
      break
    }
    default: throw new Error('Unknown window shape')
  }
  return {
    id: id(raw.id), name: string(raw.name, 1, 80, 'window name'), targetId: id(raw.targetId),
    xMm: number(raw.xMm, -size, size, 'Window X'), yMm: number(raw.yMm, -size, size, 'Window Y'),
    angleDeg: number(raw.angleDeg, -36000, 36000, 'Window angle'), shape: parsed,
  }
}

function parseDisc(raw: Record<string, unknown>, size: number, legacy: boolean): Disc {
  if (raw.direction !== 1 && raw.direction !== -1) throw new Error('Invalid rotation direction')
  const diameterMm = number(raw.diameterMm, 10, size, 'Disc diameter')
  const periodSteps = number(raw.periodSteps, 1, 100000, 'Period', true)
  const disc = {
    ...makeDisc(id(raw.id), string(raw.name, 1, 80, 'disc name'), diameterMm),
    periodSteps, direction: raw.direction,
    initialAngleDeg: number(raw.initialAngleDeg, -36000, 36000, 'Initial angle'),
    visible: boolean(raw.visible, 'disc visibility'),
  } satisfies Disc
  if (legacy) {
    disc.tracks.push(makeTrack('track-1', diameterMm / 2, Math.min(periodSteps, MAX_SEGMENTS)))
    return disc
  }
  const rotating = boolean(raw.rotating, 'disc rotation mode')
  return {
    ...disc, rotating, opacity: number(raw.opacity, 0, 1, 'Disc opacity'), color: color(raw.color),
    tracks: list(raw.tracks, 0, 20, 'tracks', track => parseTrack(track, diameterMm / 2)),
    windows: list(raw.windows, 0, rotating ? 0 : 30, 'windows', window => parseWindow(window, size)),
  }
}

function coordinates(raw: Record<string, unknown>, size: number): { xMm: number; yMm: number } {
  return { xMm: number(raw.xMm, -size, size, 'X position'), yMm: number(raw.yMm, -size, size, 'Y position') }
}

function parseImage(raw: Record<string, unknown>, size: number): ReferenceImage {
  const type = imageTypes.find(candidate => candidate === raw.type)
  if (!type) throw new Error('Unsupported reference image type')
  const data = string(raw.data, 4, 2_800_000, 'reference image data')
  if (data.length % 4 !== 0 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(data)) throw new Error('Invalid reference image encoding')
  return {
    id: id(raw.id), name: string(raw.name, 1, 80, 'image name'), type, data, ...coordinates(raw, size),
    widthMm: number(raw.widthMm, 0.01, size * 2, 'Image width'),
    heightMm: number(raw.heightMm, 0.01, size * 2, 'Image height'),
    opacity: number(raw.opacity, 0, 1, 'Image opacity'), visible: boolean(raw.visible, 'image visibility'),
  }
}

export function validateDocument(raw: unknown): DocumentConfig {
  const data = record(raw, 'document')
  const legacy = data.schemaVersion === 1
  if (!legacy && data.schemaVersion !== 2) throw new Error('Unsupported schema version')
  const canvasDiameterMm = number(data.canvasDiameterMm, 20, 2000, 'Canvas diameter')
  const discs = list(data.discs, legacy ? 1 : 0, 30, 'discs', disc => parseDisc(disc, canvasDiameterMm, legacy))
  if (legacy) discs.sort((left, right) => right.diameterMm - left.diameterMm)
  const ids = new Set(discs.map(disc => disc.id))
  for (const disc of discs) {
    if (disc.windows.some(window => window.targetId === disc.id || !ids.has(window.targetId))) {
      throw new Error('Windows must target another layer in the document')
    }
  }
  const size = canvasDiameterMm
  const references = list(legacy ? [] : data.references, 0, 8, 'reference images', item => parseImage(item, size))
  const nodes = list(legacy ? [] : data.nodes, 0, 100, 'reference nodes', node => ({
    id: id(node.id), name: string(node.name, 1, 80, 'node name'), ...coordinates(node, size),
  }))
  const links = list(legacy ? [] : data.links, 0, 200, 'reference links', link => ({
    id: id(link.id), from: id(link.from), to: id(link.to),
  }))
  const nodeIds = new Set(nodes.map(node => node.id))
  if (links.some(link => link.from === link.to || !nodeIds.has(link.from) || !nodeIds.has(link.to))) {
    throw new Error('Links must connect two different reference nodes')
  }
  return {
    schemaVersion: 2, canvasDiameterMm, discs, references, nodes, links,
    stepUnit: legacy ? 'step' : string(data.stepUnit, 1, 24, 'time unit'),
    stepsPerCycle: number(data.stepsPerCycle, 1, 100000, 'Steps per cycle', true),
    currentStep: number(data.currentStep, 0, MAX_STEP, 'Current step', true),
  }
}
