import { button, field, group, numeric, row, select, toggle } from './forms'
import { independentRotation, makeSegment, makeTrack, MAX_SEGMENTS, newId, symbols } from './model'
import type { Disc, DocumentConfig, InspectionWindow, Rotation, Segment, Track } from './model'
import { driverCandidates } from './rotation'

export type Edit = (change: (draft: DocumentConfig) => void, structural?: boolean) => void

export interface Selection {
  layer: string
  track?: string
  segment?: string
  window?: string
}

const shapes = [['rectangle', 'Rectangle'], ['circle', 'Circle'], ['sector', 'Annular sector']] as const

export function defaultShape(kind: InspectionWindow['shape']['kind'], radius: number): InspectionWindow['shape'] {
  const length = Math.max(1, radius * 0.18)
  switch (kind) {
    case 'rectangle': return { kind, widthMm: length * 2, heightMm: length }
    case 'circle': return { kind, radiusMm: length }
    case 'sector': return { kind, innerMm: radius * 0.55, outerMm: radius * 0.92, sweepDeg: 25 }
  }
}

export function properties(config: DocumentConfig, selection: Selection, edit: Edit, refresh: () => void): HTMLElement[] {
  const disc = config.discs.find(item => item.id === selection.layer)
  if (!disc) return [
    group('Document',
      numeric('Canvas diameter (mm)', config.canvasDiameterMm, value => edit(next => { next.canvasDiameterMm = value })),
      numeric('Steps per cycle', config.stepsPerCycle, value => edit(next => { next.stepsPerCycle = value })),
      field('Time unit', config.stepUnit, value => edit(next => { next.stepUnit = value })),
    ),
  ]

  const editDisc = (change: (draft: Disc) => void, structural = false) => edit(next => {
    const draft = next.discs.find(item => item.id === disc.id)
    if (draft) change(draft)
  }, structural)

  const motion = disc.rotation
  const drivers = driverCandidates(config.discs, disc.id)
  const modes: [Rotation['mode'], string][] = [['stationary', 'Stationary'], ['independent', 'Independent rotation']]
  if (drivers.length) modes.push(['coupled', 'Coupled rotation'])
  const layer = group('Layer',
    field('Name', disc.name, value => editDisc(next => { next.name = value })),
    select('Motion', motion.mode, modes, mode => editDisc(next => {
      if (mode === 'stationary') next.rotation = { mode }
      else if (mode === 'independent') next.rotation = independentRotation()
      else next.rotation = { mode, driverId: drivers[0].id, numerator: 1, denominator: 1, direction: 1 }
    }, true)),
    numeric('Diameter (mm)', disc.diameterMm, value => editDisc(next => { next.diameterMm = value })),
    numeric(motion.mode === 'coupled' ? 'Initial angular offset (°)' : 'Initial angle (°)', disc.initialAngleDeg,
      value => editDisc(next => { next.initialAngleDeg = value })),
    field('Fill', disc.color, value => editDisc(next => { next.color = value }), 'color'),
    numeric('Opacity (0–1)', disc.opacity, value => editDisc(next => { next.opacity = value })),
    toggle('Visible', disc.visible, value => editDisc(next => { next.visible = value })),
  )
  if (motion.mode === 'independent') layer.append(
    numeric('Period (steps/revolution)', motion.periodSteps, value => editDisc(next => {
      if (next.rotation.mode === 'independent') next.rotation.periodSteps = value
    })),
    select('Direction', motion.direction === 1 ? 'cw' : 'ccw', [['cw', 'Clockwise'], ['ccw', 'Counterclockwise']],
      value => editDisc(next => {
        if (next.rotation.mode === 'independent') next.rotation.direction = value === 'cw' ? 1 : -1
      })),
    numeric('Manual rotation (°)', motion.manualAngleDeg, value => editDisc(next => {
      if (next.rotation.mode === 'independent') next.rotation.manualAngleDeg = value
    })),
  )
  if (motion.mode === 'coupled') {
    const hint = document.createElement('p')
    hint.className = 'hint'
    hint.textContent = 'Transmission ratio = follower displacement ÷ driver displacement. A negative numerator reverses direction, and Opposite reverses it again.'
    layer.append(
      select('Driving disc', motion.driverId, drivers.map(driver => [driver.id, driver.name]), value => editDisc(next => {
        if (next.rotation.mode === 'coupled') next.rotation.driverId = value
      })),
      numeric('Ratio numerator', motion.numerator, value => editDisc(next => {
        if (next.rotation.mode === 'coupled') next.rotation.numerator = value
      })),
      numeric('Ratio denominator', motion.denominator, value => editDisc(next => {
        if (next.rotation.mode === 'coupled') next.rotation.denominator = value
      })),
      select('Coupling direction', motion.direction === 1 ? 'same' : 'opposite', [['same', 'Same'], ['opposite', 'Opposite']],
        value => editDisc(next => { if (next.rotation.mode === 'coupled') next.rotation.direction = value === 'same' ? 1 : -1 })),
      hint,
    )
  }

  const track = disc.tracks.find(item => item.id === selection.track) ?? disc.tracks[0]
  const tracks = group('Tracks',
    select('Track', track?.id ?? '', disc.tracks.map(item => [item.id, item.name]), id => {
      selection.track = id
      selection.segment = undefined
      refresh()
    }),
    button('Add track', () => {
      const item = makeTrack(newId(), disc.diameterMm / 2)
      item.name = `Track ${disc.tracks.length + 1}`
      selection.track = item.id
      editDisc(next => { next.tracks.push(item) }, true)
    }),
  )
  if (track) {
    const editTrack = (change: (draft: Track) => void, structural = false) => editDisc(next => {
      const draft = next.tracks.find(item => item.id === track.id)
      if (draft) change(draft)
    }, structural)
    const move = (offset: number) => editDisc(next => {
      const index = next.tracks.findIndex(item => item.id === track.id)
      const [moved] = next.tracks.splice(index, 1)
      next.tracks.splice(index + offset, 0, moved)
    }, true)
    const higher = button('Raise track', () => move(1))
    higher.disabled = disc.tracks.at(-1)?.id === track.id
    const lower = button('Lower track', () => move(-1))
    lower.disabled = disc.tracks[0]?.id === track.id
    const duplicate = button('Duplicate track', () => {
      const copy = { ...structuredClone(track), id: newId(), name: `${track.name.slice(0, 75)} copy` }
      selection.track = copy.id
      editDisc(next => next.tracks.splice(next.tracks.findIndex(item => item.id === track.id) + 1, 0, copy), true)
    })
    duplicate.disabled = disc.tracks.length >= 20
    tracks.append(...trackProperties(track, selection, editTrack, refresh),
      row(higher, lower, duplicate), button('Delete track', () => {
      selection.track = undefined
      editDisc(next => { next.tracks = next.tracks.filter(item => item.id !== track.id) }, true)
    }))
  }
  const panels = [layer, tracks]
  if (motion.mode === 'stationary') {
    const targets = config.discs.filter(item => item.id !== disc.id)
    const window = disc.windows.find(item => item.id === selection.window) ?? disc.windows[0]
    const add = button('Add window', () => {
      const id = newId()
      selection.window = id
      editDisc(next => {
        next.windows.push({
          id, name: `Window ${next.windows.length + 1}`, targetId: targets[0].id,
          xMm: 0, yMm: -next.diameterMm * 0.35, angleDeg: 0, shape: defaultShape('rectangle', next.diameterMm / 2),
        })
      }, true)
    })
    add.disabled = targets.length === 0
    const windows = group('Inspection windows',
      select('Window', window?.id ?? '', disc.windows.map(item => [item.id, item.name]), id => { selection.window = id; refresh() }),
      add,
    )
    if (window) {
      const editWindow = (change: (draft: InspectionWindow) => void, structural = false) => editDisc(next => {
        const draft = next.windows.find(item => item.id === window.id)
        if (draft) change(draft)
      }, structural)
      const duplicate = button('Duplicate window', () => {
        const copy = { ...structuredClone(window), id: newId(), name: `${window.name.slice(0, 75)} copy` }
        selection.window = copy.id
        editDisc(next => { next.windows.push(copy) }, true)
      })
      duplicate.disabled = disc.windows.length >= 30
      windows.append(...windowProperties(window, disc, targets, editWindow), duplicate, button('Delete window', () => {
        selection.window = undefined
        editDisc(next => { next.windows = next.windows.filter(item => item.id !== window.id) }, true)
      }))
    }
    panels.push(windows)
  }
  return panels
}

function trackProperties(
  track: Track, selection: Selection, change: (edit: (draft: Track) => void, structural?: boolean) => void,
  refresh: () => void,
): HTMLElement[] {
  const segment = track.segments.find(item => item.id === selection.segment) ?? track.segments[0]
  const editSegment = (edit: (next: Segment) => void) => change(track => {
    const item = track.segments.find(candidate => candidate.id === segment.id)
    if (item) edit(item)
  })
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
    field('Track name', track.name, value => change(next => { next.name = value }, true)),
    numeric('Track radius (mm)', track.radiusMm, value => change(next => { next.radiusMm = value })),
    numeric('Track width (mm)', track.widthMm, value => change(next => { next.widthMm = value })),
    numeric('Track start (°)', track.startDeg, value => change(next => { next.startDeg = value })),
    field('Track outline', track.stroke, value => change(next => { next.stroke = value }), 'color'),
    toggle('Equal segment sizes', track.uniform, value => change(next => {
      if (!value) {
        const sweep = 360 / next.segments.length
        next.segments.forEach(segment => { segment.sweepDeg = sweep })
      }
      next.uniform = value
    }, true)),
    numeric('Segment count', track.segments.length, resize),
    select('Segment', segment.id, track.segments.map((item, index) => [item.id, `Segment ${index + 1}`]), id => {
      selection.segment = id
      refresh()
    }),
    field('Segment text', segment.text, value => editSegment(next => { next.text = value })),
    field('Segment value', segment.value ?? '', value => editSegment(next => { next.value = value === '' ? null : Number(value) }), 'number'),
    field('Segment color', segment.color, value => editSegment(next => { next.color = value }), 'color'),
    select('Segment symbol', segment.symbol, symbols.map(symbol => [symbol, symbol]), value => editSegment(next => { next.symbol = value })),
  ]
  if (!track.uniform) fields.push(numeric('Segment sweep (°)', segment.sweepDeg, value => editSegment(next => { next.sweepDeg = value })))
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
  duplicate.disabled = track.segments.length >= MAX_SEGMENTS || (!track.uniform && segment.sweepDeg < 0.002)
  const remove = button('Delete segment', () => change(next => {
    next.segments = next.segments.filter(item => item.id !== segment.id)
    selection.segment = undefined
  }, true))
  remove.disabled = track.segments.length === 1
  fields.push(row(duplicate, remove))
  return fields
}

function windowProperties(
  window: InspectionWindow, disc: Disc, targets: Disc[],
  change: (edit: (draft: InspectionWindow) => void, structural?: boolean) => void,
): HTMLElement[] {
  const { shape } = window
  const fields: HTMLElement[] = [
    field('Window name', window.name, value => change(next => { next.name = value }, true)),
    select('Target layer', window.targetId, targets.map(item => [item.id, item.name]), value => change(next => { next.targetId = value })),
    select('Window shape', shape.kind, shapes, value => change(next => {
      next.shape = defaultShape(value, disc.diameterMm / 2)
      if (value === 'sector') {
        next.xMm = 0
        next.yMm = 0
      }
    }, true)),
    numeric('Window X (mm)', window.xMm, value => change(next => { next.xMm = value })),
    numeric('Window Y (mm)', window.yMm, value => change(next => { next.yMm = value })),
    numeric('Window angle (°)', window.angleDeg, value => change(next => { next.angleDeg = value })),
    row(button('Center X', () => change(next => { next.xMm = 0 }, true)),
      button('Center Y', () => change(next => { next.yMm = 0 }, true))),
  ]
  switch (shape.kind) {
    case 'rectangle':
      fields.push(
        numeric('Window width (mm)', shape.widthMm, value => change(next => { if (next.shape.kind === 'rectangle') next.shape.widthMm = value })),
        numeric('Window height (mm)', shape.heightMm, value => change(next => { if (next.shape.kind === 'rectangle') next.shape.heightMm = value })),
      )
      break
    case 'circle':
      fields.push(numeric('Window radius (mm)', shape.radiusMm, value => change(next => { if (next.shape.kind === 'circle') next.shape.radiusMm = value })))
      break
    case 'sector':
      fields.push(
        numeric('Window inner radius (mm)', shape.innerMm, value => change(next => { if (next.shape.kind === 'sector') next.shape.innerMm = value })),
        numeric('Window outer radius (mm)', shape.outerMm, value => change(next => { if (next.shape.kind === 'sector') next.shape.outerMm = value })),
        numeric('Window sweep (°)', shape.sweepDeg, value => change(next => { if (next.shape.kind === 'sector') next.shape.sweepDeg = value })),
      )
      break
  }
  return fields
}
