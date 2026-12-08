import { displayFields, fieldText } from './assembly'
import { normalizeAngle, polarPoint } from './geometry'
import type { Segment, Track } from './model'

const radians = Math.PI / 180

export function letteringDirection(track: Track, center: number, initialAngle: number): 1 | -1 {
  // Along the counterclockwise tangent, glyph tops point toward the disc center.
  if (track.labelOrientation === 'outward') return -1
  const bearing = normalizeAngle(center + initialAngle)
  return track.labelOrientation === 'upright' && bearing > 90 && bearing < 270 ? -1 : 1
}

export function letteringArc(radius: number, start: number, sweep: number, direction: 1 | -1): string {
  const from = direction > 0 ? start : start + sweep
  const p = polarPoint(0, 0, radius, from)
  const flag = direction > 0 ? 1 : 0
  const arc = (delta: number, large: number) => {
    const point = polarPoint(0, 0, radius, from + direction * delta)
    return `A ${radius} ${radius} 0 ${large} ${flag} ${point.x} ${point.y}`
  }
  return `M ${p.x} ${p.y} ${sweep >= 360 - 1e-9 ? `${arc(180, 0)} ${arc(360, 0)}` : arc(sweep, sweep > 180 ? 1 : 0)}`
}

export function fieldLayout(track: Track, segment: Segment, start: number, sweep: number, initialAngle: number) {
  const fields = displayFields(segment)
  const center = start + sweep / 2
  const direction = letteringDirection(track, center, initialAngle)
  const available = Math.min(track.widthMm, track.radiusMm * radians * Math.min(sweep, 180))
  const line = Math.min(7, available * 0.8 / Math.max(1, fields.length))
  return fields.map((field, index) => {
    const text = fieldText(field)
    const hasSymbol = field.symbol !== 'none'
    const y = (index - (fields.length - 1) / 2) * line
    // From outside the disc, outward-facing rows read from inner to outer radius.
    const radius = track.radiusMm + (track.labelOrientation === 'outward' ? y : -y)
    const span = Math.min(available, radius * sweep * radians)
    const fontSize = Math.min(line * 0.75, span * 0.65 / Math.max(1, text.length * 0.65))
    const textWidth = Math.max(1e-6, fontSize * text.length * 0.65)
    const angleAt = (distance: number) => center + direction * distance / (radius * radians)
    const textX = hasSymbol ? span * 0.09 : 0
    const symbolAngle = angleAt(text ? -span * 0.36 : 0)
    const boxes: { inner: number; outer: number; start: number; sweep: number }[] = []
    const box = (angle: number, width: number, height: number) => {
      const inner = Math.max(1e-6, radius - height / 2)
      const angular = Math.min(360, width / (inner * radians))
      return { inner, outer: radius + height / 2, start: angle - angular / 2, sweep: angular }
    }
    if (text) boxes.push(box(angleAt(textX), textWidth, fontSize * 1.15))
    if (hasSymbol) boxes.push(box(symbolAngle, Math.min(line, span), line))
    return {
      field, text, line, fontSize, textWidth, radius, direction, symbolAngle, boxes,
      textOffset: radius * sweep * radians / 2 + textX,
      legible: (!text || fontSize >= 1.2) && (!hasSymbol || Math.min(line, span) >= 1.2),
    }
  })
}

export function compressedLabels(track: Track, slices: { segment: Segment; start: number; sweep: number }[], initialAngle: number): number {
  return slices.filter(slice => fieldLayout(track, slice.segment, slice.start, slice.sweep, initialAngle).some(mark => !mark.legible)).length
}
