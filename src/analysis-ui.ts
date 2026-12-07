import { button, field, row } from './forms'
import type { DocumentConfig } from './model'
import type { AnalysisRequest, AnalysisResponse } from './analysis.worker'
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
  const result = table(['Window', 'Target', 'Visible content', 'Geometry checks'])
  for (const state of states) result.add(`${state.owner} / ${state.name}`, state.target, state.contents.join(', ') || 'None', state.flags.join(', ') || 'Clear')
  return [text('h3', 'Visible through windows'), result.element]
}

export function analysisPanel(
  host: HTMLElement, current: () => DocumentConfig, download: (name: string, content: string, type: string) => void,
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
  function stop(): void {
    worker?.terminate()
    worker = undefined
    run.disabled = false
  }
  const run = button('Analyze interval', () => {
    report = undefined
    results.replaceChildren()
    exportButton.disabled = true
    statsButton.disabled = true
    try {
      worker = new Worker(new URL('./analysis.worker.ts', import.meta.url), { type: 'module' })
      run.disabled = true
      message.textContent = 'Analyzing window states…'
      worker.onmessage = (event: MessageEvent<AnalysisResponse>) => {
        stop()
        if ('error' in event.data) {
          message.textContent = event.data.error
          return
        }
        report = event.data.report
        results.replaceChildren(...analysisTables(report))
        exportButton.disabled = false
        statsButton.disabled = false
        message.textContent = `${report.rows.length} samples · ${report.simultaneous} samples with simultaneous changes`
      }
      worker.onerror = () => {
        stop()
        message.textContent = 'The analysis worker could not run.'
      }
      worker.postMessage({ config: current(), start, end, interval } satisfies AnalysisRequest)
    } catch (error) {
      stop()
      message.textContent = error instanceof Error ? error.message : 'Analysis failed.'
    }
  })
  host.append(row(
    field('First step', start, value => { start = value === '' ? NaN : Number(value) }, 'number'),
    field('Last step', end, value => { end = value === '' ? NaN : Number(value) }, 'number'),
    field('Sample every', interval, value => { interval = value === '' ? NaN : Number(value) }, 'number'),
    run, exportButton, statsButton,
  ), message, results)
  return {
    invalidate: () => {
      if (!report && !worker) return
      stop()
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
  const intervals = table(['First unchanged sample', 'Last unchanged sample'])
  for (const interval of report.unchanged) intervals.add(interval.start, interval.end)
  const unchanged = document.createElement('details')
  unchanged.append(text('summary', 'Unchanged intervals'), intervals.element)

  const trace = table(['Step', 'Window states', 'Changed windows'])
  for (const sample of report.rows.slice(0, 100)) {
    trace.add(sample.step, sample.windows.map(window =>
      `${window.name} · ${window.contents.join(', ') || 'None'}${window.flags.length ? ` (${window.flags.join(', ')})` : ''}`).join(' | '), sample.changes)
  }
  const samples = document.createElement('details')
  samples.append(text('summary', report.rows.length > 100 ? 'First 100 samples (full trace in CSV)' : 'Sample trace'), trace.element)
  return [
    summary('State frequencies', report.frequencies.values()),
    summary('Transition frequencies', report.transitions.values()),
    unchanged, samples,
  ]
}
