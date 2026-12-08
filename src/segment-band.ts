import { button, group, row, select } from './forms'
import type { Segment } from './model'
import { segmentColor, segmentSequence, segmentValue } from './segment-sequence'

type Column = 'value' | 'color'
type Update = { id: string } & Partial<Pick<Segment, Column>>

export function segmentBand(
  segments: Segment[], active: string, colors: string[],
  activate: (id: string) => void, apply: (updates: Update[]) => void,
): { panel: HTMLElement; sync: (segments: Segment[], active: string, colors?: string[]) => void } {
  const grid = document.createElement('div')
  grid.className = 'segment-band'
  grid.setAttribute('aria-label', 'Segments in angular order')
  const message = document.createElement('output')
  message.setAttribute('aria-live', 'polite')
  const bulk = document.createElement('textarea')
  bulk.rows = 2
  bulk.setAttribute('aria-label', 'Sequence row')
  bulk.placeholder = 'Paste a row of values or hex colors'
  const palette = document.createElement('div')
  palette.className = 'palette'
  palette.setAttribute('aria-label', 'Document colors')
  const selected = new Set<number>()
  let anchor = Math.max(0, segments.findIndex(segment => segment.id === active))
  const chosenColor = document.createElement('input')
  chosenColor.type = 'color'
  chosenColor.setAttribute('aria-label', 'Color for selected segments')

  const scopes = [
    ['all', 'Entire sequence'], ['selected', 'Selected segments'],
  ] as const
  let scope: typeof scopes[number][0] = 'all'
  const scopeField = select('Sequence scope', scope, scopes, value => { scope = value })
  const scopeInput = scopeField.querySelector('select')!

  function destinations(): number[] {
    if (scope === 'all') return segments.map((_, index) => index)
    if (!selected.size) throw new Error('Select at least one segment or choose Entire sequence.')
    return [...selected].sort((a, b) => a - b)
  }

  function availableColorCells(): number[] {
    return selected.size ? [...selected] : [segments.findIndex(segment => segment.id === active)]
  }

  function report(action: () => void): void {
    try {
      action()
      message.textContent = ''
    } catch (error) {
      message.textContent = error instanceof Error ? error.message : 'Invalid sequence.'
    }
  }

  function paste(text: string, column: Column): void {
    report(() => {
      const indices = destinations()
      if (column === 'color') {
        const values = segmentSequence(text, indices.length, segmentColor)
        apply(indices.map((index, i) => ({ id: segments[index].id, color: values[i] })))
        drawPalette(values)
      } else {
        const values = segmentSequence(text, indices.length, segmentValue)
        apply(indices.map((index, i) => ({ id: segments[index].id, value: values[i] })))
        for (const [i, index] of indices.entries()) cells[index].value.value = values[i] === null ? '' : String(values[i])
      }
    })
  }

  function copyText(column: Column): string {
    return destinations().map(index => segments[index][column] ?? '_').join('\t')
  }

  function copy(column: Column): void {
    report(() => {
      bulk.value = copyText(column)
      bulk.select()
      if (navigator.clipboard) {
        void navigator.clipboard.writeText(bulk.value).then(
          () => { message.textContent = 'Sequence copied.' },
          () => { message.textContent = 'Sequence selected in the row. Use your system copy shortcut.' },
        )
      }
    })
  }

  function applyColor(color: string): void {
    report(() => {
      const updates = availableColorCells().map(index => ({ id: segments[index].id, color: segmentColor(color) }))
      apply(updates)
      drawPalette([color])
    })
  }

  function drawPalette(recent: string[]): void {
    colors = [...new Set([...recent, ...colors])].slice(0, 16)
    palette.replaceChildren(...colors.map(color => {
      const swatch = button(color, () => { chosenColor.value = color; applyColor(color) })
      swatch.className = 'palette-swatch'
      swatch.style.backgroundColor = color
      swatch.setAttribute('aria-label', `Apply ${color}`)
      swatch.title = color
      return swatch
    }))
  }

  function navigate(event: KeyboardEvent, index: number, column: Column): void {
    const delta = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0
    if (!delta && event.key !== 'Enter') return
    event.preventDefault()
    const source = cells[index][column]
    if (event.key === 'Enter') {
      if (column === 'value') commit(index, column, source)
      source.select()
      return
    }
    const next = index + delta
    if (next < 0 || next >= cells.length) return
    if (event.shiftKey) {
      if (!selected.size) anchor = index
      selectRange(next)
      cells[next][column].focus()
    } else {
      cells[next][column].focus()
      if (column === 'value') cells[next][column].select()
    }
  }

  function selectRange(end: number): void {
    selected.clear()
    const first = Math.min(end, anchor)
    const last = Math.max(end, anchor)
    for (let index = first; index <= last; index++) selected.add(index)
    scopeFromSelection()
  }

  function scopeFromSelection(): void {
    scope = selected.size ? 'selected' : 'all'
    scopeInput.value = scope
    drawSelection()
  }

  function drawSelection(): void {
    cells.forEach((cell, index) => {
      cell.selected.checked = selected.has(index)
      cell.wrapper.classList.toggle('selected', selected.has(index))
      cell.wrapper.classList.toggle('active', segments[index].id === active)
    })
    selectionStatus.textContent = selected.size ? `${selected.size} selected` : 'Active segment only'
  }

  function commit(index: number, column: Column, input: HTMLInputElement): void {
    const segment = segments[index]
    report(() => {
      if (column === 'color') {
        const color = segmentColor(input.value)
        if (segment.color !== color) apply([{ id: segment.id, color }])
        drawPalette([color])
      } else {
        const value = segmentValue(input.value)
        if (segment.value !== value) apply([{ id: segment.id, value }])
        input.value = value === null ? '' : String(value)
      }
    })
  }

  const cells = segments.map((segment, index) => {
    const wrapper = document.createElement('div')
    wrapper.className = 'segment-cell'
    const selectedCell = document.createElement('input')
    selectedCell.type = 'checkbox'
    selectedCell.setAttribute('aria-label', `Select segment ${index + 1}`)
    selectedCell.addEventListener('click', event => {
      if (event.shiftKey) selectRange(index)
      else {
        anchor = index
        if (selectedCell.checked) selected.add(index)
        else selected.delete(index)
        scopeFromSelection()
      }
      activate(segment.id)
    })
    const label = document.createElement('label')
    label.className = 'segment-index'
    label.append(selectedCell, String(index + 1))
    const value = document.createElement('input')
    value.type = 'text'
    value.inputMode = 'decimal'
    value.setAttribute('aria-label', `Value for segment ${index + 1}`)
    const color = document.createElement('input')
    color.type = 'color'
    color.setAttribute('aria-label', `Color for segment ${index + 1}`)
    for (const [column, input] of [['value', value], ['color', color]] as const) {
      input.addEventListener('focus', () => activate(segment.id))
      input.addEventListener('change', () => commit(index, column, input))
      input.addEventListener('keydown', event => navigate(event, index, column))
      input.addEventListener('paste', event => {
        event.preventDefault()
        const text = event.clipboardData?.getData('text/plain') ?? ''
        paste(text, text.includes('#') ? 'color' : column)
      })
      input.addEventListener('copy', event => {
        if (scope === 'all' && column === 'value' && input.selectionStart !== input.selectionEnd) return
        event.preventDefault()
        report(() => { event.clipboardData?.setData('text/plain', copyText(column)) })
      })
    }
    wrapper.append(label, value, color)
    grid.append(wrapper)
    return { wrapper, selected: selectedCell, value, color }
  })

  // Tab visits consecutive values; swatches and checkboxes remain directly accessible.
  grid.addEventListener('keydown', event => {
    if (event.key !== 'Tab') return
    const index = cells.findIndex(cell => cell.value === event.target)
    if (index < 0) return
    const next = index + (event.shiftKey ? -1 : 1)
    if (next < 0 || next >= cells.length) return
    event.preventDefault()
    cells[next].value.focus()
    cells[next].value.select()
  })

  const selectionStatus = document.createElement('span')
  const hint = document.createElement('p')
  hint.className = 'hint'
  hint.textContent = 'Paste a spreadsheet row. Use _ or an empty comma/tab cell for a blank value. Shift-click selects a range.'
  const panel = group('Sequence values and colors', grid, hint, bulk,
    row(scopeField, button('Replace values', () => paste(bulk.value, 'value')),
      button('Replace colors', () => paste(bulk.value, 'color'))),
    row(button('Copy values', () => copy('value')), button('Copy colors', () => copy('color'))),
    row(chosenColor, button('Apply color', () => applyColor(chosenColor.value)),
      button('Clear selection', () => { selected.clear(); scopeFromSelection() }), selectionStatus),
    palette, message,
  )

  function sync(next: Segment[], nextActive: string, recent: string[] = []): void {
    segments = next
    active = nextActive
    cells.forEach((cell, index) => {
      const value = segments[index].value === null ? '' : String(segments[index].value)
      if (document.activeElement !== cell.value) cell.value.value = value
      cell.color.value = segments[index].color
    })
    drawSelection()
    if (recent.length) drawPalette(recent)
  }
  drawPalette([])
  sync(segments, active)
  return { panel, sync }
}
