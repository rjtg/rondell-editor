import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { blankDocument, independentRotation, makeDisc, makePattern, makeTrack } from '../src/model'

function example() {
  const config = blankDocument()
  config.canvasDiameterMm = 210
  for (const [index, angle] of [38, 17, 22].entries()) {
    const letter = ['a', 'b', 'c'][index]
    const disc = makeDisc(letter, `Disc ${letter.toUpperCase()}`, 200, index !== 0)
    disc.substrate = 'transparent'
    disc.initialAngleDeg = angle
    if (index === 1) disc.rotation = independentRotation(4)
    if (index === 2) disc.rotation = { mode: 'coupled', driverId: 'b', numerator: -1, denominator: 2, direction: 1 }
    const pattern = makePattern(letter, `Pattern ${letter.toUpperCase()}`, 4)
    for (const [sector, segment] of pattern.segments.entries()) {
      segment.text = `Field ${sector + 1}`
      segment.fields = [{ id: 'value', label: '', value: String(sector + 1), symbol: 'triangle' }]
      segment.sweepDeg = [80, 100, 85, 95][sector]
    }
    pattern.uniform = index !== 2
    const track = makeTrack('track', 100, pattern.id)
    Object.assign(track, { radiusMm: 30 + index * 25, widthMm: 18, startDeg: -45,
      labelOrientation: index === 2 ? 'upright' : 'outward' })
    disc.tracks.push(track)
    config.discs.push(disc)
    config.patterns.push(pattern)
  }
  return config
}

async function enter(page: Page, name: string, value: string) {
  const input = page.getByLabel(name, { exact: true })
  await input.fill(value)
  await input.press('Tab')
}

function readPrint(artwork: Locator) {
  return artwork.evaluate(svg => {
    const paths = [...svg.querySelectorAll('textPath')]
    return {
      angles: [...svg.querySelectorAll('[data-role="ink"]')].map(ink => ink.getAttribute('transform')),
      shapes: paths.map(path => svg.querySelector(path.getAttribute('href')!)!.getAttribute('d')),
      dots: paths.map(path => {
        const text = path.parentElement as unknown as SVGTextElement
        const world = text.getCTM()!
        const origin = new DOMPoint().matrixTransform(world)
        const point = text.getStartPositionOfChar(0).matrixTransform(world)
        const theta = text.getRotationOfChar(0) * Math.PI / 180
        const bottom = new DOMPoint(-Math.sin(theta), Math.cos(theta)).matrixTransform(world)
        const dx = point.x - origin.x
        const dy = point.y - origin.y
        const bx = bottom.x - origin.x
        const by = bottom.y - origin.y
        return (dx * bx + dy * by) / (Math.hypot(dx, dy) * Math.hypot(bx, by))
      }),
    }
  })
}

async function openExport(page: Page, scope: string) {
  await page.getByRole('button', { name: 'Export SVG', exact: true }).click()
  await page.getByRole('combobox', { name: 'Export scope' }).selectOption(scope)
  const exported = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download SVG', exact: true }).click()
  const xml = await readFile(await (await exported).path(), 'utf8')
  await page.evaluate(svg => {
    const frame = document.createElement('iframe')
    frame.title = 'Standalone SVG'
    frame.src = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))
    document.body.append(frame)
  }, xml)
  const print = await readPrint(page.frameLocator('iframe[title="Standalone SVG"]').locator('svg'))
  await page.locator('iframe[title="Standalone SVG"]').evaluate(frame => {
    URL.revokeObjectURL((frame as HTMLIFrameElement).src)
    frame.remove()
  })
  return print
}

test('prints every outward label toward the rim across quadrants, rotation and standalone export', async ({ page }) => {
  await page.goto('./')
  await page.locator('#file').setInputFiles({
    name: 'design.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(example())),
  })
  await page.getByRole('button', { name: 'Disc C', exact: true }).click()
  await page.getByRole('combobox', { name: 'Curved label orientation' }).selectOption('outward')
  const inks = page.locator('#preview [data-role="ink"]')
  const preview = page.locator('#preview svg')
  const baseline = await readPrint(preview)
  expect(baseline.dots).toHaveLength(24)
  expect(Math.min(...baseline.dots)).toBeGreaterThan(0.98)

  await enter(page, 'Initial angular offset (°)', '117')
  await enter(page, 'Step', '1')
  await expect(inks.nth(0)).toHaveAttribute('transform', 'rotate(38)')
  await expect(inks.nth(1)).toHaveAttribute('transform', 'rotate(107)')
  await expect(inks.nth(2)).toHaveAttribute('transform', 'rotate(72)')
  const advanced = await readPrint(preview)
  expect(advanced.shapes).toEqual(baseline.shapes)
  expect(Math.min(...advanced.dots)).toBeGreaterThan(0.98)
  const assembly = await openExport(page, '')
  expect(assembly.angles).toEqual(advanced.angles)
  expect(assembly.shapes).toEqual(advanced.shapes)
  expect(Math.min(...assembly.dots)).toBeGreaterThan(0.98)

  const save = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save JSON' }).click()
  const json = await (await save).path()
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.locator('#file').setInputFiles(json)
  await page.getByRole('button', { name: 'Disc C', exact: true }).click()
  await expect(page.getByRole('combobox', { name: 'Curved label orientation' })).toHaveValue('outward')
  await enter(page, 'Step', '8')
  await expect(inks.nth(1)).toHaveAttribute('transform', 'rotate(17)')
  await expect(inks.nth(2)).toHaveAttribute('transform', 'rotate(117)')
  expect((await readPrint(preview)).shapes).toEqual(baseline.shapes)

  const print = await openExport(page, 'c')
  expect(print.angles).toEqual(['rotate(117)'])
  expect(print.shapes).toEqual(baseline.shapes.slice(-8))
  expect(Math.min(...print.dots)).toBeGreaterThan(0.98)
})
