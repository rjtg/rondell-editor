import { displayFields, fieldText, trackBands } from './assembly'
import { polarPoint } from './geometry'
import { curvedLabelDirection } from './label-orientation'
import type { Segment, Track } from './model'

const radians = Math.PI / 180
const epsilon = 1e-9

interface LabelSlot {
  segment: Segment
  start: number
  sweep: number
}

export function trackLabelSlots(track: Track, slices: LabelSlot[]) {
  const placement = track.labelPlacement
  if (placement?.mode !== 'grid') return slices.map((slot, sliceIndex) => ({ ...slot, sliceIndex }))
  const pitch = 360 / placement.count
  let first = ((placement.phaseDeg % pitch) + pitch) % pitch
  if (first < epsilon || pitch - first < epsilon) first = 0
  const slots: (LabelSlot & { sliceIndex: number })[] = []
  let sliceIndex = 0
  for (let index = 0; index < placement.count; index++) {
    const center = track.startDeg + first + pitch * index
    // A boundary belongs to the clockwise sector. Positions past the last sector fall in the gap.
    while (sliceIndex < slices.length && center >= slices[sliceIndex].start + slices[sliceIndex].sweep - epsilon) sliceIndex++
    if (sliceIndex === slices.length) break
    slots.push({ segment: slices[sliceIndex].segment, start: center - pitch / 2, sweep: pitch, sliceIndex })
  }
  return slots
}

export function letteringDirection(track: Track, center: number, initialAngle: number, phase = initialAngle): 1 | -1 {
  return curvedLabelDirection(track.labelOrientation, center, initialAngle, phase)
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

export function fieldLayout(track: Track, segment: Segment, start: number, sweep: number, initialAngle: number, phase = initialAngle) {
  const fields = displayFields(segment)
  const center = start + sweep / 2
  const direction = letteringDirection(track, center, initialAngle, phase)
  const available = Math.min(track.widthMm, track.radiusMm * radians * Math.min(sweep, 180))
  const fixedSize = track.labelFont?.mode === 'fixed' ? track.labelFont.sizeMm : undefined
  const line = fixedSize === undefined ? Math.min(7, available * 0.8 / Math.max(1, fields.length)) : fixedSize * 1.35
  const outwardRows = track.labelOrientation === 'outward' || (track.labelOrientation === 'upright' && direction < 0)
  // Keep every fixed-size row on a positive radius, even if a very small track cannot fit the block.
  const rowCenter = fixedSize === undefined ? track.radiusMm :
    Math.max(track.radiusMm, line * (fields.length - 1) / 2 + fixedSize * 0.6)
  return fields.map((field, index) => {
    const text = fieldText(field)
    const hasSymbol = field.symbol !== 'none'
    const y = (index - (fields.length - 1) / 2) * line
    // From outside the disc, outward-facing rows read from inner to outer radius.
    const radius = rowCenter + (outwardRows ? y : -y)
    const span = Math.min(available, radius * sweep * radians)
    const fontSize = fixedSize ?? Math.min(line * 0.75, span * 0.65 / Math.max(1, text.length * 0.65))
    const textWidth = Math.max(1e-6, fontSize * text.length * 0.65)
    const angleAt = (distance: number) => center + direction * distance / (radius * radians)
    const symbolInk = fixedSize === undefined ? Math.min(line, span) : line
    const separation = fixedSize === undefined ? undefined : symbolInk + fontSize * 0.3
    const textX = hasSymbol ? separation === undefined ? span * 0.09 : separation / 2 : 0
    const symbolAngle = angleAt(text ? (separation === undefined ? -span * 0.36 : -(textWidth + fontSize * 0.3) / 2) : 0)
    const boxes: { inner: number; outer: number; start: number; sweep: number }[] = []
    const box = (angle: number, width: number, height: number) => {
      const inner = Math.max(1e-6, radius - height / 2)
      const angular = Math.min(360, width / ((fixedSize === undefined ? inner : radius) * radians))
      return { inner, outer: radius + height / 2, start: angle - angular / 2, sweep: angular }
    }
    if (text) boxes.push(box(angleAt(textX), textWidth, fontSize * 1.15))
    if (hasSymbol) boxes.push(box(symbolAngle, symbolInk, line))
    const textSweep = (textWidth + 2 * Math.abs(textX)) / (radius * radians)
    const arcSweep = fixedSize === undefined ? sweep : Math.min(360, Math.max(sweep, textSweep + epsilon))
    return {
      field, text, line, fontSize, textWidth, radius, direction, symbolAngle, boxes,
      arcStart: arcSweep === sweep ? start : center - arcSweep / 2, arcSweep,
      textOffset: radius * arcSweep * radians / 2 + textX,
      legible: (!text || fontSize >= 1.2 && (fixedSize === undefined || textSweep < 360)) && (!hasSymbol || symbolInk >= 1.2),
    }
  })
}

export function compressedLabels(track: Track, slices: { segment: Segment; start: number; sweep: number }[], initialAngle: number): number {
  return trackLabelSlots(track, slices)
    .filter(slot => fieldLayout(track, slot.segment, slot.start, slot.sweep, initialAngle).some(mark => !mark.legible)).length
}

export function fixedLabelOverflow(track: Track, slices: LabelSlot[], initialAngle: number) {
  const { inner, outer } = trackBands(track)
  let radial = false
  let angular = false
  for (const slot of trackLabelSlots(track, slices)) {
    const phases = track.labelOrientation === 'upright' ? [initialAngle, initialAngle + 180] : [initialAngle]
    for (const phase of phases) for (const mark of fieldLayout(track, slot.segment, slot.start, slot.sweep, initialAngle, phase)) {
      for (const box of mark.boxes) {
        radial ||= box.inner < inner - epsilon || box.outer > outer + epsilon
        angular ||= box.start < slot.start - epsilon || box.start + box.sweep > slot.start + slot.sweep + epsilon
      }
    }
  }
  return { radial, angular }
}
