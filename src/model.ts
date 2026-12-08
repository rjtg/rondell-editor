import { RotationSystem } from './rotation'

export const labelOrientations = ['follow', 'upright', 'outward', 'inward'] as const
export type LabelOrientation = typeof labelOrientations[number]
export type TrackLabelOrientation = LabelOrientation | 'upright-initial'
export type TrackLabelPlacement = { mode: 'segment' } | { mode: 'grid'; count: number; phaseDeg: number }
export type TrackFontSize = { mode: 'auto' } | { mode: 'fixed'; sizeMm: number }

interface LabelSettings {
  labelOrientation?: LabelOrientation
  showLabel?: boolean
}

export interface DisplayField {
  id: string
  label: string
  value: string
  symbol: typeof symbols[number]
}

export interface Segment {
  fields: DisplayField[]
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
  stroke: string
  patternId: string
  labelOrientation: TrackLabelOrientation
  labelPlacement?: TrackLabelPlacement
  labelFont?: TrackFontSize
}

export interface Pattern {
  id: string
  name: string
  uniform: boolean
  segments: Segment[]
}

export interface WindowGroup extends LabelSettings {
  id: string
  name: string
  xMm: number
  yMm: number
  angleDeg: number
  widthMm: number
  heightMm: number
  borders?: GroupBorder[]
  borderSpacingMm?: number
}

export interface GroupBorder { color: string; widthMm: number }
export const defaultGroupBorder: GroupBorder = { color: '#273542', widthMm: 0.5 }
export const defaultBorderSpacingMm = 0.6

export interface InspectionWindow extends LabelSettings {
  id: string
  name: string
  targetId?: string
  targetTrackId?: string
  groupId?: string
  xMm: number
  yMm: number
  angleDeg: number
  shape:
    | { kind: 'rectangle'; widthMm: number; heightMm: number }
    | { kind: 'circle'; radiusMm: number }
    | { kind: 'sector'; innerMm: number; outerMm: number; sweepDeg: number }
}

export type Rotation =
  | { mode: 'stationary' }
  | { mode: 'indexed'; detents: number; indexOffset: number; direction: 1 | -1 }
  | { mode: 'independent'; periodSteps: number; direction: 1 | -1; manualAngleDeg: number }
  | { mode: 'coupled'; driverId: string; numerator: number; denominator: number; direction: 1 | -1 }

export interface Disc {
  id: string
  name: string
  diameterMm: number
  initialAngleDeg: number
  visible: boolean
  rotation: Rotation
  opacity: number
  color: string
  substrate: 'opaque' | 'transparent'
  substrateOpacity: number
  inkOpacity: number
  thicknessMm: number
  spacingMm: number
  groups: WindowGroup[]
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

export const defaultGraphColor = '#0c6788'
export interface ReferenceNode extends LabelSettings {
  id: string; name: string; xMm: number; yMm: number
  fill?: string
  outline?: string
}
export interface ReferenceLink { id: string; from: string; to: string; directed?: boolean; color?: string }

export interface DocumentConfig {
  schemaVersion: 6
  canvasDiameterMm: number
  stepsPerCycle: number
  stepUnit: string
  currentStep: number
  discs: Disc[]
  patterns: Pattern[]
  recentColors: string[]
  references: ReferenceImage[]
  nodes: ReferenceNode[]
  links: ReferenceLink[]
}

export const MAX_STEP = Number.MAX_SAFE_INTEGER
export const MAX_MANUAL_ANGLE = 1_000_000_000
export const MAX_RATIO_TERM = 1_000_000
export const MAX_SEGMENTS = 360
export const MAX_LABEL_POSITIONS = 360
export const DEFAULT_GRID_POSITIONS = 12
export const DEFAULT_LABEL_FONT_MM = 3
export const symbols = ['none', 'circle', 'square', 'triangle', 'diamond'] as const
const palette = ['#d7e6ea', '#b9d1c5', '#f4d5a5', '#dacde6', '#eabfb0']

export function newId(): string {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), word => word.toString(16).padStart(8, '0')).join('')
}

export function makeSegment(id: string, index = 0): Segment {
  return { id, fields: [], sweepDeg: 30, color: palette[index % palette.length], text: '', value: null, symbol: 'none' }
}

export function makeTrack(id: string, discRadius: number, patternId: string): Track {
  return {
    id, name: 'Track', radiusMm: discRadius * 0.81, widthMm: discRadius * 0.28,
    startDeg: 0, stroke: '#273542', patternId, labelOrientation: 'follow',
  }
}

export function makePattern(id: string, name: string, count = 12): Pattern {
  return {
    id, name, uniform: true,
    segments: Array.from({ length: count }, (_, index) => makeSegment(`segment-${index + 1}`, index)),
  }
}

export function independentRotation(periodSteps = 24, direction: 1 | -1 = 1): Extract<Rotation, { mode: 'independent' }> {
  return { mode: 'independent', periodSteps, direction, manualAngleDeg: 0 }
}

export function makeDisc(id: string, name: string, diameterMm: number, rotating = true): Disc {
  return {
    id, name, diameterMm, initialAngleDeg: 0, visible: true,
    rotation: rotating ? independentRotation() : { mode: 'stationary' }, opacity: 1, color: rotating ? '#dce4e6' : '#e1e4eb', tracks: [], windows: [], groups: [],
    substrate: 'opaque', substrateOpacity: 1, inkOpacity: 1, thicknessMm: 0.5, spacingMm: 0,
  }
}

export function blankDocument(): DocumentConfig {
  return {
    schemaVersion: 6, canvasDiameterMm: 400, stepsPerCycle: 24, stepUnit: 'step', currentStep: 0,
    discs: [], patterns: [], recentColors: [], references: [], nodes: [], links: [],
  }
}

export function defaultDocument(): DocumentConfig {
  const config = blankDocument()
  const discA = makeDisc('disc-a', 'Disc A', 360)
  const discB = makeDisc('disc-b', 'Disc B', 290)
  const discC = makeDisc('disc-c', 'Disc C', 215)
  discB.rotation = independentRotation(22)
  discC.rotation = independentRotation(26)
  for (const disc of [discA, discB, discC]) {
    const pattern = makePattern(disc.id, `Pattern ${disc.name.slice(-1)}`)
    const track = makeTrack('track-1', disc.diameterMm / 2, pattern.id)
    track.name = 'Track 1'
    pattern.segments.forEach((segment, index) => { segment.value = index + 1 })
    config.patterns.push(pattern)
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

function color(value: unknown, label = 'Color'): string {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) throw new Error(`${label} must use six-digit hex notation`)
  return value
}

function list<T extends { id: string }>(
  value: unknown, min: number, max: number, label: string, parse: (item: Record<string, unknown>, index: number) => T,
): T[] {
  if (!Array.isArray(value) || value.length < min || value.length > max) throw new Error(`Expected ${min}–${max} ${label}`)
  const seen = new Set<string>()
  return value.map((item, index) => {
    try {
      const parsed = parse(record(item, label), index)
      if (seen.has(parsed.id)) throw new Error(`Duplicate ID "${parsed.id}"`)
      seen.add(parsed.id)
      return parsed
    } catch (error) {
      throw new Error(`${label}[${index}]: ${error instanceof Error ? error.message : String(error)}`)
    }
  })
}

function properties(raw: Record<string, unknown>, allowed: string): void {
  const keys = allowed.split(' ')
  const unknown = Object.keys(raw).find(key => !keys.includes(key))
  if (unknown !== undefined) throw new Error(`Unknown property "${unknown}"`)
}

function id(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,48}$/.test(value)) throw new Error('Invalid ID')
  return value
}

function parseSegment(raw: Record<string, unknown>, index: number, concise: boolean, uniform: boolean): Segment {
  if (concise) {
    properties(raw, 'id fields sweepDeg color text value symbol')
    if (!uniform && raw.sweepDeg === undefined) throw new Error('Variable segments require sweepDeg')
    raw = { ...makeSegment(id(raw.id), index), ...raw }
  }
  const symbol = symbols.find(candidate => candidate === raw.symbol)
  if (!symbol) throw new Error('Invalid segment symbol')
  return {
    id: id(raw.id),
    fields: list(concise ? raw.fields : raw.fields ?? [], 0, 8, 'display fields', field => {
      if (concise) {
        properties(field, 'id label value symbol')
        field = { label: '', value: '', symbol: 'none', ...field }
      }
      const symbol = symbols.find(candidate => candidate === field.symbol)
      if (!symbol) throw new Error('Invalid display field symbol')
      return { id: id(field.id), label: string(field.label, 0, 40, 'field label'), value: string(field.value, 0, 60, 'field value'), symbol }
    }),
    sweepDeg: number(raw.sweepDeg, 0.001, 360, 'Segment sweep'),
    color: color(raw.color, 'Segment color'),
    text: string(raw.text, 0, 100, 'segment text'),
    value: raw.value === null ? null : number(raw.value, -MAX_STEP, MAX_STEP, 'Segment value'),
    symbol,
  }
}

function parsePattern(raw: Record<string, unknown>, patternId = id(raw.id), concise = false): Pattern {
  if (concise) {
    properties(raw, 'id name uniform segments')
    raw = { uniform: true, ...raw }
  }
  const uniform = boolean(raw.uniform, 'pattern distribution')
  const segments = list(raw.segments, 1, MAX_SEGMENTS, 'segments', (segment, index) => parseSegment(segment, index, concise, uniform))
  if (!uniform && segments.reduce((total, segment) => total + segment.sweepDeg, 0) > 360 + 1e-9) {
    throw new Error('Variable segment sweeps must total at most 360°')
  }
  return { id: patternId, name: string(raw.name, 1, 80, 'pattern name'), uniform, segments }
}

function orientation(raw: unknown, label: string): LabelOrientation | undefined {
  if (raw === undefined) return undefined
  const mode = labelOrientations.find(mode => mode === raw)
  if (!mode) throw new Error(`Invalid ${label} label orientation`)
  return mode
}

function parseLabel(raw: Record<string, unknown>, kind: string): LabelSettings {
  return {
    labelOrientation: orientation(raw.labelOrientation, kind),
    showLabel: raw.showLabel === undefined ? undefined : boolean(raw.showLabel, `${kind} showLabel`),
  }
}

function parseTrack(raw: Record<string, unknown>, discRadius: number, patternId: string, version: number): Track {
  if (version === 6) {
    properties(raw, 'id name radiusMm widthMm startDeg stroke patternId labelOrientation labelPlacement labelFont')
    raw = { startDeg: 0, stroke: '#273542', ...raw }
  }
  const radiusMm = number(raw.radiusMm, 0.01, discRadius - 0.005, 'Track radius')
  const widthMm = number(raw.widthMm, 0.01, 2 * Math.min(radiusMm, discRadius - radiusMm) + 1e-9, 'Track width')
  const fixedUpright = raw.labelOrientation === 'upright-initial' || (version < 6 && raw.labelOrientation === 'upright')
  const labelOrientation = fixedUpright ? 'upright-initial' : orientation(raw.labelOrientation, 'track') ?? 'follow'
  return {
    id: id(raw.id), name: string(raw.name, 1, 80, 'track name'), radiusMm, widthMm, labelOrientation,
    startDeg: number(raw.startDeg, -36000, 36000, 'Track start angle'), stroke: color(raw.stroke, 'Track lettering color'), patternId,
    labelPlacement: raw.labelPlacement === undefined ? undefined : parseLabelPlacement(raw.labelPlacement),
    labelFont: raw.labelFont === undefined ? undefined : parseLabelFont(raw.labelFont),
  }
}

function parseLabelPlacement(value: unknown): TrackLabelPlacement {
  const raw = record(value, 'labelPlacement')
  if (raw.mode === 'segment') {
    properties(raw, 'mode')
    return { mode: raw.mode }
  }
  if (raw.mode !== 'grid') throw new Error('Invalid labelPlacement mode')
  properties(raw, 'mode count phaseDeg')
  return {
    mode: raw.mode,
    count: number(raw.count === undefined ? DEFAULT_GRID_POSITIONS : raw.count, 1, MAX_LABEL_POSITIONS, 'Label grid position count', true),
    phaseDeg: number(raw.phaseDeg === undefined ? 0 : raw.phaseDeg, -36000, 36000, 'Label grid phase'),
  }
}

function parseLabelFont(value: unknown): TrackFontSize {
  const raw = record(value, 'labelFont')
  if (raw.mode === 'auto') {
    properties(raw, 'mode')
    return { mode: raw.mode }
  }
  if (raw.mode !== 'fixed') throw new Error('Invalid labelFont mode')
  properties(raw, 'mode sizeMm')
  return {
    mode: raw.mode,
    sizeMm: number(raw.sizeMm === undefined ? DEFAULT_LABEL_FONT_MM : raw.sizeMm, 0.2, 50, 'Track font size'),
  }
}

function parseWindow(raw: Record<string, unknown>, size: number, concise: boolean): InspectionWindow {
  if (concise) {
    properties(raw, 'id name targetId targetTrackId groupId xMm yMm angleDeg shape labelOrientation showLabel')
    raw = { xMm: 0, yMm: 0, angleDeg: 0, ...raw }
  }
  const shape = record(raw.shape, 'window shape')
  let parsed: InspectionWindow['shape']
  switch (shape.kind) {
    case 'rectangle':
      if (concise) properties(shape, 'kind widthMm heightMm')
      parsed = {
        kind: shape.kind,
        widthMm: number(shape.widthMm, 0.01, size * 2, 'Window width'),
        heightMm: number(shape.heightMm, 0.01, size * 2, 'Window height'),
      }
      break
    case 'circle':
      if (concise) properties(shape, 'kind radiusMm')
      parsed = { kind: shape.kind, radiusMm: number(shape.radiusMm, 0.01, size, 'Window radius') }
      break
    case 'sector': {
      if (concise) properties(shape, 'kind innerMm outerMm sweepDeg')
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
    id: id(raw.id), name: string(raw.name, 1, 80, 'window name'), targetId: raw.targetId == null ? undefined : id(raw.targetId),
    targetTrackId: raw.targetTrackId == null ? undefined : id(raw.targetTrackId),
    groupId: raw.groupId == null ? undefined : id(raw.groupId),
    xMm: number(raw.xMm, -size, size, 'Window X'), yMm: number(raw.yMm, -size, size, 'Window Y'),
    angleDeg: number(raw.angleDeg, -36000, 36000, 'Window angle'), shape: parsed,
    ...parseLabel(raw, 'window'),
  }
}

function parseGroup(raw: Record<string, unknown>, size: number, concise: boolean): WindowGroup {
  if (concise) {
    properties(raw, 'id name xMm yMm angleDeg widthMm heightMm labelOrientation showLabel borders borderSpacingMm')
    raw = { xMm: 0, yMm: 0, angleDeg: 0, ...raw }
  }
  const widthMm = number(raw.widthMm, 0.01, size * 2, 'Group width')
  const heightMm = number(raw.heightMm, 0.01, size * 2, 'Group height')
  const borderSpacingMm = raw.borderSpacingMm === undefined
    ? undefined : number(raw.borderSpacingMm, 0, 100, 'Group border spacing')
  let borders: GroupBorder[] | undefined
  if (raw.borders !== undefined) {
    if (!Array.isArray(raw.borders) || raw.borders.length < 1 || raw.borders.length > 4) {
      throw new Error('Display groups support one to four borders')
    }
    borders = raw.borders.map((value, index) => {
      const border = record(value, `group border ${index + 1}`)
      if (concise) properties(border, 'color widthMm')
      return { color: color(border.color, `Group border ${index + 1} color`),
        widthMm: number(border.widthMm, 0.01, 100, `Group border ${index + 1} width`) }
    })
    const inset = borders.reduce((depth, border) => depth + border.widthMm, 0) +
      (borders.length - 1) * (borderSpacingMm ?? defaultBorderSpacingMm)
    if (inset >= Math.min(widthMm, heightMm) / 2) throw new Error('Group borders and their spacing exceed the available frame')
  }
  return {
    id: id(raw.id), name: string(raw.name, 1, 80, 'group name'), ...coordinates(raw, size),
    angleDeg: number(raw.angleDeg, -36000, 36000, 'Group angle'), widthMm, heightMm, borders, borderSpacingMm,
    ...parseLabel(raw, 'group'),
  }
}

function direction(value: unknown): 1 | -1 {
  if (value !== 1 && value !== -1) throw new Error('Invalid rotation direction')
  return value
}

function parseRotation(value: unknown, concise: boolean): Rotation {
  let raw = record(value, 'rotation')
  if (concise) {
    switch (raw.mode) {
      case 'stationary': properties(raw, 'mode'); break
      case 'independent':
        properties(raw, 'mode periodSteps direction manualAngleDeg')
        raw = { periodSteps: 24, direction: 1, manualAngleDeg: 0, ...raw }
        break
      case 'indexed':
        properties(raw, 'mode detents indexOffset direction')
        raw = { indexOffset: 0, direction: 1, ...raw }
        break
      case 'coupled':
        properties(raw, 'mode driverId numerator denominator direction')
        raw = { direction: 1, ...raw }
        break
    }
  }
  switch (raw.mode) {
    case 'stationary': return { mode: raw.mode }
    case 'independent':
      return {
        mode: raw.mode, periodSteps: number(raw.periodSteps, 1, 100000, 'Period', true),
        direction: direction(raw.direction),
        manualAngleDeg: number(raw.manualAngleDeg, -MAX_MANUAL_ANGLE, MAX_MANUAL_ANGLE, 'Manual rotation'),
      }
    case 'indexed': return {
      mode: raw.mode, detents: number(raw.detents, 2, 360, 'Detents', true),
      indexOffset: number(raw.indexOffset, -MAX_STEP, MAX_STEP, 'Index offset', true), direction: direction(raw.direction),
    }
    case 'coupled': {
      const numerator = number(raw.numerator, -MAX_RATIO_TERM, MAX_RATIO_TERM, 'Ratio numerator', true)
      if (numerator === 0) throw new Error('Ratio numerator must be nonzero')
      return {
        mode: raw.mode, driverId: id(raw.driverId), numerator,
        denominator: number(raw.denominator, 1, MAX_RATIO_TERM, 'Ratio denominator', true),
        direction: direction(raw.direction),
      }
    }
    default: throw new Error('Unknown rotation mode')
  }
}

function parseDisc(raw: Record<string, unknown>, size: number, version: number, patterns: Pattern[]): Disc {
  const concise = version === 6
  const diameterMm = number(raw.diameterMm, 10, size, 'Disc diameter')
  if (concise) {
    properties(raw, 'id name diameterMm initialAngleDeg visible rotation opacity color substrate substrateOpacity inkOpacity thicknessMm spacingMm groups tracks windows')
    raw = { ...makeDisc(id(raw.id), string(raw.name, 1, 80, 'disc name'), diameterMm), ...raw }
  }
  const disc = {
    ...makeDisc(id(raw.id), string(raw.name, 1, 80, 'disc name'), diameterMm),
    initialAngleDeg: number(raw.initialAngleDeg, -36000, 36000, 'Initial angle'),
    visible: boolean(raw.visible, 'disc visibility'),
  }
  let periodSteps = 0
  if (version < 3) {
    periodSteps = number(raw.periodSteps, 1, 100000, 'Period', true)
    const legacyDirection = direction(raw.direction)
    const rotating = version === 1 || boolean(raw.rotating, 'disc rotation mode')
    disc.rotation = rotating ? independentRotation(periodSteps, legacyDirection) : { mode: 'stationary' }
  } else {
    disc.rotation = parseRotation(raw.rotation, concise)
  }
  if (version === 1) {
    const pattern = makePattern(`migrated-${patterns.length}`, 'Pattern 1', Math.min(periodSteps, MAX_SEGMENTS))
    patterns.push(pattern)
    disc.tracks.push(makeTrack('track-1', diameterMm / 2, pattern.id))
    return disc
  }
  const physical = version >= 4
  const substrate = physical ? raw.substrate : 'opaque'
  if (substrate !== 'opaque' && substrate !== 'transparent') throw new Error('Invalid substrate material')
  return {
    ...disc, substrate,
    substrateOpacity: number(concise ? raw.substrateOpacity : raw.substrateOpacity ?? 1, 0, 1, 'Substrate opacity'),
    inkOpacity: physical ? number(raw.inkOpacity, 0, 1, 'Artwork opacity') : 1,
    thicknessMm: physical ? number(raw.thicknessMm, 0.01, 100, 'Thickness') : 0.5,
    spacingMm: physical ? number(raw.spacingMm, 0, 100, 'Spacing below layer') : 0,
    groups: list(physical ? raw.groups : [], 0, 30, 'display groups', group => parseGroup(group, size, concise)),
    opacity: number(raw.opacity, 0, 1, 'Disc opacity'), color: color(raw.color, 'Substrate color'),
    tracks: list(raw.tracks, 0, 20, 'tracks', track => {
      if (physical) return parseTrack(track, diameterMm / 2, id(track.patternId), version)
      const pattern = parsePattern(track, `migrated-${patterns.length}`)
      patterns.push(pattern)
      return parseTrack(track, diameterMm / 2, pattern.id, version)
    }),
    windows: list(raw.windows, 0, disc.rotation.mode === 'stationary' ? 30 : 0, 'windows', window => parseWindow(window, size, concise)),
  }
}

function coordinates(raw: Record<string, unknown>, size: number): { xMm: number; yMm: number } {
  return { xMm: number(raw.xMm, -size, size, 'X position'), yMm: number(raw.yMm, -size, size, 'Y position') }
}

function parseImage(raw: Record<string, unknown>, size: number, concise: boolean): ReferenceImage {
  if (concise) {
    properties(raw, 'id name type data xMm yMm widthMm heightMm opacity visible')
    raw = { xMm: 0, yMm: 0, opacity: 0.6, visible: true, ...raw }
  }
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
  let data = record(raw, 'document')
  const version = data.schemaVersion
  if (version !== 1 && version !== 2 && version !== 3 && version !== 4 && version !== 5 && version !== 6) throw new Error('Unsupported schema version')
  const legacy = version === 1
  const concise = version === 6
  if (concise) {
    properties(data, 'schemaVersion canvasDiameterMm stepsPerCycle stepUnit currentStep discs patterns recentColors references nodes links')
    data = { ...blankDocument(), ...data }
  }
  const canvasDiameterMm = number(data.canvasDiameterMm, 20, 2000, 'Canvas diameter')
  const patterns = list(version >= 4 ? data.patterns : [], 0, 600, 'patterns', raw => parsePattern(raw, id(raw.id), concise))
  const discs = list(data.discs, legacy ? 1 : 0, 30, 'discs', disc => parseDisc(disc, canvasDiameterMm, version, patterns))
  if (legacy) discs.sort((left, right) => right.diameterMm - left.diameterMm)
  const byId = new Map(discs.map(disc => [disc.id, disc]))
  const patternIds = new Set(patterns.map(pattern => pattern.id))
  for (const disc of discs) {
    if (disc.groups.length && disc.rotation.mode !== 'stationary') throw new Error(`Disc "${disc.id}": Display groups require stationary covers`)
    for (const track of disc.tracks) {
      if (!patternIds.has(track.patternId)) throw new Error(`Disc "${disc.id}", track "${track.id}": missing pattern "${track.patternId}"`)
    }
    for (const window of disc.windows) {
      const target = window.targetId ? byId.get(window.targetId) : undefined
      if (window.targetId && (!target || target === disc)) throw new Error('Windows must target another layer in the document')
      if (window.targetTrackId && !target?.tracks.some(track => track.id === window.targetTrackId)) {
        throw new Error(`Disc "${disc.id}", window "${window.id}": missing target track "${window.targetTrackId}"`)
      }
      if (window.groupId && !disc.groups.some(group => group.id === window.groupId)) {
        throw new Error(`Disc "${disc.id}", window "${window.id}": missing group "${window.groupId}"`)
      }
    }
  }
  new RotationSystem(discs)
  const size = canvasDiameterMm
  const references = list(legacy ? [] : data.references, 0, 8, 'reference images', item => parseImage(item, size, concise))
  const nodes = list(legacy ? [] : data.nodes, 0, 100, 'reference nodes', node => {
    if (concise) {
      properties(node, 'id name xMm yMm fill outline labelOrientation showLabel')
      node = { xMm: 0, yMm: 0, ...node }
    }
    return {
      id: id(node.id), name: string(node.name, 1, 80, 'node name'), ...coordinates(node, size),
      fill: node.fill === undefined ? undefined : color(node.fill, 'Node fill'),
      outline: node.outline === undefined ? undefined : color(node.outline, 'Node outline'),
      ...parseLabel(node, 'node'),
    }
  })
  const links = list(legacy ? [] : data.links, 0, 200, 'reference links', link => {
    if (concise) properties(link, 'id from to directed color')
    return {
      id: id(link.id), from: id(link.from), to: id(link.to),
      directed: link.directed === undefined ? undefined : boolean(link.directed, 'link direction'),
      color: link.color === undefined ? undefined : color(link.color, 'Link color'),
    }
  })
  const nodeIds = new Set(nodes.map(node => node.id))
  for (const link of links) {
    if (link.from === link.to || !nodeIds.has(link.from) || !nodeIds.has(link.to)) {
      throw new Error(`Link "${link.id}": links must connect two different reference nodes`)
    }
  }
  const recent = version >= 5 ? data.recentColors : []
  if (!Array.isArray(recent) || recent.length > 16) throw new Error('Invalid document color palette')
  const recentColors = [...new Set(recent.map((value, index) => color(value, `Palette color ${index + 1}`)))]
  return {
    schemaVersion: 6, canvasDiameterMm, discs, patterns, recentColors, references, nodes, links,
    stepUnit: legacy ? 'step' : string(data.stepUnit, 1, 24, 'time unit'),
    stepsPerCycle: number(data.stepsPerCycle, 1, 100000, 'Steps per cycle', true),
    currentStep: number(data.currentStep, 0, MAX_STEP, 'Current step', true),
  }
}

export function readPatternBundle(raw: unknown): Pattern[] {
  const bundle = record(raw, 'pattern bundle')
  properties(bundle, 'schemaVersion patterns')
  if (bundle.schemaVersion !== 6) throw new Error('Pattern bundles require schemaVersion 6')
  return list(bundle.patterns, 1, 600, 'patterns', pattern => parsePattern(pattern, id(pattern.id), true))
}
