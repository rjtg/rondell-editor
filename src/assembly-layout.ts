import { radialPosition, rotatePoint, stackWarnings, windowPose } from './assembly'
import { normalizeAngle, polarPoint } from './geometry'
import { groupBorders } from './group-borders'
import { groupLabelPose, labelInkBounds, windowLabelPose } from './label-orientation'
import type { Disc, DocumentConfig, InspectionWindow, Track } from './model'
import { bandsOverlap, MAX_TRACKS, radialLayout, type Band } from './radial-layout'

export interface TrackRef { discId: string; trackId: string }
export interface Assignment extends TrackRef, Band {}
export type LayoutOrder = 'alternating' | 'grouped' | 'custom'
export interface AssemblyPlan { assignments: Assignment[]; diameters: Map<string, number>; warnings: string[] }

export function trackKey(track: TrackRef): string {
  return `${track.discId}/${track.trackId}`
}

function apertureReach(window: InspectionWindow): number {
  const { shape, xMm, yMm, angleDeg } = window
  const offset = Math.hypot(xMm, yMm)
  if (shape.kind === 'circle') return offset + shape.radiusMm
  if (shape.kind === 'rectangle') {
    return Math.max(...[-1, 1].flatMap(x => [-1, 1].map(y => {
      const point = rotatePoint(x * shape.widthMm / 2, y * shape.heightMm / 2, angleDeg)
      return Math.hypot(xMm + point.x, yMm + point.y)
    })))
  }
  const outward = radialPosition(xMm, yMm).angle
  if (normalizeAngle(outward - angleDeg) <= shape.sweepDeg) return offset + shape.outerMm
  return Math.max(offset, ...[angleDeg, angleDeg + shape.sweepDeg].map(angle => {
    const point = polarPoint(xMm, yMm, shape.outerMm, angle)
    return Math.hypot(point.x, point.y)
  }))
}

function clearance(value: number): void {
  if (!Number.isFinite(value) || value < 0) throw new Error('Edge clearance must be a nonnegative distance.')
}

export function outerTrackEdge(tracks: Track[]): number {
  return Math.max(0, ...tracks.map(track => track.radiusMm + track.widthMm / 2))
}

export function fitTrackDiameter(disc: Disc, edge: number, canvasDiameter: number): number {
  clearance(edge)
  if (!disc.tracks.length) throw new Error('Add a track before fitting the disc.')
  const radius = Math.max(5, outerTrackEdge(disc.tracks) + edge)
  if (radius * 2 > canvasDiameter) throw new Error('Tracks and edge clearance exceed the canvas diameter.')
  for (const window of disc.windows) {
    const pose = windowPose(disc, window)
    if (apertureReach(pose) > radius + 1e-9) {
      throw new Error(`The fitted edge would clip ${window.name}. Increase clearance or move the aperture explicitly.`)
    }
    const label = windowLabelPose(pose)
    if (label) {
      const bounds = labelInkBounds(window.name, label)
      if (apertureReach({ ...pose, ...bounds, shape: { kind: 'rectangle', ...bounds } }) > radius + 1e-9) {
        throw new Error(`The fitted edge would clip the label of ${window.name}. Increase clearance.`)
      }
    }
  }
  for (const group of disc.groups) {
    const border = groupBorders(group)[0]
    const borderReach = apertureReach({ ...group, shape: { kind: 'rectangle',
      widthMm: border.width + border.widthMm, heightMm: border.height + border.widthMm } })
    const pose = groupLabelPose(group)
    const bounds = pose && labelInkBounds(group.name, pose)
    const labelReach = bounds ? apertureReach({ ...group, ...bounds, shape: { kind: 'rectangle', ...bounds } }) : 0
    if (Math.max(borderReach, labelReach) > radius + 1e-9) {
      throw new Error(`The fitted edge would clip the outline or label of ${group.name}. Increase clearance.`)
    }
  }
  return 2 * radius
}

export function orderTracks(discs: Disc[], selected: TrackRef[], order: LayoutOrder): TrackRef[] {
  const selection = new Set(selected.map(trackKey))
  const byDisc = discs.map(disc => [...disc.tracks].sort((a, b) => a.radiusMm - b.radiusMm)
    .map(track => ({ discId: disc.id, trackId: track.id })).filter(track => selection.has(trackKey(track))))
  if (byDisc.flat().length !== selected.length) throw new Error('Choose unique tracks that still exist in the assembly.')
  if (order === 'custom') return [...selected]
  if (order === 'grouped') return byDisc.flat()
  const result: TrackRef[] = []
  for (let i = 0; i < Math.max(0, ...byDisc.map(tracks => tracks.length)); i++) {
    for (const tracks of byDisc) if (tracks[i]) result.push(tracks[i])
  }
  return result
}

export function layoutWarnings(config: DocumentConfig, discs: Disc[], affected: Set<string>): string[] {
  const earlier = new Set(stackWarnings(config.discs))
  const warnings = stackWarnings(discs).filter(message => !earlier.has(message))
  for (const disc of discs) {
    for (const window of disc.windows) {
      if (!window.targetId || !affected.has(window.targetId)) continue
      const before = config.discs.find(item => item.id === window.targetId)
      const after = discs.find(item => item.id === window.targetId)
      const reach = apertureReach(windowPose(disc, window))
      const crossed = before && after && reach <= before.diameterMm / 2 && reach > after.diameterMm / 2
      warnings.push(crossed
        ? `${disc.name} / ${window.name}: part of the aperture will extend beyond the fitted target sheet.`
        : `Review ${disc.name} / ${window.name}; its target geometry is changing.`)
    }
  }
  return [...new Set(warnings)]
}

export function applyAssemblyPlan(config: DocumentConfig, plan: Pick<AssemblyPlan, 'assignments' | 'diameters'>): void {
  const byId = new Map(config.discs.map(disc => [disc.id, disc]))
  for (const { discId, trackId, radiusMm, widthMm } of plan.assignments) {
    const track = byId.get(discId)?.tracks.find(item => item.id === trackId)
    if (!track) throw new Error('A selected track was removed. Reopen the preview.')
    Object.assign(track, { radiusMm, widthMm })
  }
  for (const [id, diameter] of plan.diameters) {
    const disc = byId.get(id)
    if (!disc) throw new Error('A selected disc was removed. Reopen the preview.')
    disc.diameterMm = diameter
  }
}

export function distributeAssembly(
  config: DocumentConfig, selected: TrackRef[], order: LayoutOrder,
  inner: number, outer: number, gap: number, edge: number, enlarge: boolean,
): AssemblyPlan {
  clearance(edge)
  const ordered = orderTracks(config.discs, selected, order)
  const affected = new Set(ordered.map(item => item.discId))
  if (affected.size < 2) throw new Error('Select tracks on at least two discs.')
  const usableDiameter = config.canvasDiameterMm
  const bands = radialLayout(ordered.length, inner, outer, gap, usableDiameter / 2, MAX_TRACKS * affected.size)
  const assignments = ordered.map((track, i) => ({ ...track, ...bands[i] }))
  const diameters = new Map<string, number>()
  const planned = { ...config, discs: structuredClone(config.discs) }
  applyAssemblyPlan(planned, { assignments, diameters })
  const selectedKeys = new Set(selected.map(trackKey))
  for (const disc of planned.discs.filter(item => affected.has(item.id))) {
    const selected = assignments.filter(item => item.discId === disc.id)
    const stationary = disc.tracks.filter(item => !selectedKeys.has(trackKey({ discId: disc.id, trackId: item.id })))
    if (selected.some(band => stationary.some(track => bandsOverlap(band, track)))) {
      throw new Error(`A proposed band overlaps an unselected track on ${disc.name}. Include the track or change the annulus.`)
    }
    const required = 2 * (outerTrackEdge(disc.tracks) + edge)
    if (required > usableDiameter + 1e-9) throw new Error(`${disc.name} would exceed the canvas diameter with that clearance.`)
    if (required > disc.diameterMm + 1e-9) {
      if (!enlarge) throw new Error(`${disc.name} needs a diameter of ${Number(required.toFixed(4))} mm. Allow enlargement or reduce the range.`)
      disc.diameterMm = Math.min(usableDiameter, required)
      diameters.set(disc.id, disc.diameterMm)
    } else {
      diameters.set(disc.id, disc.diameterMm)
    }
  }
  const warnings = layoutWarnings(config, planned.discs, affected)
  const newWarnings = stackWarnings(planned.discs)
  const assemblyNames = new Set(planned.discs.filter(disc => affected.has(disc.id)).map(disc => disc.name))
  for (const message of newWarnings) {
    if ([...assemblyNames].some(name => message.startsWith(`${name}:`) || message.includes(` ${name} / `))) warnings.push(message)
  }
  return { assignments, diameters, warnings: [...new Set(warnings)] }
}
