import { describe, expect, it } from 'vitest'
import { blankDocument, makeDisc, makeSegment, makeTrack, type InspectionWindow } from './model'
import { analysisCsv, analyze, inspectWindows, prepareWindows, repetitionPeriod } from './simulation'

function fixture() {
  const config = blankDocument()
  const disc = makeDisc('disc', 'Disc A', 200)
  disc.periodSteps = 4
  const track = makeTrack('track', 100, 4)
  track.radiusMm = 60
  track.widthMm = 30
  track.startDeg = -45
  track.segments.forEach((segment, i) => { segment.text = String.fromCharCode(65 + i) })
  disc.tracks.push(track)
  const cover = makeDisc('cover', 'Cover', 200, false)
  const window: InspectionWindow = {
    id: 'window', name: 'Window A', targetId: 'disc', xMm: 0, yMm: -60, angleDeg: 0,
    shape: { kind: 'rectangle', widthMm: 8, heightMm: 10 },
  }
  cover.windows.push(window)
  config.discs.push(disc, cover)
  return { config, disc, cover, track, window }
}

describe('window geometry and analysis', () => {
  it('reveals successive segments with fixed windows on a stationary layer', () => {
    const { config } = fixture()
    const windows = prepareWindows(config)
    expect([0, 1, 2, 3, 4].map(step => inspectWindows(windows, step)[0].contents)).toEqual([
      ['A'], ['D'], ['C'], ['B'], ['A'],
    ])
    expect(inspectWindows(windows, 0)[0].flags).toEqual(['partial'])
  })

  it('detects a sub-degree slice inside a wide window and matches multiple contents', () => {
    const { config, track } = fixture()
    track.startDeg = 0.9
    track.uniform = false
    const thin = makeSegment('thin')
    thin.text = 'Thin'
    thin.sweepDeg = 0.001
    track.segments = [thin, { ...track.segments[0], sweepDeg: 20 }]
    const [state] = inspectWindows(prepareWindows(config), 0)
    expect(state.contents).toContain('Thin')
    expect(state.flags).toContain('ambiguous')
  })

  it('distinguishes hidden, obstructed, and translucent target contents', () => {
    const { config, cover } = fixture()
    const blocker = makeDisc('blocker', 'Blocker', 170)
    config.discs.splice(1, 0, blocker)
    expect(inspectWindows(prepareWindows(config), 0)[0]).toMatchObject({ contents: [], flags: ['obstructed'] })
    blocker.opacity = 0.5
    expect(inspectWindows(prepareWindows(config), 0)[0].flags).toContain('blended')
    blocker.visible = false
    expect(inspectWindows(prepareWindows(config), 0)[0].contents).toEqual(['A'])
    cover.visible = false
    expect(inspectWindows(prepareWindows(config), 0)[0]).toMatchObject({ flags: ['hidden'], contents: [] })
  })

  it('detects small aperture overlap, owner overflow and a reordered target', () => {
    const { config, cover, window, disc } = fixture()
    cover.windows.push({ ...window, id: 'other', xMm: 7.999 })
    expect(inspectWindows(prepareWindows(config), 0)[0].flags).toContain('overlap')
    cover.windows[1].xMm = 8
    expect(inspectWindows(prepareWindows(config), 0)[0].flags).toContain('touching')
    window.yMm = -99
    expect(inspectWindows(prepareWindows(config), 0)[0].flags).toContain('outside')
    window.yMm = -60
    config.discs = [cover, disc]
    expect(inspectWindows(prepareWindows(config), 0)[0].flags).toContain('obstructed')
  })

  it('distinguishes annular holes and translated sectors', () => {
    const { config, window } = fixture()
    window.shape = { kind: 'sector', innerMm: 2, outerMm: 4, sweepDeg: 25 }
    window.angleDeg = 100
    expect(inspectWindows(prepareWindows(config), 0)[0].contents).toEqual(['A'])
    window.yMm = -5
    expect(inspectWindows(prepareWindows(config), 0)[0].contents).toEqual(['Background'])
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
      periodSteps: period,
    }))
    expect(repetitionPeriod(discs)).toBe(99991n * 99989n * 99971n * 99961n)
    expect(repetitionPeriod([...discs, { ...discs[0], periodSteps: 2, rotating: false }])).toBe(repetitionPeriod(discs))
  })
})
