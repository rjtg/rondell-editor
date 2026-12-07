import { describe, expect, it } from 'vitest'
import { defaultDocument, independentRotation, makeDisc, MAX_STEP, validateDocument, type Disc } from './model'
import { driverCandidates, formatFraction, RotationSystem } from './rotation'
import { EditorState } from './state'

function coupled(id: string, driverId: string, numerator: number, denominator: number, direction: 1 | -1 = 1): Disc {
  return {
    ...makeDisc(id, id, 100),
    rotation: { mode: 'coupled', driverId, numerator, denominator, direction },
  }
}

function train() {
  const driver = { ...makeDisc('a', 'Disc A', 100), rotation: independentRotation(24) }
  const b = coupled('b', 'a', 2, 3)
  const c = coupled('c', 'a', 1, 2, -1)
  const d = coupled('d', 'b', -3, 5)
  return { driver, b, c, d, discs: [d, c, driver, b] }
}

describe('rotation', () => {
  it('retains the independent periods, reverse motion, and stationary phase', () => {
    const doc = defaultDocument()
    const pose = new RotationSystem(doc.discs)
    expect(pose.phase('disc-b', 2200)).toBe(0)
    expect(pose.phase('disc-b', 11)).toBe(180)
    expect(pose.phase('disc-c', 13)).toBe(180)
    doc.discs[0].rotation = independentRotation(24, -1)
    expect(new RotationSystem(doc.discs).phase('disc-a', 1)).toBe(345)
    const stationary = { ...makeDisc('still', 'Cover', 100, false), initialAngleDeg: -30 }
    expect(new RotationSystem([stationary]).phase('still', MAX_STEP)).toBe(330)
  })

  it('propagates full turns to multiple followers and chained signed ratios', () => {
    const { discs, d } = train()
    const pose = new RotationSystem(discs)
    expect(pose.phase('a', 24)).toBe(0)
    expect(pose.displacement('b', 24)).toEqual({ numerator: 240n, denominator: 1n })
    expect(pose.phase('b', 24)).toBe(240)
    expect(pose.displacement('c', 24)).toEqual({ numerator: -180n, denominator: 1n })
    expect(pose.displacement('d', 24)).toEqual({ numerator: -144n, denominator: 1n })
    expect(formatFraction(pose.details('d').ratio)).toBe('-2/5')
    d.rotation = { mode: 'coupled', driverId: 'b', numerator: -3, denominator: 5, direction: -1 }
    expect(new RotationSystem(discs).displacement('d', 24).numerator).toBe(144n)
  })

  it('applies each initial angle locally and gives the same pose for equivalent manual and timeline displacement', () => {
    const { driver, b, d, discs } = train()
    driver.initialAngleDeg = 31
    b.initialAngleDeg = 10
    d.initialAngleDeg = 20
    const timeline = new RotationSystem(discs)
    expect(timeline.phase('b', 0)).toBe(10)
    expect(timeline.phase('d', 0)).toBe(20)
    driver.rotation.manualAngleDeg = 720
    const manual = new RotationSystem(discs)
    for (const disc of discs) expect(manual.phase(disc.id, 0)).toBe(timeline.phase(disc.id, 48))
    expect(manual.phase('b', 24)).toBe(timeline.phase('b', 72))
    expect(manual.driverDelta('b', 240)).toBe(360)
    expect(manual.driverDelta('d', -144)).toBe(360)
  })

  it('separates fractional revolution periods from integer sample repetition', () => {
    const root = { ...makeDisc('a', 'Disc A', 100), rotation: independentRotation(5) }
    const fast = coupled('b', 'a', 3, 2)
    const slow = coupled('c', 'a', 2, 3)
    const pose = new RotationSystem([fast, root, slow])
    expect(formatFraction(pose.details('b').period!)).toBe('10/3')
    expect(pose.details('b').repetitionSteps).toBe(10n)
    expect(pose.repetitionPeriod()).toBe(30n)
    for (const layer of ['a', 'b', 'c']) {
      expect(pose.phase(layer, MAX_STEP)).toBe(pose.phase(layer, MAX_STEP - 30))
    }
  })

  it('validates references, stationary drivers, self links, cycles, and nonzero integer fractions', () => {
    const { driver, b, c, d } = train()
    const doc = { ...defaultDocument(), discs: [driver, b, c, d] }
    expect(driverCandidates(doc.discs, 'a')).toEqual([])
    expect(driverCandidates(doc.discs, 'b').map(item => item.id)).toEqual(['a', 'c'])
    expect(() => validateDocument({ ...doc, discs: [b, c, d] })).toThrow(/existing rotating driver/)
    expect(() => validateDocument({ ...doc, discs: [{ ...driver, rotation: { mode: 'stationary' } }, b] })).toThrow(/existing rotating driver/)
    expect(() => validateDocument({ ...doc, discs: [coupled('a', 'a', 2, 3)] })).toThrow(/Circular/)
    expect(() => validateDocument({ ...doc, discs: [coupled('a', 'd', 1, 1), b, c, d] })).toThrow(/Circular/)
    expect(() => validateDocument({ ...doc, discs: [driver, coupled('b', 'a', 0, 3)] })).toThrow(/nonzero/)
    expect(() => validateDocument({ ...doc, discs: [driver, coupled('b', 'a', 2, 0)] })).toThrow(/denominator/)
    expect(() => validateDocument({ ...doc, discs: [driver, coupled('b', 'a', 2.5, 3)] })).toThrow(/integer/)
  })

  it('round-trips the exact configuration and undoes coupling and manual offsets without rewinding time', () => {
    const { driver, b, discs } = train()
    const doc = validateDocument({ ...defaultDocument(), discs })
    const editor = new EditorState(doc)
    editor.edit(next => {
      next.discs.find(item => item.id === b.id)!.rotation = { mode: 'coupled', driverId: 'a', numerator: -4, denominator: 6, direction: -1 }
      next.discs.find(item => item.id === driver.id)!.rotation = { ...driver.rotation, manualAngleDeg: -1080.25 }
    })
    editor.seek(18)
    const saved = validateDocument(JSON.parse(JSON.stringify(editor.document)))
    expect(saved).toEqual(editor.document)
    editor.undo()
    expect(editor.document).toEqual({ ...doc, currentStep: 18 })
    editor.redo()
    expect(editor.document).toEqual(saved)
  })
})
