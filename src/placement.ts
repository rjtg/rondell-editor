import { radialPosition, windowPose } from './assembly'
import { polarPoint } from './geometry'
import type { DocumentConfig } from './model'
import { RotationSystem } from './rotation'
import { inspectWindows, prepareWindows } from './simulation'

export type Objective = 'readable' | 'simultaneous' | 'stable'
export interface PlacementRequest {
  ownerId: string
  groupId?: string
  windowId?: string
  objective: Objective
  allowTargetSubstitutions?: boolean
  start: number
  end: number
  stride: number
}
export interface PlacementChange {
  ownerId: string
  groupId?: string
  windowId?: string
  xMm: number
  yMm: number
  angleDeg: number
  track?: { discId: string; trackId: string; phase: number }
  links?: { windowId: string; discId: string; trackId: string }[]
}
export interface Placement extends PlacementChange {
  checked: number
  simultaneous: number
  unchanged: number
  changes: number
}

export function applyPlacement(config: DocumentConfig, candidate: PlacementChange): void {
  const owner = config.discs.find(item => item.id === candidate.ownerId)
  const carrier = candidate.groupId ? owner?.groups.find(item => item.id === candidate.groupId)
    : owner?.windows.find(item => item.id === candidate.windowId)
  if (!carrier) throw new Error('The aperture or display group was removed.')
  Object.assign(carrier, { xMm: candidate.xMm, yMm: candidate.yMm, angleDeg: candidate.angleDeg })
  for (const link of candidate.links ?? []) {
    const window = owner?.windows.find(item => item.id === link.windowId)
    if (!window) throw new Error('A display aperture was removed.')
    window.targetId = link.discId
    window.targetTrackId = link.trackId
  }
  if (candidate.track) {
    const { discId, trackId, phase } = candidate.track
    const track = config.discs.find(item => item.id === discId)?.tracks.find(item => item.id === trackId)
    if (!track) throw new Error('The target track was removed.')
    track.startDeg = phase
    if (!candidate.groupId && candidate.windowId) {
      const window = owner!.windows.find(item => item.id === candidate.windowId)!
      window.targetId = discId
      window.targetTrackId = trackId
    }
  }
}

export function suggestPlacements(config: DocumentConfig, request: PlacementRequest): Placement[] {
  const { start, end, stride, ownerId, groupId, windowId } = request
  if (![start, end, stride].every(Number.isSafeInteger) || start < 0 || end < start || stride < 1) {
    throw new Error('Enter a nonnegative start, an end at or after start, and a positive whole interval.')
  }
  const count = Math.floor((end - start) / stride) + 1
  if (count > 120) throw new Error('Placement search supports 120 sample steps. Increase the sample interval or shorten the range.')
  const owner = config.discs.find(item => item.id === ownerId)
  const item = groupId ? owner?.groups.find(group => group.id === groupId) : owner?.windows.find(window => window.id === windowId)
  if (!owner || !item) throw new Error('Choose a display group or standalone aperture.')
  const windows = owner.windows.filter(window => groupId ? window.groupId === groupId : window.id === windowId)
  if (!windows.length) throw new Error('Add an aperture to the display group.')
  const field = radialPosition(item.xMm, item.yMm)
  const base = { ownerId, groupId, windowId, xMm: item.xMm, yMm: item.yMm, angleDeg: item.angleDeg }
  const options: PlacementChange[] = [base]
  for (const dr of [0, -2, 2, -5, 5]) {
    for (const da of [0, -5, 5, -12, 12]) {
      const position = polarPoint(0, 0, Math.max(0, field.radius + dr), field.angle + da)
      options.push({ ...base, xMm: position.x, yMm: position.y, angleDeg: item.angleDeg + (groupId ? da : 0) })
    }
  }
  // Sample rotations of the artwork independently of the substrate and of the aperture carrier.
  const ownerIndex = config.discs.indexOf(owner)
  const visibleTracks = config.discs.slice(0, ownerIndex).filter(disc => disc.visible && disc.opacity > 0 && disc.inkOpacity > 0)
    .flatMap(disc => disc.tracks.map(track => ({ disc, track })))
  const tracks = visibleTracks.filter(({ disc, track }) => windows.some(window => {
      if (!groupId && request.allowTargetSubstitutions) return true
      if (window.targetId && window.targetId !== disc.id) return false
      if (window.targetTrackId) return window.targetTrackId === track.id
      const pose = windowPose(owner, window)
      return Math.abs(Math.hypot(pose.xMm, pose.yMm) - track.radiusMm) <= track.widthMm / 2
    }))
    .sort((a, b) => Math.abs(a.track.radiusMm - field.radius) - Math.abs(b.track.radiusMm - field.radius))
  const rotation = new RotationSystem(config.discs)
  for (const { disc, track } of tracks.slice(0, 12)) {
    const pattern = config.patterns.find(item => item.id === track.patternId)!
    const halfSweep = (pattern.uniform ? 360 / pattern.segments.length : pattern.segments[0].sweepDeg) / 2
    const phaseAtStart = rotation.phase(disc.id, start)
    const aimed = field.angle - halfSweep - phaseAtStart
    const position = polarPoint(0, 0, track.radiusMm, field.angle)
    for (const shift of [0, -halfSweep / 2, halfSweep / 2]) {
      options.push({
        ...base,
        xMm: groupId ? item.xMm : position.x, yMm: groupId ? item.yMm : position.y,
        track: { discId: disc.id, trackId: track.id, phase: groupId ? track.startDeg + shift : aimed + shift },
      })
    }
  }
  if (groupId && request.allowTargetSubstitutions) {
    // Limit relinking to bands already near a cutout; every combination is still checked against the real stack.
    let combinations: NonNullable<PlacementChange['links']>[] = [[]]
    for (const window of windows) {
      const pose = windowPose(owner, window)
      const radius = Math.hypot(pose.xMm, pose.yMm)
      const possible = visibleTracks.filter(({ track }) => Math.abs(track.radiusMm - radius) < track.widthMm / 2)
        .sort((a, b) => Math.abs(a.track.radiusMm - radius) - Math.abs(b.track.radiusMm - radius)).slice(0, 3)
      const alternatives = possible.map(({ disc, track }) => ({
        windowId: window.id, discId: disc.id, trackId: track.id,
      }))
      combinations = combinations.flatMap(links => [
        ...alternatives.map(alternative => [...links, alternative]), links,
      ]).slice(0, 24)
    }
    for (const links of combinations) {
      if (links.length) options.push({ ...base, links })
    }
  }
  const candidates: Placement[] = []
  const keys = new Set<string>()
  for (const option of options) {
    const key = JSON.stringify([option.xMm.toFixed(5), option.yMm.toFixed(5), option.angleDeg, option.track, option.links])
    if (keys.has(key)) continue
    keys.add(key)
    const trial = { ...config, discs: structuredClone(config.discs) }
    applyPlacement(trial, option)
    const selected = prepareWindows(trial, request)
    let previous: string[] | undefined
    let simultaneous = 0
    let unchanged = 0
    let changes = 0
    let rejected = false
    for (let i = 0; i < count; i++) {
      const states = inspectWindows(selected, start + i * stride, rotation)
      if (states.some(state => !state.readings.length || state.flags.some(flag => flag !== 'partial'))) {
        rejected = true
        break
      }
      const values = states.map(state => state.valueSignature)
      if (previous) {
        const changed = values.filter((value, index) => previous![index] !== value).length
        changes += changed
        if (!changed) unchanged++
        if (changed > 1) simultaneous++
      }
      previous = values
    }
    if (!rejected) candidates.push({ ...option, checked: count, simultaneous, unchanged, changes })
  }
  const distance = (candidate: Placement) => Math.hypot(candidate.xMm - item.xMm, candidate.yMm - item.yMm)
  return candidates.sort((a, b) => {
    if (request.objective === 'simultaneous' && a.simultaneous !== b.simultaneous) return b.simultaneous - a.simultaneous
    if (request.objective === 'stable' && a.unchanged !== b.unchanged) return b.unchanged - a.unchanged
    return distance(a) - distance(b)
  }).slice(0, 8)
}
