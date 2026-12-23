const el = id => document.getElementById(id)
const projectId = location.hash.slice(1) || 'sandbox'
el('slow').onclick = async () => {
  const start = performance.now()
  el('slow').disabled = true
  el('timing').hidden = false
  el('timing').textContent = 'Waiting for local API…'
  try {
    const response = await fetch('/api/demo/shipping?slow=1')
    el('timing').textContent = 'HTTP ' + response.status + ' · ' + Math.round(performance.now()-start) + ' ms'
  } catch { el('timing').textContent = 'Local API unavailable.' }
  finally { el('slow').disabled = false }
}
let client, timer
let index = 0

function update() {
  const status = client.status()
  el('count').textContent = status.eventCount
  el('delivered').textContent = status.delivered
  el('retries').textContent = status.retries
}
function log(batch, failed) {
  const row = document.createElement('li')
  const result = document.createElement('span')
  result.className = failed ? 'bad' : 'good'
  result.textContent = failed ? 'Failed · retrying' : 'Delivered'
  row.append('Batch ' + (batch.sequence + 1) + ' · ' + batch.events.length + ' events', result)
  el('log').prepend(row)
}
el('start').onclick = async () => {
  let simulate = el('fail').checked
  el('start').disabled = true
  try {
    let exclude = []
    if (/^[a-f0-9-]{36}$/.test(projectId)) {
      const response = await fetch('/api/privacy/'+projectId,{cache:'no-store',signal:AbortSignal.timeout(10000)})
      if (!response.ok) throw new Error('Cannot verify settings')
      const policy = await response.json()
      if (policy.projectId !== projectId || !Array.isArray(policy.exclude)) throw new Error('Invalid settings')
      exclude = policy.exclude
    }
    client = GhostTrace.init({
      projectId, exclude, batchSize: 10, batchInterval: 2000, maxRetries: 2,
      onBatch(batch) {
        log(batch, simulate)
        setTimeout(update, 0)
        if (simulate) {
          simulate = false
          throw new Error('Intentional one-time test failure')
        }
      },
      onStop(status) {
        clearInterval(timer)
        update()
        el('state').textContent = status.reason === 'limit' ? 'Limit reached' : 'Stopped'
        el('stop').hidden = true
        el('export').hidden = el('reset').hidden = false
        el('save').hidden = !/^[a-f0-9-]{36}$/.test(projectId)
      },
    })
    client.start({ consent: true })
    el('fail').disabled = true
    el('log').replaceChildren()
    el('state').textContent = 'Recording'
    el('start').hidden = true
    el('stop').hidden = false
    update()
    timer = setInterval(update, 200)
  } catch {
    el('start').disabled = false
    el('state').textContent = 'Start failed. Check sign-in and project settings.'
  }
}
el('add').onclick = () => {
  const row = document.createElement('li')
  row.textContent = 'Test task ' + (++index)
  el('tasks').append(row)
}
el('stop').onclick = () => {
  el('stop').disabled = true
  el('state').textContent = 'Finishing…'
  void client.stop()
}
el('export').onclick = () => client.download()
el('reset').onclick = () => location.reload()
el('save').onclick = async () => {
  el('save').disabled = el('reset').disabled = true
  const note = el('saveMessage')
  note.hidden = false
  try {
    const receipt = await window.saveGhostTraceSession(client.exportRecording(), (n, total) => {
      note.textContent = 'Saving batch ' + (n + 1) + ' of ' + total + '…'
    })
    note.textContent = receipt.duplicate ? 'This session was already saved.' : 'Session saved to your local project.'
    el('save').hidden = true
    el('view').hidden = false
  } catch (error) {
    note.textContent = error.message
  } finally {
    el('save').disabled = el('reset').disabled = false
  }
}
