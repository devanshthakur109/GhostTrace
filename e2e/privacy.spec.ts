/// <reference types="node" />
import {test,expect} from '@playwright/test'
import {readFile} from 'node:fs/promises'
import type {SessionFile} from '../shared/sessions.ts'
import type {Exclusion} from '../sdk/src/privacy.ts'

function verify(events:SessionFile['events']) {
  expect(events.some(event=>event.type===2)).toBe(true)
  expect(events.some(e=>e.type===3 && [1,2,5,6,12].includes(Number(e.data.source)))).toBe(false)
  expect(events.some(e=>e.type===5 && String(e.data.tag).startsWith('ghosttrace.'))).toBe(false)
  expect(JSON.stringify(events)).not.toContain('sensitive-sample')
}
test('privacy controls, review, recorder, SDK settings and mobile layout',async({page},info)=>{
  test.setTimeout(100000)
  page.setDefaultTimeout(10000)
  const click=(name:string)=>page.getByRole('button',{name,exact:true}).click()
  const open=(name:string)=>page.getByRole('link',{name,exact:true}).first().click()
  const errors:string[]=[]
  page.on('pageerror',error=>errors.push(error.message))
  await page.goto('/#/signup')
  await page.getByLabel('Full name').fill('Demo Workspace')
  await page.getByLabel('Email address').fill('privacy@example.test')
  await page.getByLabel('Password',{exact:true}).fill('example-privacy-test')
  await click('Create account')
  await open('Privacy')
  await expect(page.getByText(/Automatic deletion is off by default/)).toBeVisible()
  await click('New project')
  await page.getByLabel('Project name').fill('Checkout Demo')
  await page.getByRole('dialog').getByRole('button',{name:'Create project'}).click()
  await expect(page.getByText('Auto-delete off')).toBeVisible()
  const project=await page.getByLabel('Privacy project').inputValue()
  const path='**/api/privacy/'+project
  await click('Exclude all')
  await click('7 days')
  await click('Save changes')
  await expect(page.getByRole('dialog')).toContainText('No sessions will be deleted now')
  await click('Cancel')
  await page.reload()
  await expect(page.getByRole('switch',{checked:false})).toHaveCount(3)
  await expect(page.getByRole('button',{name:'Forever'})).toHaveAttribute('aria-pressed','true')
  await click('Exclude all')
  await click('30 days')
  await click('Save changes')
  await click('Enable auto-delete')
  await expect(page.getByRole('status')).toContainText('Privacy settings saved.')
  await page.reload()
  await expect(page.getByText('After 30 days')).toBeVisible()
  await expect(page.getByRole('switch',{checked:true})).toHaveCount(3)
  await open('Open recorder')
  await page.route(path,route=>route.fulfill({status:503,json:{error:'Offline'}}))
  await click('Start recording')
  await expect(page.getByRole('alert')).toContainText('Recording did not start')
  await expect(page.getByTestId('events')).toHaveText('0')
  await page.unroute(path)
  await click('Start recording')
  await expect(page.getByRole('status')).toHaveText('Recording')
  const store=page.frameLocator('iframe[title="Demo store"]')
  await store.getByRole('textbox').fill('sensitive-sample')
  await store.getByRole('button',{name:'Mint'}).click()
  await store.getByText('Add to cart').click()
  await store.getByText('Check delivery').click()
  await expect(store.getByText(/Estimated delivery/)).toBeVisible()
  await click('Stop recording')
  const download=page.waitForEvent('download')
  await click('Export JSON')
  const raw=await readFile(await (await download).path(),'utf8')
  const file:SessionFile=JSON.parse(raw)
  verify(file.events)
  expect(raw).not.toContain('Try typing a sample message')
  expect(raw).not.toContain('17 Example Street')
  expect(raw).toContain('Cart')
  await click('Save session')
  await expect(page.getByText('Saved to your local project.')).toBeVisible()
  await open('Privacy')
  await expect(page.getByText('1 session saved')).toBeVisible()
  await page.getByRole('switch',{name:'Skip diagnostics'}).click()
  await click('Save changes')
  await expect(page.getByRole('status')).toContainText('Privacy settings saved.')
  await page.reload()
  await expect(page.getByRole('switch',{checked:true})).toHaveCount(2)
  await page.mouse.move(1,1)
  for (const width of [1366,390,320]) {
    await page.setViewportSize({width,height:910})
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(width)
    await page.screenshot({path:info.outputPath('privacy-'+width+'.png'),fullPage:true})
  }
  await page.setViewportSize({width:1366,height:910})
  await click('Switch to light mode')
  await page.screenshot({path:info.outputPath('privacy-light.png'),fullPage:true})
  await click('Forever')
  await click('Save changes')
  await expect(page.getByText('Auto-delete off')).toBeVisible()
  await open('View SDK snippet')
  await expect(page.locator('pre')).toContainText('data-ghosttrace-exclude="forms pointer"')
  await click('npm')
  await expect(page.locator('pre').last()).toContainText('exclude: ["forms","pointer"]')
  const popup=page.waitForEvent('popup')
  await open('Open playground')
  const lab=await popup
  lab.setDefaultTimeout(10000)
  const labClick=(name:string)=>lab.getByRole('button',{name,exact:true}).click()
  await lab.getByLabel('Simulate one failed delivery').uncheck()
  await labClick('Start recording')
  await expect(lab.getByRole('status')).toHaveText('Recording')
  await lab.getByPlaceholder('Use sample text only').fill('sensitive-sample')
  await labClick('+ Add a task')
  await labClick('Stop recording')
  const labDownload=lab.waitForEvent('download')
  await labClick('Export JSON')
  const sample:SessionFile=JSON.parse(await readFile(await (await labDownload).path(),'utf8'))
  expect(sample.events.some(e=>e.data.tag==='ghosttrace.timing.v1')).toBe(true)
  verify(sample.events.filter(e=>e.type!==5))
  await lab.close()
  expect(errors).toEqual([])
})

test('SDK exclusions apply before delivery, keep the page working and reject invalid options',async({page})=>{
  await page.goto('/sdk/playground.html')
  const report=await page.evaluate(async()=>{
    const sdk=(window as unknown as {GhostTrace:typeof import('../sdk/src/index.ts')}).GhostTrace
    let rejected=false
    try {sdk.init({projectId:'test',exclude:['typo' as Exclusion]})} catch {rejected=true}
    const exclude:Exclusion[]=['forms','pointer','diagnostics']
    const batches:unknown[]=[]
    const client=sdk.init({projectId:'test',exclude,onBatch:batch=>{batches.push(...batch.events)}})
    exclude.length=0
    const original=fetch
    const originalConsole=console.error
    client.start({consent:true})
    const untouched=original===fetch && originalConsole===console.error
    const box=document.createElement('textarea')
    box.value='sensitive-sample'
    document.body.append(box)
    await new Promise(resolve=>setTimeout(resolve,70))
    box.dispatchEvent(new Event('input',{bubbles:true}))
    document.getElementById('add')!.click()
    const status=(await fetch('/api/health')).status
    await client.stop()
    return {untouched,rejected,status,batches,events:client.exportRecording().events}
  })
  expect(report.untouched).toBe(true)
  expect(report.rejected).toBe(true)
  expect(report.status).toBe(200)
  expect(report.events).toEqual(report.batches)
  verify(report.events as SessionFile['events'])
})
