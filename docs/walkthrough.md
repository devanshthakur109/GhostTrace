# GhostTrace local walkthrough

GhostTrace is a local development project for session replay and crash debugging. Phase 11 adds project privacy controls and optional automatic deletion of saved sessions. No paid services or external accounts are needed.

## Windows par kaise chalayein

1. Is folder mein **Start GhostTrace.cmd** double-click karo. Agar server pehle se chal raha hai, seedha step 2 par jao.
2. Terminal mein **GhostTrace ready** aaye toh [GhostTrace](http://127.0.0.1:4317) kholo.
3. **Create account** par apna naam, email aur 10–128 characters ka unique password use karo. Email sirf local login ke liye hai. OTP, email delivery aur password reset abhi available nahi hain. Agar account pehle bana liya hai toh **Sign in** dabao.
4. **New project** par click karo. Naam `Checkout demo` rakh sakte ho. Website URL optional hai. Agar site chal rahi hai toh sirf uska origin, jaise `http://localhost:3000`, enter karo. Color choose karke **Create project** dabao.
5. **Projects** mein apne project par click karo. Yahan se naam, URL aur color badal sakte ho, ID copy kar sakte ho ya project archive kar sakte ho. **Archived** list se project ko restore kar sakte ho.
6. **Sign out** karke dobara **Sign in** karo. Apna saved project check karo. Chhoti screen par sidebar ke liye menu icon dabao.
7. [System health](http://127.0.0.1:4317/#/health) kholo aur **Run checks** dabao. Frontend, API server aur Database teeno ka status **Healthy** hona chahiye. Recent checks mein ek **Manual** row add hogi.
8. [Health API](http://127.0.0.1:4317/api/health) par `api` aur `database` ki values `ok` honi chahiye.
9. Terminal khula rakho. Server rokne ke liye usi terminal mein **Ctrl+C** dabao. Agar confirmation aaye toh **Y** dabao.

## Phase 11 ka live demo

1. Sign in karke [Privacy](http://127.0.0.1:4317/#/privacy) kholo aur test project select karo. Input values hamesha mask hoti hain. Password fields aur private sections block hote hain.
2. **Hide form fields** se input, textarea aur dropdown private blocks banenge. **Hide pointer activity** se clicks, mouse paths, touch aur drag events hatenge. **Skip diagnostics** se errors, API details aur timings hatenge. Scroll, page structure aur demo navigation ab bhi record ho sakte hain.
3. **Exclude all → Save changes → Open recorder** try karo. **Start recording** dabao, sample gift message likho aur **Add to cart → Check delivery** karo. **Stop recording → Export JSON** ke baad verify karo ki input, click aur timing events file mein nahi hain. Pehle se saved ya imported recordings waise hi rehti hain.
4. Performance ya issue demo dobara chalane ke liye **Skip diagnostics** off karke save karo. Replay mein clicks ke liye **Hide pointer activity** off rakho. Changes next recording se apply honge.
5. External test site par **SDK setup** se SDK v0.11.0 aur updated HTML ya npm snippet use karo. Har settings change ke baad snippet update karna hai. Local Recorder aur project playground Start par latest settings verify karte hain. Offline SDK ke liye [integration guide](sdk/README.md) dekho.

### Automatic deletion

- **Forever** default hai. **7 days**, **30 days** ya **90 days** select karne se preview dikhta hai. **Save changes** ke baad review karo. **Cancel** se koi setting change nahi hoti. Confirm karne par expired recordings turant permanently delete ho jaati hain. Backup chahiye toh pehle JSON export karo.
- Retention age server par save ya import hone se shuru hoti hai. Ek din 24 hours hai. Cleanup startup par aur server chalte waqt har ghante hota hai. Archived projects mein bhi selected rule chalta hai. **Forever → Save changes** se future auto-delete band hota hai.
- Session ke saath uske batches, replay, issue occurrences aur timing index hat jaate hain. Downloaded JSON, external copies, issue notes aur project settings alag rehte hain. Incomplete uploads ke liye existing 24-hour startup cleanup alag hai.
- Preview ya policy kisi dusre tab se change hui toh server conflicting save rokta hai. **Reload settings** se latest values lekar dobara review karo.

## Phase 10 ka live demo

1. Sign in karke [Performance example](http://127.0.0.1:4317/#/performance/example) kholo. Checkout ke sample mein ek hi delivery API ne pehli baar 88 ms aur dusri baar 1,370 ms liye. Dono ka HTTP status 200 tha.
2. **Slow only** mein 1,370 ms wali row kholo. Player response ke moment par pause hoga. Thoda peeche jaakar dekho ki customer ko delivery estimate ka wait kab karna pada. **Back to performance** se wapas jao aur **Page loads** try karo.
3. Apni recording ke liye [Recorder](http://127.0.0.1:4317/#/recorder) par **Start recording → Add to cart → Check delivery** karo. Estimate aane par **Simulate slow API** dabao aur estimate dobara aane do. **Stop recording → Save session** karo. Demo local hai, koi real order place nahi hota.
4. [Performance](http://127.0.0.1:4317/#/performance) mein project aur last 7, 30 ya 90 days choose karo. Slow request ki default limit 1,000 ms hai. Dropdown badalne se dashboard mein isi limit ke barabar ya zyada duration wali requests slow count hongi. Recorder ka live label hamesha 1,000 ms par lagta hai.

### Timings ko kaise samjhein

- Page milestones browser navigation start se milliseconds mein hain. First byte, DOM ready aur full page load ke saath browser jab report kare tab first contentful paint bhi dikhega. Missing values ke liye dash hai. Recording page load ke baad start hui toh page timing recording ke shuru mein milti hai. Usse pehle ke interactions replay mein nahi honge.
- Page load ka median har session ka pehla page sample leta hai. P95 ke liye recorded request durations ko chhote se bade order mein rakhkar 95% position ko round up karte hain. Do samples mein P95 badi value hi hogi. Fetch ka time response headers tak hai aur XHR ka completion tak.
- Diagnostics enabled ho toh consent ke baad pehli 200 successful requests aur 100 tak diagnostics capture hote hain. Failures ka duration existing Network event se ek baar count hota hai. Cancel ya stop ke waqt pending calls report mein nahi aati. Purani recordings mein sirf pehle se captured failures ki timing mil sakti hai.
- Apni test website par **SDK setup** se naya script ya package replace karo. Timing events mein arbitrary URL paths, query strings, headers aur body save nahi hote. Known demo endpoints ke alawa origin category dikhti hai. Report sirf signed-in owner ki complete recordings ka index padhti hai.

## Phase 9 ka live demo

1. Sign in karke [Issues example](http://127.0.0.1:4317/#/issues/example) kholo. Yahan **Status**, **Priority** aur **Debugging notes** change karke **Save changes** try karo. Example ka data temporary hai aur page chhodne ya refresh karne par reset hota hai.
2. [My issues](http://127.0.0.1:4317/#/issues) mein real saved recordings ke issue groups milte hain. Agar list empty hai toh [Recorder](http://127.0.0.1:4317/#/recorder) mein recording start karo. **Add to cart → Simulate failure** dabao. Ek second baad **Stop recording → Save session** karo.
3. **Issues** kholo ya **Analytics** mein group expand karke **Manage issue** choose karo. Project, status aur priority se filter kar sakte ho. Search mein error name, HTTP status, project ya saved note ke words use karo.
4. **Watch replay** se latest affected session group ke first matching error par khulta hai. **View affected sessions** se dusri recordings bhi khol sakte ho. Wapas aakar **In Progress** select karo, priority set karo aur reproduction steps likho. **Save changes** dabao. Refresh karke verify karo. Notes mein tokens, passwords ya personal data mat likho.
5. Fix verify karne ke baad **Resolved** select karke save karo. Naya matching event baad mein record hua toh **Seen again** badge aayega. Reopen karne ke liye **Open** select karke save karo.

### Data aur interview notes

- Real groups ka default **Open** aur **Medium** hai. Issues list all-time saved recordings use karti hai. Analytics ka date filter sirf analytics par apply hota hai.
- Group ki identity project aur masked error details se banti hai. Saved status, priority aur ek editable note (2,000 characters tak) alag local table mein rehte hain. Recording JSON export mein note include nahi hota. Saare matching sessions delete hone par group list se hat jata hai. Wahi error dobara save hone par project ki purani notes aur status wapas milte hain.
- Server session owner aur event index se group verify karta hai. Har save par revision badalta hai. Kisi aur tab se update hua toh **Use latest** se saved version choose karo ya **Keep my draft** se apni draft review karke phir save karo. **Save changes** dabane se pehle drafts sirf current Issues page mein rehte hain.

## Phase 8 ka live demo

1. Sign in karke [Example analytics](http://127.0.0.1:4317/#/analytics/example) kholo. Ye simulated checkouts hain. Example project data ko database mein save nahi karta. **View my data** se [apne saved sessions](http://127.0.0.1:4317/#/analytics) par wapas aao.
2. **Last 7 days**, **Last 30 days** ya **Last 90 days** choose karo. Daily chart par hover ya tap karne se us din ke counts dikhenge. Date session ke start time se aati hai, import time se nahi. Aaj ka local calendar day included hai.
3. Kisi project ko select karo. Search mein `503` likho ya **All types** se error type select karo. Table ko frequency, affected sessions ya latest occurrence ke hisaab se sort karo. Search aur type filter sirf table par lagte hain.
4. Group expand karke first aur last occurrence dekho. **Replay at** se selected recording us group ke pehle matching error par pause hogi. Example mode mein **Replay example** ek representative checkout kholta hai.
5. Live data test karne ke liye Phase 7 ka failure do baar ek hi recording mein trigger karo. Stop aur Save ke baad **Analytics** kholo. Network group mein do events aur ek affected session count hoga.

### Interview mein kaise samjhaun

- **Occurrences** har recorded diagnostic event ko ginta hai. **Affected sessions** har impacted recording ko ek baar ginta hai. Percentage ka denominator selected period aur project ki saari complete recordings hain. Purane SDK mein capture na hua error recover nahi hota.
- Group project aur error type se alag hote hain. HTTP ke liye method, masked endpoint, status aur transport compare hote hain. JavaScript, Promise aur Console ke liye exception name, available demo message aur first masked stack location use hote hain. Masking ki wajah se unrelated errors ek group mein aa sakte hain. Group ek debugging clue hai.
- Har compressed batch ke saath diagnostics aur original event positions ka JSON index same transaction mein save hota hai. Phase 7 ke existing issue batches ka index pehli startup par banta hai. Analytics ko replay ka DOM ya input data nahi bhejna padta. Retry se count double nahi hota. Session delete hone par uska index bhi delete hota hai.

## Phase 7 ka live demo

Sign in karke [Example replay](http://127.0.0.1:4317/#/sessions/example/replay) kholo. Ye read-only demo hai. Tumhari saved sessions ya storage counts mein add nahi hota.

1. [Recorder](http://127.0.0.1:4317/#/recorder) kholo aur **Start recording** dabao. Color choose karke **Add to cart** dabao.
2. Cart mein **Simulate failure** dabao. Ye local checkout ko ek empty POST bhejta hai. Demo server jaanboojhkar HTTP 503 return karta hai. Page par failure message, phir event stream mein Network, Console aur JavaScript events aayenge. Browser console mein test error dikhna expected hai.
3. Ek second wait karke **Stop recording → Save session** karo. [Sessions](http://127.0.0.1:4317/#/sessions) mein **With issues** se filter karo. Purane recordings mein diagnostics nahi milenge.
4. Session kholo aur **Watch replay** dabao. Timeline mein **3 issues** dabane par sirf errors dikhenge. Red event select karo. Player us moment par pause hoga. Network row mein HTTP status aur duration, JavaScript row mein error type aur available line numbers milenge. 5 seconds peeche jaakar Play dabao aur failure se pehle ke clicks dekho.

### Interview mein kya batana hai

- Ek failed checkout se teen related events aa sakte hain. Counter individual events ginta hai, distinct bugs nahi. Timestamp se sequence dikhta hai, root cause automatically prove nahi hota.
- Recorder consent ke baad listeners aur wrappers lagata hai. Stop par unhe remove karta hai. Playback saved DOM changes apply karta hai, API request dobara nahi bhejta.
- Diagnostic data usi compressed batch mein store hota hai. Database transaction mein successful new batch ka issue count add hota hai. Retry par double counting nahi hoti.
- SDK v0.11.0 dobara download karke apni test site par purana package replace karo. SDK arbitrary messages aur URLs mask karta hai. Keyform ke fixed demo labels visible rehte hain. Ek recording mein maximum 100 diagnostics milte hain. Browser process crash, source-map decoding aur server-side exceptions is version mein cover nahi hote.

## Phase 6 ka live demo

1. [Sessions](http://127.0.0.1:4317/#/sessions) mein koi saved demo kholo. **Watch replay → Play** dabao. Pehla frame dekhne ke liye recording shuru karne ki zaroorat nahi hai.
2. Timeline mein **Cart** ya **Confirmation** choose karo. Slider se kisi bhi moment par jao. Purple marks clicks hain. Arrow buttons se 5 seconds aage ya peechhe ja sakte ho. **0.5×** slow motion aur **4×** fast playback ke liye hai.
3. **Pause** karke cursor, product color, quantity ya subtotal inspect karo. End par **Replay** se dobara shuru karo. Top-left arrow se activity chart, Gzip size aur JSON export par wapas jao.
4. Player khula ho toh browser ka URL bookmark kar sakte ho. Usi laptop par server running aur project owner signed in hone chahiye. Refresh karne par player shuru se khulta hai.

### Interview mein kaise samjhaun

- **Replay kaise banta hai?** Pehle DOM snapshot se page banaya jata hai. Player timestamps ke hisaab se naye nodes, text, attributes, scrolling aur masked input update karta hai. Batched mouse samples ke time offsets se cursor ki position calculate hoti hai.
- **Rewind kaise hota hai?** Aage chalte waqt sirf naye changes apply hote hain. Peechhe jaane par player snapshot se us waqt tak ke changes dobara lagata hai. Session ke end mein idle time bhi playback mein aata hai.
- **Privacy aur limitations kya hain?** Player sandboxed frame mein sirf supported elements banata hai. Keyform demo ka local CSS aur keyboard asset use hota hai. SDK recordings mein text masked hai aur website styles save nahi hote, isliye unka layout approximate hai. Original scripts, third-party assets, canvas aur embedded content replay nahi hote.

## Phase 5 ka live demo

1. Sign in karke [Recorder](http://127.0.0.1:4317/#/recorder) kholo. Active project choose karo aur **Start recording** dabao.
2. Keyboard ka color change karo, scroll karo aur cart mein product add karo. **Stop recording → Save session** dabao. **View sessions** dikhne tak isi page par raho.
3. [Sessions](http://127.0.0.1:4317/#/sessions) mein apni recording kholo. Activity chart, click aur scroll counts, original size aur Gzip size check karo. **Export JSON** se file dobara download kar sakte ho.
4. Refresh karo ya server restart karo. Saved sessions local database mein rahengi. Project archive karne se purani recordings delete nahi hoti. Nayi recording save karne ke liye project restore karo.
5. **SDK setup → Open playground** mein bhi stop karne ke baad **Save session** milta hai. Same browser mein us project ke owner ke account se sign in rehna zaroori hai. Purana playground tab pehle JSON export karke refresh karo.
6. Apni test site ya pehle ke demo se li hui file ke liye **Sessions → Import JSON** choose karo. Original project ID isi account ke kisi active project ki honi chahiye. Sirf apni trusted, masked GhostTrace files import karo. Same recording dobara import karne par extra copy nahi banegi.

### Phase 5 interview notes

- **Batch kaise save hota hai?** Save dabane par local app ek baar mein maximum 200 events bhejta hai. Server logged-in user ki ownership check karta hai, Gzip se batch compress karta hai aur PostgreSQL mein metadata aur bytes ko ek transaction mein save karta hai.
- **Retry se duplicate kaise rukta hai?** Database mein recording ID aur batch sequence ka pair unique hai. Same data ke retry par success milta hai. Alag data ya missing sequence par HTTP 409 aata hai. Aakhri event save hone ke baad hi session list mein dikhta hai.
- **Crash ke baad kya hoga?** Agar save beech mein fail ho toh wahi recording phir save karo ya original file import karo. Pending batches 24 hours se purane hone par agle server startup mein clean ho jaate hain. Unsaved browser memory restart ke baad recover nahi hogi.
- **Storage metric ka matlab?** Original aur compressed event JSON ka size compare hota hai. Database indexes, metadata aur PostgreSQL files ka total disk size alag hai. Compression encryption nahi hai.

| Local API | Purpose |
| --- | --- |
| `POST /api/events/batch` | Save ordered batches with owner checks and retries |
| `GET /api/sessions` | Filter by project or format, 10 sessions per page |
| `GET /api/sessions/:id` | Read and decompress a complete recording |
| `DELETE /api/sessions/:id` | Delete a recording and its batches |

The dashboard uses the signed-in browser session. The standalone SDK does not upload to arbitrary origins. Use JSON export and import for separate sites. Before deleting a saved session, export a copy if you need one. Untrusted recordings should never be treated as safe HTML.

## Phase 4 ka live demo

1. Sign in karke [SDK setup](http://127.0.0.1:4317/#/sdk) kholo. Project choose karo. HTML aur npm ke code mein project ID apne aap aa jaayegi.
2. **Open playground** dabao. Yeh alag tab actual packaged SDK chalata hai. Dashboard par recording nahi hoti.
3. **Simulate one failed delivery** checked rakho aur **Start recording** dabao. Sample note likho, **Add a task** par click karo. Batch log mein pehle failure aur phir usi batch ki successful delivery dekho. Test browser ke andar hi hota hai.
4. **Stop recording** aur **Export JSON** dabao. Sample note ka raw text export mein nahi aana chahiye. Recording save karne ke baad hi tab band karo.
5. Kisi apni test site par lagana ho toh SDK setup mein HTML ya npm ka ek option choose karo. File download karke usi tab ki instructions follow karo. Public npm registry par package publish nahi kiya hai.

### Interview ke liye

- **SDK kya hai?** Aisi library jise doosra app import karke GhostTrace ki recording use kar sakta hai. HTML script initialization par control lagati hai. Recording user ke click se hi shuru hoti hai.
- **Batching kyun?** Har event ke liye alag callback chalane ke bajay SDK count ya time ke hisaab se group banata hai. Default 50 events ya 5 seconds hai. Playground jaldi demo ke liye 10 events ya 2 seconds use karta hai.
- **Retry par duplicate kaise handle hoga?** SDK callback mein same batch ka ID retry par nahi badalta. Phase 5 mein Save session ke liye alag local uploader stable IDs ke saath deduplication karta hai.
- **Privacy kaise alag hai?** SDK text, input values aur zyadaatar attributes remove ya mask karta hai. Private sections ko pehle se `data-gt-private` mark karo. Keyform demo mein fixed product labels visible hain. Export mein interaction coordinates, session ID, origin aur timing jaise details rahte hain.

The SDK is for local testing on sites you control. Test with dummy data and obtain consent. Recordings stay in memory until you save or export them. The standalone SDK does not automatically upload anything. [SDK integration guide](sdk/README.md)

## Phase 3 ka live demo

1. Sign in karke [Recorder](http://127.0.0.1:4317/#/recorder) kholo. Ek active project choose karo. Project nahi hai toh **New project** dabao.
2. **Start recording** dabao. Event stream mein **Snapshot** aur **Navigation** entries aayengi. Recording sirf demo store ke andar hoti hai.
3. Keyboard ka color badlo. Store ke andar scroll karke **Product details** kholo. Gift message mein sirf sample text likho.
4. **Add to cart** dabao, quantity badlo aur **Place demo order** karo. Koi real payment, order ya network checkout nahi hota.
5. **Stop recording** dabao. Filter mein **Click**, **DOM change**, **Input** ya **Navigation** select karo. Input event mein **Value masked** dikhna chahiye.
6. **Export JSON** dabao. File mein project ID, session ID, start time, duration aur saare captured rrweb events milenge. Filter sirf display par lagta hai.
7. **Clear** se demo reset hota hai. Refresh, sign out ya Recorder page chhodne se pehle **Save session** ya **Export JSON** dabao.

**Limit** — 3 minutes, 5 MiB of event JSON or 5,000 events, whichever comes first. The stream displays the newest 100 matching events. Saving is explicit. Exported recordings may still contain visible demo text, interaction coordinates, timestamps and IDs. Keep the files private. Use sample data only.

### Interview ke liye

- **Session recording kaise hoti hai?** Start par rrweb page ka DOM snapshot banata hai. Baad mein DOM mutations, sampled pointer movements, clicks aur scroll jaise changes timestamp ke saath save hote hain. Is phase mein video file ya playback player nahi banta.
- **Login page kyun capture nahi hota?** Recorder module demo ke alag iframe mein hi load hota hai. Parent dashboard ke paas recording ke controls aur event buffer hain. Project ka URL automatically open nahi hota.
- **Privacy kaise test ki?** Demo inputs mask kiye hain aur address section block kiya hai. Browser tests exported JSON ko parse karke dekhte hain ki sample messages, account details aur address usmein nahi hain.
- **Navigation kaise track hoti hai?** Store product, cart aur confirmation views ke transitions par named custom events bhejta hai. Ye demo ke andar ki navigation hai.

## Phase 2 samjho

**Account aur project ka connection** — Har user ki alag ID hai. Login par server ek random session token banata hai. Browser use HttpOnly cookie mein rakhta hai. Server database mein token ka digest aur expiry store karta hai. Session 7 din baad expire hota hai. Sign out karne par server current token revoke karta hai.

**Interview ke liye**

1. **Authentication aur authorization ka difference kya hai?** Login se user ki identity pata chalti hai. Project query mein server us user ki ID se ownership bhi verify karta hai. Doosre user ka project ID pata hone se uska data access nahi milta.
2. **Password kaise save hota hai?** Server har password ke liye random salt aur Node.js ka scrypt use karta hai. Login par submitted password ko usi salt se process karke stored hash se compare karta hai.
3. **Activity mein galat entry kaise avoid karte ho?** Project change aur uska event ek hi SQL transaction mein save hote hain. Failure par dono roll back ho jaate hain.
4. **Kya project URL save karte hi recording start ho jaati hai?** Nahi. Ye abhi sirf project setting hai. Recording ke liye demo store mein **Start recording** dabana hota hai.

Use a unique password and a test email such as `demo@example.test`. This is a loopback-only HTTP development app. Email addresses are unverified. Anyone with direct access to the local database files can read project data. Do not share the `.data` directory or expose this server to the internet.

## Phase 1 samjho

**Run checks** dabane par React ek saath do requests bhejta hai.

```text
React page
  |-- GET /index.html  --> Vite (development) ya Express (build)
  |-- GET /api/health  --> Express --> PGlite --> app_metadata table
```

Pehli request se pata chalta hai ki page abhi bhi serve ho raha hai. Doosri request par Express SQL query chalata hai. Query ka result milne par API JSON mein status bhejti hai. React us JSON se cards aur history update karta hai.

### Interview ke liye 3 sawaal

1. **Kya API chal rahi ho toh database bhi zaroor chalega?** Nahi. Isliye health route har baar database se ek record padhta hai. Query fail hone par HTTP 503 milta hai.
2. **Database ka status Unknown kab hota hai?** Jab browser ko API ka valid response hi na mile. Database tak pahunchne ka raasta API hai, isliye uski condition confirm nahi kar sakte.
3. **Refresh karne par history kahan gayi?** History React ki memory mein hai. Installation record database mein hai aur restart ke baad bhi milta hai. Phase 1 mein kisi user ke clicks ya sessions record nahi hote.

## Fresh checkout

Use Node.js 22.18+ with npm. Open PowerShell in the repository root.

```powershell
npm.cmd ci
npm.cmd run build:sdk
npm.cmd run dev
```

The first dependency installation needs internet access. Dependencies and fonts are local after installation. On macOS or Linux use `npm` in place of `npm.cmd`.

## How the checks work

- **Frontend** downloads the HTML with caching disabled and checks the GhostTrace application marker. The timing is for fetching HTML, not the full React render.
- **API server** measures the round trip to Express, including the SQL read. A database failure returns HTTP 503 with the API still reachable.
- **Database** measures a read of a stored installation timestamp. If the API cannot be reached, the database status is unknown.
- Both requests run in parallel with a five-second client timeout. The table shows total elapsed time for each check. It keeps the latest ten results in memory until the page reloads. Automatic checks pause when the tab is hidden.

## Project map

| Location | Purpose |
| --- | --- |
| `client/` | React, TypeScript, local fonts, Vite and the status page |
| `server/index.ts` | One loopback HTTP server for the UI and API |
| `server/api.ts` | JSON health and error responses |
| `server/db.ts` | Embedded PostgreSQL through PGlite |
| `server/schema.sql` | Account, session, project and activity tables |
| `server/auth.ts` | Registration, login, session verification and logout |
| `server/workspace.ts` | Project ownership, validation and change history |
| `server/sessions.ts` | Recording ownership, ordered batches, compression, listing and retrieval |
| `server/analytics.ts` and `shared/analytics.ts` | Owner-scoped issue indexes, grouping, per-day counts and session impact |
| `server/management.ts` and `shared/management.ts` | Issue state, ownership checks and revision conflicts |
| `client/src/issues.tsx` | Issue editor, filtering, example data and replay links |
| `e2e/management.spec.ts` | Cross-tab conflicts, draft handling, reloads and responsive issue controls |
| `client/src/analytics.tsx` | Charts, project filters, searchable groups and replay links |
| `client/src/sessions.tsx` | Saved sessions, activity chart, filters, import and export |
| `client/src/replay.tsx` | Player, speed, seeking, cursor, click markers and synchronized timeline |
| `client/src/replay-dom.ts` and `client/src/replay-timeline.ts` | Restricted DOM reconstruction and event timing |
| `e2e/replay.spec.ts` | Checkout playback, seeking, isolation, refresh and mobile checks |
| `client/public/sdk/session-store.js` | Shared uploader for the local dashboard and playground |
| `client/src/entry.tsx` | Sign in, registration, routing and themes |
| `client/src/workspace.tsx` | Dashboard, activity, project list and archive |
| `client/src/project.tsx` | Project creation and settings dialog |
| `client/demo.html` and `client/src/demo/` | Local store and the isolated rrweb recorder |
| `client/src/recording.ts` | Event descriptions, capture limits and export |
| `client/src/recorder.tsx` | Recording controls and filterable event stream |
| `e2e/recorder.spec.ts` | Recording, masking, cleanup and export tests |
| `sdk/src/` | Shared rrweb capture engine, SDK controls, batching and retry logic |
| `client/public/sdk/` | Browser script, npm archive and independent playground |
| `e2e/sdk.spec.ts` | SDK downloads, privacy, callback order, retry and HTML integration |
| `server/test/` | API and SQL persistence tests using temporary data |
| `shared/` | TypeScript definitions shared by the UI and API |
| `.data/postgres/` | Local database created on first launch and excluded from Git |

## Development

| Command | Purpose |
| --- | --- |
| `npm.cmd run dev` | Start local development with file watching |
| `npm.cmd run typecheck` | Check frontend and server TypeScript |
| `npm.cmd run build:sdk` | Generate TypeScript declarations, both JS formats and the offline npm archive |
| `npm.cmd test` | Run automated tests with an isolated temporary database |
| `npm.cmd run check` | Type-check, build the client and run tests |
| `npm.cmd run test:ui` | Run Playwright checks with headless Edge on Windows and an in-memory test database on port 4318 |
| `npm.cmd start` | Serve the built client locally after a successful build |

Use a single running instance. Stop development before starting the built version. If port 4317 is busy, check the existing page first. Do not delete `.data` to resolve a port conflict.

The local process embeds PostgreSQL through PGlite. There is no separate PostgreSQL TCP server or database password. Keep the local server on the laptop. The [public demo](https://ghosttrace-devansh-4f21.workspace-027574.chatgpt.site/) uses isolated browser storage and simulated requests.
