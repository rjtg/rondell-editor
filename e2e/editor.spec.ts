import { readFile } from 'node:fs/promises'
import { expect, test, type Page } from '@playwright/test'

async function enter(page: Page, label: string, value: string): Promise<void> {
  const input = page.getByLabel(label, { exact: true })
  await input.fill(value)
  await input.press('Tab')
}

test('builds a design, manipulates a window, analyzes cycles, and reopens JSON', async ({ page }) => {
  const failures: string[] = []
  page.on('pageerror', error => failures.push(error.message))
  await page.goto('./')
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await expect(page.locator('[data-layer]')).toHaveCount(0)
  await page.getByRole('button', { name: 'Add disc', exact: true }).click()
  await enter(page, 'Name', 'Disc A')
  await enter(page, 'Period (steps/revolution)', '8')
  await page.getByRole('button', { name: 'Add track', exact: true }).click()
  await enter(page, 'Segment count', '4')
  await enter(page, 'Segment text', 'Alpha')
  await enter(page, 'Segment value', '7')
  await page.getByLabel('Segment symbol').selectOption('diamond')
  await page.getByLabel('Equal segment sizes').uncheck()
  await enter(page, 'Segment sweep (°)', '45')
  await page.getByRole('button', { name: 'Add disc', exact: true }).click()
  await enter(page, 'Name', 'Disc B')
  await enter(page, 'Diameter (mm)', '120')
  await enter(page, 'Period (steps/revolution)', '6')
  await page.getByLabel('Direction').selectOption('ccw')
  await page.getByRole('button', { name: 'Duplicate', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Disc B copy', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Delete layer', exact: true }).click()
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Disc B copy', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Disc B copy', exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: 'Add stationary layer' }).click()
  await enter(page, 'Name', 'Cover')
  await page.getByRole('button', { name: 'Add window' }).click()
  await page.getByLabel('Window shape').selectOption('circle')
  await enter(page, 'Window X (mm)', '30')
  await enter(page, 'Window Y (mm)', '-135')
  await enter(page, 'Window radius (mm)', '8')
  await expect(page.locator('svg mask circle')).toHaveCount(2)
  await expect(page.locator('#window-states')).toContainText('Alpha')
  await page.getByRole('button', { name: 'Lower', exact: true }).click()
  await page.getByRole('button', { name: 'Lower', exact: true }).click()
  await expect(page.locator('#window-states')).toContainText('obstructed')
  await page.getByRole('button', { name: 'Raise', exact: true }).click()
  await page.getByRole('button', { name: 'Raise', exact: true }).click()
  await expect(page.locator('#window-states')).toContainText('Alpha')
  await page.getByRole('button', { name: 'Isolate' }).click()
  await expect(page.locator('[data-layer]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Isolate' }).click()

  const handle = page.locator('[data-handle="window"]')
  const box = await handle.boundingBox()
  if (!box) throw new Error('Window handle was not rendered.')
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
  await page.mouse.down()
  await page.mouse.move(box.x + box.width / 2 + 20, box.y + box.height / 2, { steps: 4 })
  await page.mouse.up()
  await expect(page.getByLabel('Window X (mm)')).not.toHaveValue('30')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByLabel('Window X (mm)')).toHaveValue('30')
  const view = page.locator('#preview svg')
  const fitted = await view.getAttribute('viewBox')
  await page.getByRole('button', { name: 'Zoom in' }).click()
  const zoomed = await view.getAttribute('viewBox')
  expect(zoomed).not.toBe(fitted)
  const center = await view.boundingBox()
  if (!center) throw new Error('Canvas was not rendered.')
  await page.keyboard.down('Shift')
  await page.mouse.move(center.x + center.width / 2, center.y + center.height / 2)
  await page.mouse.down()
  await page.mouse.move(center.x + center.width / 2 + 25, center.y + center.height / 2 + 15)
  await page.mouse.up()
  await page.keyboard.up('Shift')
  await expect(view).not.toHaveAttribute('viewBox', zoomed!)
  await page.getByRole('button', { name: 'Fit', exact: true }).click()
  await expect(view).toHaveAttribute('viewBox', fitted!)

  await expect(page.locator('#period')).toContainText('24 steps')
  await enter(page, 'Step', '25')
  await expect(page.locator('#positions')).toContainText('Cycle 2')
  await expect(page.locator('#positions')).toContainText('300.00°')
  await page.getByRole('button', { name: 'Previous step', exact: true }).click()
  await expect(page.getByLabel('Step', { exact: true })).toHaveValue('24')
  await page.getByRole('button', { name: '+ cycle', exact: true }).click()
  await expect(page.getByLabel('Step', { exact: true })).toHaveValue('48')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(async () => Number(await page.getByLabel('Step', { exact: true }).inputValue())).toBeGreaterThan(48)
  await page.getByRole('button', { name: 'Pause', exact: true }).click()
  await page.getByRole('button', { name: 'Analyze interval' }).click()
  await expect(page.getByRole('button', { name: 'Download CSV' })).toBeEnabled()
  const csvDownload = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download CSV' }).click()
  const csv = await readFile(await (await csvDownload).path(), 'utf8')
  expect(csv).toContain('step,window_id,window,target,contents,flags,signature,changed_windows')
  expect(csv.split('\r\n')).toHaveLength(51)

  const save = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save JSON' }).click()
  const path = await (await save).path()
  const original = JSON.parse(await readFile(path, 'utf8'))
  expect(original.discs[2].windows[0].shape).toEqual({ kind: 'circle', radiusMm: 8 })
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.locator('#file').setInputFiles(path)
  await expect(page.locator('#status')).toHaveText('Document opened.')
  const roundTrip = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save JSON' }).click()
  expect(JSON.parse(await readFile(await (await roundTrip).path(), 'utf8'))).toEqual(original)
  await page.getByLabel('Autosave', { exact: true }).check()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Cover', exact: true })).toBeVisible()
  await page.getByLabel('Autosave', { exact: true }).uncheck()
  expect(failures).toEqual([])
})

test('imports a reference, exports production SVG at a one-to-one scale, and rejects invalid imports', async ({ page }) => {
  await page.goto('./')
  await page.locator('#reference-file').setInputFiles({
    name: 'Reference.svg', mimeType: 'image/svg+xml',
    buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="50"><rect width="100" height="50" fill="#88aabb"/></svg>'),
  })
  await expect(page.locator('svg image')).toHaveCount(1)
  await page.getByRole('button', { name: 'Add node', exact: true }).click()
  await page.getByRole('button', { name: 'Add node', exact: true }).click()
  await page.getByRole('button', { name: 'Add link', exact: true }).click()
  await expect(page.locator('[data-role="reference-graph"] line')).toHaveCount(1)
  await page.getByRole('button', { name: 'Add stationary layer' }).click()
  await page.getByRole('button', { name: 'Add window' }).click()
  await page.getByLabel('Window shape').selectOption('sector')
  await page.getByRole('button', { name: 'Export SVG', exact: true }).click()
  await enter(page, 'Page bleed (mm)', '2')
  const save = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download SVG', exact: true }).click()
  const xml = await readFile(await (await save).path(), 'utf8')
  const metrics = await page.evaluate(svg => {
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
    return {
      error: doc.querySelector('parsererror')?.textContent,
      width: doc.documentElement.getAttribute('width'),
      viewBox: doc.documentElement.getAttribute('viewBox'),
      cutRadius: doc.querySelector('#cutting-outlines circle')?.getAttribute('r'),
      windowArc: doc.querySelector('#cutting-outlines path')?.getAttribute('d'),
      groups: [...doc.querySelectorAll('svg > g')].map(group => group.id),
      ruler: doc.querySelector('[data-length-mm]')?.getAttribute('data-length-mm'),
    }
  }, xml)
  expect(metrics.error).toBeUndefined()
  expect(metrics.width).toBe('380mm')
  expect(metrics.viewBox).toBe('-190 -190 380 380')
  expect(metrics.cutRadius).toBe('180')
  expect(metrics.windowArc).toContain('A165.6')
  expect(metrics.groups).toEqual(['printable-content', 'cutting-outlines', 'alignment-markers'])
  expect(metrics.ruler).toBe('10')

  const json = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save JSON' }).click()
  const path = await (await json).path()
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await expect(page.locator('svg image')).toHaveCount(0)
  await page.locator('#file').setInputFiles(path)
  await expect(page.locator('svg image')).toHaveCount(1)
  await expect(page.locator('[data-role="reference-graph"] line')).toHaveCount(1)
  await expect(page.locator('svg mask path')).toHaveCount(1)

  await page.locator('#file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{"schemaVersion":999}') })
  await expect(page.locator('#status')).toContainText('Unsupported schema version')
  await expect(page.locator('[data-layer]')).toHaveCount(4)
})

test('keeps the editor operable on a narrow viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('./')
  await page.getByRole('button', { name: 'Document settings', exact: true }).click()
  await enter(page, 'Steps per cycle', '12')
  await expect(page.getByLabel('Steps per cycle', { exact: true })).toHaveValue('12')
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390)
})

test('reveals rotating artwork through a stationary circular mask and exports the composed view', async ({ page }) => {
  await page.goto('./')
  const disc = {
    id: 'target', name: 'Disc A', diameterMm: 180, periodSteps: 4, initialAngleDeg: 0,
    direction: 1, visible: true, rotating: true, opacity: 1, color: '#ffffff', windows: [],
    tracks: [{
      id: 'track', name: 'Track 1', radiusMm: 54, widthMm: 28, startDeg: -45, uniform: true, stroke: '#273542',
      segments: ['#ff0000', '#ffff00', '#0000ff', '#00ff00'].map((color, i) => ({
        id: `cell-${i}`, sweepDeg: 90, color, text: '', value: null, symbol: 'none',
      })),
    }],
  }
  const cover = {
    ...disc, id: 'cover', name: 'Cover', rotating: false, color: '#eeeeee', tracks: [],
    windows: [{
      id: 'cut', name: 'Window 1', targetId: 'target', xMm: 0, yMm: -54, angleDeg: 0, shape: { kind: 'circle', radiusMm: 7 },
    }],
  }
  await page.locator('#file').setInputFiles({
    name: 'example.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      schemaVersion: 2, canvasDiameterMm: 200, stepsPerCycle: 5, stepUnit: 'step', currentStep: 0,
      discs: [disc, cover], references: [], nodes: [], links: [],
    })),
  })
  await expect(page.locator('#status')).toHaveText('Document opened.')
  const readColors = () => page.locator('#preview svg').evaluate(async (svg) => {
    const copy = svg.cloneNode(true) as SVGSVGElement
    copy.setAttribute('viewBox', '-100 -100 200 200')
    copy.setAttribute('width', '200')
    copy.setAttribute('height', '200')
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy))
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 200
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0)
    return [[100, 46], [110, 46]].map(([x, y]) => [...context.getImageData(x, y, 1, 1).data])
  })
  expect(await readColors()).toEqual([[255, 0, 0, 255], [238, 238, 238, 255]])
  await page.getByRole('button', { name: 'Next step' }).click()
  expect(await readColors()).toEqual([[0, 255, 0, 255], [238, 238, 238, 255]])
  await page.getByRole('button', { name: 'Export SVG', exact: true }).click()
  const save = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download SVG', exact: true }).click()
  const xml = await readFile(await (await save).path(), 'utf8')
  expect(xml).toContain('width="216mm"')
  expect(xml).toContain('rotate(90)')
  expect(xml).toContain('mask="url(#rondell-cut-1)"')

  const driver = {
    ...disc, id: 'driver', name: 'Disc B', diameterMm: 30, tracks: [],
    rotation: { mode: 'independent', periodSteps: 4, direction: 1, manualAngleDeg: 0 },
  }
  await page.locator('#file').setInputFiles({
    name: 'coupled.json', mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({
      schemaVersion: 3, canvasDiameterMm: 200, stepsPerCycle: 5, stepUnit: 'step', currentStep: 0,
      discs: [
        driver,
        { ...disc, rotation: { mode: 'coupled', driverId: driver.id, numerator: 1, denominator: 2, direction: 1 } },
        { ...cover, rotation: { mode: 'stationary' } },
      ],
      references: [], nodes: [], links: [],
    })),
  })
  await expect(page.locator('[data-disc-angle="target"]')).toContainText('Driven by Disc B × 1/2')
  expect(await readColors()).toEqual([[255, 0, 0, 255], [238, 238, 238, 255]])
  await enter(page, 'Step', '2')
  const timelineColors = await readColors()
  expect(timelineColors).toEqual([[0, 255, 0, 255], [238, 238, 238, 255]])
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await page.getByRole('button', { name: 'Disc B', exact: true }).click()
  await enter(page, 'Manual rotation (°)', '180')
  await page.getByRole('button', { name: 'Document settings', exact: true }).click()
  expect(await readColors()).toEqual(timelineColors)
})

test('configures, drives, and reopens a coupled train with multi-turn canvas rotation', async ({ page }) => {
  await page.goto('./')
  const angle = (id: string) => page.locator(`[data-disc-angle="${id}"]`)
  await page.getByRole('button', { name: 'Disc B', exact: true }).click()
  await page.getByRole('combobox', { name: 'Motion', exact: true }).selectOption('coupled')
  await page.getByLabel('Driving disc').selectOption({ label: 'Disc A' })
  await enter(page, 'Ratio numerator', '2')
  await enter(page, 'Ratio denominator', '3')
  await page.getByRole('button', { name: 'Disc C', exact: true }).click()
  await page.getByRole('combobox', { name: 'Motion', exact: true }).selectOption('coupled')
  await page.getByLabel('Driving disc').selectOption({ label: 'Disc B' })
  await enter(page, 'Ratio denominator', '2')
  await page.getByLabel('Coupling direction').selectOption('opposite')
  await enter(page, 'Initial angular offset (°)', '15')
  await expect(angle('disc-c')).toContainText('-1/3 × Disc A')
  await expect(page.locator('#period')).toContainText('72 steps')

  await enter(page, 'Step', '24')
  await expect(angle('disc-a')).toContainText('0.00°')
  await expect(angle('disc-b')).toContainText('240.00°')
  await expect(angle('disc-c')).toContainText('255.00°')
  await page.getByRole('button', { name: 'Reset', exact: true }).click()
  await page.getByRole('button', { name: 'Disc A', exact: true }).click()
  const at = (bearing: number, radius = 180) => page.locator('#preview svg').evaluate((node, point) => {
    const matrix = (node as SVGSVGElement).getScreenCTM()!
    const radians = point.bearing * Math.PI / 180
    const position = new DOMPoint(point.radius * Math.sin(radians), -point.radius * Math.cos(radians)).matrixTransform(matrix)
    return { x: position.x, y: position.y }
  }, { bearing, radius })
  const start = await at(0)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  for (let bearing = 30; bearing <= 720; bearing += 30) {
    const position = await at(bearing)
    await page.mouse.move(position.x, position.y)
    if (bearing === 360) await expect(angle('disc-b')).toContainText('240.00°')
  }
  await expect(angle('disc-b')).toContainText('120.00°')
  await expect(angle('disc-c')).toContainText('135.00°')
  await page.mouse.up()
  await expect(page.getByLabel('Manual rotation (°)')).toHaveValue('720')
  await expect(page.getByLabel('Step', { exact: true })).toHaveValue('0')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByLabel('Manual rotation (°)')).toHaveValue('0')
  await page.getByRole('button', { name: 'Redo', exact: true }).click()
  await expect(page.getByLabel('Manual rotation (°)')).toHaveValue('720')

  await page.getByLabel('Snap', { exact: true }).uncheck()
  const position = await at(12)
  await page.mouse.move(start.x, start.y)
  await page.mouse.down()
  await page.mouse.move(position.x, position.y)
  await page.mouse.up()
  const manual = Number(await page.getByLabel('Manual rotation (°)').inputValue())
  expect(manual).toBeGreaterThan(731)
  expect(manual).toBeLessThan(733)
  await enter(page, 'Manual rotation (°)', '720')
  await page.getByLabel('Snap', { exact: true }).check()
  await page.getByRole('button', { name: 'Disc B', exact: true }).click()
  const follower = await at(120, 145)
  const moved = await at(150, 145)
  await page.mouse.move(follower.x, follower.y)
  await page.mouse.down()
  await page.mouse.move(moved.x, moved.y)
  await page.mouse.up()
  await expect(angle('disc-a')).toContainText('45.00°')
  await expect(angle('disc-b')).toContainText('150.00°')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(angle('disc-b')).toContainText('120.00°')

  await page.getByRole('button', { name: 'Add stationary layer' }).click()
  await page.getByRole('button', { name: 'Add window' }).click()
  await page.getByLabel('Target layer').selectOption({ label: 'Disc B' })
  await enter(page, 'Window X (mm)', '0')
  await enter(page, 'Window Y (mm)', '-122')
  const content = await page.locator('#window-states tbody td').nth(2).textContent()
  expect(content).toBeTruthy()
  expect(content).not.toBe('None')
  await page.getByRole('button', { name: 'Analyze interval' }).click()
  await expect(page.getByRole('button', { name: 'Download statistics CSV' })).toBeEnabled()

  const save = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save JSON' }).click()
  const path = await (await save).path()
  const saved = JSON.parse(await readFile(path, 'utf8'))
  expect(saved.schemaVersion).toBe(4)
  expect(saved.discs[1].rotation).toEqual({ mode: 'coupled', driverId: 'disc-a', numerator: 2, denominator: 3, direction: 1 })
  expect(saved.discs[2].rotation).toEqual({ mode: 'coupled', driverId: 'disc-b', numerator: 1, denominator: 2, direction: -1 })
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.locator('#file').setInputFiles(path)
  await expect(angle('disc-b')).toContainText('120.00°')
  await expect(angle('disc-c')).toContainText('-1/3 × Disc A')
  await expect(page.locator('#window-states tbody td').nth(2)).toHaveText(content!)
})

test('renders real interleaved ink and exports a transparent component', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('combobox', { name: 'Built-in example' }).selectOption('interleaved')
  const sampling = async (svg: string) => page.evaluate(async xml => {
    const image = new Image()
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml)
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 220
    const context = canvas.getContext('2d')!
    context.drawImage(image, 0, 0, 220, 220)
    const relative = 12 * Math.PI / 180
    return [30, 50, 70, 90].map(radius => [...context.getImageData(
      Math.round(110 + radius * Math.sin(relative)), Math.round(110 - radius * Math.cos(relative)), 1, 1,
    ).data])
  }, svg)
  const preview = () => page.locator('#preview svg').evaluate(svg => {
    const copy = svg.cloneNode(true) as SVGSVGElement
    copy.setAttribute('viewBox', '-110 -110 220 220')
    copy.setAttribute('width', '220')
    copy.setAttribute('height', '220')
    return new XMLSerializer().serializeToString(copy)
  })
  const paint = [215, 230, 234, 255]
  const substrate = [220, 228, 230, 255]
  expect(await sampling(await preview())).toEqual([paint, paint, paint, paint])
  await page.getByRole('button', { name: 'Disc B', exact: true }).click()
  await page.getByRole('combobox', { name: 'Substrate', exact: true }).selectOption('opaque')
  expect(await sampling(await preview())).toEqual([paint, substrate, paint, substrate])
  await page.getByRole('combobox', { name: 'Substrate', exact: true }).selectOption('transparent')
  await page.getByRole('button', { name: 'Export SVG', exact: true }).click()
  await page.getByLabel('Alignment markers', { exact: true }).uncheck()
  await page.getByLabel('Cutting outlines', { exact: true }).uncheck()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download SVG', exact: true }).click()
  const svg = await readFile(await (await download).path(), 'utf8')
  expect(svg).toContain('width="210mm"')
  expect(svg).not.toContain('data-role="substrate"')
  const colors = await sampling(svg.replace('viewBox="-105 -105 210 210"', 'viewBox="-110 -110 220 220"'))
  expect(colors).toEqual([paint, [0, 0, 0, 0], paint, [0, 0, 0, 0]])
})

test('edits a composite readout and checks indexed stops and placement candidates', async ({ page }) => {
  await page.goto('./')
  const example = page.getByRole('combobox', { name: 'Built-in example' })
  await example.selectOption('composite')
  const readouts = page.locator('#window-states tbody td:nth-child(4)')
  await expect(readouts).toHaveText(['A · 1, B · 6', 'triangle'])
  await page.getByRole('button', { name: 'Cover', exact: true }).click()
  await page.getByRole('combobox', { name: 'Display group', exact: true }).selectOption('a')
  await expect(page.locator('[data-handle="group"]')).toBeVisible()
  const groupHandle = await page.locator('[data-handle="group"]').boundingBox()
  if (!groupHandle) throw new Error('Group handle was not rendered.')
  await page.mouse.move(groupHandle.x + groupHandle.width / 2, groupHandle.y + groupHandle.height / 2)
  await page.mouse.down()
  await page.mouse.move(groupHandle.x + groupHandle.width / 2 + 20, groupHandle.y + groupHandle.height / 2 + 30)
  await page.mouse.up()
  await expect(page.getByLabel('Group Y (mm)', { exact: true })).not.toHaveValue('-80')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await enter(page, 'Group Y (mm)', '-45')
  await expect(page.locator('#window-states')).toContainText('distant')
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(readouts).toHaveText(['A · 1, B · 6', 'triangle'])
  await page.getByRole('combobox', { name: 'View', exact: true }).selectOption('exploded')
  await expect(page.getByRole('img', { name: /Cross-section/ })).toBeVisible()
  await page.getByRole('combobox', { name: 'View', exact: true }).selectOption('construction')
  await expect(page.locator('#preview [data-role="substrate"]')).toHaveCount(0)
  await page.getByRole('combobox', { name: 'View', exact: true }).selectOption('assembled')

  await example.selectOption('indexed')
  await page.getByRole('button', { name: 'Advance detents', exact: true }).click()
  await expect(readouts).toHaveText(['8', '9', '10'])
  await page.getByRole('button', { name: 'Disc B', exact: true }).click()
  await page.getByRole('button', { name: 'Next detent', exact: true }).click()
  await expect(page.locator('[data-disc-angle="disc-b"]')).toContainText('Index mismatch')
  await expect(readouts).toHaveText(['8', '8', '10'])
  await page.getByRole('button', { name: 'Match timeline index' }).click()
  await expect(page.locator('[data-disc-angle="disc-b"]')).not.toContainText('Index mismatch')
  const angleHandle = await page.locator('[data-handle="angle"]').boundingBox()
  const targetPoint = await page.locator('#preview svg').evaluate(svg => {
    const matrix = (svg as SVGSVGElement).getScreenCTM()!
    const point = new DOMPoint(105 * Math.sin(70 * Math.PI / 180), -105 * Math.cos(70 * Math.PI / 180)).matrixTransform(matrix)
    return { x: point.x, y: point.y }
  })
  if (!angleHandle) throw new Error('Indexed handle was not rendered.')
  await page.mouse.move(angleHandle.x + angleHandle.width / 2, angleHandle.y + angleHandle.height / 2)
  await page.mouse.down()
  await page.mouse.move(targetPoint.x, targetPoint.y)
  await expect(page.locator('#window-states')).toContainText('evaluated at indexed stops')
  await page.mouse.up()
  await expect(page.locator('[data-disc-angle="disc-b"]')).toContainText('80.00°')
  await expect(readouts).toHaveText(['8', '8', '10'])

  await example.selectOption('placement')
  await enter(page, 'Last step', '5')
  const target = page.getByRole('combobox', { name: 'Placement target' })
  await target.selectOption('cover/group/b')
  await page.getByRole('button', { name: 'Find placements' }).click()
  await expect(page.getByText('No readable candidate in the searched positions and phases.')).toBeVisible({ timeout: 15_000 })
  await target.selectOption('cover/group/a')
  await page.getByRole('combobox', { name: 'Placement objective' }).selectOption('simultaneous')
  await page.getByRole('button', { name: 'Find placements' }).click()
  await expect(page.getByText(/candidates readable at every sampled stop/)).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: 'Apply placement' }).first().click()
  await expect(page.getByText('The design changed. Run analysis again to update the results.')).toBeVisible()
  await page.getByRole('button', { name: 'Analyze interval' }).click()
  await expect(page.getByRole('button', { name: 'Download statistics CSV' })).toBeEnabled()
  await expect(page.getByText(/simultaneous value changes.*simultaneous segment crossings/)).toBeVisible()
})

test('edits a pattern shared by tracks at different radii and compares value and sector changes', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('combobox', { name: 'Built-in example' }).selectOption('repeats')
  await page.getByRole('button', { name: 'Disc A', exact: true }).click()
  const track = page.getByRole('combobox', { name: 'Track', exact: true })
  await track.selectOption({ label: 'Track C' })
  await expect(page.getByRole('combobox', { name: 'Shared pattern' })).toHaveValue('a')
  await expect(page.getByLabel('Track start (°)', { exact: true })).toHaveValue('30')
  await enter(page, 'Segment value', '42')
  await track.selectOption({ label: 'Track A' })
  await expect(page.getByLabel('Segment value', { exact: true })).toHaveValue('42')
  await expect(page.getByLabel('Track start (°)', { exact: true })).toHaveValue('-30')
  await expect(page.locator('#window-states tbody td:nth-child(4)').first()).toHaveText('42')
  await enter(page, 'Last step', '12')
  await page.getByRole('button', { name: 'Analyze interval' }).click()
  const next = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download statistics CSV' }).click()
  const csv = await readFile(await (await next).path(), 'utf8')
  expect(csv).toContain('"samples with simultaneous segment crossings","",12')
  expect(csv).not.toContain('"samples with simultaneous changes","",12')
})
