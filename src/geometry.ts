import type { Disc } from './model'

export function normalizeAngle(degrees: number): number {
  return ((degrees % 360) + 360) % 360
}

export function angleAtStep(disc: Disc, step: number): number {
  return normalizeAngle(disc.initialAngleDeg + (360 * disc.direction * (step % disc.periodSteps)) / disc.periodSteps)
}

/** Clockwise positive, zero at 12 o'clock. */
export function polarPoint(cx: number, cy: number, radius: number, degrees: number): { x: number; y: number } {
  const rad = (degrees * Math.PI) / 180
  return { x: cx + radius * Math.sin(rad), y: cy - radius * Math.cos(rad) }
}
