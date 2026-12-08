import { expect, it } from 'vitest'
import { fieldLayout, fixedLabelOverflow, trackLabelSlots } from './arc-label'
import { trackSegments } from './assembly'
import { examples } from './examples'
import { defaultDocument, makePattern, makeTrack, validateDocument, type Track } from './model'
import { analyze } from './simulation'

it('resolves repeated grid copies against clockwise half-open sectors and keeps gaps blank', () => {
  const pattern = makePattern('a', 'Pattern A', 3)
  pattern.uniform = false
  for (const [index, sweep] of [90, 45, 135].entries()) pattern.segments[index].sweepDeg = sweep
  const track: Track = { ...makeTrack('a', 100, pattern.id), startDeg: -30,
    labelPlacement: { mode: 'grid', count: 8, phaseDeg: -360 },
  }
  const slices = trackSegments(track, pattern)
  const positions = () => trackLabelSlots(track, slices).map(slot => [slot.start + slot.sweep / 2, slot.sliceIndex])
  expect(positions()).toEqual([[-30, 0], [15, 0], [60, 1], [105, 2], [150, 2], [195, 2]])
  track.labelPlacement = { mode: 'grid', count: 8, phaseDeg: 369 }
  expect(positions()).toEqual([[-21, 0], [24, 0], [69, 1], [114, 2], [159, 2], [204, 2]])
  track.labelPlacement = { mode: 'segment' }
  expect(positions()).toEqual([[15, 0], [82.5, 1], [172.5, 2]])
})

it('keeps fixed size and symbol size at every radius, slot pitch and orientation', () => {
  const segment = { ...makePattern('a', 'Pattern A', 1).segments[0], text: 'Field A',
    fields: [{ id: 'value', label: '', value: '2', symbol: 'triangle' as const }] }
  const modes: Track['labelOrientation'][] = ['follow', 'upright', 'upright-initial', 'inward', 'outward']
  for (const labelOrientation of modes) {
    const track: Track = { ...makeTrack('a', 100, 'a'), labelOrientation, labelFont: { mode: 'fixed', sizeMm: 3.2 } }
    const inner = fieldLayout({ ...track, radiusMm: 12, widthMm: 4 }, segment, 180, 8, 24, 110)
    const outer = fieldLayout({ ...track, radiusMm: 88, widthMm: 30 }, segment, 180, 100, 24, 110)
    expect(inner.map(mark => mark.fontSize)).toEqual([3.2, 3.2])
    expect(outer.map(mark => mark.fontSize)).toEqual([3.2, 3.2])
    expect(inner.map(mark => mark.line)).toEqual(outer.map(mark => mark.line))
    expect(inner[0].arcSweep).toBeGreaterThan(8)
  }
  const track: Track = { ...makeTrack('a', 30, 'a'), radiusMm: 12, widthMm: 4, labelFont: { mode: 'fixed', sizeMm: 5 } }
  expect(fixedLabelOverflow(track, [{ segment, start: 5, sweep: 10 }], 0)).toEqual({ radial: true, angular: true })
})

it('uses default legacy placement and sizing, and preserves explicit settings on re-open', () => {
  const config = defaultDocument()
  const track = config.discs[0].tracks[0]
  const slots = trackLabelSlots(track, trackSegments(track, config.patterns[0]))
  expect(slots).toHaveLength(config.patterns[0].segments.length)
  const automatic = validateDocument(JSON.parse(JSON.stringify(config))).discs[0].tracks[0]
  expect(automatic.labelPlacement).toBeUndefined()
  expect(automatic.labelFont).toBeUndefined()
  track.labelPlacement = { mode: 'grid', count: 18, phaseDeg: -14 }
  track.labelFont = { mode: 'fixed', sizeMm: 3.7 }
  expect(validateDocument(JSON.parse(JSON.stringify(config))).discs[0].tracks[0]).toEqual(track)
})

it('reads repeated grid marks on coupled and independent discs without increasing data transitions', () => {
  const design = examples.find(example => example.id === 'label-grid')!.make()
  const result = analyze(design, 0, 16, 1)
  expect(result.rows[0].windows.map(window => window.readings)).toEqual([['2'], ['3']])
  expect(result.rows[1].windows.map(window => window.readings)).toEqual([['2'], ['6']])
  expect(result.rows[16].windows.map(window => window.readings)).toEqual([['2'], ['3']])
  expect(result.rows.every(row => row.windows.every(window => window.readings.length === 1))).toBe(true)
  for (const disc of design.discs) for (const track of disc.tracks) track.labelPlacement = undefined
  const centered = analyze(design, 0, 16, 1)
  expect(result.rows.map(row => row.windows.map(window => window.contents)))
    .toEqual(centered.rows.map(row => row.windows.map(window => window.contents)))
})

it('counts several visible copies from the same sector as one readable field', () => {
  const design = examples.find(example => example.id === 'label-grid')!.make()
  const track = design.discs[0].tracks[0]
  track.labelPlacement = { mode: 'grid', count: 180, phaseDeg: -15 }
  track.labelFont = { mode: 'fixed', sizeMm: 2 }
  const row = analyze(design, 0, 0, 1).rows[0]
  expect(row.windows[0].readings).toEqual(['2'])
})
