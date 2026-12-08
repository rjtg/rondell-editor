import { RotationSystem } from './rotation'
import { describe, expect, it } from 'vitest'
import { blankDocument, independentRotation, makeDisc, makePattern, makeSegment, makeTrack, type InspectionWindow } from './model'
import { analysisCsv, analyze, inspectWindows, prepareWindows } from './simulation'

function fixture() {
  const config = blankDocument()
  const disc = makeDisc('disc', 'Disc A', 200)
  disc.rotation = independentRotation(4)
  const pattern = makePattern('pattern', 'Pattern', 4)
  const track = makeTrack('track', 100, pattern.id)
  config.patterns.push(pattern)
  track.radiusMm = 60
  track.widthMm = 30
  track.startDeg = -45
  pattern.segments.forEach((segment, i) => { segment.text = String.fromCharCode(65 + i) })
  disc.tracks.push(track)
  const cover = makeDisc('cover', 'Cover', 200, false)
  const window: InspectionWindow = {
    id: 'window', name: 'Window A', targetId: 'disc', xMm: 0, yMm: -60, angleDeg: 0,
    shape: { kind: 'rectangle', widthMm: 8, heightMm: 10 },
  }
  cover.windows.push(window)
  config.discs.push(disc, cover)
  return { config, disc, cover, track, pattern, window }
}

function inspect(config: ReturnType<typeof blankDocument>) {
  return inspectWindows(prepareWindows(config), 0, new RotationSystem(config.discs))
}

describe('window geometry and analysis', () => {
  it('omits hidden name ink while retaining the window name and readable track values', () => {
    const { config, window } = fixture()
    const original = inspect(config)[0]
    expect(original.readings).toEqual(['A'])
    window.showLabel = false
    expect(inspect(config)[0]).toEqual(original)

    const top = makeDisc('top', 'Cover B', 200, false)
    top.substrate = 'transparent'
    top.windows.push({ ...window, id: 'window-b', name: 'Window B', yMm: -53, showLabel: true })
    config.discs.push(top)
    expect(inspect(config)[0].readings).toEqual([])
    top.windows[0].showLabel = false
    expect(inspect(config)[0]).toEqual(original)
  })

  it('reveals successive segments with fixed windows on a stationary layer', () => {
    const { config } = fixture()
    const windows = prepareWindows(config)
    const rotation = new RotationSystem(config.discs)
    expect([0, 1, 2, 3, 4].map(step => inspectWindows(windows, step, rotation)[0].contents)).toEqual([
      ['A'], ['D'], ['C'], ['B'], ['A'],
    ])
    expect(inspectWindows(windows, 0, rotation)[0].flags).toEqual(['partial'])
  })

  it('detects a sub-degree slice inside a wide window and matches multiple contents', () => {
    const { config, track, pattern } = fixture()
    track.startDeg = 0.9
    pattern.uniform = false
    const thin = makeSegment('thin')
    thin.text = 'Thin'
    thin.sweepDeg = 0.001
    pattern.segments = [thin, { ...pattern.segments[0], sweepDeg: 20 }]
    const [state] = inspect(config)
    expect(state.contents).toContain('Thin')
    expect(state.flags).toContain('ambiguous')
  })

  it('distinguishes hidden, obstructed, and translucent target contents', () => {
    const { config, cover } = fixture()
    const blocker = makeDisc('blocker', 'Blocker', 170)
    config.discs.splice(1, 0, blocker)
    expect(inspect(config)[0]).toMatchObject({ contents: [], flags: ['obstructed'] })
    blocker.opacity = 0.5
    expect(inspect(config)[0].flags).toContain('blended')
    blocker.visible = false
    expect(inspect(config)[0].contents).toEqual(['A'])
    cover.visible = false
    expect(inspect(config)[0]).toMatchObject({ flags: ['hidden'], contents: [] })
  })

  it('detects small aperture overlap, owner overflow and a reordered target', () => {
    const { config, cover, window, disc } = fixture()
    cover.windows.push({ ...window, id: 'other', xMm: 7.999 })
    expect(inspect(config)[0].flags).toContain('overlap')
    cover.windows[1].xMm = 8
    expect(inspect(config)[0].flags).toContain('touching')
    window.yMm = -99
    expect(inspect(config)[0].flags).toContain('outside')
    window.yMm = -60
    config.discs = [cover, disc]
    expect(inspect(config)[0].flags).toContain('obstructed')
  })

  it('distinguishes annular holes and translated sectors', () => {
    const { config, window } = fixture()
    window.shape = { kind: 'sector', innerMm: 2, outerMm: 4, sweepDeg: 25 }
    window.angleDeg = 100
    expect(inspect(config)[0].contents).toEqual(['A'])
    window.yMm = -5
    expect(inspect(config)[0].contents).toEqual(['Background'])
  })

  it('analyzes state counts, transition counts, simultaneous changes and unchanged intervals', () => {
    const { config, window, cover } = fixture()
    cover.windows.push({ ...window, id: 'other', name: '=Other', yMm: 60 })
    const result = analyze(config, 0, 8, 1)
    expect(result.rows).toHaveLength(9)
    expect(result.simultaneous).toBe(8)
    expect([...result.frequencies.values()].map(item => item.count)).toEqual([3, 2, 2, 2])
    expect([...result.transitions.values()].map(item => item.count)).toEqual([2, 2, 2, 2])
    expect(result.unchanged).toEqual([])
    expect(analyze(config, 0, 8, 4).unchanged).toEqual([{ start: 0, end: 8 }])
    expect(analysisCsv(result)).toContain('"\'=Other"')
    expect(() => analyze(config, 0, 5000, 1)).toThrow('5,000')
  })

  it('calculates independent combined cycles with arbitrary precision', () => {
    const discs = [99991, 99989, 99971, 99961].map((period, i) => ({
      ...makeDisc(`disc-${i}`, 'Disc', 200),
      rotation: independentRotation(period),
    }))
    expect(new RotationSystem(discs).repetitionPeriod()).toBe(99991n * 99989n * 99971n * 99961n)
    expect(new RotationSystem([...discs, makeDisc('still', 'Cover', 200, false)]).repetitionPeriod()).toBe(new RotationSystem(discs).repetitionPeriod())
  })
})

it('resolves a follower through a fixed window identically for timeline and manual motion', () => {
  const { config, disc } = fixture()
  const driver = { ...makeDisc('driver', 'Disc B', 90), rotation: independentRotation(4) }
  config.discs.unshift(driver)
  disc.rotation = { mode: 'coupled', driverId: driver.id, numerator: 1, denominator: 2, direction: 1 }
  const timeline = analyze(config, 0, 8, 2)
  expect(timeline.rows.map(row => row.windows[0].contents)).toEqual([['A'], ['D'], ['C'], ['B'], ['A']])
  driver.rotation.manualAngleDeg = 360
  const manual = analyze(config, 0, 4, 2)
  expect(manual.rows.map(row => row.windows[0])).toEqual(timeline.rows.slice(2).map(row => row.windows[0]))
})
