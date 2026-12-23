/// <reference types="node" />
import { test, expect } from '@playwright/test'
import { readFile } from 'node:fs/promises'

type Browser = Window & { GhostTrace: typeof import('../sdk/src/index.ts') }
test('SDK setup offers the selected project, both files and a separate test page', async ({ page }, info) => {
  await page.goto('/#/signup')
  await page.getByLabel('Full name').fill('Local Tester')
  await page.getByLabel('Email address').fill('sdk-test@example.test')
  await page.getByLabel('Password', {exact: true}).fill('temporary-password')
  await page.getByRole('button', {name: 'Create account'}).click()
  await page.getByRole('link', {name: 'SDK setup'}).click()
  await page.getByRole('button', {name: 'New project'}).click()
  await page.getByLabel('Project name').fill('Checkout Demo')
  await page.getByRole('button', {name: 'Create project'}).click()
  const project = await page.getByLabel('SDK project').inputValue()
  await expect(page.locator('pre')).toContainText('data-ghosttrace-project="' + project + '"')
  await page.getByRole('button', {name:'npm'}).click()
  await expect(page.locator('pre').last()).toContainText(project)
  for (const name of ['ghosttrace-sdk-0.11.0.tgz', 'ghosttrace.js']) {
    if (name.endsWith('.js')) await page.getByRole('button', {name:'HTML'}).click()
    const downloading = page.waitForEvent('download')
    await page.getByRole('link', {name, exact: true}).click()
    const file = await downloading
    expect(file.suggestedFilename()).toBe(name)
    expect((await readFile(await file.path())).length).toBeGreaterThan(10000)
  }
  const opened = page.waitForEvent('popup')
  await page.getByRole('link', {name: 'Open playground'}).click()
  const sandbox = await opened
  await expect(sandbox).toHaveURL(new RegExp('playground.html#' + project + '$'))
  await expect(sandbox.getByText('SDK playground')).toBeVisible()
  await sandbox.close()
  for (const width of [1366,390]) {
    await page.setViewportSize({ width, height: 930 })
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({ path: info.outputPath('setup-' + width + '.png'), fullPage: true })
  }
})

test('standalone SDK batches, retries and excludes private data', async ({page}, info) => {
  const writes: string[] = []
  page.on('request', request => { if (request.method() !== 'GET') writes.push(request.url()) })
  await page.goto('/sdk/playground.html?test=private-query#demo-id')
  await page.getByPlaceholder('Use sample text only').fill('secret-prefill')
  await expect(page.locator('#count')).toHaveText('0')
  await page.getByRole('button', { name: 'Start recording' }).click()
  await expect(page.getByRole('status')).toHaveText('Recording')
  await page.getByPlaceholder('Use sample text only').fill('secret-typed')
  await page.getByRole('button',{name:'+ Add a task'}).click()
  await expect(page.locator('#retries')).toHaveText('1', {timeout: 6500})
  await expect(page.locator('#log')).toContainText('Failed')
  await expect(page.locator('#log')).toContainText('Delivered')
  await page.screenshot({ path: info.outputPath('playground.png'), fullPage: true })
  await page.getByText('Stop recording').click()
  await expect(page.getByRole('status')).toHaveText('Stopped')
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Export JSON', exact: true }).click()
  const json = await readFile(await (await download).path(), 'utf8')
  expect(writes).toEqual([])
  for (const value of ['secret-prefill','secret-typed','private-query','Test task 1','Batch log','Test note']) {
    expect(json.includes(value)).toBe(false)
  }
  const data = JSON.parse(json)
  expect(data.projectId).toBe('demo-id')
  expect(data.events.length).toBe(Number(await page.locator('#count').innerText()))
  expect(data.events.some((e: { type: number }) => e.type === 2)).toBe(true)
})

test('public API requires consent, preserves ordering, retries and drains a partial batch', async ({page}) => {
  await page.goto('/sdk/playground.html')
  const result = await page.evaluate(async () => {
    const sdk = (window as unknown as Browser).GhostTrace
    const attempts: string[] = []
    const counts: number[] = []
    const client = sdk.init({ projectId:'project-1', batchSize: 2, maxRetries: 1, onBatch: async batch => {
      attempts.push(batch.batchId)
      if (attempts.length === 1) { batch.events.length = 0; throw Error('transient failure') }
      counts.push(batch.events.length)
    } })
    let rejected = false
    try { client.start({ consent:false } as never) } catch { rejected = true }
    const initial = client.status()
    const id = client.start({ consent:true })
    let duplicate = false
    try { sdk.init({ projectId:'other' }).start({ consent:true }) } catch { duplicate = true }
    document.querySelector('#tasks')!.textContent = 'private mutation'
    await new Promise(resolve => setTimeout(resolve, 40))
    const status = await client.stop()
    const again = await client.stop()
    const next = sdk.init({ projectId:'project-2', maxRetries:0, onBatch: () => { throw Error('failure') } })
    const nextId = next.start({ consent:true })
    const failed = await next.stop()
    return { attempts, counts, rejected, initial, duplicate, id, nextId, status, again, failed,
      saved: next.exportRecording().events.length, text: JSON.stringify(client.exportRecording()) }
  })
  expect(result.rejected && result.duplicate).toBeTruthy()
  expect(result.initial.eventCount).toBe(0)
  expect(result.id).not.toEqual(result.nextId)
  expect(result.status).toEqual(result.again)
  expect(result.attempts.slice(0,3)).toEqual([result.id+':0',result.id+':0',result.id+':1'])
  expect(result.counts.reduce((a,b) => a+b)).toEqual(result.status.eventCount)
  expect(result.status.retries).toBe(1)
  expect(result.failed.failed).toBe(1)
  expect(result.saved).toBeGreaterThan(0)
  expect(result.text).not.toContain('private mutation')
})

test('the standalone HTML tag mounts visible controls and produces a local recording', async ({ page }) => {
  await page.route('**/fixture.html', route => route.fulfill({
    contentType: 'text/html',
    body: '<!doctype html><script defer src="/sdk/ghosttrace.js" data-ghosttrace-project="fixture"></script><button>Try me</button>',
  }))
  await page.goto('/fixture.html')
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  await button('Start recording').click()
  await button('Try me').click()
  await button('Stop recording').click()
  const download = page.waitForEvent('download')
  await button('Export JSON').click()
  const data = JSON.parse(await readFile(await (await download).path(), 'utf8'))
  expect(data.projectId).toBe('fixture')
  expect(data.events.length).toBeGreaterThan(2)
})

test('time-based flush delivers even during idle time and respects a one-event limit', async ({page}) => {
  await page.goto('/sdk/playground.html')
  const results = await page.evaluate(async () => {
    const sdk = (window as unknown as Browser).GhostTrace
    const client = sdk.init({ projectId: 'time', batchSize: 100, batchInterval: 150, onBatch() {} })
    client.start({ consent: true })
    await new Promise(resolve => setTimeout(resolve, 400))
    const automatic = client.status()
    await client.stop()
    const sizes: number[] = []
    const single = sdk.init({ projectId: 'single', batchSize: 1, onBatch(batch) { sizes.push(batch.events.length) } })
    single.start({ consent: true })
    await single.stop()
    return { automatic, sizes }
  })
  expect(results.automatic.delivered).toBeGreaterThan(0)
  expect(results.sizes.length).toBeGreaterThanOrEqual(2)
  expect(results.sizes.every(n => n === 1)).toBeTruthy()
})
