import { button, field, row, select } from './forms'
import { makePattern, makeTrack, newId, type Disc, type DocumentConfig } from './model'
import type { Edit, Selection } from './properties'
import { bandsOverlap, MAX_TRACKS, radialLayout, redistribute, type Band } from './radial-layout'
import { element } from './render'

export function radialLayoutControls(config: DocumentConfig, disc: Disc, selection: Selection, edit: Edit): HTMLElement {
  const panel = document.createElement('details')
  const heading = document.createElement('summary')
  heading.textContent = 'Automatic radial layout'
  const output = document.createElement('output')
  output.setAttribute('aria-live', 'polite')
  const preview = document.createElement('div')
  preview.className = 'layout-preview'
  const radius = disc.diameterMm / 2
  const edge = Math.min(5, radius * 0.1)
  let mode = disc.tracks.length ? 'redistribute' : 'create'
  let count = Math.min(4, Math.max(1, MAX_TRACKS - disc.tracks.length))
  let inner = edge
  let outer = radius - edge
  let gap = 0
  let plan: Band[] | undefined

  const apply = button('Apply radial layout', () => {
    if (!plan) return
    const bands = plan
    edit(next => {
      const current = next.discs.find(item => item.id === disc.id)!
      if (mode === 'redistribute') {
        current.tracks = redistribute(current, bands)
        return
      }
      for (const [index, band] of bands.entries()) {
        const name = `Track ${current.tracks.length + 1}`
        const pattern = makePattern(newId(), `Pattern ${next.patterns.length + 1}`)
        const track = { ...makeTrack(newId(), radius, pattern.id), ...band, name }
        next.patterns.push(pattern)
        current.tracks.push(track)
        if (index === 0) {
          selection.track = track.id
          selection.segment = undefined
        }
      }
    }, true)
  })
  const numberField = (label: string, value: number, set: (value: number) => void) =>
    field(label, value, input => { set(input === '' ? NaN : Number(input)); update() }, 'number')
  const countField = numberField('New tracks', count, value => { count = value })
  function update(): void {
    countField.hidden = mode === 'redistribute'
    preview.replaceChildren()
    const amount = mode === 'redistribute' ? disc.tracks.length : count
    try {
      if (mode === 'create' && disc.tracks.length + amount > MAX_TRACKS) {
        throw new Error(`A disc can hold up to ${MAX_TRACKS} tracks.`)
      }
      const bands = radialLayout(amount, inner, outer, gap, radius)
      if (mode === 'create' && bands.some(band => disc.tracks.some(track => bandsOverlap(band, track)))) {
        throw new Error('The new bands overlap existing tracks. Choose an unused annulus or redistribute existing tracks.')
      }
      const other = config.discs.some(item => item.id !== disc.id && item.visible &&
        item.tracks.some(track => bands.some(band => bandsOverlap(band, track))))
      const target = mode === 'redistribute' && config.discs.some(item => item.windows.some(window => window.targetId === disc.id))
      const svg = element('svg', { viewBox: `${-radius} ${-radius} ${radius * 2} ${radius * 2}`,
        role: 'img', 'aria-label': 'Proposed radial track layout' })
      svg.append(element('circle', { r: radius, fill: '#f0f3f5' }))
      if (mode === 'create') {
        for (const track of disc.tracks) svg.append(element('circle', {
          r: track.radiusMm, fill: 'none', stroke: '#c4ccd1', 'stroke-width': track.widthMm,
        }))
      }
      for (const [index, band] of bands.entries()) {
        svg.append(element('circle', { r: band.radiusMm, fill: 'none', stroke: index % 2 ? '#75b3bf' : '#28758a', 'stroke-width': band.widthMm }))
      }
      preview.append(svg)
      const format = (value: number) => value.toLocaleString('en', { maximumFractionDigits: 4, useGrouping: false })
      output.textContent = [
        `Width ${format(bands[0].widthMm)} mm. Centers ${bands.map(band => format(band.radiusMm)).join(', ')} mm.`,
        target ? 'Review apertures targeting this disc after redistribution.' : '',
        other ? 'Some bands overlap a track on another layer. Review occlusion in assembled view.' : '',
      ].filter(Boolean).join(' ')
      plan = bands
    } catch (error) {
      plan = undefined
      output.textContent = error instanceof Error ? error.message : 'Invalid layout.'
    }
    apply.disabled = !plan
  }

  panel.append(heading,
    select('Radial layout mode', mode, disc.tracks.length
      ? [['redistribute', 'Redistribute existing tracks'], ['create', 'Add new tracks']]
      : [['create', 'Add new tracks']], value => { mode = value; update() }),
    countField,
    row(numberField('Inner usable radius (mm)', inner, value => { inner = value }),
      numberField('Outer usable radius (mm)', outer, value => { outer = value }),
      numberField('Uniform track gap (mm)', gap, value => { gap = value })),
    preview, output, apply,
  )
  update()
  return panel
}
