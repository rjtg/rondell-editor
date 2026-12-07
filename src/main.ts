import './style.css'
import { defaultDocument, validateDocument, type DocumentConfig, type Disc } from './model'
import { angleAtStep } from './geometry'
import { buildPreview } from './render'

let config: DocumentConfig = defaultDocument()
const root = document.querySelector<HTMLDivElement>('#app')
if (!root) throw new Error('Missing app root')

root.innerHTML = `
  <header><div><h1>Rondell Editor</h1><p>Generic concentric-disc preview · v0.1</p></div><div class="actions"><button id="save">Save JSON</button><button id="load">Load JSON</button><button id="svg">Download SVG</button><input id="file" type="file" accept="application/json,.json" hidden></div></header>
  <main><section class="preview-panel"><div id="preview"></div><div class="timeline"><button id="previous" aria-label="Previous step">−1</button><label>Step <input id="step" type="number" min="0" max="1000000" step="1"></label><button id="next" aria-label="Next step">+1</button><button id="cycle">+ cycle</button><button id="reset">Reset</button></div><div id="positions"></div></section>
  <aside><h2>Document</h2><label>Canvas diameter (mm)<input id="canvas" type="number" min="20" max="2000" step="1"></label><label>Steps per cycle<input id="steps" type="number" min="1" max="100000" step="1"></label><h2>Discs</h2><div id="discs"></div><p class="note">Preview geometry only. Export is not fabrication-ready or calibrated to physical units.</p></aside></main>
  <p id="status" role="status" aria-live="polite"></p>`

const get = <T extends HTMLElement>(id: string): T => {
  const node = document.getElementById(id)
  if (!node) throw new Error(`Missing element: ${id}`)
  return node as T
}
const status = (message: string): void => { get('status').textContent = message }
const download = (name: string, content: string, type: string): void => {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
const mutate = (change: (next: DocumentConfig) => void): void => {
  const next = structuredClone(config)
  change(next)
  try {
    config = validateDocument(next)
    status('')
    update()
  } catch (error) {
    status(error instanceof Error ? error.message : 'Invalid input')
    update()
  }
}
const readNumber = (input: HTMLInputElement): number => Number(input.value)
function update(): void {
  get('preview').replaceChildren(buildPreview(config))
  get<HTMLInputElement>('step').value = String(config.currentStep)
  get<HTMLInputElement>('canvas').value = String(config.canvasDiameterMm)
  get<HTMLInputElement>('steps').value = String(config.stepsPerCycle)
  const positions = get('positions')
  positions.replaceChildren()
  config.discs.forEach(disc => {
    const p = document.createElement('p')
    p.textContent = `${disc.name}: ${angleAtStep(disc, config.currentStep).toFixed(2)}°`
    positions.append(p)
  })
  renderDiscControls()
}
function renderDiscControls(): void {
  const target = get('discs')
  target.replaceChildren()
  config.discs.forEach((disc, index) => {
    const card = document.createElement('fieldset')
    const legend = document.createElement('legend')
    legend.textContent = disc.name
    card.append(legend)
    const numeric = (title: string, field: 'diameterMm' | 'periodSteps' | 'initialAngleDeg', min: number, max: number, step = 1): void => {
      const label = document.createElement('label')
      label.textContent = title
      const input = document.createElement('input')
      input.type = 'number'
      input.min = String(min)
      input.max = String(max)
      input.step = String(step)
      input.value = String(disc[field])
      input.addEventListener('change', () => mutate(d => { d.discs[index][field] = readNumber(input) }))
      label.append(input)
      card.append(label)
    }
    numeric('Diameter (mm)', 'diameterMm', 10, config.canvasDiameterMm)
    numeric('Period (steps/revolution)', 'periodSteps', 1, 100000)
    numeric('Initial angle (°)', 'initialAngleDeg', -36000, 36000)
    const directionLabel = document.createElement('label')
    directionLabel.textContent = 'Direction'
    const select = document.createElement('select')
    for (const [value, caption] of [['1', 'Clockwise'], ['-1', 'Counterclockwise']]) {
      const opt = document.createElement('option')
      opt.value = value
      opt.textContent = caption
      select.append(opt)
    }
    select.value = String(disc.direction)
    select.addEventListener('change', () => mutate(d => { d.discs[index].direction = Number(select.value) as Disc['direction'] }))
    directionLabel.append(select)
    card.append(directionLabel)
    const label = document.createElement('label')
    label.className = 'check'
    const checkbox = document.createElement('input')
    checkbox.type = 'checkbox'
    checkbox.checked = disc.visible
    checkbox.addEventListener('change', () => mutate(d => { d.discs[index].visible = checkbox.checked }))
    label.append(checkbox, document.createTextNode('Visible'))
    card.append(label)
    target.append(card)
  })
}
get('previous').addEventListener('click', () => mutate(d => { d.currentStep = Math.max(0, d.currentStep - 1) }))
get('next').addEventListener('click', () => mutate(d => { d.currentStep = Math.min(1000000, d.currentStep + 1) }))
get('cycle').addEventListener('click', () => mutate(d => { d.currentStep = Math.min(1000000, d.currentStep + d.stepsPerCycle) }))
get('reset').addEventListener('click', () => mutate(d => { d.currentStep = 0 }))
get<HTMLInputElement>('step').addEventListener('change', (event) => mutate(d => { d.currentStep = readNumber(event.target as HTMLInputElement) }))
get<HTMLInputElement>('canvas').addEventListener('change', (event) => mutate(d => { d.canvasDiameterMm = readNumber(event.target as HTMLInputElement) }))
get<HTMLInputElement>('steps').addEventListener('change', (event) => mutate(d => { d.stepsPerCycle = readNumber(event.target as HTMLInputElement) }))
get('save').addEventListener('click', () => download('rondell-config.json', JSON.stringify(config, null, 2), 'application/json'))
get('svg').addEventListener('click', () => {
  download('rondell-preview.svg', new XMLSerializer().serializeToString(buildPreview(config)), 'image/svg+xml')
})
get('load').addEventListener('click', () => get<HTMLInputElement>('file').click())
get<HTMLInputElement>('file').addEventListener('change', async (event) => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  try {
    if (file.size > 1000000) throw new Error('JSON file is too large')
    config = validateDocument(JSON.parse(await file.text()))
    status('Configuration loaded')
    update()
  } catch (error) {
    status(error instanceof Error ? error.message : 'Invalid JSON file')
  } finally {
    input.value = ''
  }
})
update()
