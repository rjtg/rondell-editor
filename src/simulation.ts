import { angleAtStep } from './geometry'
import { MAX_STEP, type Disc, type DocumentConfig, type InspectionWindow, type Segment } from './model'
import { boundariesMeet, couldIntersect, emptyRegion, hasArea, intersect, losesArea, sector, subtract, windowRegion, type Region } from './regions'

type StateFlag = 'hidden' | 'obstructed' | 'overlap' | 'touching' | 'outside' | 'blended' | 'partial' | 'ambiguous'
export interface WindowState {
  key: string
  name: string
  owner: string
  target: string
  contents: string[]
  flags: StateFlag[]
  signature: string
}

type Slice = { segment: Segment; label: string; start: number; sweep: number; key: string }
type PreparedTrack = { inner: number; outer: number; slices: Slice[] }
type PreparedWindow = {
  key: string
  window: InspectionWindow
  owner: string
  target: Disc
  tracks: PreparedTrack[]
  visible: Region
  flags: StateFlag[]
  cache: Map<number, WindowState>
}

export function repetitionPeriod(discs: Disc[]): bigint {
  const gcd = (a: bigint, b: bigint): bigint => {
    while (b !== 0n) [a, b] = [b, a % b]
    return a
  }
  return discs.reduce((combination, disc) => {
    if (!disc.rotating) return combination
    const period = BigInt(disc.periodSteps)
    return combination / gcd(combination, period) * period
  }, 1n)
}

function prepareTracks(disc: Disc): PreparedTrack[] {
  return [...disc.tracks].reverse().map(track => {
    const inner = Math.max(0, track.radiusMm - track.widthMm / 2)
    const outer = track.radiusMm + track.widthMm / 2
    let start = track.startDeg
    const slices = track.segments.map((segment, index) => {
      const sweep = track.uniform ? 360 / track.segments.length : segment.sweepDeg
      const slice = { key: `${track.id}/${segment.id}`, label: `${track.name} · Segment ${index + 1}`, start, sweep, segment }
      start += sweep
      return slice
    })
    return { inner, outer, slices }
  })
}

export function prepareWindows(config: DocumentConfig): PreparedWindow[] {
  const layers = config.discs.map(disc => {
    const border = sector(0, disc.diameterMm / 2, 0, 360)
    const holes = disc.windows.map(windowRegion)
    return { disc, border, holes, coverage: subtract(border, ...holes), tracks: prepareTracks(disc) }
  })
  const windows: PreparedWindow[] = []
  layers.forEach(({ disc: owner, border, holes }, ownerIndex) => {
    owner.windows.forEach((window, index) => {
      const targetIndex = layers.findIndex(layer => layer.disc.id === window.targetId)
      if (targetIndex < 0) return
      const target = layers[targetIndex]
      const open = intersect(holes[index], border)
      const flags = new Set<StateFlag>()
      if (losesArea(holes[index], open)) flags.add('outside')
      for (const [other, hole] of holes.entries()) {
        if (other === index) continue
        if (hasArea(intersect(hole, open))) flags.add('overlap')
        else if (boundariesMeet(hole, open)) flags.add('touching')
      }

      const ontoTarget = intersect(open, target.coverage)
      if (losesArea(open, ontoTarget)) flags.add('outside')
      const blockers = layers.slice(targetIndex + 1).filter(layer =>
        layer.disc !== owner && layer.disc.visible && layer.disc.opacity > 0)
      let visible = subtract(ontoTarget, ...blockers.filter(layer => layer.disc.opacity === 1).map(layer => layer.coverage))
      if (targetIndex >= ownerIndex || losesArea(ontoTarget, visible)) flags.add('obstructed')
      if (!owner.visible || owner.opacity === 0 || !target.disc.visible || target.disc.opacity === 0) flags.add('hidden')
      if (targetIndex >= ownerIndex || flags.has('hidden')) visible = emptyRegion
      if (hasArea(visible) && (target.disc.opacity < 1 || blockers.some(layer =>
        layer.disc.opacity < 1 && hasArea(intersect(visible, layer.coverage))))) flags.add('blended')

      windows.push({
        key: `${owner.id}/${window.id}`, window, owner: owner.name, target: target.disc,
        tracks: target.tracks, visible, flags: [...flags], cache: new Map(),
      })
    })
  })
  return windows
}

export function inspectWindows(windows: PreparedWindow[], step: number): WindowState[] {
  return windows.map(({ key, window, owner, target, tracks, visible, flags, cache }) => {
    const phase = angleAtStep(target, step)
    const cached = cache.get(phase)
    if (cached) return cached
    const result = new Set(flags)
    const seen: Slice[] = []
    let remaining = visible
    for (const track of tracks) {
      if (!hasArea(remaining)) break
      const consumed: Region[] = []
      for (const slice of track.slices) {
        const start = slice.start + phase
        if (!couldIntersect(remaining, track.inner, track.outer, start, slice.sweep)) continue
        const shape = sector(track.inner, track.outer, start, slice.sweep)
        const exposed = intersect(remaining, shape)
        if (!hasArea(exposed)) continue
        seen.push(slice)
        consumed.push(exposed)
        if (losesArea(shape, exposed)) result.add('partial')
      }
      remaining = subtract(remaining, ...consumed)
    }
    const background = hasArea(remaining)
    if (seen.length > 1 || (seen.length > 0 && background) || result.has('overlap') || result.has('touching') || result.has('blended')) result.add('ambiguous')
    seen.sort((a, b) => a.key.localeCompare(b.key))
    const contents = seen.map(({ segment, label }) => [
      segment.text, segment.value === null ? '' : String(segment.value), segment.symbol === 'none' ? '' : segment.symbol,
    ].filter(Boolean).join(' · ') || label)
    if (background) contents.push('Background')
    const state = {
      key, name: window.name, owner, target: target.name, flags: [...result], contents,
      signature: JSON.stringify([seen.map(slice => slice.key), background, [...result].sort()]),
    }
    if (cache.size >= 256) cache.delete(cache.keys().next().value!)
    cache.set(phase, state)
    return state
  })
}

export interface Analysis {
  rows: { step: number; windows: WindowState[]; changes: number }[]
  frequencies: Map<string, Frequency>
  transitions: Map<string, Frequency>
  unchanged: { start: number; end: number }[]
  simultaneous: number
}

function describe(windows: WindowState[]): string {
  return windows.map(window => {
    const flags = window.flags.length ? ` (${window.flags.join(', ')})` : ''
    return `${window.owner} / ${window.name} · ${window.contents.join(' + ') || 'No target content'}${flags}`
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
  if (!windows.length) throw new Error('Add an inspection window before running analysis.')
  if (windows.length * count > 15_000) throw new Error('Reduce the sample count for this number of windows.')
  const result: Analysis = { rows: [], frequencies: new Map(), transitions: new Map(), unchanged: [], simultaneous: 0 }
  let runStart = start
  let previousState = ''
  let previousLabel = ''
  for (let index = 0; index < count; index++) {
    const step = start + stride * index
    const current = inspectWindows(windows, step)
    const previous = result.rows.at(-1)
    const changes = previous ? current.filter((window, i) => window.signature !== previous.windows[i].signature).length : 0
    const signature = JSON.stringify(current.map(window => window.signature))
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
    result.rows.push({ step, windows: current, changes })
  }
  const last = result.rows.at(-1)
  if (last && last.step !== runStart) result.unchanged.push({ start: runStart, end: last.step })
  return result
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
        window.flags.join(' | '), window.signature, row.changes, window.owner])
    }
  }
  return 'step,window_id,window,target,contents,flags,signature,changed_windows,owner\r\n' + csv(rows)
}

export function statisticsCsv(result: Analysis): string {
  const rows: (string | number)[][] = []
  for (const [signature, entry] of result.frequencies) rows.push(['state', entry.label, entry.count, '', '', signature])
  for (const [signature, entry] of result.transitions) rows.push(['transition', entry.label, entry.count, '', '', signature])
  for (const interval of result.unchanged) rows.push(['unchanged interval', '', '', interval.start, interval.end, ''])
  rows.push(['samples with simultaneous changes', '', result.simultaneous, '', '', ''])
  return 'kind,description,count,first_step,last_step,signature\r\n' + csv(rows)
}
