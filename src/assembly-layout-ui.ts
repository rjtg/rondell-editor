import { applyAssemblyPlan, distributeAssembly, fitTrackDiameter, outerTrackEdge, orderTracks, layoutWarnings, trackKey, type AssemblyPlan, type LayoutOrder, type TrackRef } from './assembly-layout'
import { button, group, row, select, toggle } from './forms'
import { layoutAction, liveNumber, mm, previewBands } from './layout-preview'
import type { Disc, DocumentConfig } from './model'
import type { Edit } from './properties'

function statusOutput(): HTMLOutputElement {
  const output = document.createElement('output')
  output.setAttribute('aria-live', 'polite')
  return output
}

function showWarnings(host: HTMLElement, warnings: string[]): void {
  host.replaceChildren(...warnings.map(message => {
    const item = document.createElement('li')
    item.textContent = message
    return item
  }))
  host.hidden = !warnings.length
}

function fitControls(config: DocumentConfig, disc: Disc, edit: Edit, close: () => void): HTMLElement {
  const panel = document.createElement('div')
  panel.className = 'layout-form'
  const output = statusOutput()
  const warnings = document.createElement('ul')
  const preview = document.createElement('div')
  preview.className = 'layout-preview'
  let diameter: number | undefined
  const apply = button('Apply fitted diameter', () => {
    if (diameter === undefined) return
    const result = diameter
    close()
    edit(next => { next.discs.find(item => item.id === disc.id)!.diameterMm = result }, true)
  })
  function update(edge: number): void {
    preview.replaceChildren()
    showWarnings(warnings, [])
    try {
      diameter = fitTrackDiameter(disc, edge, config.canvasDiameterMm)
      const trial = config.discs.map(item => item.id === disc.id ? { ...item, diameterMm: diameter! } : item)
      output.textContent = `Outermost track edge ${mm(outerTrackEdge(disc.tracks))} mm. Proposed diameter ${mm(diameter)} mm. Current diameter ${mm(disc.diameterMm)} mm.`
      preview.append(previewBands(diameter / 2, disc.tracks, [disc.diameterMm / 2, diameter / 2]))
      showWarnings(warnings, layoutWarnings(config, trial, new Set([disc.id])))
    } catch (error) {
      diameter = undefined
      output.textContent = error instanceof Error ? error.message : 'Invalid disc size.'
    }
    apply.disabled = diameter === undefined
  }
  panel.append(liveNumber('Edge clearance (mm)', 5, update), output, preview, warnings, apply)
  update(5)
  return panel
}

export function fitAction(current: () => DocumentConfig, discId: string, edit: Edit): HTMLElement {
  const hasTracks = current().discs.some(disc => disc.id === discId && disc.tracks.length)
  return layoutAction('Fit disc to tracks', close => {
    const config = current()
    return fitControls(config, config.discs.find(disc => disc.id === discId)!, edit, close)
  }, !hasTracks)
}

function assemblyControls(config: DocumentConfig, edit: Edit, close: () => void): HTMLElement {
  const panel = document.createElement('div')
  panel.className = 'layout-form'
  const included = config.discs.filter(disc => disc.tracks.length)
  const byId = new Map(included.map(disc => [disc.id, disc]))
  const output = statusOutput()
  const warnings = document.createElement('ul')
  const preview = document.createElement('div')
  preview.className = 'layout-preview'
  const list = document.createElement('ol')
  list.className = 'layout-order'
  list.setAttribute('aria-label', 'Track order from inside to outside')
  const diameterList = document.createElement('ul')
  const bounds = Math.min(config.canvasDiameterMm / 2, ...included.map(disc => disc.diameterMm / 2))
  let inner = Math.min(20, bounds / 5)
  let outer = bounds
  let gap = 0
  let edge = 0
  let enlarge = false
  let order: LayoutOrder = 'alternating'
  let selected = orderTracks(config.discs, included.flatMap(disc => disc.tracks.map(track => ({ discId: disc.id, trackId: track.id }))), order)
  let plan: AssemblyPlan | undefined

  const apply = button('Apply cross-layer layout', () => {
    if (!plan) return
    const result = plan
    close()
    edit(next => applyAssemblyPlan(next, result), true)
  })

  function move(track: TrackRef, delta: number): void {
    const index = selected.findIndex(item => trackKey(item) === trackKey(track))
    const [item] = selected.splice(index, 1)
    selected.splice(index + delta, 0, item)
    update()
    list.querySelector<HTMLButtonElement>(`[data-move="${trackKey(track)}/${delta}"]`)?.focus()
  }

  function update(): void {
    const sequence = orderTracks(config.discs, selected, order)
    preview.replaceChildren()
    list.replaceChildren()
    diameterList.replaceChildren()
    showWarnings(warnings, [])
    try {
      plan = distributeAssembly(config, selected, order, inner, outer, gap, edge, enlarge)
      output.textContent = `${plan.assignments.length} tracks, each ${mm(plan.assignments[0].widthMm)} mm wide.`
      const edges = [...plan.diameters.values()].map(value => value / 2)
      const bands = plan.assignments.map(band => ({ ...band, colorIndex: included.findIndex(disc => disc.id === band.discId) }))
      const radius = Math.max(...edges)
      preview.append(previewBands(radius, bands, edges))
      diameterList.replaceChildren(...[...plan.diameters].map(([id, diameter]) => {
        const disc = byId.get(id)!
        const item = document.createElement('li')
        item.textContent = `${disc.name}: diameter ${mm(diameter)} mm${diameter === disc.diameterMm ? '' : ` (was ${mm(disc.diameterMm)} mm)`}`
        return item
      }))
      showWarnings(warnings, plan.warnings)
    } catch (error) {
      plan = undefined
      output.textContent = error instanceof Error ? error.message : 'Invalid assembly layout.'
    }
    for (const [index, track] of sequence.entries()) {
      const disc = byId.get(track.discId)!
      const name = disc.tracks.find(item => item.id === track.trackId)!.name
      const center = plan?.assignments[index]?.radiusMm
      const item = document.createElement('li')
      item.textContent = `${disc.name} / ${name}${center === undefined ? '' : ` · center ${mm(center)} mm`}`
      if (order === 'custom') {
        const inward = button('Move inward', () => move(track, -1))
        const outward = button('Move outward', () => move(track, 1))
        inward.dataset.move = `${trackKey(track)}/-1`
        outward.dataset.move = `${trackKey(track)}/1`
        inward.disabled = index === 0
        outward.disabled = index === sequence.length - 1
        item.append(row(inward, outward))
      }
      list.append(item)
    }
    apply.disabled = !plan
  }

  const choices = document.createElement('div')
  choices.className = 'layout-track-selection'
  choices.append(...included.map(disc => group(disc.name, ...disc.tracks.map(track => {
    const ref = { discId: disc.id, trackId: track.id }
    return toggle(`Include ${disc.name} / ${track.name}`, true, include => {
      selected = include ? [...selected, ref] : selected.filter(item => trackKey(item) !== trackKey(ref))
      update()
    })
  }))))
  const numbers = (label: string, value: number, set: (input: number) => void) =>
    liveNumber(label, value, input => { set(input); update() })
  const note = document.createElement('p')
  note.className = 'hint'
  note.textContent = 'The shared annulus sets track positions. Existing discs only grow when you explicitly allow it. Layer order and aperture targets are preserved.'
  panel.append(note, choices,
    select<LayoutOrder>('Radial order', order, [
      ['alternating', 'Alternating layers (back to front)'], ['grouped', 'Grouped by layer (back to front)'], ['custom', 'Custom order'],
    ], value => { selected = orderTracks(config.discs, selected, order); order = value; update() }),
    row(numbers('Inner usable radius (mm)', inner, value => { inner = value }),
      numbers('Outer usable radius (mm)', outer, value => { outer = value }),
      numbers('Uniform track gap (mm)', gap, value => { gap = value }),
      numbers('Edge clearance (mm)', edge, value => { edge = value })),
    toggle('Allow disc enlargement', enlarge, value => { enlarge = value; update() }),
    output, preview, list, diameterList, warnings, apply,
  )
  update()
  return panel
}

export function crossLayerAction(current: () => DocumentConfig, edit: Edit): HTMLElement {
  const enabled = current().discs.filter(disc => disc.tracks.length).length >= 2
  return layoutAction('Distribute across layers', close => assemblyControls(current(), edit, close), !enabled)
}
