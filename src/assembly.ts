import { polarPoint } from './geometry'
import type { Disc, InspectionWindow, Pattern, Segment, Track } from './model'

export function rotatePoint(x: number, y: number, angle: number): { x: number; y: number } {
  const rad = angle * Math.PI / 180
  return { x: x * Math.cos(rad) - y * Math.sin(rad), y: x * Math.sin(rad) + y * Math.cos(rad) }
}

export function windowPose(disc: Disc, window: InspectionWindow): InspectionWindow {
  const group = disc.groups.find(item => item.id === window.groupId)
  if (!group) return window
  const point = rotatePoint(window.xMm, window.yMm, group.angleDeg)
  return { ...window, xMm: group.xMm + point.x, yMm: group.yMm + point.y, angleDeg: group.angleDeg + window.angleDeg }
}

export function trackBands(track: Track): { inner: number; outer: number } {
  return { inner: Math.max(0, track.radiusMm - track.widthMm / 2), outer: track.radiusMm + track.widthMm / 2 }
}

export function trackSegments(track: Track, pattern: Pattern) {
  let start = track.startDeg
  return pattern.segments.map((segment, index) => {
    const sweep = pattern.uniform ? 360 / pattern.segments.length : segment.sweepDeg
    const slice = { segment, start, sweep, label: `${track.name} · Segment ${index + 1}` }
    start += sweep
    return slice
  })
}

export function displayFields(segment: Segment) {
  return [
    { label: segment.text, value: segment.value === null ? '' : String(segment.value), symbol: segment.symbol },
    ...segment.fields,
  ].filter(field => field.label || field.value || field.symbol !== 'none')
}

export function fieldText(field: { label: string; value: string }): string {
  return [field.label, field.value].filter(Boolean).join(' · ')
}

export function radialPosition(x: number, y: number): { radius: number; angle: number } {
  return { radius: Math.hypot(x, y), angle: (Math.atan2(x, -y) * 180 / Math.PI + 360) % 360 }
}

export function snappedPosition(x: number, y: number, angleStep: number) {
  const { radius, angle } = radialPosition(x, y)
  return polarPoint(0, 0, Math.round(radius), Math.round(angle / angleStep) * angleStep)
}

export function stackElevation(discs: Disc[]) {
  let height = 0
  return discs.map(disc => {
    height += disc.spacingMm
    const base = height
    height += disc.thicknessMm
    return { disc, base, top: height }
  })
}

export function assignPose(disc: Disc, window: InspectionWindow, pose: InspectionWindow): void {
  const group = disc.groups.find(item => item.id === window.groupId)
  if (group) {
    const point = rotatePoint(pose.xMm - group.xMm, pose.yMm - group.yMm, -group.angleDeg)
    Object.assign(window, { xMm: point.x, yMm: point.y, angleDeg: pose.angleDeg - group.angleDeg })
  } else {
    Object.assign(window, { xMm: pose.xMm, yMm: pose.yMm, angleDeg: pose.angleDeg })
  }
}


export function stackWarnings(discs: Disc[]): string[] {
  const warnings: string[] = []
  discs.forEach((top, index) => {
    if (!top.visible || top.opacity === 0) return
    if (top.inkOpacity > 0) {
      top.tracks.forEach((track, i) => {
        if (top.tracks.slice(i + 1).some(other =>
          Math.abs(other.radiusMm - track.radiusMm) < (other.widthMm + track.widthMm) / 2)) {
          warnings.push(`${top.name} / ${track.name}: adjacent printed bands overlap.`)
        }
      })
    }
    for (const below of discs.slice(0, index)) {
      if (!below.visible || below.opacity === 0 || below.inkOpacity === 0) continue
      for (const track of below.tracks) {
        const { inner, outer } = trackBands(track)
        if (top.substrate === 'opaque' && inner < top.diameterMm / 2) {
          warnings.push(`${top.name}: opaque substrate covers ${below.name} / ${track.name} where the sheet is uncut.`)
        } else if (top.inkOpacity > 0 && top.tracks.some(band => {
          const extent = trackBands(band)
          return extent.inner < outer && extent.outer > inner
        })) {
          warnings.push(`${top.name}: overlapping artwork can occlude ${below.name} / ${track.name}.`)
        }
      }
    }
  })
  return warnings
}

export function fieldLayout(track: Track, segment: Segment, sweep: number) {
  const fields = displayFields(segment)
  const available = Math.min(track.widthMm, track.radiusMm * Math.PI * Math.min(sweep, 180) / 180)
  const line = Math.min(7, available * 0.8 / Math.max(1, fields.length))
  return fields.map((field, index) => {
    const text = fieldText(field)
    const hasSymbol = field.symbol !== 'none'
    const y = (index - (fields.length - 1) / 2) * line
    const fontSize = Math.min(line * 0.75, available * 0.65 / Math.max(1, text.length * 0.65))
    const textWidth = Math.max(0.01, fontSize * text.length * 0.65)
    const symbolX = text ? -available * 0.36 : 0
    const textX = hasSymbol ? available * 0.09 : 0
    const boxes = []
    if (text) boxes.push({ x: textX, y, width: textWidth, height: fontSize * 1.15 })
    if (hasSymbol) boxes.push({ x: symbolX, y, width: line, height: line })
    return { field, text, y, line, fontSize, textWidth, textX, symbolX, boxes, legible: (!text || fontSize >= 1.2) && (!hasSymbol || line >= 1.2) }
  })
}
