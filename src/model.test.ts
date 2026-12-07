import { describe, expect, it } from 'vitest'
import { defaultDocument, independentRotation, validateDocument } from './model'
import { RotationSystem } from './rotation'

describe('document schema', () => {
  it('round-trips through JSON', () => {
    const doc = defaultDocument()
    expect(validateDocument(JSON.parse(JSON.stringify(doc)))).toEqual(doc)
  })
  it('rejects invalid period', () => {
    const doc = defaultDocument()
    doc.discs[0].rotation = independentRotation(0)
    expect(() => validateDocument(doc)).toThrow()
  })
  it('rejects duplicate IDs', () => {
    const doc = defaultDocument()
    doc.discs[1].id = doc.discs[0].id
    expect(() => validateDocument(doc)).toThrow()
  })
  it('rejects invalid versions', () => {
    const doc = { ...defaultDocument(), schemaVersion: 999 }
    expect(() => validateDocument(doc)).toThrow()
  })
})

describe('schema evolution and shape validation', () => {
  it('migrates the bootstrap schema and separates visual divisions from long periods', () => {
    const legacy = {
      schemaVersion: 1, canvasDiameterMm: 400, stepsPerCycle: 24, currentStep: 8,
      discs: [
        { id: 'b', name: 'Disc B', diameterMm: 50, periodSteps: 22, initialAngleDeg: 5, direction: -1, visible: true },
        { id: 'a', name: 'Disc A', diameterMm: 100, periodSteps: 100000, initialAngleDeg: 0, direction: 1, visible: true },
      ],
    }
    const result = validateDocument(legacy)
    expect(result.schemaVersion).toBe(5)
    expect(result.discs.map(disc => disc.id)).toEqual(['a', 'b'])
    expect(result.discs[0].rotation).toEqual(independentRotation(100000))
    expect(result.patterns[1].segments).toHaveLength(360)
    expect(result.patterns[0].segments).toHaveLength(22)
    expect(result.currentStep).toBe(8)
  })

  it('rejects a track partly outside its disc and unsafe color values', () => {
    const doc = defaultDocument()
    doc.discs[0].tracks[0].radiusMm = 180
    expect(() => validateDocument(doc)).toThrow('Track radius')
    doc.discs[0].tracks = []
    doc.discs[0].color = 'url(https://example.test/x)'
    expect(() => validateDocument(doc)).toThrow('six-digit hex')
  })

  it('rejects a dangling window target and accepts scratch designs', () => {
    const doc = defaultDocument()
    doc.discs[0].rotation = { mode: 'stationary' }
    doc.discs[0].windows.push({
      id: 'window', name: 'Window', targetId: 'missing', xMm: 0, yMm: 0, angleDeg: 0, shape: { kind: 'circle', radiusMm: 5 },
    })
    expect(() => validateDocument(doc)).toThrow('target another layer')
    doc.discs = []
    expect(validateDocument(doc)).toEqual(doc)
  })
})

it('migrates schema v2 without moving its rotating or stationary artwork', () => {
  const current = defaultDocument()
  const legacyDisc = {
    ...current.discs[0], tracks: [], rotation: undefined, rotating: true, direction: -1,
    periodSteps: 14, initialAngleDeg: 7.25,
  }
  const cover = {
    ...legacyDisc, id: 'cover', rotating: false, initialAngleDeg: -20,
    windows: [{
      id: 'window', name: 'Window', targetId: legacyDisc.id, xMm: 0, yMm: 0,
      angleDeg: 0, shape: { kind: 'circle', radiusMm: 3 },
    }],
  }
  const saved = validateDocument({ ...current, schemaVersion: 2, discs: [legacyDisc, cover], currentStep: 17 })
  expect(saved.schemaVersion).toBe(5)
  expect(saved.discs[0].rotation).toEqual(independentRotation(14, -1))
  expect(saved.discs[1].rotation).toEqual({ mode: 'stationary' })
  expect(JSON.parse(JSON.stringify(saved.discs[1].windows))).toEqual(cover.windows)
  const pose = new RotationSystem(saved.discs)
  expect(pose.phase(legacyDisc.id, saved.currentStep)).toBeCloseTo(7.25 + 360 - 360 * 3 / 14, 12)
  expect(pose.phase(cover.id, saved.currentStep)).toBe(340)
})
