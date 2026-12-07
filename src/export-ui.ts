import { button, numeric, row, select, toggle } from './forms'
import type { DocumentConfig } from './model'
import { buildExport, type ExportOptions } from './render'

export function exportDialog(
  root: Element, current: () => DocumentConfig, selectedLayer: () => string,
  download: (name: string, content: string, type: string) => void,
): () => void {
  const dialog = document.createElement('dialog')
  dialog.setAttribute('aria-labelledby', 'export-heading')
  root.append(dialog)
  return () => {
    const config = current()
    const options: ExportOptions = {
      layerId: selectedLayer() || undefined, artwork: true, cutting: true, alignment: true, references: false, bleedMm: 0,
    }
    const heading = document.createElement('h2')
    heading.id = 'export-heading'
    heading.textContent = 'Export 1:1 SVG'
    const message = document.createElement('p')
    message.setAttribute('role', 'status')
    const instructions = document.createElement('p')
    instructions.textContent = 'Print at actual size, measure the 10 mm bar, and inspect cut contours before cutting. For component artwork, cut the window paths after printing.'
    const save = button('Download SVG', () => {
      try {
        const svg = buildExport(config, options)
        download(options.layerId ? 'rondell-component.svg' : 'rondell-composition.svg',
          new XMLSerializer().serializeToString(svg), 'image/svg+xml')
        dialog.close()
      } catch (error) {
        message.textContent = error instanceof Error ? error.message : 'SVG export failed.'
      }
    })
    dialog.replaceChildren(
      heading,
      select('Export scope', options.layerId ?? '', [['', 'Visible composition'], ...config.discs.map(disc => [disc.id, disc.name] as const)],
        value => { options.layerId = value || undefined }),
      numeric('Page bleed (mm)', 0, value => { options.bleedMm = value }),
      toggle('Printable content', true, value => { options.artwork = value }),
      toggle('Cutting outlines', true, value => { options.cutting = value }),
      toggle('Alignment markers', true, value => { options.alignment = value }),
      toggle('Reference images and graph', false, value => { options.references = value }),
      instructions, message,
      row(save, button('Cancel', () => dialog.close())),
    )
    dialog.showModal()
  }
}
