import { describe, expect, it } from 'vitest'
import { defaultDocument, validateDocument } from './model'

describe('document schema', () => {
  it('round-trips through JSON', () => {
    const doc = defaultDocument()
    expect(validateDocument(JSON.parse(JSON.stringify(doc)))).toEqual(doc)
  })
  it('rejects invalid period', () => {
    const doc = defaultDocument()
    doc.discs[0].periodSteps = 0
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
    expect(result.schemaVersion).toBe(2)
    expect(result.discs.map(disc => disc.id)).toEqual(['a', 'b'])
    expect(result.discs[0].periodSteps).toBe(100000)
    expect(result.discs[0].tracks[0].segments).toHaveLength(360)
    expect(result.discs[1].tracks[0].segments).toHaveLength(22)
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
    doc.discs[0].rotating = false
    doc.discs[0].windows.push({
      id: 'window', name: 'Window', targetId: 'missing', xMm: 0, yMm: 0, angleDeg: 0, shape: { kind: 'circle', radiusMm: 5 },
    })
    expect(() => validateDocument(doc)).toThrow('target another layer')
    doc.discs = []
    expect(validateDocument(doc)).toEqual(doc)
  })
})
