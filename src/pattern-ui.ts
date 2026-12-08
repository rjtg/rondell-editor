import { button, field, group, labelOptions, numeric, row, select, toggle } from './forms'
import { DEFAULT_GRID_POSITIONS, DEFAULT_LABEL_FONT_MM, makePattern, makeSegment, makeTrack, MAX_SEGMENTS, newId, symbols, type Disc, type DocumentConfig, type Pattern, type Segment, type Track } from './model'
import { segmentBand } from './segment-band'
import { segmentValue } from './segment-sequence'
import { crossLayerAction, fitAction } from './assembly-layout-ui'
import { layoutAction } from './layout-preview'
import { radialLayoutControls } from './radial-layout-ui'
import type { Edit, Selection } from './properties'

type PatternEdit = (change: (draft: Pattern) => void, structural?: boolean, colors?: string[]) => void

function patternEditor(config: DocumentConfig, original: Pattern, selection: Selection, edit: Edit, selectionChanged: () => void) {
  const pattern = structuredClone(original)
  const detail = document.createElement('div')
  const active = () => pattern.segments.find(segment => segment.id === selection.segment)?.id ?? pattern.segments[0].id
  const change: PatternEdit = (apply, structural, colors = []) => {
    let applied = false
    edit(next => {
      const draft = next.patterns.find(item => item.id === pattern.id)!
      apply(draft)
      applied = true
      if (colors.length) next.recentColors = [...new Set([...colors, ...next.recentColors])].slice(0, 16)
    }, structural)
    if (!structural && applied) {
      apply(pattern)
      band.sync(pattern.segments, active(), colors)
    }
  }
  const activate = (id: string) => {
    if (selection.segment === id) return
    selection.segment = id
    band.sync(pattern.segments, active())
    renderDetail()
    selectionChanged()
  }
  const band = segmentBand(pattern.segments, active(),
    [...config.recentColors, ...config.patterns.flatMap(item => item.segments.map(segment => segment.color))],
    activate, updates => {
      change(next => {
        for (const { id, ...properties } of updates) Object.assign(next.segments.find(request => request.id === id)!, properties)
      }, false, updates.flatMap(update => update.color ? [update.color] : []))
      renderDetail()
    },
  )
  function renderDetail(): void {
    detail.replaceChildren(...patternFields(pattern, selection, change, activate))
  }
  renderDetail()
  const instances = config.discs.flatMap(disc => disc.tracks.filter(track => track.patternId === pattern.id)
    .map(track => `${disc.name} / ${track.name}`))
  const sharing = document.createElement('p')
  sharing.className = 'hint'
  sharing.textContent = instances.length ? `Edits affect ${instances.join(', ')}.` : 'This pattern is available in the library.'
  return { sharing, sequence: band.panel, detail }
}

export function patternLibrary(config: DocumentConfig, selection: Selection, edit: Edit, refresh: () => void, importPatterns: () => void): {
  panel: HTMLElement; sequence?: HTMLElement
} {
  const pattern = config.patterns.find(item => item.id === selection.pattern) ?? config.patterns[0]
  const panel = group('Pattern library',
    select('Library pattern', pattern?.id ?? '', config.patterns.map(item => [item.id, item.name] as const), value => {
      selection.pattern = value
      selection.segment = undefined
      refresh()
    }),
    button('Add pattern', () => {
      const id = newId()
      selection.pattern = id
      edit(next => next.patterns.push(makePattern(id, `Pattern ${next.patterns.length + 1}`)), true)
    }),
    button('Import patterns', importPatterns),
  )
  if (!pattern) return { panel }
  const remove = button('Delete pattern', () => edit(next => {
    next.patterns = next.patterns.filter(item => item.id !== pattern.id)
  }, true))
  remove.disabled = config.discs.some(disc => disc.tracks.some(track => track.patternId === pattern.id))
  const editor = patternEditor(config, pattern, selection, edit, () => {})
  panel.append(editor.sharing, editor.detail, remove)
  return { panel, sequence: editor.sequence }
}

function freeRadius(disc: Disc, width: number, preferred: number): number {
  const limit = disc.diameterMm / 2
  const candidates = [preferred, limit - width / 2, width / 2,
    ...disc.tracks.flatMap(track => [track.radiusMm - (track.widthMm + width) / 2 - 0.5,
      track.radiusMm + (track.widthMm + width) / 2 + 0.5])]
  return candidates.filter(radius => radius >= Math.max(0.01, width / 2) && radius + width / 2 <= limit)
    .filter(radius => disc.tracks.every(track => Math.abs(track.radiusMm - radius) >= (track.widthMm + width) / 2))
    .sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred))[0] ?? preferred
}

export function trackControls(
  config: DocumentConfig, disc: Disc, selection: Selection, edit: Edit, refresh: () => void, current: () => DocumentConfig,
  openSequence: () => void, selectionChanged: () => void,
): { navigation: HTMLElement; panel: HTMLElement; sequence?: HTMLElement } {
  const track = disc.tracks.find(item => item.id === selection.track) ?? disc.tracks[0]
  const editDisc = (apply: (next: Disc) => void, structural = false) => edit(next => {
    const match = next.discs.find(item => item.id === disc.id)
    if (match) apply(match)
  }, structural)
  const addTrack = (patternId?: string) => {
    const id = newId()
    const pattern = patternId ? undefined : makePattern(newId(), `Pattern ${config.patterns.length + 1}`)
    const item = makeTrack(id, disc.diameterMm / 2, pattern?.id ?? patternId!)
    if (disc.tracks.length) item.widthMm = Math.min(item.widthMm, 10)
    item.radiusMm = freeRadius(disc, item.widthMm, item.radiusMm)
    item.name = `Track ${disc.tracks.length + 1}`
    selection.track = id
    selection.segment = undefined
    edit(next => {
      if (pattern) next.patterns.push(pattern)
      next.discs.find(item => item.id === disc.id)?.tracks.push(item)
    }, true)
  }
  const panel = group('Track and pattern properties')
  const sequence = button('Segment sequence', openSequence)
  sequence.disabled = !track
  const navigation = group('Disc and track tools',
    select('Track', track?.id ?? '', disc.tracks.map(item => [item.id, item.name] as const), value => {
      selection.track = value
      selection.segment = undefined
      refresh()
    }),
    row(sequence, button('Add track', () => addTrack())),
    row(
      layoutAction('Distribute tracks evenly', close => {
        const document = current()
        return radialLayoutControls(document, document.discs.find(item => item.id === disc.id)!, selection, edit, close)
      }),
      fitAction(current, disc.id, edit),
      crossLayerAction(current, edit),
    ),
    button('Add track from library', () => {
      if (config.patterns.length) addTrack(config.patterns.find(item => item.id === selection.pattern)?.id ?? config.patterns[0].id)
      else addTrack()
    }),
  )
  if (!track) return { navigation, panel }
  const pattern = config.patterns.find(item => item.id === track.patternId)!
  const change = (apply: (next: Track) => void, structural = false) => editDisc(next => {
    const draft = next.tracks.find(item => item.id === track.id)
    if (draft) apply(draft)
  }, structural)
  const move = (offset: number) => editDisc(next => {
    const index = next.tracks.findIndex(item => item.id === track.id)
    const [item] = next.tracks.splice(index, 1)
    next.tracks.splice(index + offset, 0, item)
  }, true)
  const higher = button('Raise track', () => move(1))
  const lower = button('Lower track', () => move(-1))
  higher.disabled = disc.tracks.at(-1)?.id === track.id
  lower.disabled = disc.tracks[0]?.id === track.id
  const duplicate = button('Duplicate track', () => {
    const radius = freeRadius(disc, track.widthMm, track.radiusMm)
    const copy = { ...track, id: newId(), name: `${track.name.slice(0, 75)} copy`, radiusMm: radius }
    selection.track = copy.id
    editDisc(next => next.tracks.push(copy), true)
  })
  duplicate.disabled = disc.tracks.length >= 20
  panel.append(
    field('Track name', track.name, value => change(next => { next.name = value }, true)),
    numeric('Track radius (mm)', track.radiusMm, value => change(next => { next.radiusMm = value })),
    numeric('Track width (mm)', track.widthMm, value => change(next => { next.widthMm = value })),
    numeric('Track start (°)', track.startDeg, value => change(next => { next.startDeg = value })),
    select('Shared pattern', pattern.id, config.patterns.map(item => [item.id, item.name] as const), value => {
      selection.segment = undefined
      change(next => { next.patternId = value }, true)
    }),
    button('Copy pattern for this track', () => {
      const copy = { ...structuredClone(pattern), id: newId(), name: `${pattern.name.slice(0, 75)} copy` }
      edit(next => {
        next.patterns.push(copy)
        next.discs.find(item => item.id === disc.id)!.tracks.find(item => item.id === track.id)!.patternId = copy.id
      }, true)
    }),
    row(higher, lower, duplicate),
    button('Delete track', () => {
      selection.track = undefined
      edit(next => {
        const owner = next.discs.find(item => item.id === disc.id)!
        owner.tracks = owner.tracks.filter(item => item.id !== track.id)
        for (const discItem of next.discs) for (const window of discItem.windows) {
          if (window.targetId === disc.id && window.targetTrackId === track.id) window.targetTrackId = undefined
        }
      }, true)
    }),
  )
  const placement = track.labelPlacement
  const font = track.labelFont
  const labelControls = group('Track labels',
    select('Curved label orientation', track.labelOrientation, [...labelOptions, ['upright-initial', 'Upright at initial angle']],
      value => change(next => { next.labelOrientation = value })),
    select('Label placement', placement?.mode ?? 'segment', [['segment', 'Segment center'], ['grid', 'Angular grid']],
      mode => change(next => {
        next.labelPlacement = mode === 'grid' ? { mode, count: DEFAULT_GRID_POSITIONS, phaseDeg: 0 } : { mode }
      }, true)),
  )
  if (placement?.mode === 'grid') {
    const pitch = document.createElement('output')
    const showPitch = (count: number) => { pitch.textContent = `Angular pitch ${Number((360 / count).toFixed(6))}°` }
    showPitch(placement.count)
    labelControls.append(
      numeric('Label positions per revolution', placement.count, value => {
        change(next => { if (next.labelPlacement?.mode === 'grid') next.labelPlacement.count = value })
        showPitch(value)
      }),
      pitch,
      numeric('Label grid phase (°)', placement.phaseDeg, value =>
        change(next => { if (next.labelPlacement?.mode === 'grid') next.labelPlacement.phaseDeg = value })),
    )
  }
  labelControls.append(
    select('Font sizing', font?.mode ?? 'auto', [['auto', 'Automatic'], ['fixed', 'Fixed size in mm']],
      mode => change(next => { next.labelFont = mode === 'fixed' ? { mode, sizeMm: DEFAULT_LABEL_FONT_MM } : { mode } }, true)),
  )
  if (font?.mode === 'fixed') labelControls.append(
    numeric('Font size (mm)', font.sizeMm, value =>
      change(next => { if (next.labelFont?.mode === 'fixed') next.labelFont.sizeMm = value })),
  )
  labelControls.append(field('Track lettering', track.stroke, value => change(next => { next.stroke = value }), 'color'))
  const editor = patternEditor(config, pattern, selection, edit, selectionChanged)
  panel.prepend(labelControls, group('Shared pattern segments', editor.sharing, editor.detail))
  return { navigation, panel, sequence: editor.sequence }
}

function patternFields(
  pattern: Pattern, selection: Selection, change: PatternEdit, activate: (id: string) => void,
): HTMLElement[] {
  const segment = pattern.segments.find(item => item.id === selection.segment) ?? pattern.segments[0]
  const editSegment = (edit: (next: Segment) => void, colors?: string[]) => change(pattern => {
    const item = pattern.segments.find(candidate => candidate.id === segment.id)
    if (item) edit(item)
  }, false, colors)
  const resize = (count: number) => change(next => {
    if (!Number.isInteger(count) || count < 1 || count > MAX_SEGMENTS) throw new Error(`Choose 1–${MAX_SEGMENTS} segments`)
    next.segments = next.segments.slice(0, count)
    const added = count - next.segments.length
    if (added <= 0) return
    const used = next.segments.reduce((total, item) => total + item.sweepDeg, 0)
    const sweep = next.uniform ? 360 / count : Math.min(30, (360 - used) / added)
    if (sweep < 0.001) throw new Error('Reduce existing sweeps to make room, or duplicate a segment to split its sweep.')
    while (next.segments.length < count) {
      next.segments.push({ ...makeSegment(newId(), next.segments.length), sweepDeg: sweep })
    }
  }, true)
  const fields: HTMLElement[] = [
    field('Pattern name', pattern.name, value => change(next => { next.name = value }, true)),
    toggle('Equal segment sizes', pattern.uniform, value => change(next => {
      if (!value) {
        const sweep = 360 / next.segments.length
        next.segments.forEach(segment => { segment.sweepDeg = sweep })
      }
      next.uniform = value
    }, true)),
    numeric('Segment count', pattern.segments.length, resize),
    select('Segment', segment.id, pattern.segments.map((item, index) => [item.id, `Segment ${index + 1}`]), activate),
    field('Segment text', segment.text, value => editSegment(next => { next.text = value })),
    field('Segment value', segment.value ?? '', value => editSegment(next => { next.value = segmentValue(value) }), 'text'),
    field('Segment color', segment.color, value => editSegment(next => { next.color = value }, [value]), 'color'),
    select('Segment symbol', segment.symbol, symbols.map(symbol => [symbol, symbol]), value => editSegment(next => { next.symbol = value })),
  ]
  if (!pattern.uniform) fields.push(numeric('Segment sweep (°)', segment.sweepDeg, value => editSegment(next => { next.sweepDeg = value })))
  const duplicate = button('Duplicate segment', () => change(next => {
    const index = next.segments.findIndex(item => item.id === segment.id)
    const original = next.segments[index]
    const copy = { ...original, id: newId() }
    if (!next.uniform) {
      original.sweepDeg /= 2
      copy.sweepDeg = original.sweepDeg
    }
    selection.segment = copy.id
    next.segments.splice(index + 1, 0, copy)
  }, true))
  duplicate.disabled = pattern.segments.length >= MAX_SEGMENTS || (!pattern.uniform && segment.sweepDeg < 0.002)
  const remove = button('Delete segment', () => change(next => {
    next.segments = next.segments.filter(item => item.id !== segment.id)
    selection.segment = undefined
  }, true))
  remove.disabled = pattern.segments.length === 1
  fields.push(row(duplicate, remove))
  for (const [index, item] of segment.fields.entries()) {
    const apply = (change: (entry: typeof item) => void) => editSegment(next => {
      const field = next.fields.find(candidate => candidate.id === item.id)
      if (field) change(field)
    })
    fields.push(group(`Field ${index + 1}`,
      field(`Field ${index + 1} label`, item.label, value => apply(next => { next.label = value })),
      field(`Field ${index + 1} value`, item.value, value => apply(next => { next.value = value })),
      select(`Field ${index + 1} symbol`, item.symbol, symbols.map(symbol => [symbol, symbol]), value => apply(next => { next.symbol = value })),
      button(`Delete field ${index + 1}`, () => change(next => {
        const current = next.segments.find(entry => entry.id === segment.id)!
        current.fields = current.fields.filter(entry => entry.id !== item.id)
      }, true)),
    ))
  }
  const addField = button('Add display field', () => change(next => {
    const current = next.segments.find(entry => entry.id === segment.id)!
    current.fields.push({ id: newId(), label: '', value: '', symbol: 'none' })
  }, true))
  addField.disabled = segment.fields.length >= 8
  fields.push(addField)
  return fields
}
