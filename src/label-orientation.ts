import { radialPosition, rotatePoint } from './assembly'
import { normalizeAngle, polarPoint } from './geometry'
import type { InspectionWindow, LabelOrientation, TrackLabelOrientation, WindowGroup } from './model'

const labelHeight = 3.5
const labelCenterShift = -1
const estimatedWidth = (name: string) => name.length * 1.9

function radialDirection(mode: TrackLabelOrientation): 1 | -1 {
  return mode === 'outward' ? -1 : 1
}

export function curvedLabelDirection(mode: TrackLabelOrientation, center: number, initial: number, phase: number): 1 | -1 {
  if (mode === 'upright' || mode === 'upright-initial') {
    const bearing = normalizeAngle(center + (mode === 'upright' ? phase : initial))
    return bearing > 90 && bearing < 270 ? -1 : 1
  }
  return radialDirection(mode)
}

export function labelAngle(mode: LabelOrientation, x: number, y: number, objectAngle: number): number {
  if (mode === 'follow') return normalizeAngle(objectAngle)
  if (mode === 'upright' || Math.hypot(x, y) < 1e-9) return 0
  return normalizeAngle(radialPosition(x, y).angle + (radialDirection(mode) < 0 ? 180 : 0))
}

function placedLabel(
  object: { xMm: number; yMm: number; angleDeg: number },
  xMm: number, yMm: number, mode: LabelOrientation,
) {
  const offset = rotatePoint(xMm, yMm, object.angleDeg)
  const x = object.xMm + offset.x
  const y = object.yMm + offset.y
  return { x, y, angle: labelAngle(mode, x, y, object.angleDeg) }
}

export function groupLabelPose(group: WindowGroup) {
  if (group.showLabel === false) return undefined
  if (!group.labelOrientation) return placedLabel(group, 0, -group.heightMm / 2 - 1, 'follow')
  return exteriorLabel(group, group.labelOrientation, group.heightMm / 2, 0)
}

export function windowLabelPose(window: InspectionWindow) {
  if (window.showLabel === false) return undefined
  const { shape, labelOrientation = 'follow' } = window
  if (shape.kind === 'sector') return exteriorLabel(window, labelOrientation, shape.outerMm, shape.sweepDeg / 2)
  return exteriorLabel(window, labelOrientation, shape.kind === 'circle' ? shape.radiusMm : shape.heightMm / 2, 0)
}

function exteriorLabel(
  object: { name: string; xMm: number; yMm: number; angleDeg: number },
  mode: LabelOrientation, edge: number, bearing: number,
) {
  const halfWidth = estimatedWidth(object.name) / 2
  const atGap = (gap: number) => {
    const anchor = polarPoint(0, 0, edge + gap, bearing)
    return placedLabel(object, anchor.x, anchor.y, mode)
  }
  // The text box rotates around its baseline, which can move the closest corner.
  let gap = 1
  for (let attempt = 0; attempt < 8; attempt++) {
    const pose = atGap(gap)
    const tilt = (pose.angle - object.angleDeg - bearing) * Math.PI / 180
    const towardEdge = Math.cos(tilt)
    const needed = 1 + Math.abs(Math.sin(tilt)) * halfWidth +
      Math.abs(towardEdge) * labelHeight / 2 + towardEdge * labelCenterShift
    if (gap >= needed - 0.001) return pose
    gap = needed
  }
  return atGap(1 + Math.hypot(halfWidth, labelHeight / 2 - labelCenterShift))
}

export function labelInkBounds(name: string, { x, y, angle }: ReturnType<typeof placedLabel>) {
  const offset = rotatePoint(0, labelCenterShift, angle)
  return { xMm: x + offset.x, yMm: y + offset.y, angleDeg: angle, widthMm: estimatedWidth(name), heightMm: labelHeight }
}
