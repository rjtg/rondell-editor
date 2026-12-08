import { describe, expect, it } from 'vitest'
import { compressedLabels, fieldLayout, letteringArc, letteringDirection } from './arc-label'
import { polarPoint } from './geometry'
import { defaultDocument, makeDisc, makeSegment, makeTrack, validateDocument } from './model'
import { radialLayout, redistribute } from './radial-layout'
import { ratioForPeriod } from './rotation'
import { segmentColor, segmentSequence, segmentValue } from './segment-sequence'

describe('equal-width layouts', () => {
  it('fills the requested annulus with or without a uniform gap', () => {
    expect(radialLayout(4, 20, 100, 0, 100)).toEqual([30, 50, 70, 90].map(radiusMm => ({ radiusMm, widthMm: 20 })))
    expect(radialLayout(3, 20, 90, 5, 105)).toEqual([30, 55, 80].map(radiusMm => ({ radiusMm, widthMm: 20 })))
  })

  it('redistributes in radial order without rewriting artwork or the rendering order', () => {
    const disc = makeDisc('disc', 'Disc', 210)
    disc.tracks = [
      { ...makeTrack('a', 105, 'pattern-a'), radiusMm: 82, startDeg: 31, labelOrientation: 'upright' },
      { ...makeTrack('b', 105, 'pattern-b'), radiusMm: 21, startDeg: -13 },
    ]
    const bands = radialLayout(2, 20, 90, 0, 105)
    expect(redistribute(disc, bands)).toEqual([
      { ...disc.tracks[0], ...bands[1] }, { ...disc.tracks[1], ...bands[0] },
    ])
    expect(disc.tracks[0].radiusMm).toBe(82)
    expect(() => redistribute(disc, [])).toThrow('track count')
  })

  it('rejects invalid counts, bounds, gaps and positive but unusable widths', () => {
    expect(() => radialLayout(2.5, 20, 90, 0, 105)).toThrow('Choose')
    expect(() => radialLayout(3, 20, 90, 0, 80)).toThrow('radius')
    expect(() => radialLayout(3, 20, 90, -1, 105)).toThrow('nonnegative')
    expect(() => radialLayout(3, 20, 90, 35, 105)).toThrow('room')
    expect(() => radialLayout(1, 0, 0.011, 0, 105)).toThrow('room')
  })
})

describe('sequence input', () => {
  it('parses CSV, whitespace and spreadsheet rows without changing blanks, repeats, zero or negatives', () => {
    expect(segmentSequence('1, 1, 2, 4, 4, 2', 6, segmentValue)).toEqual([1, 1, 2, 4, 4, 2])
    expect(segmentSequence('\t-2\t0\t-0\t6\t\r\n', 6, segmentValue)).toEqual([null, -2, 0, 0, 6, null])
    expect(segmentSequence('1, ,0,-1,,2', 6, segmentValue)).toEqual([1, null, 0, -1, null, 2])
    expect(segmentSequence('1 _ -1 0 2e-2', 5, segmentValue)).toEqual([1, null, -1, 0, 0.02])
  })

  it('rejects mismatched and malformed rows and validates six-digit hex', () => {
    expect(() => segmentSequence('1 2 3 4 5', 6, segmentValue)).toThrow('Expected 6 cells, received 5')
    expect(() => segmentSequence('1\t2\n3\t4', 4, segmentValue)).toThrow('single row')
    expect(() => segmentSequence('1,Infinity', 2, segmentValue)).toThrow('Cell 2')
    expect(segmentSequence('"1","", "-2", "0"', 4, segmentValue)).toEqual([1, null, -2, 0])
    expect(() => segmentValue('0x20')).toThrow('Enter a number')
    expect(() => segmentValue('1e100')).toThrow('out of range')
    expect(segmentSequence('#112233\t#FFAA00', 2, segmentColor)).toEqual(['#112233', '#ffaa00'])
    expect(() => segmentSequence('#fff, #cafede', 2, segmentColor)).toThrow('Cell 1')
  })
})

describe('curved labels and physical settings', () => {
  it('centers a 60-degree label at radius 80 with a continuous path across zero', () => {
    const track = { ...makeTrack('a', 100, 'pattern'), radiusMm: 80, widthMm: 20 }
    const segment = { ...makeSegment('a'), text: 'Sector A' }
    const [mark] = fieldLayout(track, segment, 330, 60, 0)
    const p = polarPoint(0, 0, 80, 330)
    expect(mark.radius).toBe(80)
    expect(mark.textOffset).toBeCloseTo(80 * Math.PI / 6)
    expect(letteringArc(80, 330, 60, 1)).toContain(`M ${p.x} ${p.y} A 80 80 0 0 1`)
    expect(letteringArc(80, 0, 360, 1).match(/ A /g)).toHaveLength(2)
    expect(letteringDirection(track, 180, 0)).toBe(1)
    expect(letteringDirection({ ...track, labelOrientation: 'upright' }, 180, 0)).toBe(-1)
    expect(letteringDirection({ ...track, labelOrientation: 'upright' }, 180, 180)).toBe(1)
    expect(compressedLabels(track, [{ segment, start: 0, sweep: 0.1 }], 0)).toBe(1)
  })

  it('converts an effective period to an exact magnitude and checks storage limits', () => {
    const driver = { numerator: 24n, denominator: 1n }
    expect(ratioForPeriod(driver, '36', 1_000_000)).toEqual({ numerator: 2n, denominator: 3n })
    expect(ratioForPeriod(driver, '25/2', 1_000_000)).toEqual({ numerator: 48n, denominator: 25n })
    expect(ratioForPeriod(driver, '12.5', 1_000_000)).toEqual({ numerator: 48n, denominator: 25n })
    expect(() => ratioForPeriod(driver, '0', 1_000_000)).toThrow('positive')
    expect(() => ratioForPeriod(driver, '1000001', 1_000_000)).toThrow('cannot be stored')
  })

  it('keeps new print and palette settings and defaults missing v4 fields', () => {
    const config = defaultDocument()
    config.recentColors = ['#123456', '#234567']
    config.discs[0].substrateOpacity = 0.3
    config.discs[0].tracks[0].labelOrientation = 'upright'
    expect(validateDocument(JSON.parse(JSON.stringify(config)))).toEqual(config)
    const previous = validateDocument({ ...config, schemaVersion: 4, discs: config.discs.map(disc => ({
      ...disc, substrateOpacity: undefined, tracks: disc.tracks.map(track => ({ ...track, labelOrientation: undefined })),
    })) })
    expect(previous.schemaVersion).toBe(6)
    expect(previous.recentColors).toEqual([])
    expect(previous.discs[0].substrateOpacity).toBe(1)
    expect(previous.discs[0].tracks[0].labelOrientation).toBe('follow')
  })
})

it('lays out outward print independently of the initial angle in all quadrants', () => {
  const track = { ...makeTrack('a', 100, 'pattern'), labelOrientation: 'outward' as const }
  const segment = { ...makeSegment('a'), text: 'Field A', fields: [
    { id: 'b', label: 'Field B', value: '2', symbol: 'triangle' as const },
  ] }
  for (const center of [0, 90, 180, 270]) {
    const sweep = 55
    const marks = fieldLayout(track, segment, center - sweep / 2, sweep, 0)
    expect(marks.map(mark => mark.direction)).toEqual([-1, -1])
    expect(marks[0].radius).toBeLessThan(marks[1].radius)
    for (const initial of [17, 107, 197, 287, 377]) {
      expect(fieldLayout(track, segment, center - sweep / 2, sweep, initial)).toEqual(marks)
    }
  }
})

it('preserves outward orientation in JSON and retains the legacy default', () => {
  const document = defaultDocument()
  document.discs[0].tracks[0].labelOrientation = 'outward'
  expect(validateDocument(JSON.parse(JSON.stringify(document)))).toEqual(document)
  const { labelOrientation: omitted, ...track } = document.discs[0].tracks[0]
  expect(omitted).toBe('outward')
  const first = { ...document.discs[0], tracks: [track] }
  expect(validateDocument({ ...document, discs: [first, ...document.discs.slice(1)] }).discs[0].tracks[0].labelOrientation).toBe('follow')
})
