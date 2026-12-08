import { assignPose, rotatePoint, snappedPosition, windowPose } from './assembly'
import { angleDelta, normalizeAngle, polarPoint } from './geometry'
import { MAX_MANUAL_ANGLE, MAX_STEP, type Disc, type DocumentConfig } from './model'
import type { Edit, Selection } from './properties'
import { buildPreview, element, windowShape, type AssemblyView } from './render'
import { RotationSystem } from './rotation'

type Handle = 'diameter' | 'angle' | 'radius' | 'window' | 'window-size' | 'window-angle' | 'group' | 'group-angle' | 'group-size'
type Point = { x: number; y: number }

function bearing(point: Point): number {
  return Math.atan2(point.x, -point.y) * 180 / Math.PI
}

interface Drag {
  pointerId: number
  start: Point
  handle?: Handle
  layer: string
  oldView: Point
  previousBearing: number
  accumulated: number
  draft?: Disc
}

export class Canvas {
  private view = { x: 0, y: 0, zoom: 1 }
  private context?: { config: DocumentConfig; selection: Selection; rotation: RotationSystem; isolate?: string }
  private drag?: Drag
  snap = true
  angleSnapDeg = 5
  assemblyView: AssemblyView = 'assembled'
  private svg?: SVGSVGElement

  constructor(
    private host: HTMLElement,
    private edit: Edit,
    private selectLayer: (layer: string, track?: string, segment?: string) => void,
    private pause: () => void,
    private previewPose: (config: DocumentConfig, rotation: RotationSystem) => void,
  ) {
    host.addEventListener('pointerdown', event => this.pointerDown(event))
    host.addEventListener('pointermove', event => this.pointerMove(event))
    host.addEventListener('pointerup', event => this.finishDrag(event, true))
    host.addEventListener('pointercancel', event => this.finishDrag(event, false))
    host.addEventListener('lostpointercapture', event => this.finishDrag(event, false))
    host.addEventListener('wheel', event => {
      event.preventDefault()
      this.zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, this.point(event))
    }, { passive: false })
  }

  reset(): void {
    this.view = { x: 0, y: 0, zoom: 1 }
    this.draw()
  }

  zoom(factor: number, anchor: Point = this.view): void {
    const before = this.view.zoom
    const zoom = Math.max(0.25, Math.min(20, before * factor))
    this.view = {
      zoom, x: anchor.x + (this.view.x - anchor.x) * before / zoom,
      y: anchor.y + (this.view.y - anchor.y) * before / zoom,
    }
    this.draw()
  }

  show(config: DocumentConfig, selection: Selection, rotation: RotationSystem, isolate?: string): void {
    if (this.drag?.handle && (selection.layer !== this.drag.layer ||
      config.discs !== this.context?.config.discs || config.currentStep !== this.context?.config.currentStep)) {
      this.drag = undefined
    }
    this.context = { config, selection, rotation, isolate }
    this.draw()
  }

  highlightSegment(): void {
    if (!this.svg || !this.context) return
    const { config, selection } = this.context
    this.svg.querySelector('[data-active-segment]')?.removeAttribute('data-active-segment')
    if (!selection.segment) return
    const track = selection.track ?? config.discs.find(disc => disc.id === selection.layer)?.tracks[0]?.id
    if (!track) return
    this.svg.querySelector(
      `[data-layer="${selection.layer}"] [data-track="${track}"] [data-segment="${selection.segment}"]`,
    )?.setAttribute('data-active-segment', '')
  }

  private point(event: PointerEvent | WheelEvent): Point {
    const screen = this.svg?.getScreenCTM()
    if (!screen) return { x: 0, y: 0 }
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(screen.inverse())
  }

  private pointerDown(event: PointerEvent): void {
    if (event.button !== 0 || !this.context || this.drag) return
    const target = event.target as Element
    const handle = target.getAttribute('data-handle') as Handle | null
    const layer = target.closest('[data-layer]')?.getAttribute('data-layer')
    if (!handle && layer && !event.shiftKey) {
      this.selectLayer(layer, target.closest('[data-track]')?.getAttribute('data-track') ?? undefined,
        target.closest('[data-segment]')?.getAttribute('data-segment') ?? undefined)
      return
    }
    const start = this.point(event)
    if (handle) this.pause()
    this.drag = {
      pointerId: event.pointerId, start, handle: handle ?? undefined, oldView: { ...this.view },
      layer: this.context.selection.layer, previousBearing: bearing(start), accumulated: 0,
    }
    this.host.setPointerCapture(event.pointerId)
    event.preventDefault()
  }

  private pointerMove(event: PointerEvent): void {
    if (this.drag?.pointerId !== event.pointerId || !this.context) return
    const point = this.point(event)
    const { handle } = this.drag
    if (!handle) {
      this.view.x += this.drag.start.x - point.x
      this.view.y += this.drag.start.y - point.y
      this.draw()
      return
    }
    const disc = this.context.config.discs.find(item => item.id === this.drag?.layer)
    if (!disc) return
    if (handle === 'angle') {
      if (Math.hypot(point.x, point.y) < disc.diameterMm * 0.05) return
      this.drag.draft = this.rotatedDisc(disc, point, this.drag)
    } else {
      const draft = structuredClone(disc)
      this.moveHandle(draft, handle, point, this.context.config.canvasDiameterMm)
      this.drag.draft = draft
    }
    this.draw()
  }

  private rotatedDisc(disc: Disc, point: Point, drag: Drag): Disc {
    const current = bearing(point)
    drag.accumulated += angleDelta(drag.previousBearing, current)
    drag.previousBearing = current
    const snap = (value: number) => this.snap
      ? Math.round(value / this.angleSnapDeg) * this.angleSnapDeg
      : value
    if (disc.rotation.mode === 'stationary') {
      return { ...disc, initialAngleDeg: normalizeAngle(snap(disc.initialAngleDeg + drag.accumulated)) }
    }
    const context = this.context!
    const rotation = context.rotation
    const rootId = rotation.details(disc.id).rootId
    const root = context.config.discs.find(item => item.id === rootId)!
    if (root.rotation.mode === 'indexed') {
      const delta = rotation.driverDelta(disc.id, drag.accumulated)
      const indexOffset = root.rotation.indexOffset + delta * root.rotation.detents / (360 * root.rotation.direction)
      return { ...root, rotation: { ...root.rotation, indexOffset } }
    }
    if (root.rotation.mode !== 'independent') return root
    const delta = rotation.driverDelta(disc.id, snap(drag.accumulated))
    const offset = root.rotation.manualAngleDeg + delta
    const manualAngleDeg = Math.min(MAX_MANUAL_ANGLE, Math.max(-MAX_MANUAL_ANGLE, offset))
    return { ...root, rotation: { ...root.rotation, manualAngleDeg } }
  }

  private moveHandle(disc: Disc, handle: Exclude<Handle, 'angle'>, point: Point, canvasSize: number): void {
    const snap = (value: number, interval: number) => this.snap ? Math.round(value / interval) * interval : Number(value.toFixed(4))
    const selection = this.context?.selection
    const radius = Math.hypot(point.x, point.y)
    switch (handle) {
      case 'diameter': {
        const needed = Math.max(10, ...disc.tracks.map(track => track.radiusMm * 2 + track.widthMm))
        const delta = point.x - (this.drag?.start.x ?? point.x)
        disc.diameterMm = Math.min(canvasSize, Math.max(needed, snap(disc.diameterMm + 2 * delta, 1)))
        break
      }
      case 'radius': {
        const track = disc.tracks.find(item => item.id === selection?.track) ?? disc.tracks[0]
        if (track) track.radiusMm = Math.max(0.01, track.widthMm / 2, Math.min(disc.diameterMm / 2 - track.widthMm / 2, snap(radius, 1)))
        break
      }
      case 'window':
      case 'window-angle':
      case 'window-size': {
        const window = disc.windows.find(item => item.id === selection?.window) ??
          disc.windows.find(item => item.groupId === selection?.group)
        if (!window || !this.drag) break
        const world = windowPose(disc, window)
        const relative = { x: point.x - world.xMm, y: point.y - world.yMm }
        if (handle === 'window') {
          const x = world.xMm + point.x - this.drag.start.x
          const y = world.yMm + point.y - this.drag.start.y
          // Keep established Cartesian snapping for standalone windows, and snap grouped apertures to the assembly grid.
          const move = this.snap && window.groupId ? snappedPosition(x, y, this.angleSnapDeg) : { x: snap(x, 1), y: snap(y, 1) }
          assignPose(disc, window, {
            ...world, xMm: Math.max(-canvasSize, Math.min(canvasSize, move.x)), yMm: Math.max(-canvasSize, Math.min(canvasSize, move.y)),
          })
        } else if (handle === 'window-angle') {
          window.angleDeg = normalizeAngle(snap(bearing(relative), this.angleSnapDeg) - (world.angleDeg - window.angleDeg))
        } else {
          const local = rotatePoint(relative.x, relative.y, -world.angleDeg)
          const shape = window.shape
          if (shape.kind === 'rectangle') {
            shape.widthMm = Math.max(0.01, Math.min(canvasSize * 2, snap(Math.abs(local.x) * 2, 1)))
            shape.heightMm = Math.max(0.01, Math.min(canvasSize * 2, snap(Math.abs(local.y) * 2, 1)))
          } else if (shape.kind === 'circle') {
            shape.radiusMm = Math.max(0.01, Math.min(canvasSize, snap(Math.hypot(local.x, local.y), 1)))
          } else {
            shape.outerMm = Math.max(shape.innerMm + 0.01, Math.min(canvasSize, snap(Math.hypot(local.x, local.y), 1)))
          }
        }
        break
      }
      case 'group':
      case 'group-angle':
      case 'group-size': {
        const group = disc.groups.find(item => item.id === selection?.group)
        if (!group || !this.drag) break
        if (handle === 'group') {
          const x = group.xMm + point.x - this.drag.start.x
          const y = group.yMm + point.y - this.drag.start.y
          const move = this.snap ? snappedPosition(x, y, this.angleSnapDeg) : { x, y }
          group.xMm = Math.max(-canvasSize, Math.min(canvasSize, move.x))
          group.yMm = Math.max(-canvasSize, Math.min(canvasSize, move.y))
        } else if (handle === 'group-angle') {
          group.angleDeg = snap(bearing({ x: point.x - group.xMm, y: point.y - group.yMm }), this.angleSnapDeg)
        } else {
          const local = rotatePoint(point.x - group.xMm, point.y - group.yMm, -group.angleDeg)
          group.widthMm = Math.max(0.01, Math.min(canvasSize * 2, snap(Math.abs(local.x) * 2, 1)))
          group.heightMm = Math.max(0.01, Math.min(canvasSize * 2, snap(Math.abs(local.y) * 2, 1)))
        }
        break
      }
    }
  }

  private finishDrag(event: PointerEvent, commit: boolean): void {
    const drag = this.drag
    if (drag?.pointerId !== event.pointerId) return
    this.drag = undefined
    if (commit && drag?.draft) {
      const disc = drag.draft
      if (disc.rotation.mode === 'indexed') {
        disc.rotation.indexOffset = Math.max(-MAX_STEP, Math.min(MAX_STEP, Math.round(disc.rotation.indexOffset)))
      }
      this.edit(next => {
        const index = next.discs.findIndex(item => item.id === disc.id)
        if (index >= 0) next.discs[index] = disc
      }, true)
      return
    }
    if (!commit && drag) Object.assign(this.view, { x: drag.oldView.x, y: drag.oldView.y })
    this.draw()
    if (drag.handle && this.context) this.previewPose(this.context.config, this.context.rotation)
  }

  private draw(): void {
    if (!this.context) return
    const { selection, isolate } = this.context
    const draft = this.drag?.draft
    const document = this.context.config
    const config = draft ? { ...document, discs: document.discs.map(item => item.id === draft.id ? draft : item) } : document
    const rotation = this.drag?.handle === 'angle' && draft ? new RotationSystem(config.discs) : this.context.rotation
    const mode = isolate ? 'assembled' : this.assemblyView
    const svg = buildPreview(config, isolate, rotation, mode)
    const size = (config.canvasDiameterMm * (mode === 'exploded' ? 1.8 : 1) + 16) / this.view.zoom
    svg.setAttribute('viewBox', `${this.view.x - size / 2} ${this.view.y - size / 2} ${size} ${size}`)
    const disc = config.discs.find(item => item.id === selection.layer)
    if (mode !== 'exploded' && disc && (isolate ? isolate === disc.id : disc.visible)) this.drawHandles(svg, disc, selection, size / 105, rotation.phase(disc.id, config.currentStep))
    this.svg = svg
    this.host.replaceChildren(svg)
    this.highlightSegment()
    if (this.drag?.handle && draft) this.previewPose(config, rotation)
  }

  private drawHandles(svg: SVGSVGElement, disc: Disc, selection: Selection, handleSize: number, phase: number): void {
    const group = element('g', { 'aria-label': 'Editing handles' })
    const handle = (name: Handle, caption: string, point: Point) => {
      const node = element('circle', {
        cx: point.x, cy: point.y, r: handleSize, fill: '#f9fcff', stroke: '#186b82',
        'stroke-width': handleSize / 3, 'data-handle': name, 'aria-label': caption,
      })
      const title = element('title')
      title.textContent = caption
      node.append(title)
      group.append(node)
    }
    group.append(element('circle', {
      r: disc.diameterMm / 2, fill: 'none', stroke: '#186b82',
      'stroke-width': handleSize / 5, 'pointer-events': 'none',
    }))
    handle('diameter', 'Drag horizontally to resize disc', { x: Math.max(0, disc.diameterMm / 2 - 2.5 * handleSize), y: 0 })
    handle('angle', disc.rotation.mode === 'stationary' ? 'Drag to set initial angle' : 'Drag to rotate',
      polarPoint(0, 0, disc.diameterMm / 2, phase))
    const track = disc.tracks.find(item => item.id === selection.track) ?? disc.tracks[0]
    if (track) handle('radius', 'Drag to move track radially', { x: -track.radiusMm, y: 0 })
    const display = disc.groups.find(item => item.id === selection.group)
    if (display) {
      const at = (x: number, y: number) => {
        const point = rotatePoint(x, y, display.angleDeg)
        return { x: display.xMm + point.x, y: display.yMm + point.y }
      }
      handle('group', 'Move display group', at(-display.widthMm / 2 - handleSize * 2, 0))
      handle('group-angle', 'Rotate display group', at(0, -display.heightMm / 2 - handleSize * 5))
      handle('group-size', 'Resize display outline', at(display.widthMm / 2, display.heightMm / 2))
    }
    const selected = disc.windows.find(item => item.id === selection.window) ?? disc.windows.find(item => item.groupId === display?.id)
    if (selected) {
      const window = windowPose(disc, selected)
      group.append(windowShape(window, { fill: 'none', stroke: '#186b82', 'stroke-width': handleSize / 4, 'pointer-events': 'none' }))
      const at = (x: number, y: number) => {
        const point = rotatePoint(x, y, window.angleDeg)
        return { x: window.xMm + point.x, y: window.yMm + point.y }
      }
      const { shape } = window
      const extent = shape.kind === 'rectangle' ? shape.heightMm / 2 : shape.kind === 'circle' ? shape.radiusMm : shape.outerMm
      const resize = shape.kind === 'rectangle' ? at(shape.widthMm / 2, shape.heightMm / 2) : at(extent, 0)
      const left = shape.kind === 'rectangle' ? shape.widthMm / 2 : extent
      handle('window', 'Drag to position window', at(-left - handleSize * 2, 0))
      handle('window-size', 'Resize aperture', resize)
      if (shape.kind !== 'circle') handle('window-angle', 'Rotate aperture', at(0, -extent - handleSize * 2))
    }
    svg.append(group)
  }
}
