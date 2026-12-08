import { button, field, group, labelOptions, numeric, row, select, toggle } from './forms'
import { defaultGraphColor, imageTypes, newId, type DocumentConfig, type ReferenceImage, type ReferenceLink, type ReferenceNode } from './model'
import type { Edit } from './properties'

function dataUrl(file: File): Promise<string> {
  const reader = new FileReader()
  return new Promise((resolve, reject) => {
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error('The image could not be read.'))
    reader.readAsDataURL(file)
  })
}

export async function readReference(file: File): Promise<Omit<ReferenceImage, 'widthMm' | 'heightMm'> & { aspect: number }> {
  const type = imageTypes.find(type => type === file.type)
  if (!type || file.size > 2_000_000) throw new Error('Choose an SVG, PNG, JPEG or WebP of at most 2 MB.')
  const url = await dataUrl(file)
  // Image decoding keeps imported SVG in the browser's image context.
  const image = new Image()
  image.src = url
  try { await image.decode() }
  catch { throw new Error('The image could not be decoded.') }
  return {
    id: newId(), name: file.name.slice(0, 80) || 'Reference image', type, data: url.slice(url.indexOf(',') + 1),
    xMm: 0, yMm: 0, opacity: 0.6, visible: true, aspect: image.naturalWidth / image.naturalHeight || 1,
  }
}

export function referenceProperties(config: DocumentConfig, edit: Edit, startImport: () => void): HTMLElement[] {
  const images = group('Reference images', button('Import image', startImport))
  for (const reference of config.references) {
    const change = (apply: (next: ReferenceImage) => void, structural = false) => edit(next => {
      const match = next.references.find(item => item.id === reference.id)
      if (match) apply(match)
    }, structural)
    images.append(group(reference.name,
      field('Image name', reference.name, value => change(next => { next.name = value }, true)),
      toggle('Show reference', reference.visible, value => change(next => { next.visible = value })),
      numeric('Image center X (mm)', reference.xMm, value => change(next => { next.xMm = value })),
      numeric('Image center Y (mm)', reference.yMm, value => change(next => { next.yMm = value })),
      numeric('Image width (mm)', reference.widthMm, value => change(next => { next.widthMm = value })),
      numeric('Image height (mm)', reference.heightMm, value => change(next => { next.heightMm = value })),
      numeric('Image opacity', reference.opacity, value => change(next => { next.opacity = value })),
      button('Delete image', () => edit(next => { next.references = next.references.filter(item => item.id !== reference.id) }, true)),
    ))
  }
  const graph = group('Reference nodes and links', button('Add node', () => edit(next => {
    next.nodes.push({ id: newId(), name: `Node ${next.nodes.length + 1}`, xMm: 0, yMm: 0 })
  }, true)))
  const options = config.nodes.map(node => [node.id, node.name] as const)
  for (const node of config.nodes) {
    const change = (apply: (next: ReferenceNode) => void, structural = false) => edit(next => {
      const match = next.nodes.find(item => item.id === node.id)
      if (match) apply(match)
    }, structural)
    graph.append(group(node.name,
      field('Node name', node.name, value => change(next => { next.name = value }, true)),
      toggle('Show label', node.showLabel !== false, value => change(next => { next.showLabel = value })),
      select('Node label orientation', node.labelOrientation ?? 'upright', labelOptions,
        value => change(next => { next.labelOrientation = value })),
      field('Node fill', node.fill ?? defaultGraphColor, value => change(next => { next.fill = value }), 'color'),
      toggle('Show node outline', node.outline !== undefined, value => change(next => { next.outline = value ? '#273542' : undefined }, true)),
      ...(node.outline ? [field('Node outline color', node.outline, value => change(next => { next.outline = value }), 'color')] : []),
      numeric('Node X (mm)', node.xMm, value => change(next => { next.xMm = value })),
      numeric('Node Y (mm)', node.yMm, value => change(next => { next.yMm = value })),
      button('Delete node', () => edit(next => {
        next.nodes = next.nodes.filter(item => item.id !== node.id)
        next.links = next.links.filter(link => link.from !== node.id && link.to !== node.id)
      }, true)),
    ))
  }
  const add = button('Add link', () => edit(next => {
    next.links.push({ id: newId(), from: config.nodes[0].id, to: config.nodes[1].id })
  }, true))
  add.disabled = options.length < 2
  graph.append(add)
  for (const link of config.links) {
    const change = (apply: (next: ReferenceLink) => void, structural = false) => edit(next => {
      const match = next.links.find(item => item.id === link.id)
      if (match) apply(match)
    }, structural)
    graph.append(group('Link',
      select('From node', link.from, options.filter(([key]) => key !== link.to), value => change(next => { next.from = value }, true)),
      select('To node', link.to, options.filter(([key]) => key !== link.from), value => change(next => { next.to = value }, true)),
      toggle('Directed link', link.directed ?? false, value => change(next => { next.directed = value })),
      field('Link color', link.color ?? defaultGraphColor, value => change(next => { next.color = value }), 'color'),
      row(button('Reverse endpoints', () => change(next => { [next.from, next.to] = [next.to, next.from] }, true)),
        button('Delete link', () => edit(next => { next.links = next.links.filter(item => item.id !== link.id) }, true))),
    ))
  }
  return [images, graph]
}
