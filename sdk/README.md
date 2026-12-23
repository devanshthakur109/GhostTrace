# GhostTrace browser SDK 0.11.0

A local, opt-in interaction recorder for your own test pages. The SDK bundles rrweb. No account, remote script, API key or upload service is needed. Use localhost or HTTPS in a modern browser.

## Recording exclusions

Keep the explicit consent prompt on every recording. The SDK always masks text and input values. To omit additional data, copy the current snippet from **SDK setup** after changing project privacy settings. An installed SDK does not contact the dashboard to fetch new settings.

```html
<script defer src="./ghosttrace.js" data-ghosttrace-project="my-project"
  data-ghosttrace-exclude="forms pointer diagnostics"></script>
```

```js
const client = GhostTrace.init({ projectId: 'my-project', exclude: ['forms', 'pointer', 'diagnostics'] })
```

Use any subset of the three options with init or mount. Omit the attribute or option for default capture. Unknown or duplicate keys stop initialization.

- `forms` blocks input, textarea and select elements and skips input change events. Surrounding labels and layout can still be represented. Mark the entire container with `data-gt-private` when needed.
- `pointer` skips pointer movement, clicks, touch and drag records. Scroll and structural changes still appear.
- `diagnostics` skips timing and error events, including network metadata. The SDK leaves fetch, XHR and console.error untouched.

These controls apply at capture time. They do not rewrite earlier recordings. Dashboard retention only covers sessions saved into the local project. Decide separately how long to keep downloaded recordings and any copies made by your onBatch callback.

## Diagnostics

After consent, the SDK observes uncaught errors, unhandled promise rejections, console.error and failed fetch or XMLHttpRequest calls. Each recording includes at most 100 diagnostic events. Stop removes the observers. Use a new client for a new recording.

Diagnostic events use rrweb type 5 with the tag `ghosttrace.issue.v1`. Raw error messages, console arguments, arbitrary script names, network paths, headers and bodies are omitted. Errors include the exception class and up to five masked stack locations when available. Network events include transport, method, origin category, status and elapsed time. Status 0 represents a transport failure. Canceled requests and successful responses are excluded.

## Performance

After consent, the SDK reads the current document's navigation timing, including time to first byte, DOM ready and page load. First contentful paint is optional. When the page has already loaded, the timing event is placed at recording start. The player can only show captured interactions.

The first 200 successful fetch and XHR requests during recording share the tag `ghosttrace.timing.v1` with the page event. Fetch duration ends at response headers. XHR duration ends at completion. Request timing events include method, transport, status, elapsed milliseconds and a masked origin category or known local demo path. Failed requests use the diagnostic event described above. Canceled requests and requests still pending at stop are excluded.

## HTML

Place `ghosttrace.js` next to the page. Replace the example ID with the ID from GhostTrace → SDK setup.

```html
<script defer src="./ghosttrace.js" data-ghosttrace-project="my-project"></script>
```

The attribute automatically mounts a visible control. Recording only starts when someone presses **Start recording**. Stop and choose **Export JSON** before leaving the page.

## npm and TypeScript

Place the downloaded archive beside your app's package.json and install locally.

```sh
npm install ./ghosttrace-sdk-0.11.0.tgz
```

```ts
import GhostTrace from 'ghosttrace-sdk'

const unmount = GhostTrace.mount({ projectId: 'my-project' })
// Call unmount() when removing this page.
```

Run the code in the browser after the DOM is ready. In React, call mount inside a client-side effect and return the cleanup function. Use one integration method per page.

## Custom controls

Use init when providing your own clearly visible start and stop buttons. The application must obtain consent before calling start. No listeners are installed by init. The HTML global is also available without automatic mounting if you omit data-ghosttrace-project.

```js
import { init } from 'ghosttrace-sdk'

const client = init({
  projectId: 'my-project',
  batchSize: 50,
  batchInterval: 5000,
  maxRetries: 2,
  async onBatch(batch, signal) {
    // Local example. Keep any custom callback idempotent by batchId.
    if (!signal.aborted) console.log(batch.sequence, batch.events.length)
  }
})
document.querySelector('#start').onclick = () => client.start({ consent: true })
document.querySelector('#stop').onclick = async () => {
  await client.stop()
  client.download()
}
```

- A client represents one session. Create a new client to record again. Each start generates a new UUID. Only one session can run per SDK instance at once.
- `status()` returns state, sessionId, eventCount, batches, delivered, retries and failed. With no onBatch, events stay local and delivered stays zero.
- `flush()` queues the current partial batch and returns a promise for queued work. `stop()` detaches listeners immediately and drains that queue. Repeated stops are safe.
- `exportRecording()` returns a copy of the stopped recording. `download()` offers the same data as a local JSON file.
- Batch size is 1–500 events. Interval is 100–60,000 ms. Retries are 0–4 with exponential delays from 200 ms. Callback attempts have a five-second timeout. Honor the AbortSignal. Reject on failure. Use batchId for deduplication because timeouts can race with a successful delivery.
- Batches are delivered in sequence, starting at zero. After exhausted retries, the failed batch and later batches are counted as failed and retained in the local export. Delivery during a page unload is best effort.
- Limits are 3 minutes, 5,000 events or 5 MiB of serialized event data. A tab refresh loses the buffer. There is no server storage or replay player here.

## Data scope

The public SDK keeps structural DOM changes and interactions such as pointer positions. Text, field contents and most attributes are omitted or masked. Mark private containers with `data-gt-private` or `class="rr-block"` before recording. Avoid login, payment and confidential pages. The exported JSON still contains IDs, origin, timing and interaction data. Treat it as private. Review captures before wider use.

The archive is private, local and self-contained. See THIRD_PARTY.txt for the bundled dependencies.
