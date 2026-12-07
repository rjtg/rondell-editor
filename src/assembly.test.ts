import { describe, expect, it } from 'vitest'
import { stackElevation, stackWarnings, windowPose } from './assembly'
import { examples } from './examples'
import { makeDisc, validateDocument } from './model'
import { applyPlacement, suggestPlacements } from './placement'
import { horizontalSection, sector, subtract } from './regions'
import { indexedState, RotationSystem } from './rotation'
import { analyze, inspectWindows, prepareWindows } from './simulation'
import { EditorState } from './state'

function example(index: number) {
  return validateDocument(examples[index].make())
}

function view(config: ReturnType<typeof example>, step = 0) {
  return inspectWindows(prepareWindows(config), step, new RotationSystem(config.discs))
}

describe('physical assembly examples', () => {
  it('round-trips all six examples with stable references', () => {
    for (let i = 0; i < examples.length; i++) {
      const fixture = example(i)
      expect(validateDocument(JSON.parse(JSON.stringify(fixture)))).toEqual(fixture)
    }
  })

  it('distinguishes transparent material, opaque ink, and opaque substrate at equal diameters', () => {
    const config = example(0)
    expect(config.discs[0].diameterMm).toBe(config.discs[1].diameterMm)
    expect(config.discs.flatMap(disc => disc.tracks.map(track => track.radiusMm))).toEqual([50, 90, 30, 70])
    expect(stackWarnings(config.discs)).toEqual([])
    const cover = makeDisc('cover', 'Cover', 210, false)
    cover.windows.push({
      id: 'a', name: 'Aperture A', xMm: 0, yMm: -50, angleDeg: 0,
      targetId: 'disc-a', targetTrackId: 'a', shape: { kind: 'rectangle', widthMm: 10, heightMm: 8 },
    })
    config.discs.push(cover)
    expect(view(config)[0].readings).toEqual(['1'])
    const upper = config.discs[1]
    upper.substrate = 'opaque'
    expect(view(config)[0]).toMatchObject({ readings: [], flags: ['obstructed'] })
    upper.substrate = 'transparent'
    upper.tracks[0].radiusMm = 50
    expect(stackWarnings(config.discs)).toContain('Disc B: overlapping artwork can occlude Disc A / Track A.')
    expect(view(config)[0].readings).toEqual(['7'])
    expect(view(config)[0].flags).toContain('obstructed')
    upper.inkOpacity = 0.5
    expect(view(config)[0].flags).toContain('blended')
    expect(view(config)[0].readings).toContain('1')
    upper.inkOpacity = 0
    expect(view(config)[0].readings).toEqual(['1'])
    expect(view(config)[0].flags).not.toContain('obstructed')
  })

  it('reads two independent fields and a symbol through one group, then reports a moved group', () => {
    const config = example(1)
    expect(view(config).map(window => window.readings)).toEqual([['A · 1', 'B · 6'], ['triangle']])
    expect(view(config, 1).map(window => window.readings)).toEqual([['A · 6', 'B · 1'], ['diamond']])
    const owner = config.discs.at(-1)!
    const group = owner.groups[0]
    group.angleDeg = 90
    const pose = windowPose(owner, owner.windows[0])
    expect(pose.xMm).toBeCloseTo(-10)
    expect(pose.yMm).toBeCloseTo(-80)
    group.xMm = 35
    group.yMm = -25
    expect(view(config).every(window => window.flags.includes('distant'))).toBe(true)
  })

  it('separates repeated-value changes from geometric crossings and reuses a pattern at a new phase', () => {
    const config = example(2)
    const result = analyze(config, 0, 12, 1)
    expect(result.simultaneousSegments).toBe(12)
    expect(result.simultaneous).toBeLessThan(12)
    expect(result.simultaneous).toBeGreaterThan(0)
    expect(result.sequences.some(item => item.kind === 'value repeat' && item.lag === 6)).toBe(true)
    const [main, copy] = config.discs[0].tracks
    expect(main.patternId).toBe(copy.patternId)
    expect(main.radiusMm).not.toBe(copy.radiusMm)
    expect(main.startDeg).not.toBe(copy.startDeg)
    config.patterns[0].segments[0].value = 42
    expect(view(config)[0].readings).toEqual(['42'])
  })

  it('retains full turns for both exact ratios and equivalent manual displacement', () => {
    const config = example(3)
    const rotation = new RotationSystem(config.discs)
    expect(rotation.displacement('disc-b', 24)).toEqual({ numerator: 240n, denominator: 1n })
    expect(rotation.displacement('disc-c', 24)).toEqual({ numerator: -270n, denominator: 1n })
    const driver = config.discs[0]
    if (driver.rotation.mode === 'independent') driver.rotation.manualAngleDeg = 360
    const manual = new RotationSystem(config.discs)
    for (const disc of config.discs) expect(manual.phase(disc.id, 0)).toBe(rotation.phase(disc.id, 24))
  })

  it('advances three independent detents together and detects a manual mismatch', () => {
    const config = example(4)
    const rotation = new RotationSystem(config.discs)
    expect(rotation.repetitionPeriod()).toBe(360n)
    expect(['disc-a', 'disc-b', 'disc-c'].map(id => rotation.phase(id, 1))).toEqual([45, 40, 36])
    expect(view(config, 1).map(window => window.readings)).toEqual([['8'], ['9'], ['10']])
    const disc = config.discs[1]
    if (disc.rotation.mode !== 'indexed') throw new Error('Expected indexed disc')
    disc.rotation.indexOffset = 1
    expect(indexedState(disc, 1)).toEqual({ actual: 2, expected: 1, mismatch: true, atStop: true })
    expect(view(config, 1)[1].readings).toEqual(['8'])
    disc.rotation.indexOffset = 1.5
    expect(indexedState(disc, 1)?.atStop).toBe(false)
    expect(() => validateDocument(config)).toThrow('Index offset')
  })

  it('finds a readable group and rejects locally obstructed choices through the same analysis', () => {
    const config = example(5)
    expect(view(config).find(window => window.name === 'Aperture D')?.flags).toContain('obstructed')
    const request = { ownerId: 'cover', objective: 'simultaneous', start: 0, end: 5, stride: 1 } as const
    const candidates = suggestPlacements(config, { ...request, groupId: 'a' })
    expect(candidates.length).toBeGreaterThan(0)
    expect(candidates[0].simultaneous).toBeGreaterThan(0)
    expect(suggestPlacements(config, { ...request, groupId: 'b' })).toEqual([])
    const editor = new EditorState(config)
    editor.edit(next => applyPlacement(next, candidates[0]))
    expect(editor.canUndo).toBe(true)
    expect(editor.document.discs.at(-1)?.groups[0].yMm).toBe(candidates[0].yMm)
    expect(validateDocument(JSON.parse(JSON.stringify(editor.document)))).toEqual(editor.document)
  }, 15_000)

  it('accumulates millimeter thickness and gaps without changing overhead geometry', () => {
    const { discs } = example(0)
    discs[0].thicknessMm = 0.7
    discs[1].thicknessMm = 0.2
    discs[1].spacingMm = 1
    expect(stackElevation(discs).map(({ base, top }) => [base, top])).toEqual([[0, 0.7], [1.7, 1.9]])
    expect(horizontalSection(subtract(sector(0, 90, 0, 360), sector(0, 10, 0, 360)))).toEqual([[-90, -10], [10, 90]])
  })
})
