import { angleDelta, normalizeAngle, polarPoint } from './geometry'
import { MAX_MANUAL_ANGLE, type Disc, type DocumentConfig } from './model'
import type { Edit, Selection } from './properties'
import { buildPreview, element, windowShape } from './render'
import { RotationSystem } from './rotation'

type Handle = 'diameter' | 'angle' | 'radius' | 'window'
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
    if (handle === 'angle') this.pause()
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
      case 'window': {
        const window = disc.windows.find(item => item.id === selection?.window) ?? disc.windows[0]
        if (window && this.drag) {
          window.xMm = Math.max(-canvasSize, Math.min(canvasSize, snap(window.xMm + point.x - this.drag.start.x, 1)))
          window.yMm = Math.max(-canvasSize, Math.min(canvasSize, snap(window.yMm + point.y - this.drag.start.y, 1)))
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
      this.edit(next => {
        const index = next.discs.findIndex(item => item.id === disc.id)
        if (index >= 0) next.discs[index] = disc
      }, true)
      return
    }
    if (!commit && drag) Object.assign(this.view, { x: drag.oldView.x, y: drag.oldView.y })
    this.draw()
    if (drag.handle === 'angle' && this.context) this.previewPose(this.context.config, this.context.rotation)
  }

  private draw(): void {
    if (!this.context) return
    const { selection, isolate } = this.context
    const draft = this.drag?.draft
    const document = this.context.config
    const config = draft ? { ...document, discs: document.discs.map(item => item.id === draft.id ? draft : item) } : document
    const rotation = this.drag?.handle === 'angle' && draft ? new RotationSystem(config.discs) : this.context.rotation
    const svg = buildPreview(config, isolate, rotation)
    const size = (config.canvasDiameterMm + 16) / this.view.zoom
    svg.setAttribute('viewBox', `${this.view.x - size / 2} ${this.view.y - size / 2} ${size} ${size}`)
    const disc = config.discs.find(item => item.id === selection.layer)
    if (disc && (isolate ? isolate === disc.id : disc.visible)) this.drawHandles(svg, disc, selection, size / 105, rotation.phase(disc.id, config.currentStep))
    this.svg = svg
    this.host.replaceChildren(svg)
    if (this.drag?.handle === 'angle' && draft) this.previewPose(config, rotation)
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
    const window = disc.windows.find(item => item.id === selection.window) ?? disc.windows[0]
    if (window) {
      group.append(windowShape(window, { fill: 'none', stroke: '#186b82', 'stroke-width': handleSize / 4, 'pointer-events': 'none' }))
      handle('window', 'Drag to position window', { x: window.xMm, y: window.yMm })
    }
    svg.append(group)
  }
}
