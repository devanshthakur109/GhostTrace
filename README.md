# GhostTrace

**Session replay and crash debugging for web apps.** Pick a failed request, jump to the matching point in a replay and inspect the UI changes and errors around it.

[Open the interactive demo](https://ghosttrace-devansh109.workspace-027574.chatgpt.site/) · [Replay a failed checkout](https://ghosttrace-devansh109.workspace-027574.chatgpt.site/#/sessions/example/replay) · [Browser SDK](sdk/README.md) · [Local walkthrough](docs/walkthrough.md)

![GhostTrace overview showing the HTTP 503 checkout investigation](docs/images/overview.png)

## Try it in a minute

1. Open the demo and select **Watch replay**. Play the checkout and select the **503** network event to pause at the response.
2. Open **Issues** to see the affected sessions. Change a priority or add a debugging note, then reopen the replay.
3. Open **Recorder** and choose **Start recording → Add to cart → Simulate slow API**. Wait for the delivery estimate, then choose **Stop recording → Save session**. In **Performance**, choose **Slow only** and open the request.

The checkout failure and shipping delay are intentional. Use sample data only.

## Two ways to run GhostTrace

| | Public demo | Full local application |
|---|---|---|
| Access | No login, seeded checkout examples | Local accounts and project ownership |
| Storage | Browser local storage, limited by browser quota | Embedded PostgreSQL via PGlite, gzip batches on disk |
| API | In-browser simulation | Node.js and Express |
| Retention | Checked on access | Checked at startup and hourly while running |

Each visitor gets an independent demo workspace. The public site cannot access your local database. Clearing site data removes demo edits. The local app is designed for one machine with a loopback-only server.

## Quick start

Use Node.js 22.18 or later and npm. From the repository root run

```sh
npm ci
npm run build:sdk
npm run dev
```

Open [localhost on port 4317](http://127.0.0.1:4317/), create a local account with test credentials and add a project. Windows users can also double-click **Start GhostTrace.cmd** after installing dependencies. Use `npm.cmd` in PowerShell if scripts are disabled.

To run the compiled local app, stop the dev server and run `npm run build` followed by `npm start`. The first launch creates `.data/postgres/`. Only one process should open this directory.

For the static demo, run `npm run build:demo` followed by `npm run preview:demo` and visit [the demo preview](http://127.0.0.1:4328/). Only `dist-demo/` belongs on a static host at the domain root. The demo overlay lives in [portfolio](portfolio/) and reuses the local client's recorder, playback and analytics code.

## How a replay works

```mermaid
flowchart LR
  A[Consent] --> B[rrweb snapshot and changes]
  B --> C[Mask and filter]
  D[Errors and API timings] --> C
  C --> E[Explicit save or JSON import]
  E --> F[Express validation]
  F --> G[(PGlite batches and indexes)]
  G --> H[Issues and performance]
  H --> I[Seek to event]
  G --> I
  I --> J[Sandboxed DOM replay]
```

- **Capture.** The [SDK](sdk/src/capture.ts) records DOM structure and changes. It masks text and input values on integrated sites. The built-in store retains its fixed demo labels for readability. Recording stops at 3 minutes, 5,000 events or 5 MiB of serialized event data.
- **Storage.** [The API](server/sessions.ts) validates ownership and batch order. Each save uses up to 200 events per batch. A matching retry returns a duplicate receipt. Conflicting content is rejected. Only complete recordings are listed.
- **Investigation.** [Error groups](shared/analytics.ts) combine matching masked signatures per project. Separate issue and timing indexes retain the original event position. Selecting a row opens the corresponding [replay](client/src/replay-timeline.ts). The [renderer](client/src/replay-dom.ts) reconstructs an allowlisted DOM without running captured scripts or resending the checkout request.
- **Performance.** The dashboard calculates median page load and nearest-rank P95 request duration. Fetch timing stops at response headers and XHR timing at completion. The slow threshold defaults to 1,000 ms. A dash indicates an unavailable measurement.

![Performance dashboard with normal and delayed shipping requests](docs/images/performance.png)

## Verification

| Command | Coverage |
|---|---|
| `npm run check` | TypeScript checks, SDK build, Vite build and Node tests |
| `npm run test:ui` | Playwright flows on port 4318 with a separate in-memory database |
| `npm run build:demo` | Static demo and standalone SDK playground |
| `npm run test:demo` | Verify JSON labels, recording and replay on desktop and mobile after a demo build, including the redirect from `/demo.html` to `/demo` |

Run the build before UI tests so the SDK downloads exist. On Windows the suite uses Microsoft Edge. On other platforms install Chromium with `npx playwright install chromium`.

## Privacy and limitations

- Record only on pages you control with informed consent. Avoid login, payment and confidential pages. Use `data-gt-private` for sensitive containers. Extra exclusions can disable forms, pointer activity and diagnostics.
- Local account email addresses are unverified. Recordings, notes and exported JSON can contain sensitive metadata. Keep database files and exports private. Only import trusted recordings.
- Automatic deletion is off by default. Retention periods of 7, 30 or 90 days use server save time. Enabling deletion can remove expired sessions immediately after confirmation. Issue notes and downloaded copies remain separate.
- Structural replay may differ from the original layout. Masking can group unrelated errors together. The app does not capture browser process crashes, server exceptions or every Web Vital.
