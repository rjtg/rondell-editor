import { radialLayout } from './radial-layout'
import { polarPoint } from './geometry'
import { blankDocument, independentRotation, makeDisc, makePattern, makeTrack, validateDocument, type Disc, type DocumentConfig, type WindowGroup } from './model'
import styled from '../public/interchange/assembly.json'

function assemblyDocument(): DocumentConfig {
  return { ...blankDocument(), canvasDiameterMm: 240 }
}

function pattern(config: DocumentConfig, id: string, values: number[], name = `Pattern ${id.toUpperCase()}`) {
  const pattern = makePattern(id, name, values.length)
  pattern.segments.forEach((segment, i) => { segment.value = values[i] })
  config.patterns.push(pattern)
  return pattern
}

function sheet(config: DocumentConfig, id: string, name: string, kind: Disc['substrate'] = 'transparent') {
  const disc = makeDisc(id, name, 210)
  disc.substrate = kind
  disc.rotation = independentRotation(6)
  config.discs.push(disc)
  return disc
}

function track(disc: Disc, id: string, radiusMm: number, patternId: string, widthMm = 10) {
  const track = { ...makeTrack(id, 105, patternId), name: `Track ${id.toUpperCase()}`, radiusMm, widthMm, startDeg: -30 }
  disc.tracks.push(track)
  return track
}

function cover(config: DocumentConfig) {
  const disc = makeDisc('cover', 'Cover', 210, false)
  config.discs.push(disc)
  return disc
}

function display(owner: Disc, id: string, yMm: number, angleDeg = 0, xMm = 0): WindowGroup {
  const group = { id, name: `Display ${id.toUpperCase()}`, xMm, yMm, angleDeg, widthMm: 24, heightMm: 34 }
  owner.groups.push(group)
  return group
}

function aperture(owner: Disc, id: string, yMm: number, targetId: string, targetTrackId: string, groupId?: string) {
  owner.windows.push({
    id, name: `Aperture ${id.toUpperCase()}`, xMm: 0, yMm, angleDeg: 0, targetId, targetTrackId, groupId,
    shape: { kind: 'rectangle', widthMm: 17, heightMm: 8 },
  })
}

function interleaved() {
  const config = assemblyDocument()
  const a = pattern(config, 'a', [1, 2, 3, 4, 5, 6])
  const b = pattern(config, 'b', [7, 8, 9, 10, 11, 12])
  const lower = sheet(config, 'disc-a', 'Disc A', 'opaque')
  lower.rotation = independentRotation(12)
  track(lower, 'a', 50, a.id)
  track(lower, 'b', 90, b.id)
  const upper = sheet(config, 'disc-b', 'Disc B')
  track(upper, 'c', 30, b.id)
  track(upper, 'd', 70, a.id)
  config.stepsPerCycle = 12
  return config
}

function composite() {
  const config = interleaved()
  const groupPattern = pattern(config, 'c', [1, 2, 3, 4, 5, 6])
  for (const [i, segment] of groupPattern.segments.entries()) {
    segment.value = null
    segment.fields = [
      { id: 'value-a', label: 'A', value: String(i + 1), symbol: 'none' },
      { id: 'value-b', label: 'B', value: String(6 - i), symbol: 'none' },
    ]
  }
  const symbols = pattern(config, 'd', [0, 0, 0, 0, 0, 0])
  for (const [i, segment] of symbols.segments.entries()) {
    segment.value = null
    segment.symbol = i % 2 ? 'diamond' : 'triangle'
  }
  config.discs[0].rotation = independentRotation(6)
  config.discs[0].tracks[1].patternId = symbols.id
  config.discs[1].tracks[1].patternId = groupPattern.id
  const owner = cover(config)
  const group = display(owner, 'a', -80)
  aperture(owner, 'a', 10, 'disc-b', 'd', group.id)
  aperture(owner, 'b', -10, 'disc-a', 'b', group.id)
  config.stepsPerCycle = 6
  return config
}

function repeats() {
  const config = assemblyDocument()
  config.stepsPerCycle = 6
  const a = pattern(config, 'a', [1, 1, 2, 2, 3, 3])
  const b = pattern(config, 'b', [4, 5, 5, 5, 4, 4])
  const first = sheet(config, 'disc-a', 'Disc A')
  track(first, 'a', 50, a.id)
  track(first, 'c', 32, a.id).startDeg = 30
  const second = sheet(config, 'disc-b', 'Disc B')
  track(second, 'b', 70, b.id)
  const owner = cover(config)
  const group = display(owner, 'a', -60)
  aperture(owner, 'a', 10, first.id, 'a', group.id)
  aperture(owner, 'b', -10, second.id, 'b', group.id)
  return config
}

function coupled() {
  const config = assemblyDocument()
  const a = pattern(config, 'a', [1, 2, 3, 4, 5, 6])
  const driver = sheet(config, 'disc-a', 'Disc A')
  driver.rotation = independentRotation(24)
  track(driver, 'a', 34, a.id)
  const positive = sheet(config, 'disc-b', 'Disc B')
  positive.rotation = { mode: 'coupled', driverId: driver.id, numerator: 2, denominator: 3, direction: 1 }
  track(positive, 'b', 58, a.id)
  const reverse = sheet(config, 'disc-c', 'Disc C')
  reverse.rotation = { mode: 'coupled', driverId: driver.id, numerator: -3, denominator: 4, direction: 1 }
  track(reverse, 'c', 84, a.id)
  return config
}

function indexed() {
  const config = assemblyDocument()
  config.stepsPerCycle = 10
  for (const [i, detents] of [8, 9, 10].entries()) {
    const letter = String.fromCharCode(97 + i)
    const sheetId = `disc-${letter}`
    const disc = sheet(config, sheetId, `Disc ${letter.toUpperCase()}`)
    disc.rotation = { mode: 'indexed', detents, indexOffset: 0, direction: 1 }
    const a = pattern(config, letter, Array.from({ length: detents }, (_, index) => index + 1))
    track(disc, letter, 40 + i * 20, a.id).startDeg = -180 / detents
  }
  const owner = cover(config)
  for (const [i, letter] of ['a', 'b', 'c'].entries()) aperture(owner, letter, -40 - i * 20, `disc-${letter}`, letter)
  return config
}

function placement() {
  const config = repeats()
  const owner = config.discs.pop()!
  const blockerPattern = pattern(config, 'd', [9])
  blockerPattern.uniform = false
  blockerPattern.segments[0].sweepDeg = 24
  const blocker = sheet(config, 'disc-c', 'Disc C')
  blocker.rotation = { mode: 'stationary' }
  track(blocker, 'd', 70, blockerPattern.id).startDeg = 108
  config.discs.push(owner)
  const side = polarPoint(0, 0, 60, 120)
  const other = display(owner, 'b', side.y, 120, side.x)
  aperture(owner, 'c', 10, 'disc-a', 'a', other.id)
  aperture(owner, 'd', -10, 'disc-b', 'b', other.id)
  const third = polarPoint(0, 0, 72, 240)
  const alternate = display(owner, 'c', third.y, 240, third.x)
  for (const [i, disc] of config.discs.slice(0, 2).entries()) {
    const radiusMm = i ? 83 : 61
    const copy = { ...disc.tracks[0], id: `${disc.id}-copy`, name: 'Track copy', widthMm: 8, radiusMm }
    disc.tracks.push(copy)
    aperture(owner, `copy-${i}`, 72 - radiusMm, disc.id, copy.id, alternate.id)
    owner.windows.at(-1)!.shape = { kind: 'rectangle', widthMm: 12, heightMm: 6 }
  }
  return config
}

function trackWorkshop() {
  const config = assemblyDocument()
  const sequence = pattern(config, 'a', [1, 1, 2, 4, 4, 2])
  sequence.segments[0].text = 'Sector A'
  sequence.segments[3].text = 'Sector D'
  const disc = sheet(config, 'disc-a', 'Disc A')
  for (const [index, band] of radialLayout(4, 20, 100, 0, disc.diameterMm / 2).entries()) {
    const instance = track(disc, String.fromCharCode(97 + index), band.radiusMm, sequence.id, band.widthMm)
    instance.startDeg = [-30, -10, 0, 10][index]
    instance.labelOrientation = 'upright-initial'
  }
  return config
}

function labelGridWorkshop() {
  const config = assemblyDocument()
  config.stepsPerCycle = 16
  const a = pattern(config, 'a', [1, 2])
  const b = pattern(config, 'b', [3, 4, 5, 6])
  const c = pattern(config, 'c', [7, 8, 9, 0])
  const driver = sheet(config, 'disc-a', 'Disc A')
  const follower = sheet(config, 'disc-b', 'Disc B')
  driver.rotation = independentRotation(8)
  driver.initialAngleDeg = 15
  follower.rotation = { mode: 'coupled', driverId: driver.id, numerator: 1, denominator: 2, direction: 1 }
  follower.initialAngleDeg = -9
  for (const [disc, id, radius, count] of [[driver, a.id, 45, 8], [follower, b.id, 75, 16]] as const) {
    const ring = track(disc, id, radius, id, 14)
    ring.startDeg = 0
    ring.labelPlacement = { mode: 'grid', count, phaseDeg: -disc.initialAngleDeg }
    ring.labelFont = { mode: 'fixed', sizeMm: 3.2 }
  }
  follower.tracks[0].labelOrientation = 'inward'
  const owner = cover(config)
  const stationary = track(owner, 'c', 98, c.id, 10)
  stationary.labelFont = { mode: 'fixed', sizeMm: 3.2 }
  stationary.labelOrientation = 'upright-initial'
  const frame = display(owner, 'a', -60)
  frame.heightMm = 44
  for (const [disc, position] of [[driver, 15], [follower, -15]] as const) {
    aperture(owner, disc.tracks[0].id, position, disc.id, disc.tracks[0].id, frame.id)
    owner.windows.at(-1)!.showLabel = false
  }
  return config
}

export const examples = [
  { id: 'interleaved', label: '1. Interleaved sheets', make: interleaved },
  { id: 'composite', label: '2. Composite display', make: composite },
  { id: 'repeats', label: '3. Repeated values', make: repeats },
  { id: 'coupled', label: '4. Coupled motion', make: coupled },
  { id: 'indexed', label: '5. Indexed sheets', make: indexed },
  { id: 'placement', label: '6. Placement comparison', make: placement },
  { id: 'tracks', label: '7. Track layout and editing', make: trackWorkshop },
  { id: 'styled', label: '8. Label, border, and graph styling', make: () => validateDocument(styled) },
  { id: 'label-grid', label: '9. Angular label grid and fixed type', make: labelGridWorkshop },
] as const
