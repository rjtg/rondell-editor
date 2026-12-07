import { button, field, row, select, toggle } from './forms'
import type { DocumentConfig } from './model'
import type { AnalysisRequest, AnalysisResponse } from './analysis.worker'
import type { Objective, Placement, PlacementRequest } from './placement'
import { analysisCsv, statisticsCsv, type Analysis, type WindowState } from './simulation'

function text(tag: 'p' | 'h3' | 'summary', value: string): HTMLElement {
  const node = document.createElement(tag)
  node.textContent = value
  return node
}

function table(headers: string[]): { element: HTMLTableElement; add: (...values: (string | number | Element)[]) => void } {
  const element = document.createElement('table')
  const header = element.createTHead().insertRow()
  for (const title of headers) {
    const cell = document.createElement('th')
    cell.scope = 'col'
    cell.textContent = title
    header.append(cell)
  }
  const body = element.createTBody()
  return {
    element,
    add: (...values) => {
      const row = body.insertRow()
      for (const value of values) {
        const cell = row.insertCell()
        cell.append(typeof value === 'object' ? value : String(value))
      }
    },
  }
}

export function visibleStates(states: WindowState[]): HTMLElement[] {
  if (!states.length) return []
  const result = table(['Window', 'Target', 'Exposed segments', 'Readable values', 'Geometry checks'])
  for (const state of states) result.add(`${state.owner} / ${state.name}`, state.target, state.contents.join(', ') || 'None', state.readings.join(', ') || 'None', state.flags.join(', ') || 'Clear')
  return [text('h3', 'Visible through windows'), result.element]
}

export function analysisPanel(
  host: HTMLElement, current: () => DocumentConfig, download: (name: string, content: string, type: string) => void,
  apply: (placement: Placement) => void,
): { invalidate: () => void } {
  const results = document.createElement('div')
  const message = document.createElement('p')
  message.setAttribute('role', 'status')
  let start = 0
  let end = current().stepsPerCycle * 2
  let interval = 1
  let report: Analysis | undefined
  const exportButton = button('Download CSV', () => {
    if (report) download('rondell-simulation.csv', analysisCsv(report), 'text/csv')
  })
  const statsButton = button('Download statistics CSV', () => {
    if (report) download('rondell-statistics.csv', statisticsCsv(report), 'text/csv')
  })
  exportButton.disabled = true
  statsButton.disabled = true
  let worker: Worker | undefined
  let hasResults = false
  let objective: Objective = 'readable'
  let selected = ''
  let allowTargetSubstitutions = false
  const placementControls = document.createElement('div')
  const candidates = new Map<string, Pick<PlacementRequest, 'ownerId' | 'groupId' | 'windowId'>>()
  function refreshTargets(): void {
    candidates.clear()
    const targets: [string, string][] = []
    for (const disc of current().discs) {
      for (const display of disc.groups) {
        const key = `${disc.id}/group/${display.id}`
        candidates.set(key, { ownerId: disc.id, groupId: display.id })
        targets.push([key, `${disc.name} / ${display.name}`])
      }
      for (const window of disc.windows.filter(window => !window.groupId)) {
        const key = `${disc.id}/window/${window.id}`
        candidates.set(key, { ownerId: disc.id, windowId: window.id })
        targets.push([key, `${disc.name} / ${window.name}`])
      }
    }
    if (!candidates.has(selected)) selected = targets[0]?.[0] ?? ''
    find.disabled = !selected
    placementControls.replaceChildren(row(
      select('Placement target', selected, targets, value => { selected = value }),
      select<Objective>('Placement objective', objective, [
        ['readable', 'Readable at every sample'], ['simultaneous', 'More simultaneous value changes'], ['stable', 'More unchanged samples'],
      ], value => { objective = value }),
      toggle('Allow target substitutions', allowTargetSubstitutions, value => { allowTargetSubstitutions = value }),
      find,
    ))
  }
  function stop(): void {
    worker?.terminate()
    worker = undefined
    run.disabled = false
    find.disabled = !selected
  }
  function request(placement?: PlacementRequest): void {
    report = undefined
    hasResults = false
    results.replaceChildren()
    exportButton.disabled = true
    statsButton.disabled = true
    try {
      worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
      run.disabled = true
      find.disabled = true
      message.textContent = placement ? 'Checking physically readable placements…' : 'Analyzing window states…'
      worker.onmessage = (event: MessageEvent<AnalysisResponse>) => {
        stop()
        if ('error' in event.data) {
          message.textContent = event.data.error
          return
        }
        hasResults = true
        if ('placements' in event.data) {
          const { placements } = event.data
          message.textContent = placements.length
            ? `${placements.length} candidates readable at every sampled stop`
            : 'No readable candidate in the searched positions and phases.'
          const view = table(['Center (mm)', 'Angle', 'Track phase or targets', 'Simultaneous changes', 'Unchanged samples', ''])
          for (const candidate of placements) view.add(
            `${candidate.xMm.toFixed(2)}, ${candidate.yMm.toFixed(2)}`, `${candidate.angleDeg.toFixed(2)}°`,
            candidate.track ? `${candidate.track.trackId} · ${candidate.track.phase.toFixed(2)}°`
              : candidate.links?.map(link => link.trackId).join(', ') || 'Current',
            candidate.simultaneous, candidate.unchanged, button('Apply placement', () => apply(candidate)),
          )
          if (placements.length) results.replaceChildren(view.element)
          return
        }
        report = event.data.report
        results.replaceChildren(...analysisTables(report))
        exportButton.disabled = false
        statsButton.disabled = false
        message.textContent = `${report.rows.length} samples · ${report.simultaneous} simultaneous value changes · ${report.simultaneousSegments} simultaneous segment crossings`
      }
      worker.onerror = () => {
        stop()
        message.textContent = 'The analysis worker could not run.'
      }
      worker.postMessage({ config: current(), start, end, interval, placement } satisfies AnalysisRequest)
    } catch (error) {
      stop()
      message.textContent = error instanceof Error ? error.message : 'Analysis failed.'
    }
  }
  const run = button('Analyze interval', () => request())
  const find = button('Find placements', () => {
    const target = candidates.get(selected)
    if (target) request({ ...target, objective, allowTargetSubstitutions, start, end, stride: interval })
  })
  refreshTargets()
  host.append(row(
    field('First step', start, value => { start = value === '' ? NaN : Number(value) }, 'number'),
    field('Last step', end, value => { end = value === '' ? NaN : Number(value) }, 'number'),
    field('Sample every', interval, value => { interval = value === '' ? NaN : Number(value) }, 'number'),
    run, exportButton, statsButton,
  ), placementControls, message, results)
  return {
    invalidate: () => {
      refreshTargets()
      if (!hasResults && !worker) return
      stop()
      hasResults = false
      report = undefined
      exportButton.disabled = true
      statsButton.disabled = true
      results.replaceChildren()
      message.textContent = 'The design changed. Run analysis again to update the results.'
    },
  }
}

function analysisTables(report: Analysis): HTMLElement[] {
  const summary = (heading: string, entries: Iterable<{ label: string; count: number }>) => {
    const sorted = [...entries].sort((a, b) => b.count - a.count)
    const result = table(['State or transition', 'Count', 'Relative frequency'])
    for (const entry of sorted) {
      const meter = document.createElement('meter')
      meter.max = sorted[0].count
      meter.value = entry.count
      meter.setAttribute('aria-label', `${entry.count} occurrences`)
      result.add(entry.label, entry.count, meter)
    }
    const details = document.createElement('details')
    details.append(text('summary', heading), result.element)
    return details
  }
  const intervals = table(['First unchanged sample', 'Last unchanged sample', 'Elapsed steps'])
  for (const interval of report.unchanged) intervals.add(interval.start, interval.end, interval.end - interval.start)
  const unchanged = document.createElement('details')
  unchanged.append(text('summary', 'Unchanged intervals'), intervals.element)

  const sequences = table(['First aperture', 'Second aperture', 'Relation', 'Lag (steps)'])
  for (const item of report.sequences) sequences.add(item.first, item.second ?? '', item.kind, item.lag)
  const patterns = document.createElement('details')
  patterns.append(text('summary', 'Repeated and phase-shifted patterns'), sequences.element)
  const trace = table(['Step', 'Readable values', 'Value changes', 'Segment crossings'])
  for (const sample of report.rows.slice(0, 100)) {
    trace.add(sample.step, sample.windows.map(window =>
      `${window.name} · ${window.readings.join(', ') || 'None'}${window.flags.length ? ` (${window.flags.join(', ')})` : ''}`).join(' | '), sample.changes, sample.segmentChanges)
  }
  const samples = document.createElement('details')
  samples.append(text('summary', report.rows.length > 100 ? 'First 100 samples (full trace in CSV)' : 'Sample trace'), trace.element)
  return [
    summary('State frequencies', report.frequencies.values()),
    summary('Transition frequencies', report.transitions.values()),
    unchanged, patterns, samples,
  ]
}
