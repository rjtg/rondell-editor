import { crossLayerAction } from './assembly-layout-ui'
import { button, field, group, numeric, row, select, toggle } from './forms'
import { independentRotation, MAX_RATIO_TERM } from './model'
import type { Disc, DocumentConfig, Rotation } from './model'
import { patternLibrary, trackControls } from './pattern-ui'
import { windowControls } from './window-ui'
import { driverCandidates, formatFraction, ratioForPeriod, RotationSystem } from './rotation'

export type Edit = (change: (draft: DocumentConfig) => void, structural?: boolean) => void

export interface Selection {
  layer: string
  track?: string
  segment?: string
  window?: string
  group?: string
  pattern?: string
}

export function properties(
  config: DocumentConfig, selection: Selection, edit: Edit, refresh: () => void, current: () => DocumentConfig,
  openSequence: () => void, selectionChanged: () => void, importPatterns: () => void,
): { panels: HTMLElement[]; sequence?: HTMLElement } {
  const disc = config.discs.find(item => item.id === selection.layer)
  if (!disc) {
    const library = patternLibrary(config, selection, edit, refresh, importPatterns)
    return { panels: [group('Document',
      numeric('Canvas diameter (mm)', config.canvasDiameterMm, value => edit(next => { next.canvasDiameterMm = value })),
      numeric('Steps per cycle', config.stepsPerCycle, value => edit(next => { next.stepsPerCycle = value })),
      field('Time unit', config.stepUnit, value => edit(next => { next.stepUnit = value })),
      crossLayerAction(current, edit),
    ),
    library.panel], sequence: library.sequence }
  }

  const editDisc = (change: (draft: Disc) => void, structural = false) => edit(next => {
    const draft = next.discs.find(item => item.id === disc.id)
    if (draft) change(draft)
  }, structural)

  const motion = disc.rotation
  const drivers = driverCandidates(config.discs, disc.id)
  const modes: [Rotation['mode'], string][] = [['stationary', 'Stationary'], ['independent', 'Independent rotation'], ['indexed', 'Manual indexing']]
  if (drivers.length) modes.push(['coupled', 'Coupled rotation'])
  const layer = group('Layer',
    field('Name', disc.name, value => editDisc(next => { next.name = value })),
    select('Motion', motion.mode, modes, mode => editDisc(next => {
      if (mode === 'stationary') next.rotation = { mode }
      else if (mode === 'independent') next.rotation = independentRotation()
      else if (mode === 'indexed') next.rotation = { mode, detents: 8, indexOffset: 0, direction: 1 }
      else next.rotation = { mode, driverId: drivers[0].id, numerator: 1, denominator: 1, direction: 1 }
    }, true)),
    numeric('Diameter (mm)', disc.diameterMm, value => editDisc(next => { next.diameterMm = value })),
    numeric(motion.mode === 'coupled' ? 'Initial angular offset (°)' : 'Initial angle (°)', disc.initialAngleDeg,
      value => editDisc(next => { next.initialAngleDeg = value })),
    select('Substrate', disc.substrate, [['opaque', 'Opaque'], ['transparent', 'Transparent']],
      value => editDisc(next => { next.substrate = value })),
    numeric('Substrate opacity (0–1)', disc.substrateOpacity, value => editDisc(next => { next.substrateOpacity = value })),
    numeric('Artwork opacity (0–1)', disc.inkOpacity, value => editDisc(next => { next.inkOpacity = value })),
    numeric('Thickness (mm)', disc.thicknessMm, value => editDisc(next => { next.thicknessMm = value })),
    numeric('Spacing below (mm)', disc.spacingMm, value => editDisc(next => { next.spacingMm = value })),
    field('Substrate color', disc.color, value => editDisc(next => { next.color = value }), 'color'),
    numeric('Layer opacity (0–1)', disc.opacity, value => editDisc(next => { next.opacity = value })),
    toggle('Visible', disc.visible, value => editDisc(next => { next.visible = value })),
  )
  if (motion.mode === 'independent') layer.append(
    numeric('Period (steps/revolution)', motion.periodSteps, value => editDisc(next => {
      if (next.rotation.mode === 'independent') next.rotation.periodSteps = value
    })),
    select('Direction', motion.direction === 1 ? 'cw' : 'ccw', [['cw', 'Clockwise'], ['ccw', 'Counterclockwise']],
      value => editDisc(next => {
        if (next.rotation.mode === 'independent') next.rotation.direction = value === 'cw' ? 1 : -1
      })),
    numeric('Manual rotation (°)', motion.manualAngleDeg, value => editDisc(next => {
      if (next.rotation.mode === 'independent') next.rotation.manualAngleDeg = value
    })),
  )
  if (motion.mode === 'indexed') {
    const adjust = (delta: number) => editDisc(next => {
      if (next.rotation.mode === 'indexed') next.rotation.indexOffset += delta
    }, true)
    layer.append(
      numeric('Detents', motion.detents, value => editDisc(next => { if (next.rotation.mode === 'indexed') next.rotation.detents = value })),
      numeric('Index offset (detents)', motion.indexOffset, value => editDisc(next => { if (next.rotation.mode === 'indexed') next.rotation.indexOffset = value })),
      select('Index direction', motion.direction === 1 ? 'cw' : 'ccw', [['cw', 'Clockwise'], ['ccw', 'Counterclockwise']],
        value => editDisc(next => { if (next.rotation.mode === 'indexed') next.rotation.direction = value === 'cw' ? 1 : -1 })),
      row(button('Previous detent', () => adjust(-1)), button('Next detent', () => adjust(1))),
      button('Match timeline index', () => editDisc(next => {
        if (next.rotation.mode === 'indexed') next.rotation.indexOffset = 0
      }, true)),
    )
  }
  if (motion.mode === 'coupled') {
    const rotation = new RotationSystem(config.discs)
    const driverPeriod = rotation.details(motion.driverId).period!
    const effective = rotation.details(disc.id).period!
    const hint = document.createElement('p')
    hint.className = 'hint'
    hint.textContent = 'Transmission ratio = follower displacement ÷ driver displacement. A negative numerator reverses direction, and Opposite reverses it again.'
    layer.append(
      select('Driving disc', motion.driverId, drivers.map(driver => [driver.id, driver.name]), value => editDisc(next => {
        if (next.rotation.mode === 'coupled') next.rotation.driverId = value
      }, true)),
      numeric('Ratio numerator', motion.numerator, value => editDisc(next => {
        if (next.rotation.mode === 'coupled') next.rotation.numerator = value
      }, true)),
      numeric('Ratio denominator', motion.denominator, value => editDisc(next => {
        if (next.rotation.mode === 'coupled') next.rotation.denominator = value
      }, true)),
      field('Effective period (steps)', formatFraction(effective), value => editDisc(next => {
        if (next.rotation.mode !== 'coupled') return
        const ratio = ratioForPeriod(driverPeriod, value, MAX_RATIO_TERM)
        next.rotation.numerator = Math.sign(next.rotation.numerator) * Number(ratio.numerator)
        next.rotation.denominator = Number(ratio.denominator)
      }, true)),
      select('Coupling direction', motion.direction === 1 ? 'same' : 'opposite', [['same', 'Same'], ['opposite', 'Opposite']],
        value => editDisc(next => { if (next.rotation.mode === 'coupled') next.rotation.direction = value === 'same' ? 1 : -1 })),
      hint,
    )
  }

  const tracks = trackControls(config, disc, selection, edit, refresh, current, openSequence, selectionChanged)
  tracks.panel.hidden = disc.tracks.length === 0
  const panels = motion.mode === 'stationary'
    ? [tracks.navigation, ...windowControls(config, disc, selection, editDisc, refresh), layer, tracks.panel]
    : [tracks.navigation, layer, tracks.panel]
  return { panels, sequence: tracks.sequence }
}
