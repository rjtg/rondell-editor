import './style.css'
import { applyPlacement } from './placement'
import { examples } from './examples'
import { compressedLabels, fixedLabelOverflow } from './arc-label'
import { stackWarnings, trackSegments } from './assembly'
import { crossSection, type AssemblyView } from './render'
import { analysisPanel, visibleStates } from './analysis-ui'
import { Canvas } from './canvas'
import { exportDialog } from './export-ui'
import { button, row } from './forms'
import { blankDocument, defaultDocument, makeDisc, MAX_STEP, newId, readPatternBundle, validateDocument, type Disc } from './model'
import { properties, type Edit, type Selection } from './properties'
import { readReference, referenceProperties } from './references'
import { formatFraction, indexedState, RotationSystem } from './rotation'
import { inspectWindows, prepareWindows } from './simulation'
import { EditorState } from './state'

const key = 'rondell-editor-autosave'
const root = document.querySelector('#app')
if (!root) throw new Error('Missing app root')

root.innerHTML = `
<header class="masthead">
  <h1>Rondell Editor</h1>
  <div class="toolbar">
    <button id="new">New</button>
    <label>Built-in example <select id="example-choice">
      <option value="">Choose example</option><option value="basic">Basic discs</option>${examples.map(example => `<option value="${example.id}">${example.label}</option>`).join('')}
    </select></label>
    <button id="load">Open JSON</button><button id="save">Save JSON</button><button id="svg">Export SVG</button>
    <input id="file" type="file" accept="application/json,.json" hidden>
    <input id="pattern-file" type="file" accept="application/json,.json" hidden>
    <input id="reference-file" type="file" accept="image/svg+xml,image/png,image/jpeg,image/webp" hidden>
    <label class="toggle"><input id="autosave" type="checkbox"> Autosave</label>
    <button id="undo">Undo</button><button id="redo">Redo</button>
  </div>
</header>
<main class="workspace">
  <aside class="layers" aria-label="Layer list">
    <h2>Layers</h2>
    <div class="toolbar">
      <button id="add-disc">Add disc</button><button id="add-cover">Add stationary layer</button>
    </div>
    <div id="layers"></div>
  </aside>
  <section class="stage" aria-label="Editor canvas">
    <div class="toolbar canvas-bar">
      <button id="zoom-out" aria-label="Zoom out">−</button><button id="fit">Fit</button><button id="zoom-in" aria-label="Zoom in">+</button>
      <label>View <select id="assembly-view">
        <option value="assembled">Assembled</option><option value="construction">Construction</option><option value="exploded">Exploded</option>
      </select></label>
      <label class="toggle"><input id="snap" type="checkbox" checked> Snap</label>
      <label class="angle-snap">Angle snap (°) <input id="angle-snap" type="number" min="0.001" max="360" step="any" value="5"></label>
      <span class="hint">Shift + drag to pan</span>
    </div>
    <div id="preview"></div>
    <div id="cross-section" hidden></div>
    <div class="toolbar timeline" aria-label="Timeline">
      <button id="reset">Reset</button><button id="previous" aria-label="Previous step">−1</button>
      <label>Step <input id="step" type="number" min="0" max="${MAX_STEP}" step="1"></label>
      <button id="next" aria-label="Next step">+1</button><button id="cycle">+ cycle</button><button id="advance-detents" hidden>Advance detents</button>
      <button id="play">Play</button>
      <label>Steps/s <input id="speed" type="number" min="0.25" max="60" step="0.25" value="4"></label>
    </div>
    <div id="positions" aria-label="Angular positions"></div>
    <div id="window-states"></div>
    <details id="assembly-checks"><summary>Assembly checks</summary><ul id="stack-warnings"></ul></details>
  </section>
  <aside class="inspector" aria-label="Properties">
    <h2>Properties</h2>
    <div id="properties"></div>
  </aside>
  <details id="sequence-workspace" class="sequence-workspace" open hidden>
    <summary>Sequence editor</summary>
    <div id="sequence-controls"></div>
  </details>
</main>
<section class="analysis" aria-label="Simulation analysis"><h2>Simulation analysis</h2><p id="period"></p><div id="analysis"></div></section>
<p id="status" role="status" aria-live="polite"></p>`

const get = <T extends HTMLElement = HTMLElement>(id: string): T => {
  const node = document.getElementById(id)
  if (!node) throw new Error(`Missing element ${id}`)
  return node as T
}

let autosave = false
let startupMessage = ''
let initial = defaultDocument()
try {
  const saved = localStorage.getItem(key)
  if (saved !== null) {
    autosave = true
    initial = validateDocument(JSON.parse(saved))
  }
} catch {
  startupMessage = 'Autosave could not be restored.'
}

const store = new EditorState(initial)
const selection: Selection = { layer: '' }
let isolate: string | undefined
let timer: number | undefined
let documentRevision = 0

const status = (message: string): void => { get('status').textContent = message }

function persist(): void {
  if (!autosave) return
  try {
    localStorage.setItem(key, JSON.stringify(store.document))
  } catch {
    status('Autosave is unavailable. Use Save JSON to keep this document.')
  }
}

function download(name: string, content: string, type: string): void {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

const edit: Edit = (change, structural) => {
  try {
    store.edit(change)
    documentRevision++
    analysis.invalidate()
    status('')
    refresh(structural)
    persist()
  } catch (error) {
    status(error instanceof Error ? error.message : 'Invalid input')
    refresh(true)
  }
}

function choose(layer: string, track?: string, segment?: string): void {
  const changedLayer = selection.layer !== layer
  if (changedLayer) {
    selection.window = undefined
    selection.group = undefined
  }
  Object.assign(selection, {
    layer,
    track: track ?? (changedLayer ? undefined : selection.track),
    segment: segment ?? (changedLayer || (track && track !== selection.track) ? undefined : selection.segment),
  })
  if (isolate && isolate !== layer) isolate = layer || undefined
  refresh(true)
  if (changedLayer) get('properties').parentElement?.scrollTo({ top: 0 })
}

const canvas = new Canvas(get('preview'), edit, choose, stop, renderPose)

function openSequence(): void {
  const workspace = get<HTMLDetailsElement>('sequence-workspace')
  workspace.open = true
  const active = workspace.querySelector<HTMLInputElement>('.segment-cell.active input[type="text"]')
  active?.scrollIntoView({ block: 'center', inline: 'nearest' })
  active?.focus({ preventScroll: true })
}
const analysis = analysisPanel(get('analysis'), () => store.document, download, placement => edit(next => applyPlacement(next, placement), true))
let rotation = new RotationSystem(store.document.discs)
let prepared = prepareWindows(store.document)
let preparedRevision = -1

function refresh(structural = false): void {
  const config = store.document
  if (selection.layer && !config.discs.some(disc => disc.id === selection.layer)) {
    Object.assign(selection, { layer: '', track: undefined, segment: undefined, window: undefined })
  }
  if (isolate && !config.discs.some(disc => disc.id === isolate)) isolate = undefined
  if (preparedRevision !== documentRevision) {
    prepared = prepareWindows(config)
    rotation = new RotationSystem(config.discs)
    const patterns = new Map(config.patterns.map(pattern => [pattern.id, pattern]))
    const labelWarnings = config.discs.flatMap(disc => disc.tracks.flatMap(track => {
      const segments = trackSegments(track, patterns.get(track.patternId)!)
      const warnings: string[] = []
      const compressed = compressedLabels(track, segments, disc.initialAngleDeg)
      if (compressed) warnings.push(`${compressed} labels or symbols may be unreadable. Review size and available arc length.`)
      if (track.labelFont?.mode === 'fixed') {
        const { radial, angular } = fixedLabelOverflow(track, segments, disc.initialAngleDeg)
        if (radial) warnings.push('Fixed-size labels may extend beyond the track edges.')
        if (angular) warnings.push('Fixed-size labels may overlap neighboring labels or extend beyond their angular space.')
      }
      return warnings.map(message => `${disc.name} / ${track.name}: ${message}`)
    }))
    const warnings = [...stackWarnings(config.discs), ...labelWarnings].map(message => {
      const item = document.createElement('li')
      item.textContent = message
      return item
    })
    get('stack-warnings').replaceChildren(...warnings)
    get('assembly-checks').hidden = !warnings.length
    preparedRevision = documentRevision
  }
  get('period').textContent = config.discs.some(disc => disc.rotation.mode !== 'stationary')
    ? `Combined rotation period · ${rotation.repetitionPeriod().toLocaleString()} steps`
    : 'All layers are stationary.'
  if (structural) {
    renderLayers()
    const { panels, sequence } = properties(config, selection, edit, () => refresh(true), () => store.document,
      openSequence, () => canvas.highlightSegment(), () => get<HTMLInputElement>('pattern-file').click())
    if (!selection.layer) panels.push(...referenceProperties(config, edit, () => get<HTMLInputElement>('reference-file').click()))
    get('properties').replaceChildren(...panels)
    get('sequence-workspace').hidden = !sequence
    get('sequence-controls').replaceChildren(...(sequence ? [sequence] : []))
  } else {
    for (const layer of get('layers').querySelectorAll<HTMLButtonElement>('[data-layer-id]')) {
      const disc = config.discs.find(item => item.id === layer.dataset.layerId)
      if (disc) updateLayerButton(layer, disc)
    }
  }
  get<HTMLButtonElement>('undo').disabled = !store.canUndo
  get<HTMLButtonElement>('redo').disabled = !store.canRedo
  renderTime()
}

function renderTime(): void {
  const config = store.document
  canvas.show(config, selection, rotation, isolate)
  const section = get('cross-section')
  section.hidden = canvas.assemblyView !== 'exploded' || Boolean(isolate)
  if (!section.hidden) section.replaceChildren(crossSection(config.discs))
  get('advance-detents').hidden = !config.discs.some(disc => disc.rotation.mode === 'indexed')
  const step = get<HTMLInputElement>('step')
  if (document.activeElement !== step || timer === undefined) step.value = String(config.currentStep)
  renderPose(config, rotation)
}

function renderPose(config: typeof store.document, pose: RotationSystem): void {
  const byId = new Map(config.discs.map(disc => [disc.id, disc]))
  const angles = config.discs.map(disc => {
    const node = document.createElement('span')
    const motion = disc.rotation
    const details = pose.details(disc.id)
    const phase = pose.phase(disc.id, config.currentStep)
    node.textContent = `${disc.name} · ${phase.toFixed(2)}°`
    node.dataset.discAngle = disc.id
    const index = indexedState(disc, config.currentStep)
    if (index) {
      node.append(index.atStop
        ? ` · Detent ${index.actual + 1}/${motion.mode === 'indexed' ? motion.detents : 0} (expected ${index.expected + 1})${index.mismatch ? ' · Index mismatch' : ''}`
        : ' · Between detents')
    }
    if (details.period) {
      node.append(` · Period ${formatFraction(details.period)} steps`)
      if (motion.mode === 'coupled') {
        const driver = byId.get(motion.driverId)
        const root = byId.get(details.rootId)
        const direct = `${motion.numerator * motion.direction}/${motion.denominator}`
        node.append(` · Driven by ${driver?.name} × ${direct}`)
        if (driver !== root) node.append(` · ${formatFraction(details.ratio)} × ${root?.name}`)
      }
    }
    return node
  })
  const cycle = document.createElement('span')
  cycle.textContent = `Cycle ${Math.floor(config.currentStep / config.stepsPerCycle) + 1} · ${config.stepUnit} ${config.currentStep % config.stepsPerCycle}`
  get('positions').replaceChildren(cycle, ...angles)
  const validStops = !config.discs.some(disc => indexedState(disc, config.currentStep)?.atStop === false)
  const windows = config.discs === store.document.discs ? prepared : prepareWindows(config)
  if (validStops) get('window-states').replaceChildren(...visibleStates(inspectWindows(windows, config.currentStep, pose)))
  else get('window-states').textContent = 'Window readability is evaluated at indexed stops.'

}

function updateLayerButton(node: HTMLButtonElement, disc: Disc): void {
  const motion = { stationary: 'Stationary layer', coupled: 'Coupled disc', independent: 'Independent disc', indexed: 'Indexed disc' }
  const material = disc.substrate === 'transparent' ? 'Transparent substrate' : 'Opaque substrate'
  node.title = `${motion[disc.rotation.mode]} · ${material}${disc.visible ? '' : ' · Hidden'}`
  const swatch = document.createElement('span')
  swatch.className = 'swatch'
  if (disc.substrate === 'opaque') swatch.style.backgroundColor = disc.color
  node.replaceChildren(swatch, disc.name)
}

function renderLayers(): void {
  const config = store.document
  const doc = button('Document settings', () => choose(''))
  doc.setAttribute('aria-pressed', String(!selection.layer))
  const layers = [...config.discs].reverse().map(disc => {
    const node = button(disc.name, () => choose(disc.id))
    node.className = 'layer'
    node.dataset.layerId = disc.id
    node.setAttribute('aria-pressed', String(selection.layer === disc.id))
    updateLayerButton(node, disc)
    return node
  })
  const index = config.discs.findIndex(disc => disc.id === selection.layer)
  const actions = document.createElement('div')
  actions.className = 'layer-actions'
  if (index >= 0) {
    const move = (delta: number) => edit(next => {
      const [disc] = next.discs.splice(index, 1)
      next.discs.splice(index + delta, 0, disc)
    }, true)
    const up = button('Raise', () => move(1))
    up.disabled = index === config.discs.length - 1
    const down = button('Lower', () => move(-1))
    down.disabled = index === 0
    const solo = button('Isolate', () => {
      isolate = isolate ? undefined : selection.layer
      solo.setAttribute('aria-pressed', String(Boolean(isolate)))
      refresh()
    })
    solo.setAttribute('aria-pressed', String(Boolean(isolate)))
    actions.append(
      row(up, down),
      row(button('Duplicate', duplicate), solo),
      button('Delete layer', () => edit(next => {
        next.discs = next.discs.filter(disc => disc.id !== selection.layer)
        for (const layer of next.discs) for (const window of layer.windows) {
          if (window.targetId === selection.layer) {
            window.targetId = undefined
            window.targetTrackId = undefined
          }
        }
      }, true)),
    )
  }
  get('layers').replaceChildren(doc, ...layers, actions)
}

function duplicate(): void {
  const index = store.document.discs.findIndex(disc => disc.id === selection.layer)
  if (index < 0) return
  const copy = structuredClone(store.document.discs[index])
  copy.id = newId()
  copy.name = `${copy.name.slice(0, 75)} copy`
  addLayer(copy, index + 1)
}

function addLayer(disc: Disc, index = store.document.discs.length): void {
  edit(next => { next.discs.splice(index, 0, disc) }, true)
  if (store.document.discs.some(item => item.id === disc.id)) choose(disc.id)
}

function createLayer(rotating: boolean): void {
  const config = store.document
  const diameter = Math.min(config.canvasDiameterMm, 360)
  const name = `${rotating ? 'Disc' : 'Stationary layer'} ${config.discs.length + 1}`
  addLayer(makeDisc(newId(), name, diameter, rotating))
}

function stop(): void {
  if (timer !== undefined) window.clearInterval(timer)
  timer = undefined
  get('play').textContent = 'Play'
}

function seek(step: number): void {
  if (!Number.isSafeInteger(step) || step < 0) {
    status('Enter a nonnegative whole step in range.')
  } else {
    store.seek(step)
    persist()
  }
  renderTime()
}

function jog(delta: number): void {
  const current = store.document.currentStep
  seek(delta > MAX_STEP - current ? MAX_STEP : Math.max(0, current + delta))
  if (store.document.currentStep === MAX_STEP) stop()
}

function start(): void {
  const speed = get<HTMLInputElement>('speed').valueAsNumber
  if (speed < 0.25 || speed > 60 || !Number.isFinite(speed)) {
    status('Playback speed must be between 0.25 and 60 steps per second.')
    return
  }
  timer = window.setInterval(() => jog(1), 1000 / speed)
  get('play').textContent = 'Pause'
}

function replace(next: typeof initial): void {
  stop()
  store.replace(next)
  documentRevision++
  analysis.invalidate()
  isolate = undefined
  choose('')
  canvas.reset()
  persist()
}

function history(redo: boolean): void {
  if (redo) store.redo()
  else store.undo()
  documentRevision++
  analysis.invalidate()
  refresh(true)
  persist()
}

get('add-disc').onclick = () => createLayer(true)
get('add-cover').onclick = () => createLayer(false)
get('undo').onclick = () => history(false)
get('redo').onclick = () => history(true)
get('zoom-out').onclick = () => canvas.zoom(1 / 1.25)
get('zoom-in').onclick = () => canvas.zoom(1.25)
get('fit').onclick = () => canvas.reset()
get<HTMLInputElement>('snap').onchange = event => { canvas.snap = (event.target as HTMLInputElement).checked }
get<HTMLInputElement>('angle-snap').onchange = event => {
  const input = event.target as HTMLInputElement
  if (input.validity.valid && input.value !== '') canvas.angleSnapDeg = input.valueAsNumber
  else input.value = String(canvas.angleSnapDeg)
}
get('new').onclick = () => replace(blankDocument())
get<HTMLSelectElement>('example-choice').onchange = event => {
  const input = event.target as HTMLSelectElement
  const example = examples.find(item => item.id === input.value)
  if (example) replace(validateDocument(example.make()))
  if (input.value === 'basic') replace(defaultDocument())
  input.value = ''
}
get('previous').onclick = () => jog(-1)
get('next').onclick = () => jog(1)
get<HTMLSelectElement>('assembly-view').onchange = event => {
  canvas.assemblyView = (event.target as HTMLSelectElement).value as AssemblyView
  isolate = undefined
  refresh(true)
  canvas.reset()
}
get('advance-detents').onclick = () => { stop(); jog(1) }
get('cycle').onclick = () => jog(store.document.stepsPerCycle)
get('reset').onclick = () => seek(0)
get('play').onclick = () => { if (timer === undefined) start(); else stop() }
get('speed').onchange = () => { if (timer !== undefined) { stop(); start() } }
get<HTMLInputElement>('step').onchange = event => seek((event.target as HTMLInputElement).valueAsNumber)
get('save').onclick = () => download('rondell-design.json', JSON.stringify(store.document, null, 2), 'application/json')
get('svg').onclick = exportDialog(root, () => store.document, () => selection.layer, download)
get<HTMLInputElement>('reference-file').onchange = async event => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const revision = documentRevision
  input.value = ''
  try {
    const { aspect, ...reference } = await readReference(file)
    if (revision !== documentRevision) throw new Error('The document changed while the image was opening. Import the file again.')
    const size = store.document.canvasDiameterMm
    edit(next => next.references.push({
      ...reference, widthMm: Math.max(0.01, Math.min(size, size * aspect)), heightMm: Math.max(0.01, Math.min(size, size / aspect)),
    }), true)
  } catch (error) {
    status(error instanceof Error ? error.message : 'Reference import failed.')
  }
}
get('load').onclick = () => get<HTMLInputElement>('file').click()
get<HTMLInputElement>('file').onchange = async event => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  const revision = documentRevision
  input.value = ''
  try {
    const next = validateDocument(JSON.parse(await file.text()))
    if (revision !== documentRevision) throw new Error('The document changed while the file was opening. Open the file again.')
    replace(next)
    status('Document opened.')
  } catch (error) {
    status(error instanceof Error ? error.message : 'Invalid JSON document')
  }
}

get<HTMLInputElement>('pattern-file').onchange = async event => {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  input.value = ''
  const revision = documentRevision
  try {
    const patterns = readPatternBundle(JSON.parse(await file.text()))
    if (revision !== documentRevision) throw new Error('The document changed while the file was opening. Import the file again.')
    const existing = new Set(store.document.patterns.map(pattern => pattern.id))
    const duplicate = patterns.find(pattern => existing.has(pattern.id))
    if (duplicate) throw new Error(`Pattern ID "${duplicate.id}" already exists. Rename it in the bundle and try again.`)
    if (existing.size + patterns.length > 600) throw new Error('The imported patterns would exceed the 600-pattern limit.')
    selection.pattern = patterns[0].id
    selection.segment = undefined
    edit(next => next.patterns.push(...patterns), true)
  } catch (error) {
    status(error instanceof Error ? error.message : 'Invalid pattern bundle')
  }
}

get<HTMLInputElement>('autosave').checked = autosave
get<HTMLInputElement>('autosave').onchange = event => {
  autosave = (event.target as HTMLInputElement).checked
  if (autosave) persist()
  else {
    try { localStorage.removeItem(key) }
    catch { status('The browser blocked removal of the local autosave.') }
  }
}

document.addEventListener('keydown', event => {
  if (!(event.ctrlKey || event.metaKey) || (event.target as Element | null)?.closest('input, select, textarea')) return
  if (event.key.toLowerCase() === 'z') {
    event.preventDefault()
    history(event.shiftKey)
  }
})
refresh(true)
status(startupMessage)
