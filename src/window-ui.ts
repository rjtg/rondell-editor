import { assignPose, radialPosition, windowPose } from './assembly'
import { button, field, group, labelOptions, numeric, row, select, toggle } from './forms'
import { polarPoint } from './geometry'
import { defaultBorderSpacingMm, defaultGroupBorder, newId, type Disc, type DocumentConfig, type InspectionWindow, type WindowGroup } from './model'
import type { Selection } from './properties'

const shapes = [['rectangle', 'Rectangle'], ['circle', 'Circle'], ['sector', 'Annular sector']] as const
type EditDisc = (change: (draft: Disc) => void, structural?: boolean) => void

function defaultShape(kind: InspectionWindow['shape']['kind'], radius: number): InspectionWindow['shape'] {
  const size = Math.max(1, radius * 0.18)
  switch (kind) {
    case 'rectangle': return { kind, widthMm: size * 2, heightMm: size }
    case 'circle': return { kind, radiusMm: size }
    case 'sector': return { kind, innerMm: radius * 0.55, outerMm: radius * 0.92, sweepDeg: 25 }
  }
}

function polarFields(prefix: string, x: number, y: number, move: (x: number, y: number) => void) {
  const { radius, angle } = radialPosition(x, y)
  const set = (r: number, a: number) => {
    const point = polarPoint(0, 0, r, a)
    move(point.x, point.y)
  }
  return [
    numeric(`${prefix} radial position (mm)`, Number(radius.toFixed(5)), r => set(r, angle)),
    numeric(`${prefix} bearing (°)`, Number(angle.toFixed(5)), a => set(radius, a)),
  ]
}

export function windowControls(config: DocumentConfig, disc: Disc, selection: Selection, edit: EditDisc, refresh: () => void): HTMLElement[] {
  const targets = config.discs.filter(item => item.id !== disc.id)
  const selectedGroup = disc.groups.find(item => item.id === selection.group)
  const chooseGroup = (id: string) => {
    selection.group = id || undefined
    selection.window = disc.windows.find(item => item.groupId === selection.group)?.id
    refresh()
  }
  const groups = group('Display groups',
    select('Display group', selectedGroup?.id ?? '', [['', 'Ungrouped apertures'], ...disc.groups.map(item => [item.id, item.name] as const)], chooseGroup),
    button('Add display group', () => {
      const id = newId()
      selection.group = id
      selection.window = undefined
      edit(next => next.groups.push({
        id, name: `Display ${next.groups.length + 1}`, xMm: 0, yMm: -next.diameterMm * 0.3,
        angleDeg: 0, widthMm: 30, heightMm: 36,
      }), true)
    }),
  )
  if (selectedGroup) {
    const change = (apply: (next: WindowGroup) => void, structural = false) => edit(next => {
      const match = next.groups.find(item => item.id === selectedGroup.id)
      if (match) apply(match)
    }, structural)
    const borders = selectedGroup.borders ?? [defaultGroupBorder]
    const updateBorders = (apply: (next: NonNullable<WindowGroup['borders']>) => void, structural = false) => change(next => {
      next.borders ??= [{ ...defaultGroupBorder }]
      apply(next.borders)
    }, structural)
    const addBorder = button('Add border', () => updateBorders(next => next.push({ ...defaultGroupBorder }), true))
    addBorder.disabled = borders.length === 4
    const borderControls = group('Outline borders')
    borders.forEach((border, index) => {
      const label = `Border ${index + 1}`
      const remove = button(`Remove border ${index + 1}`, () => updateBorders(next => {
        next.splice(index, 1)
      }, true))
      remove.disabled = borders.length === 1
      borderControls.append(row(
        field(`${label} color`, border.color, value => updateBorders(next => { next[index].color = value }), 'color'),
        numeric(`${label} width (mm)`, border.widthMm, value => updateBorders(next => { next[index].widthMm = value })),
        remove,
      ))
    })
    borderControls.append(
      numeric('Border spacing (mm)', selectedGroup.borderSpacingMm ?? defaultBorderSpacingMm, value => change(next => {
        next.borderSpacingMm = value
      })),
      addBorder,
    )
    groups.append(
      field('Display label', selectedGroup.name, value => change(next => { next.name = value }, true)),
      toggle('Show label', selectedGroup.showLabel !== false, value => change(next => { next.showLabel = value })),
      select('Display label orientation', selectedGroup.labelOrientation ?? 'follow', labelOptions,
        value => change(next => { next.labelOrientation = value })),
      numeric('Group X (mm)', selectedGroup.xMm, value => change(next => { next.xMm = value }, true)),
      numeric('Group Y (mm)', selectedGroup.yMm, value => change(next => { next.yMm = value }, true)),
      ...polarFields('Group', selectedGroup.xMm, selectedGroup.yMm, (xMm, yMm) => change(next => Object.assign(next, { xMm, yMm }), true)),
      numeric('Group angle (°)', selectedGroup.angleDeg, value => change(next => { next.angleDeg = value })),
      numeric('Group width (mm)', selectedGroup.widthMm, value => change(next => { next.widthMm = value })),
      numeric('Group height (mm)', selectedGroup.heightMm, value => change(next => { next.heightMm = value })),
      borderControls,
      button('Delete display group', () => {
        selection.group = undefined
        edit(next => {
          for (const window of next.windows.filter(window => window.groupId === selectedGroup.id)) {
            const pose = windowPose(next, window)
            window.groupId = undefined
            assignPose(next, window, pose)
          }
          next.groups = next.groups.filter(item => item.id !== selectedGroup.id)
        }, true)
      }),
    )
  }
  const apertures = disc.windows.filter(window => window.groupId === selectedGroup?.id)
  const window = apertures.find(item => item.id === selection.window) ?? apertures[0]
  const windows = group('Inspection windows',
    select('Window', window?.id ?? '', apertures.map(item => [item.id, item.name]), id => { selection.window = id; refresh() }),
    button('Add window', () => {
      const id = newId()
      selection.window = id
      edit(next => next.windows.push({
        id, name: `Window ${next.windows.length + 1}`, targetId: selectedGroup ? undefined : targets[0]?.id,
        groupId: selectedGroup?.id, xMm: 0, yMm: selectedGroup ? (apertures.length ? 7 : -7) : -next.diameterMm * 0.35,
        angleDeg: 0, shape: selectedGroup ? { kind: 'rectangle', widthMm: 16, heightMm: 8 } : defaultShape('rectangle', next.diameterMm / 2),
      }), true)
    }),
  )
  if (!window) return [groups, windows]
  const pose = windowPose(disc, window)
  const target = targets.find(item => item.id === window.targetId)
  const track = target?.tracks.find(item => item.id === window.targetTrackId)
  const change = (apply: (draft: InspectionWindow, owner: Disc) => void, structural = false) => edit(next => {
    const match = next.windows.find(item => item.id === window.id)
    if (match) apply(match, next)
  }, structural)
  const resize = (axis: 'widthMm' | 'heightMm', value: number) => change(next => {
    if (next.shape.kind === 'rectangle') next.shape[axis] = value
  })
  const { shape } = window
  windows.append(
    field('Window name', window.name, value => change(next => { next.name = value }, true)),
    toggle('Show label', window.showLabel !== false, value => change(next => { next.showLabel = value })),
    select('Window label orientation', window.labelOrientation ?? 'follow', labelOptions,
      value => change(next => { next.labelOrientation = value })),
    select('Group membership', window.groupId ?? '', [['', 'Ungrouped'], ...disc.groups.map(item => [item.id, item.name] as const)], value => {
      selection.group = value || undefined
      change((next, owner) => {
        next.groupId = value || undefined
        assignPose(owner, next, pose)
      }, true)
    }),
    select('Target layer', window.targetId ?? '', [['', 'Actual stack'], ...targets.map(item => [item.id, item.name] as const)], value =>
      change(next => { next.targetId = value || undefined; next.targetTrackId = undefined }, true)),
    select('Target track', window.targetTrackId ?? '', [['', 'Any track'], ...(target?.tracks ?? []).map(item => [item.id, item.name] as const)],
      value => change(next => { next.targetTrackId = value || undefined }, true)),
    select('Window shape', shape.kind, shapes, value => change(next => {
      next.shape = defaultShape(value, selectedGroup ? 15 : disc.diameterMm / 2)
    }, true)),
    numeric('Window X (mm)', window.xMm, value => change(next => { next.xMm = value }, true)),
    numeric('Window Y (mm)', window.yMm, value => change(next => { next.yMm = value }, true)),
    ...polarFields('Window', pose.xMm, pose.yMm, (xMm, yMm) => change((next, owner) =>
      assignPose(owner, next, { ...pose, xMm, yMm }), true)),
    numeric('Window angle (°)', window.angleDeg, value => change(next => { next.angleDeg = value })),
  )
  if (shape.kind === 'rectangle') windows.append(
    numeric('Window width (mm)', shape.widthMm, value => resize('widthMm', value)),
    numeric('Window height (mm)', shape.heightMm, value => resize('heightMm', value)),
  )
  if (shape.kind === 'circle') windows.append(numeric('Window radius (mm)', shape.radiusMm, value => change(next => {
    if (next.shape.kind === 'circle') next.shape.radiusMm = value
  })))
  if (shape.kind === 'sector') windows.append(
    numeric('Window inner radius (mm)', shape.innerMm, value => change(next => { if (next.shape.kind === 'sector') next.shape.innerMm = value })),
    numeric('Window outer radius (mm)', shape.outerMm, value => change(next => { if (next.shape.kind === 'sector') next.shape.outerMm = value })),
    numeric('Window sweep (°)', shape.sweepDeg, value => change(next => { if (next.shape.kind === 'sector') next.shape.sweepDeg = value })),
  )
  if (track) windows.append(button('Fit aperture to target track', () => change((next, owner) => {
    const { angle } = radialPosition(pose.xMm, pose.yMm)
    const point = polarPoint(0, 0, track.radiusMm, angle)
    const pattern = config.patterns.find(item => item.id === track.patternId)!
    const sweep = pattern.uniform ? 360 / pattern.segments.length : Math.min(...pattern.segments.map(item => item.sweepDeg))
    const heightMm = track.widthMm * 0.65
    const widthMm = Math.max(0.01, Math.min(20, track.radiusMm * sweep * Math.PI / 360, 2 * heightMm))
    assignPose(owner, next, { ...pose, xMm: point.x, yMm: point.y, angleDeg: angle })
    next.shape = { kind: 'rectangle', widthMm, heightMm }
  }, true)))
  windows.append(button('Duplicate window', () => {
    const copy = { ...structuredClone(window), id: newId(), name: `${window.name.slice(0, 75)} copy` }
    selection.window = copy.id
    edit(next => next.windows.push(copy), true)
  }), button('Delete window', () => {
    selection.window = undefined
    edit(next => { next.windows = next.windows.filter(item => item.id !== window.id) }, true)
  }))
  return [groups, windows]
}
