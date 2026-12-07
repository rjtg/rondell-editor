import type { Disc } from './model'

export function normalizeAngle(degrees: number): number {
  return ((degrees % 360) + 360) % 360
}

export function angleAtStep(disc: Disc, step: number): number {
  const elapsed = disc.rotating ? step % disc.periodSteps : 0
  return normalizeAngle(disc.initialAngleDeg + (360 * disc.direction * elapsed) / disc.periodSteps)
}

/** Clockwise positive, zero at 12 o'clock. */
export function polarPoint(cx: number, cy: number, radius: number, degrees: number): { x: number; y: number } {
  const rad = (degrees * Math.PI) / 180
  return { x: cx + radius * Math.sin(rad), y: cy - radius * Math.cos(rad) }
}

export function annularPath(inner: number, outer: number, start: number, sweep: number): string {
  const format = (point: { x: number; y: number }) => `${point.x},${point.y}`
  const point = (r: number, a: number) => format(polarPoint(0, 0, r, a))
  if (sweep >= 360 - 1e-9) {
    const ring = (radius: number, direction: 0 | 1) =>
      `M0,${-radius} A${radius},${radius} 0 1 ${direction} 0,${radius} A${radius},${radius} 0 1 ${direction} 0,${-radius} Z`
    return inner > 0 ? `${ring(outer, 1)} ${ring(inner, 0)}` : ring(outer, 1)
  }
  const end = start + sweep
  const large = sweep > 180 ? 1 : 0
  const outside = `M${point(outer, start)} A${outer},${outer} 0 ${large} 1 ${point(outer, end)}`
  if (inner === 0) return `${outside} L0,0 Z`
  return `${outside} L${point(inner, end)} A${inner},${inner} 0 ${large} 0 ${point(inner, start)} Z`
}
