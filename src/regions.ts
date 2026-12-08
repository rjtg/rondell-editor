import clipping, { type MultiPolygon, type Pair, type Ring } from 'polygon-clipping'
import { normalizeAngle, polarPoint } from './geometry'
import type { InspectionWindow } from './model'

// Limit circular chord error to 0.02 mm. SVG drawing and export retain their arcs.
const chordTolerance = 0.02
const areaTolerance = 1e-6

interface Bounds { minX: number; minY: number; maxX: number; maxY: number }
export interface Region { polygons: MultiPolygon; bounds: Bounds; area: number }

function region(polygons: MultiPolygon): Region {
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }
  let area = 0
  for (const polygon of polygons) {
    for (const [index, ring] of polygon.entries()) {
      let cross = 0
      for (let i = 0; i < ring.length; i++) {
        const [x, y] = ring[i]
        const [nextX, nextY] = ring[(i + 1) % ring.length]
        cross += x * nextY - y * nextX
        bounds.minX = Math.min(bounds.minX, x)
        bounds.maxX = Math.max(bounds.maxX, x)
        bounds.minY = Math.min(bounds.minY, y)
        bounds.maxY = Math.max(bounds.maxY, y)
      }
      area += Math.abs(cross) / 2 * (index === 0 ? 1 : -1)
    }
  }
  return { polygons, bounds, area }
}

export const emptyRegion = region([])
export const hasArea = (value: Region): boolean => value.area > areaTolerance
export const losesArea = (before: Region, after: Region): boolean => before.area - after.area > areaTolerance

function overlaps(a: Bounds, b: Bounds): boolean {
  return a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY
}

export function intersect(a: Region, b: Region): Region {
  if (!overlaps(a.bounds, b.bounds)) return emptyRegion
  return region(clipping.intersection(a.polygons, b.polygons))
}

export function subtract(a: Region, ...clips: Region[]): Region {
  const active = clips.filter(clip => overlaps(a.bounds, clip.bounds))
  return active.length ? region(clipping.difference(a.polygons, ...active.map(clip => clip.polygons))) : a
}

function pair(x: number, y: number): Pair {
  return [Math.round(x * 1e8) / 1e8, Math.round(y * 1e8) / 1e8]
}

function at(radius: number, angle: number, x: number, y: number): Pair {
  const point = polarPoint(x, y, radius, angle)
  return pair(point.x, point.y)
}

function arc(radius: number, start: number, sweep: number, x: number, y: number): Ring {
  if (!radius) return [pair(x, y)]
  const maxAngle = Math.acos(Math.max(-1, 1 - chordTolerance / radius)) * 360 / Math.PI
  // Anchor vertices to a world-angle grid, so identical circles coincide.
  const increment = 90 / Math.max(1, Math.ceil(90 / Math.min(20, maxAngle)))
  const end = start + sweep
  const points = [at(radius, start, x, y)]
  for (let index = Math.floor(start / increment) + 1; index * increment < end - 1e-9; index++) {
    points.push(at(radius, index * increment, x, y))
  }
  points.push(at(radius, end, x, y))
  return points
}

export function sector(
  inner: number, outer: number, start: number, sweep: number, x = 0, y = 0,
): Region {
  if (sweep >= 360 - 1e-9) {
    const rings = [arc(outer, 0, 360, x, y)]
    if (inner > 0) rings.push(arc(inner, 0, 360, x, y))
    return region([rings])
  }
  const rings = [...arc(outer, start, sweep, x, y), ...arc(inner, start, sweep, x, y).reverse()]
  rings.push(rings[0])
  return region([[rings]])
}

export function windowRegion(window: InspectionWindow): Region {
  const { shape, xMm, yMm, angleDeg } = window
  if (shape.kind === 'circle') return sector(0, shape.radiusMm, 0, 360, xMm, yMm)
  if (shape.kind === 'sector') return sector(shape.innerMm, shape.outerMm, angleDeg, shape.sweepDeg, xMm, yMm)
  return rectangleRegion(xMm, yMm, angleDeg, shape.widthMm, shape.heightMm)
}

export function rectangleRegion(xMm: number, yMm: number, angleDeg: number, widthMm: number, heightMm: number, cornerRadius = 0): Region {
  const sine = Math.sin(angleDeg * Math.PI / 180)
  const cosine = Math.cos(angleDeg * Math.PI / 180)
  const halfX = widthMm / 2
  const halfY = heightMm / 2
  const radius = Math.min(cornerRadius, halfX, halfY)
  const points: Ring = radius === 0
    ? [[-halfX, -halfY], [halfX, -halfY], [halfX, halfY], [-halfX, halfY]]
    : [[halfX - radius, -halfY + radius], [halfX - radius, halfY - radius],
      [-halfX + radius, halfY - radius], [-halfX + radius, -halfY + radius]]
      .flatMap(([x, y], index) => arc(radius, index * 90, 90, x, y))
  const corners = points.map(([x, y]) =>
    pair(xMm + cosine * x - sine * y, yMm + sine * x + cosine * y))
  corners.push(corners[0])
  return region([[corners]])
}

export function couldIntersect(region: Region, inner: number, outer: number, start: number, sweep: number): boolean {
  const { minX, maxX, minY, maxY } = region.bounds
  const nearest = Math.hypot(Math.max(minX, 0, -maxX), Math.max(minY, 0, -maxY))
  const farthest = Math.hypot(Math.max(Math.abs(minX), Math.abs(maxX)), Math.max(Math.abs(minY), Math.abs(maxY)))
  if (nearest >= outer || farthest <= inner) return false
  if (sweep >= 360 - 1e-9) return true
  const points = [at(outer, start, 0, 0), at(outer, start + sweep, 0, 0), at(inner, start, 0, 0), at(inner, start + sweep, 0, 0)]
  for (const angle of [0, 90, 180, 270]) {
    if (normalizeAngle(angle - start) < sweep) points.push(at(outer, angle, 0, 0), at(inner, angle, 0, 0))
  }
  const xs = points.map(([x]) => x)
  const ys = points.map(([, y]) => y)
  return overlaps(region.bounds, { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) })
}

export function boundariesMeet(a: Region, b: Region): boolean {
  const epsilon = 1e-7
  const touches = (x1: number, x2: number, y1: number, y2: number) =>
    Math.min(x1, x2) <= Math.max(y1, y2) + epsilon && Math.min(y1, y2) <= Math.max(x1, x2) + epsilon
  if (!touches(a.bounds.minX, a.bounds.maxX, b.bounds.minX, b.bounds.maxX) ||
      !touches(a.bounds.minY, a.bounds.maxY, b.bounds.minY, b.bounds.maxY)) return false
  const cross = ([ax, ay]: Pair, [bx, by]: Pair, [cx, cy]: Pair) =>
    (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
  const straddles = (first: number, second: number) =>
    Math.min(first, second) <= epsilon && Math.max(first, second) >= -epsilon
  const otherRings = b.polygons.flat()
  for (const ring of a.polygons.flat()) {
    for (let i = 1; i < ring.length; i++) {
      const first = ring[i - 1]
      const second = ring[i]
      for (const other of otherRings) {
        for (let j = 1; j < other.length; j++) {
          const third = other[j - 1]
          const fourth = other[j]
          if (!touches(first[0], second[0], third[0], fourth[0]) ||
              !touches(first[1], second[1], third[1], fourth[1])) continue
          if (straddles(cross(first, second, third), cross(first, second, fourth)) &&
              straddles(cross(third, fourth, first), cross(third, fourth, second))) return true
        }
      }
    }
  }
  return false
}

/** Intersect the horizontal diameter with the remaining substrate polygons. */
export function horizontalSection(surface: Region): [number, number][] {
  return surface.polygons.flatMap(polygon => {
    const crossings: number[] = []
    for (const ring of polygon) {
      for (let index = 0; index < ring.length; index++) {
        const [x1, y1] = ring[index]
        const [x2, y2] = ring[(index + 1) % ring.length]
        if ((y1 > 0) === (y2 > 0)) continue
        crossings.push(x1 + (x2 - x1) * -y1 / (y2 - y1))
      }
    }
    crossings.sort((a, b) => a - b)
    const strips: [number, number][] = []
    for (let index = 1; index < crossings.length; index += 2) {
      if (crossings[index] - crossings[index - 1] > 1e-8) strips.push([crossings[index - 1], crossings[index]])
    }
    return strips
  })
}
