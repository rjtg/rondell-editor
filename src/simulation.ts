import { fieldLayout, letteringDirection, trackLabelSlots } from './arc-label'
import { displayFields, fieldText, trackBands, trackSegments, windowPose } from './assembly'
import { groupBorders } from './group-borders'
import { groupLabelPose, labelInkBounds, windowLabelPose } from './label-orientation'
import { RotationSystem } from './rotation'
import { MAX_STEP, type Disc, type DocumentConfig, type InspectionWindow, type Track } from './model'
import { boundariesMeet, couldIntersect, emptyRegion, hasArea, intersect, losesArea, rectangleRegion, sector, subtract, windowRegion, type Region } from './regions'

type StateFlag = 'hidden' | 'obstructed' | 'overlap' | 'touching' | 'outside' | 'distant' | 'adjacent-track' | 'blended' | 'partial' | 'ambiguous' | 'unreadable' | 'group-fit'
export interface WindowState {
  key: string
  name: string
  owner: string
  target: string
  contents: string[]
  readings: string[]
  flags: StateFlag[]
  signature: string
  valueSignature: string
}

type Slice = ReturnType<typeof trackSegments>[number]
type Mark = ReturnType<typeof fieldLayout>[number]
type Slot = ReturnType<typeof trackLabelSlots>[number]
type PreparedTrack = Track & {
  inner: number; outer: number; slices: Slice[]
  printed?: { slot: Slot; forward: Mark[]; reverse: Mark[] }[]
}
type PreparedLayer = { disc: Disc; coverage: Region; tracks: PreparedTrack[]; outlineInk: Region[] }
type PreparedWindow = {
  key: string
  window: InspectionWindow
  owner: Disc
  target?: PreparedLayer
  layers: { layer: PreparedLayer; scope: Region }[]
  open: Region
  flags: StateFlag[]
  cache: Map<string, WindowState>
}

export function prepareWindows(
  config: DocumentConfig, selection?: { ownerId: string; groupId?: string; windowId?: string },
): PreparedWindow[] {
  const patterns = new Map(config.patterns.map(pattern => [pattern.id, pattern]))
  const layers = config.discs.map(disc => {
    const border = sector(0, disc.diameterMm / 2, 0, 360)
    const windows = disc.windows.map(window => windowPose(disc, window))
    const holes = windows.map(windowRegion)
    const tracks: PreparedTrack[] = [...disc.tracks].reverse().map(track => {
      const slices = trackSegments(track, patterns.get(track.patternId)!)
      const custom = track.labelPlacement?.mode === 'grid' || track.labelFont?.mode === 'fixed'
      const printed = custom ? trackLabelSlots(track, slices).flatMap(slot => {
        const forward = fieldLayout(track, slot.segment, slot.start, slot.sweep, disc.initialAngleDeg)
        if (!forward.length) return []
        const oppositeBearing = forward[0].direction === 1 ? 180 : 0
        const reverse = track.labelOrientation === 'upright'
          ? fieldLayout(track, slot.segment, slot.start, slot.sweep, disc.initialAngleDeg, oppositeBearing - slot.start - slot.sweep / 2)
          : forward
        return [{ slot, forward, reverse }]
      }) : undefined
      return { ...track, ...trackBands(track), slices, printed }
    })
    const coverage = subtract(border, ...holes)
    const textInk = (name: string, pose: ReturnType<typeof groupLabelPose>) => {
      if (!pose) return []
      const bounds = labelInkBounds(name, pose)
      return [rectangleRegion(bounds.xMm, bounds.yMm, bounds.angleDeg, bounds.widthMm, bounds.heightMm)]
    }
    const printed = disc.id === selection?.ownerId ? [] : [
      ...disc.groups.flatMap(group => [
        ...groupBorders(group).map(border => {
          const rect = (offset: number) => rectangleRegion(group.xMm, group.yMm, group.angleDeg,
            border.width + 2 * offset, border.height + 2 * offset, Math.max(0, border.radius + offset))
          const half = border.widthMm / 2
          const outer = rect(half)
          return border.width > 2 * half && border.height > 2 * half ? subtract(outer, rect(-half)) : outer
        }),
        ...textInk(group.name, groupLabelPose(group)),
      ]),
      ...windows.flatMap(window => textInk(window.name, windowLabelPose(window))),
    ]
    const outlineInk = printed.map(ink => intersect(coverage, ink))
    return { disc, border, windows, holes, coverage, tracks, outlineInk }
  })
  const frontFirst = [...layers].reverse().filter(layer => layer.disc.visible && layer.disc.opacity > 0)
  return layers.flatMap(({ disc: owner, border, windows, holes }, ownerIndex) => windows.flatMap((window, index) => {
    if (selection && (owner.id !== selection.ownerId ||
      (selection.groupId ? window.groupId !== selection.groupId : window.id !== selection.windowId))) return []
    const targetIndex = layers.findIndex(layer => layer.disc.id === window.targetId)
    const target = layers[targetIndex]
    const open = intersect(holes[index], border)
    const flags = new Set<StateFlag>()
    if (losesArea(holes[index], open)) flags.add('outside')
    const display = owner.groups.find(item => item.id === window.groupId)
    if (display) {
      const frame = windowRegion({ ...window, xMm: display.xMm, yMm: display.yMm, angleDeg: display.angleDeg,
        shape: { kind: 'rectangle', widthMm: display.widthMm, heightMm: display.heightMm } })
      if (losesArea(holes[index], intersect(holes[index], frame))) flags.add('group-fit')
    }
    for (const [other, hole] of holes.entries()) {
      if (other === index) continue
      if (hasArea(intersect(hole, open))) flags.add('overlap')
      else if (boundariesMeet(hole, open)) flags.add('touching')
    }
    const selected = target?.tracks.find(track => track.id === window.targetTrackId)
    if (selected && !hasArea(intersect(open, sector(selected.inner, selected.outer, 0, 360)))) flags.add('distant')
    if (target && losesArea(open, intersect(open, target.coverage))) flags.add('outside')
    if (target && targetIndex >= ownerIndex) flags.add('obstructed')
    if (!owner.visible || owner.opacity === 0 || (target && (!target.disc.visible || target.disc.opacity === 0))) flags.add('hidden')
    return {
      key: `${owner.id}/${window.id}`, window, owner, target,
      layers: (!owner.visible || owner.opacity === 0 ? [] : frontFirst.filter(layer => layer.disc !== owner)).map(layer => ({
        layer, scope: intersect(open, layer.coverage),
      })).filter(({ scope }) => hasArea(scope)),
      open: !owner.visible || owner.opacity === 0 ? emptyRegion : open,
      flags: [...flags], cache: new Map<string, WindowState>(),
    }
  }))
}

function inspectWindow(
  entry: PreparedWindow, phases: Map<string, number>,
): WindowState {
  const { key, window, owner, target, layers, open, flags, cache } = entry
  // Only painted layers can change coverage as they rotate.
  const pose = layers.filter(({ layer }) => layer.tracks.length && layer.disc.inkOpacity).map(({ layer }) => phases.get(layer.disc.id)).join(',')
  const cached = cache.get(pose)
  if (cached) return cached
  const result = new Set(flags)
  const seen: { key: string; label: string }[] = []
  const readable: { key: string; label: string }[] = []
  let remaining = open
  let background = false
  let targetSeen = false
  let targetTrackHit = false
  const hitTracks = new Set<string>()
  for (const { layer, scope } of layers) {
    const disc = layer.disc
    const phase = phases.get(disc.id) ?? 0
    const targetLayer = target === layer
    let visible = remaining === open && hasArea(open) ? scope : intersect(remaining, scope)
    const ink: Region[] = []
    const beforeLayer = visible
    if (disc.inkOpacity > 0) {
      for (const outline of layer.outlineInk) {
        const printed = intersect(visible, outline)
        if (!hasArea(printed)) continue
        if (disc.inkOpacity === 1) ink.push(printed)
        if (disc.inkOpacity < 1 || disc.opacity < 1) result.add('blended')
      }
      if (ink.length) visible = subtract(beforeLayer, ...ink)
      for (const track of layer.tracks) {
        const chosen = targetLayer && (!window.targetTrackId || track.id === window.targetTrackId)
        const trackKey = `${disc.id}/${track.id}`
        let dataWithLabels = false
        for (const slice of track.slices) {
          const start = slice.start + phase
          const region = chosen ? scope : visible
          if (!couldIntersect(region, track.inner, track.outer, start, slice.sweep)) continue
          const shape = sector(track.inner, track.outer, start, slice.sweep)
          if (chosen) {
            const expected = intersect(scope, shape)
            if (hasArea(expected)) {
              targetTrackHit = true
              if (losesArea(expected, intersect(visible, expected))) result.add('obstructed')
            }
          }
          const exposed = intersect(visible, shape)
          if (!hasArea(exposed)) continue
          hitTracks.add(trackKey)
          if (chosen) targetSeen = true
          const fields = displayFields(slice.segment)
          const labels = fields.map(field => [fieldText(field), field.symbol === 'none' ? '' : field.symbol].filter(Boolean).join(' · '))
          seen.push({ key: `${trackKey}/${slice.segment.id}`, label: labels.join(' / ') || slice.label })
          dataWithLabels ||= Boolean(labels.length)
          if (!track.printed) {
            for (const [index, mark] of fieldLayout(track, slice.segment, slice.start, slice.sweep, disc.initialAngleDeg, phase).entries()) {
              const readableMark = mark.legible && mark.boxes.every(box => {
                const bounds = sector(box.inner, box.outer, box.start + phase, box.sweep)
                return !losesArea(bounds, intersect(bounds, exposed))
              })
              if (readableMark) readable.push({
                key: JSON.stringify([mark.field.label, mark.field.value, mark.field.symbol]), label: labels[index],
              })
              else result.add('unreadable')
            }
          }
          if (losesArea(shape, exposed)) result.add('partial')
          if (disc.inkOpacity === 1) ink.push(exposed)
          if (disc.inkOpacity < 1 || disc.opacity < 1) result.add('blended')
        }
        if (track.printed) {
          const printed = new Map<string, { key: string; label: string }>()
          const incomplete = new Set<string>()
          for (const { slot, forward, reverse } of track.printed) {
            const direction = letteringDirection(track, slot.start + slot.sweep / 2, disc.initialAngleDeg, phase)
            const marks = direction === forward[0].direction ? forward : reverse
            for (const [index, mark] of marks.entries()) {
              let visibleMark = false
              let complete = mark.legible
              for (const box of mark.boxes) {
                const start = box.start + phase
                if (!couldIntersect(visible, box.inner, box.outer, start, box.sweep)) {
                  complete = false
                  continue
                }
                const bounds = sector(box.inner, box.outer, start, box.sweep)
                const part = intersect(visible, bounds)
                complete &&= !losesArea(bounds, part)
                if (hasArea(part)) {
                  visibleMark = true
                  if (disc.inkOpacity === 1) ink.push(part)
                  if (disc.inkOpacity < 1 || disc.opacity < 1) result.add('blended')
                }
              }
              // Repeated printed copies of one field are one reading, even in a wide window.
              const id = `${slot.sliceIndex}/${index}`
              if (visibleMark && complete) printed.set(id, {
                key: JSON.stringify([mark.field.label, mark.field.value, mark.field.symbol]),
                label: [mark.text, mark.field.symbol === 'none' ? '' : mark.field.symbol].filter(Boolean).join(' · '),
              })
              else if (visibleMark) incomplete.add(id)
            }
          }
          readable.push(...printed.values())
          if ((dataWithLabels && !printed.size) || [...incomplete].some(id => !printed.has(id))) result.add('unreadable')
        }
        // Segments within one track do not paint over one another.
        if (ink.length) visible = subtract(beforeLayer, ...ink)
      }
    }
    const substrate = disc.substrate === 'opaque' ? disc.substrateOpacity : 0
    if (substrate > 0 && hasArea(visible)) {
      if (targetLayer || !target) background = true
      if (disc.opacity * substrate < 1) result.add('blended')
    }
    if (disc.opacity === 1 && substrate === 1) remaining = subtract(remaining, layer.coverage)
    else if (disc.opacity === 1 && ink.length) remaining = subtract(remaining, ...ink)
  }
  if (target && !targetSeen && !result.has('hidden')) {
    if (targetTrackHit || !hasArea(remaining) && !background) result.add('obstructed')
    else if (window.targetTrackId) result.add('distant')
  }
  if (hitTracks.size > 1) result.add('adjacent-track')
  if (seen.length > 1 || (seen.length > 0 && background) || result.has('overlap') || result.has('touching') || result.has('blended')) result.add('ambiguous')
  seen.sort((a, b) => a.key.localeCompare(b.key))
  const contents = seen.map(item => item.label)
  if (background) contents.push('Background')
  const state = {
    key, name: window.name, owner: owner.name, target: target?.disc.name ?? 'Actual stack', flags: [...result], contents,
    readings: readable.map(item => item.label).sort(),
    signature: JSON.stringify([seen.map(item => item.key), background, [...result].sort()]),
    valueSignature: JSON.stringify(readable.map(item => item.key).sort()),
  }
  if (cache.size >= 256) cache.delete(cache.keys().next().value!)
  cache.set(pose, state)
  return state
}

export function inspectWindows(windows: PreparedWindow[], step: number, rotation: RotationSystem): WindowState[] {
  const phases = new Map<string, number>()
  for (const window of windows) {
    for (const { layer: { disc } } of window.layers) {
      if (!phases.has(disc.id)) phases.set(disc.id, rotation.phase(disc.id, step))
    }
  }
  return windows.map(window => inspectWindow(window, phases))
}

export interface Analysis {
  rows: { step: number; windows: WindowState[]; changes: number; segmentChanges: number }[]
  frequencies: Map<string, Frequency>
  transitions: Map<string, Frequency>
  unchanged: { start: number; end: number }[]
  simultaneous: number
  simultaneousSegments: number
  sequences: { first: string; second?: string; lag: number; kind: 'value repeat' | 'matching values' | 'matching change cadence' }[]
}

function describe(windows: WindowState[]): string {
  return windows.map(window => {
    const flags = window.flags.length ? ` (${window.flags.join(', ')})` : ''
    return `${window.owner} / ${window.name} · ${window.readings.join(' + ') || 'No readable value'}${flags}`
  }).join(' | ')
}

interface Frequency { label: string; count: number }

function increment(counts: Map<string, Frequency>, key: string, label: string): void {
  const match = counts.get(key)
  if (match) match.count++
  else counts.set(key, { label, count: 1 })
}

export function analyze(config: DocumentConfig, start: number, end: number, stride: number): Analysis {
  if (![start, end, stride].every(Number.isSafeInteger) || start < 0 || end < start || end > MAX_STEP || stride < 1) {
    throw new Error('Choose a nonnegative start, an end at or after start, and a positive whole interval.')
  }
  const count = Math.floor((end - start) / stride) + 1
  if (count > 5000) throw new Error('Choose at most 5,000 samples or increase the sample interval.')
  const windows = prepareWindows(config)
  const rotation = new RotationSystem(config.discs)
  if (!windows.length) throw new Error('Add an inspection window before running analysis.')
  if (windows.length * count > 15_000) throw new Error('Reduce the sample count for this number of windows.')
  const result: Analysis = { rows: [], frequencies: new Map(), transitions: new Map(), unchanged: [], simultaneous: 0, simultaneousSegments: 0, sequences: [] }
  let runStart = start
  let previousState = ''
  let previousLabel = ''
  for (let index = 0; index < count; index++) {
    const step = start + stride * index
    const current = inspectWindows(windows, step, rotation)
    const previous = result.rows.at(-1)
    const changes = previous ? current.filter((window, i) => window.valueSignature !== previous.windows[i].valueSignature).length : 0
    const segmentChanges = previous ? current.filter((window, i) => {
      const currentSegments = JSON.parse(window.signature)[0]
      const oldSegments = JSON.parse(previous.windows[i].signature)[0]
      return JSON.stringify(currentSegments) !== JSON.stringify(oldSegments)
    }).length : 0
    const signature = JSON.stringify(current.map(window => window.valueSignature))
    const label = describe(current)
    increment(result.frequencies, signature, label)
    if (previous && changes > 0) {
      increment(result.transitions, JSON.stringify([previousState, signature]), `${previousLabel} → ${label}`)
      if (runStart !== previous.step) result.unchanged.push({ start: runStart, end: previous.step })
      runStart = step
      if (changes > 1) result.simultaneous++
    }
    previousLabel = label
    previousState = signature
    if (segmentChanges > 1) result.simultaneousSegments++
    result.rows.push({ step, windows: current, changes, segmentChanges })
  }
  const last = result.rows.at(-1)
  if (last && last.step !== runStart) result.unchanged.push({ start: runStart, end: last.step })
  result.sequences = findSequences(result.rows, stride)
  return result
}

function findSequences(rows: Analysis['rows'], stride: number): Analysis['sequences'] {
  if (rows.length < 3) return []
  const patterns = rows[0].windows.map((window, i) => ({
    name: `${window.owner} / ${window.name}`,
    values: rows.map(row => row.windows[i].valueSignature),
  })).filter(item => item.values.some(value => value !== '[]') && new Set(item.values).size > 1).slice(0, 40)
  const results: Analysis['sequences'] = []
  const maxLag = Math.min(24, Math.floor(rows.length / 2))
  const matches = (first: string[], second: string[], lag: number) =>
    first.slice(0, first.length - lag).every((value, i) => value === second[i + lag])
  const cadence = (values: string[]) => values.slice(1).map((value, i) => String(value !== values[i]))
  for (const [index, first] of patterns.entries()) {
    for (let lag = 1; lag <= maxLag; lag++) {
      if (!matches(first.values, first.values, lag)) continue
      results.push({ first: first.name, lag: lag * stride, kind: 'value repeat' })
      break
    }
    for (const second of patterns.slice(index + 1)) {
      for (let lag = 0; lag <= maxLag; lag++) {
        const sameValues = matches(first.values, second.values, lag) || matches(second.values, first.values, lag)
        const sameCadence = matches(cadence(first.values), cadence(second.values), lag) || matches(cadence(second.values), cadence(first.values), lag)
        if (!sameValues && !sameCadence) continue
        results.push({ first: first.name, second: second.name, lag: lag * stride, kind: sameValues ? 'matching values' : 'matching change cadence' })
        break
      }
    }
  }
  return results
}

function csvField(value: string | number): string {
  if (typeof value === 'number') return String(value)
  const safe = /^[\s]*[=+@-]|^[\t\r\n]/.test(value) ? `'${value}` : value
  return `"${safe.replaceAll('"', '""')}"`
}

function csv(rows: (string | number)[][]): string {
  return rows.map(fields => fields.map(csvField).join(',')).join('\r\n') + '\r\n'
}

export function analysisCsv(result: Analysis): string {
  const rows: (string | number)[][] = []
  for (const row of result.rows) {
    for (const window of row.windows) {
      rows.push([row.step, window.key, window.name, window.target, window.contents.join(' | '),
        window.flags.join(' | '), window.signature, row.changes, window.owner, window.readings.join(' | '), row.segmentChanges])
    }
  }
  return 'step,window_id,window,target,contents,flags,signature,changed_windows,owner,readable_values,changed_segments\r\n' + csv(rows)
}

export function statisticsCsv(result: Analysis): string {
  const rows: (string | number)[][] = []
  for (const [signature, entry] of result.frequencies) rows.push(['state', entry.label, entry.count, '', '', signature])
  for (const [signature, entry] of result.transitions) rows.push(['transition', entry.label, entry.count, '', '', signature])
  for (const interval of result.unchanged) rows.push(['unchanged interval', '', '', interval.start, interval.end, ''])
  rows.push(['samples with simultaneous changes', '', result.simultaneous, '', '', ''])
  rows.push(['samples with simultaneous segment crossings', '', result.simultaneousSegments, '', '', ''])
  for (const sequence of result.sequences) {
    rows.push([sequence.kind, [sequence.first, sequence.second].filter(Boolean).join(' / '), sequence.lag, '', '', ''])
  }
  return 'kind,description,count,first_step,last_step,signature\r\n' + csv(rows)
}
