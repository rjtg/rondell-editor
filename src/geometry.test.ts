import { describe, it, expect } from 'vitest'
import { angleAtStep, normalizeAngle, polarPoint } from './geometry'
import { defaultDocument } from './model'

describe('angles', () => {
  it('normalizes negative degrees', () => expect(normalizeAngle(-90)).toBe(270))
  it('returns to its initial angle after a full period', () => {
    const d = defaultDocument().discs[1]
    expect(angleAtStep(d, d.periodSteps)).toBe(0)
    expect(angleAtStep(d, d.periodSteps * 100)).toBe(0)
  })
  it('handles reverse rotation', () => {
    const d = { ...defaultDocument().discs[0], direction: -1 as const }
    expect(angleAtStep(d, 1)).toBe(345)
  })
  it('handles nonmatching cycles independently', () => {
    const doc = defaultDocument()
    expect(angleAtStep(doc.discs[1], 11)).toBe(180)
    expect(angleAtStep(doc.discs[2], 13)).toBe(180)
  })
  it('uses 12 o clock for zero degrees', () => {
    expect(polarPoint(10, 10, 5, 0)).toEqual({ x: 10, y: 5 })
  })
})

it('keeps stationary artwork at its initial angle', () => {
  const disc = { ...defaultDocument().discs[0], rotating: false, initialAngleDeg: -30 }
  expect(angleAtStep(disc, Number.MAX_SAFE_INTEGER)).toBe(330)
})
