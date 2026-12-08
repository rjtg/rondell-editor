import { describe, expect, it } from 'vitest'
import { applyAssemblyPlan, distributeAssembly, fitTrackDiameter, layoutWarnings, orderTracks } from './assembly-layout'
import { examples } from './examples'
import { makeDisc, validateDocument } from './model'
import { EditorState } from './state'

function interleaved() {
  const config = validateDocument(examples[0].make())
  return {
    config,
    refs: config.discs.flatMap(disc => disc.tracks.map(track => ({ discId: disc.id, trackId: track.id }))),
  }
}

describe('fit to tracks', () => {
  it('uses the outermost edge, respects assembly size, and keeps track geometry unchanged', () => {
    const { config } = interleaved()
    const disc = config.discs[1]
    disc.tracks[0].radiusMm = 40
    disc.tracks[1].radiusMm = 80
    disc.tracks[1].widthMm = 20
    const tracks = structuredClone(disc.tracks)
    expect(fitTrackDiameter(disc, 5, config.canvasDiameterMm)).toBe(190)
    expect(disc.tracks).toEqual(tracks)
    expect(() => fitTrackDiameter(disc, 5, 180)).toThrow('canvas diameter')
    expect(() => fitTrackDiameter(disc, -2, 240)).toThrow('Edge clearance')
    expect(() => fitTrackDiameter(makeDisc('a', 'Disc', 210), 5, 240)).toThrow('Add a track')
  })

  it('rejects clipping a stationary layer’s apertures and group outlines', () => {
    const { config } = interleaved()
    const disc = config.discs[1]
    disc.rotation = { mode: 'stationary' }
    disc.windows.push({
      id: 'outside', name: 'Window A', xMm: 0, yMm: -75, angleDeg: 0,
      shape: { kind: 'rectangle', widthMm: 20, heightMm: 20 },
    })
    expect(() => fitTrackDiameter(disc, 0, 240)).toThrow('clip Window A')
    expect(fitTrackDiameter(disc, 15, 240)).toBe(180)
    expect(() => fitTrackDiameter(disc, 12, 240)).toThrow('clip the label of Window A')
    disc.windows[0].showLabel = false
    disc.groups.push({ id: 'group', name: 'Display A', xMm: 0, yMm: -68, angleDeg: 0, widthMm: 20, heightMm: 34 })
    expect(() => fitTrackDiameter(disc, 12, 240)).toThrow('outline or label')
    disc.groups[0].showLabel = false
    expect(fitTrackDiameter(disc, 12, 240)).toBe(174)
  })

  it('explicitly warns when a resized target becomes smaller than a linked aperture', () => {
    const { config } = interleaved()
    const cover = makeDisc('cover', 'Cover', 210, false)
    cover.windows.push({
      id: 'a', name: 'Aperture A', xMm: 0, yMm: -95, angleDeg: 0, targetId: 'disc-b', targetTrackId: 'd',
      shape: { kind: 'circle', radiusMm: 5 },
    })
    config.discs.push(cover)
    const next = structuredClone(config.discs)
    next[1].diameterMm = 190
    expect(layoutWarnings(config, next, new Set(['disc-b']))).toContain(
      'Cover / Aperture A: part of the aperture will extend beyond the fitted target sheet.',
    )
  })
})

describe('cross-layer layout', () => {
  it('alternates ownership with equal bands, saves dimensions, and undoes the whole plan', () => {
    const { config, refs } = interleaved()
    const plan = distributeAssembly(config, refs, 'alternating', 20, 100, 0, 0, false)
    expect(plan.assignments.map(band => [band.discId, band.radiusMm, band.widthMm])).toEqual([
      ['disc-a', 30, 20], ['disc-b', 50, 20], ['disc-a', 70, 20], ['disc-b', 90, 20],
    ])
    const store = new EditorState(config)
    store.edit(next => applyAssemblyPlan(next, plan))
    const after = store.document
    expect(after.patterns).toEqual(config.patterns)
    expect(after.discs.map(disc => disc.tracks.map(({ id, patternId, startDeg }) => [id, patternId, startDeg])))
      .toEqual(config.discs.map(disc => disc.tracks.map(({ id, patternId, startDeg }) => [id, patternId, startDeg])))
    expect(validateDocument(JSON.parse(JSON.stringify(after)))).toEqual(after)
    store.undo()
    expect(store.document).toEqual(config)
    store.redo()
    expect(store.document).toEqual(after)
  })

  it('supports uneven layer counts and respects a custom radial order', () => {
    const { config, refs } = interleaved()
    const subset = [refs[3], refs[1], refs[0]]
    expect(orderTracks(config.discs, subset, 'alternating')).toEqual([refs[0], refs[3], refs[1]])
    expect(orderTracks(config.discs, subset, 'grouped')).toEqual([refs[0], refs[1], refs[3]])
    expect(distributeAssembly(config, subset, 'custom', 54, 100, 5, 0, false).assignments
      .map(({ discId, trackId }) => ({ discId, trackId }))).toEqual(subset)
    expect(() => distributeAssembly(config, subset, 'custom', 20, 100, 0, 0, false)).toThrow('unselected track')
  })

  it('requires explicit growth, enforces canvas bounds, and reports material occlusion', () => {
    const { config, refs } = interleaved()
    expect(() => distributeAssembly(config, refs, 'alternating', 20, 115, 0, 0, false)).toThrow('Allow enlargement')
    config.discs[1].substrate = 'opaque'
    const plan = distributeAssembly(config, refs, 'alternating', 20, 115, 0, 0, true)
    expect(plan.diameters.get('disc-a')).toBe(210)
    expect(plan.diameters.get('disc-b')).toBe(230)
    expect(plan.warnings.some(message => message.includes('opaque substrate covers'))).toBe(true)
    expect(() => distributeAssembly(config, refs, 'alternating', 20, 115, 0, 10, true)).toThrow('canvas diameter')
  })
})
