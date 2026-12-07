import { describe, it, expect } from 'vitest'
import { angleDelta, normalizeAngle, polarPoint } from './geometry'

describe('angles', () => {
  it('normalizes negative degrees', () => expect(normalizeAngle(-90)).toBe(270))
  it('uses 12 o clock for zero degrees', () => {
    expect(polarPoint(10, 10, 5, 0)).toEqual({ x: 10, y: 5 })
  })
  it('accumulates from pointer samples without jumping at zero or half a turn', () => {
    const readings = [355, 5, 95, 185, 275, 355, 5]
    const accumulated = readings.slice(1).reduce((total, current, index) => total + angleDelta(readings[index], current), 0)
    expect(accumulated).toBe(370)
    expect(angleDelta(5, 355)).toBe(-10)
    expect(angleDelta(179, -175)).toBe(6)
  })
})
