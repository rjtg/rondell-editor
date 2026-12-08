import { expect, it } from 'vitest'
import { fieldLayout } from './arc-label'
import { windowPose } from './assembly'
import { edgeGeometry, nodeRadius } from './graph-geometry'
import { groupBorders } from './group-borders'
import { labelAngle, windowLabelPose } from './label-orientation'
import { makeDisc, makeSegment, makeTrack, type InspectionWindow, type WindowGroup } from './model'

it('keeps tangents in the intended radial direction for every quadrant and field', () => {
  const track = makeTrack('track', 100, 'pattern')
  const segment = { ...makeSegment('segment'), text: 'Field A', fields: [{ id: 'b', label: 'Field B', value: '2', symbol: 'triangle' as const }] }
  for (const [x, y, angle] of [[0, -10, 0], [10, 0, 90], [0, 10, 180], [-10, 0, 270]]) {
    expect(labelAngle('inward', x, y, 42)).toBe(angle)
    expect(labelAngle('outward', x, y, 136)).toBe((angle + 180) % 360)
    const inner = fieldLayout({ ...track, labelOrientation: 'inward' }, segment, angle - 30, 60, 28, 147)
    const outer = fieldLayout({ ...track, labelOrientation: 'outward' }, segment, angle - 30, 60, 28, 147)
    expect(inner.map(mark => mark.direction)).toEqual([1, 1])
    expect(outer.map(mark => mark.direction)).toEqual([-1, -1])
    expect(outer.map(mark => mark.radius)).toEqual(inner.map(mark => mark.radius).reverse())
    expect(fieldLayout({ ...track, labelOrientation: 'inward' }, segment, angle - 30, 60, 82, 507)).toEqual(inner)
  }
  expect(labelAngle('outward', 0, 0, 78)).toBe(0)
  expect(labelAngle('inward', 0, 0, 222)).toBe(0)
  expect(labelAngle('upright', 1, 2, 90)).toBe(0)
  expect(labelAngle('follow', 1, 2, 90)).toBe(90)
})

it('takes the bearing from a nested label anchor in disc coordinates', () => {
  const disc = makeDisc('cover', 'Cover', 100, false)
  disc.groups.push({ id: 'group', name: 'Group', xMm: 10, yMm: -22, angleDeg: 90, widthMm: 20, heightMm: 10 })
  const window: InspectionWindow = { id: 'window', name: 'Window', groupId: 'group', xMm: 5, yMm: 10, angleDeg: 90,
    shape: { kind: 'circle', radiusMm: 2 }, labelOrientation: 'outward' }
  const pose = windowLabelPose(windowPose(disc, window))!
  expect(pose.x).toBeCloseTo(0)
  expect(pose.y).toBeCloseTo(-13.25)
  expect(pose.angle).toBeCloseTo(180)
  disc.initialAngleDeg = 37
  expect(windowLabelPose(windowPose(disc, window))).toEqual(pose)
})

it('fits styled borders within the same nominal frame and preserves the legacy stroke', () => {
  const group: WindowGroup = { id: 'a', name: 'Display A', xMm: 0, yMm: 0, angleDeg: 20, widthMm: 24, heightMm: 30 }
  expect(groupBorders(group)).toEqual([{ color: '#273542', widthMm: 0.5, width: 24, height: 30, radius: 1 }])
  const [outside, inside] = groupBorders({ ...group, borderSpacingMm: 0.8,
    borders: [{ color: '#111111', widthMm: 0.4 }, { color: '#222222', widthMm: 0.6 }] })
  expect(outside.width + outside.widthMm).toBeCloseTo(group.widthMm)
  expect((outside.width - outside.widthMm - inside.width - inside.widthMm) / 2).toBeCloseTo(0.8)
  expect(inside.color).toBe('#222222')
})

it('clips both reciprocal arrows to their node circles in rotated layouts', () => {
  const from = { id: 'a', name: 'Node A', xMm: 0, yMm: 0 }
  for (const [xMm, yMm] of [[20, 0], [0, 20], [-15, 20], [15, -20]]) {
    const to = { id: 'b', name: 'Node B', xMm, yMm }
    const arrow = edgeGeometry(from, to, true, true)!
    const reverse = edgeGeometry(to, from, true, true)!
    const tip = arrow.points![0]
    const returnTip = reverse.points![0]
    expect(Math.hypot(tip.x - xMm, tip.y - yMm)).toBeCloseTo(nodeRadius)
    expect(Math.hypot(returnTip.x, returnTip.y)).toBeCloseTo(nodeRadius)
    expect(Math.hypot(arrow.start.x, arrow.start.y)).toBeCloseTo(nodeRadius)
    const normal = (point: { x: number; y: number }) => (-yMm * point.x + xMm * point.y) / Math.hypot(xMm, yMm)
    expect(normal(tip)).toBeCloseTo(1)
    expect(normal(returnTip)).toBeCloseTo(-1)
  }
})
