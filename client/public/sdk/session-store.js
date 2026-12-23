// Shared by the signed-in dashboard and its same-origin playground.
// Separate from the portable SDK. Never send authentication or recordings to a third party.
window.saveGhostTraceSession = async function saveGhostTraceSession(file, progress) {
  const { sessionId, projectId, format, startedAt, durationMs, events } = file || {}
  if (!Array.isArray(events) || events.length < 1 || events.length > 5000 ||
      !['ghosttrace-demo-v1', 'ghosttrace-sdk-v1'].includes(format)) {
    throw new Error('Choose an original GhostTrace recording with 1–5,000 events.')
  }
  const count = Math.ceil(events.length / 200)
  let result
  for (let sequence = 0; sequence < count; sequence++) {
    progress?.(sequence, count)
    const body = JSON.stringify({
      projectId, sessionId, format, startedAt, durationMs,
      eventCount: events.length, sequence, batchId: sessionId + ':' + sequence,
      events: events.slice(sequence * 200, (sequence + 1) * 200),
    })
    for (let attempt = 0; attempt < 3; attempt++) {
      let response
      try {
        response = await fetch('/api/events/batch', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin', mode: 'same-origin', redirect: 'error',
          body, signal: AbortSignal.timeout(15000),
        })
      } catch { /* A timeout might follow a successful commit. Retry with the same ID. */ }
      if (response && response.status < 500) {
        result = await response.json()
        if (!response.ok) throw new Error(result.error || 'Could not save the recording.')
        break
      }
      if (attempt === 2) throw new Error('Could not reach local storage. Retry the save or export JSON for later.')
      await new Promise(resolve => setTimeout(resolve, 300 * 2 ** attempt))
    }
  }
  if (!result?.complete) throw new Error('Save incomplete. Retry to finish uploading.')
  return result
}
