// Run after build:demo. With no URL, emulate the static host's /demo.html redirect.
import { once } from 'node:events'
import { resolve } from 'node:path'
import express from 'express'
import { chromium, expect } from '@playwright/test'

let server, browser
try {
  let url=process.argv[2]
  if (!url) {
    const app=express()
    app.get('/demo.html',(_req,res)=>res.redirect(307,'/demo'))
    app.get('/demo',(_req,res)=>res.sendFile(resolve('dist-demo/demo.html')))
    app.use(express.static('dist-demo'))
    server=app.listen(0,'127.0.0.1')
    await once(server,'listening')
    url='http://127.0.0.1:'+server.address().port
  }
  browser=await chromium.launch({channel:process.platform==='win32'?'msedge':'chromium'})
  for (const width of [1366,375]) {
    const mobile=width===375
    const page=await browser.newPage({viewport:{width,height:mobile?812:900},hasTouch:mobile,isMobile:mobile})
    page.setDefaultTimeout(20000)
    page.setDefaultNavigationTimeout(45000)
    const click=name=>page.getByRole('button',{name,exact:true}).click()
    const go=async route=>{
      await page.goto(new URL('/#/'+route,url).href,{waitUntil:'domcontentloaded'})
    }
    const rows=page.locator('button.session-line')
    await go('sessions')
    await rows.first().waitFor()
    const before=await rows.count()
    await expect(page.locator('main').getByText('JSON',{exact:true})).toBeVisible()
    await expect(page.locator('main')).not.toContainText(/gzip/i)
    await rows.first().click()
    await expect(page.getByText('JSON size',{exact:true})).toBeVisible()
    await expect(page.locator('dialog[open]')).not.toContainText(/gzip/i)
    await click('Close session')
    console.log(width,'Session storage and details show JSON')
    await go('recorder')
    const start=page.getByRole('button',{name:'Start recording',exact:true})
    await expect(start).toBeEnabled({timeout:30000})
    await click('Reload store')
    await expect(start).toBeEnabled({timeout:30000})
    const store=page.frameLocator('iframe[title="Demo store"]')
    await start.click()
    await expect(page.getByRole('button',{name:'Stop recording',exact:true})).toBeEnabled()
    await store.getByText('Add to cart').click()
    await store.getByText('Simulate slow API').click()
    await store.getByText(/Estimated delivery/).waitFor()
    await click('Stop recording')
    await click('Save session')
    await page.getByRole('link',{name:'View sessions',exact:true}).click()
    await expect(rows).toHaveCount(before+1)
    await page.reload({waitUntil:'domcontentloaded'})
    await expect(rows).toHaveCount(before+1)
    await rows.first().click()
    await expect(page.getByText('JSON size',{exact:true})).toBeVisible()
    await click('Watch replay')
    const replay=page.frameLocator('iframe[title="Recorded page"]')
    await page.getByRole('slider',{name:'Seek replay'}).press('End')
    await expect(replay.getByText(/Estimated delivery/)).toBeVisible({timeout:10000})
    console.log(width,'Recorder, reload, save, refresh, and new replay passed')
    await page.close()
  }
} finally {
  await browser?.close()
  server?.close()
}
