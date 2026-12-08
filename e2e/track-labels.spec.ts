import { readFile } from 'node:fs/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'

async function enter(page: Page, name: string, value: string) {
  const field = page.getByLabel(name, { exact: true })
  await field.fill(value)
  await field.press('Tab')
}

function artwork(svg: Locator) {
  return svg.evaluate(root => [...root.querySelectorAll('[data-track]')].map(track => ({
    id: track.getAttribute('data-track'),
    poses: [...track.querySelectorAll('[data-label-angle]')].map(placement => placement.getAttribute('data-label-angle')),
    segments: [...track.querySelectorAll('[data-segment]')].map(segment => segment.getAttribute('data-segment')),
    labels: [...track.querySelectorAll('textPath')].map(label => ({
      value: label.textContent,
      size: label.parentElement?.getAttribute('font-size'),
      path: root.querySelector(label.getAttribute('href')!)?.getAttribute('d'),
    })),
  })))
}

test('prints equal physical type on repeated label grids and reads them through stationary apertures', async ({ page }) => {
  await page.goto('./')
  await page.getByRole('combobox', { name: 'Built-in example' }).selectOption('label-grid')
  const svg = page.locator('#preview svg')
  const readouts = page.locator('#window-states tbody td:nth-child(4)')
  await expect(readouts).toHaveText(['2', '3'])
  await enter(page, 'Step', '1')
  await expect(readouts).toHaveText(['2', '6'])
  await enter(page, 'Step', '16')
  await expect(readouts).toHaveText(['2', '3'])
  const initial = await artwork(svg)
  expect(initial.map(track => track.labels.length)).toEqual([8, 16, 4])
  expect(initial.map(track => track.segments.length)).toEqual([2, 4, 4])
  expect(initial.flatMap(track => track.labels).every(label => label.size === '3.2')).toBe(true)

  await page.getByRole('button', { name: 'Disc A', exact: true }).click()
  const placement = page.getByRole('combobox', { name: 'Label placement' })
  await expect(placement).toHaveValue('grid')
  await expect(page.getByText('Angular pitch 45°')).toBeVisible()
  await enter(page, 'Label positions per revolution', '12')
  await expect(page.getByText('Angular pitch 30°')).toBeVisible()
  await enter(page, 'Label grid phase (°)', '15')
  const shifted = await artwork(svg)
  expect(shifted[0].poses.slice(0, 3)).toEqual(['15', '45', '75'])
  expect(shifted[0].segments).toEqual(initial[0].segments)
  await placement.selectOption('segment')
  expect((await artwork(svg))[0].labels).toHaveLength(2)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(placement).toHaveValue('grid')

  await enter(page, 'Font size (mm)', '45')
  const warnings = page.locator('#assembly-checks')
  await warnings.locator('summary').click()
  await expect(warnings).toContainText('Fixed-size labels may extend beyond the track edges.')
  await expect(warnings).toContainText('Fixed-size labels may overlap')
  expect((await artwork(svg))[0].labels.every(label => label.size === '45')).toBe(true)
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(page.getByLabel('Font size (mm)', { exact: true })).toHaveValue('3.2')
  const expected = await artwork(svg)

  const saved = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save JSON', exact: true }).click()
  await page.getByRole('button', { name: 'New', exact: true }).click()
  await page.locator('#file').setInputFiles(await (await saved).path())
  await expect(svg.locator('[data-track]')).toHaveCount(3)
  expect(await artwork(svg)).toEqual(expected)

  await page.getByRole('button', { name: 'Export SVG', exact: true }).click()
  await page.getByRole('combobox', { name: 'Export scope' }).selectOption('')
  const exported = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Download SVG', exact: true }).click()
  const xml = await readFile(await (await exported).path(), 'utf8')
  await page.evaluate(source => {
    const frame = document.createElement('iframe')
    frame.title = 'Printable assembly'
    frame.src = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }))
    document.body.append(frame)
  }, xml)
  expect(await artwork(page.frameLocator('iframe[title="Printable assembly"]').locator('svg'))).toEqual(expected)
})
