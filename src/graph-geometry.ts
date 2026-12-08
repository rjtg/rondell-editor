import type { ReferenceNode } from './model'

export const nodeRadius = 1.5

export function edgeGeometry(from: ReferenceNode, to: ReferenceNode, directed: boolean, reciprocal: boolean) {
  const dx = to.xMm - from.xMm
  const dy = to.yMm - from.yMm
  const distance = Math.hypot(dx, dy)
  if (!directed) return { start: { x: from.xMm, y: from.yMm }, end: { x: to.xMm, y: to.yMm }, points: undefined }
  if (distance < 1e-9) return undefined
  const ux = dx / distance
  const uy = dy / distance
  const offset = reciprocal ? 1 : 0
  const trim = Math.sqrt(nodeRadius ** 2 - offset ** 2)
  const length = distance - trim * 2
  if (length <= 0) return undefined
  const start = { x: from.xMm + ux * trim - uy * offset, y: from.yMm + uy * trim + ux * offset }
  const tip = { x: to.xMm - ux * trim - uy * offset, y: to.yMm - uy * trim + ux * offset }
  const size = Math.min(2.6, length * 0.6)
  const halfWidth = Math.min(0.82, size / 2)
  const end = { x: tip.x - ux * size, y: tip.y - uy * size }
  const points = [
    tip, { x: end.x - uy * halfWidth, y: end.y + ux * halfWidth },
    { x: end.x + uy * halfWidth, y: end.y - ux * halfWidth },
  ]
  return { start, end, points }
}
