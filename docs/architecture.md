# Architecture

```
provider logs ──> sessions/observer.ts ──┐
gh (opt-in) ────> pulls.ts ──────────────┼──> app.ts ──> /api ──> desktop (web/)  City Map with 3D rotation
.city journal <─> journal.ts ────────────┘                        Work Desk window
```

The public demo has no left-hand side. A fictional city in the page takes the place of `/api`:

```
fictional story ──> demo/world.ts ──> demo/api.ts ──> the same desktop
```

```
scripts/             optional setup commands
server.ts            start command: settings, port, --launch, --demo
server/              HTTP service, settings, journal, pull requests
  sessions/          provider logs, replies
  demo/              writes fictional logs and starts the demo service
shared/              contracts and rules used by the server and the browser
  logs/              from log records to status, conversation and PR matches
  demo/              the fictional sessions and pull requests
web/*.html           City Map, Work Desk and legacy district entry
web/src/desktop/     windows, taskbar entries, addresses
web/src/launch/      boot screen, welcome, guided tour
web/src/voice/       local dictation controls, transcription and audio worklet
web/src/live/        API client of the local service, polling
web/src/demo/        its stand-in for the public demo
web/src/city/        City Map: map, inspector, traffic
  art/               pixel sprites drawn in code
web/src/             desk, briefing, district, and their shared parts
  district/scene/    what stands where, and the camera maths; no graphics imports
  district/models/   geometry, colours and textures
  district/renderer/ three.js stage, gestures, picking, badges, labels
test/                server, demo, built city and build tests
```

Browser tests sit next to the code in `web/src`.

| Part | Responsibility |
| --- | --- |
| `shared/contracts.ts` | Wire types: sessions, child tasks, PRs, associations, events, provider capabilities. No React, DOM, Node or graphics imports, so another client can reuse it. |
| `shared/sessions.ts` | Queue rules: filters, priority, hiding, search, labels. |
| `shared/briefing.ts` | Deterministic report from a snapshot and the journal. |
| `server/app.ts` | Routes, request checks and browser policy. Listens on loopback only. |
| `server/config.ts` | Settings from `.env.local`, next to `server.ts`. |
| `scripts/setup-voice.ts` | Installs whisper.cpp and verifies the local model before replacing it. |
| `web/src/voice` | Microphone controls, recording lifecycle, live drafts and a separately compiled audio worklet. Only the local edition imports these modules. |
| `server/whisper.ts` | Validates mono PCM input and runs local transcription. |
| `server/pulls.ts` | One fixed read-only GitHub query and PR matching with evidence. |
| `server/journal.ts` | SQLite event journal, check-in time, observation gaps. |
| `server/sessions/observer.ts` | Reads Codex and Claude logs into sessions, bounded histories and journal events. |
| `shared/logs` | Shapes of the untrusted provider records, whose fields stay `unknown` until checked, and the pure rules that turn them into status, conversation, safe HTML and PR matches. |
| `server/sessions/replies.ts` | The only code that sends anything to an agent. |
| `server/demo` | Fictional provider logs and PRs, fed through the real observer. |
| `web/src/desktop` | Decides from the path which window is in front, and keeps minimized ones mounted. |
| `web/src/city` | City Map. React renders the frame once. Plain TypeScript owns the camera, markers, inspector and traffic. |
| `web/src/live` | API client and the polling hook for the Work Desk. |
| `web/src/demo` | Answers the same calls in the public demo, from a story and the visitor's browser storage. |
| `web/src/launch` | When to greet, boot screen, welcome with counts from the current snapshot, tour. |
| `web/src/inspector` | Work Desk reader, session details and reply composer. |
| `web/src/district` | Shared district layout and the map’s on-demand 3D renderer. |

Node runs the server's TypeScript directly by stripping the types, so imports name `.ts` files and only erasable syntax is allowed. The browser code is bundled by Vite. `npm run typecheck` checks both sides against the contracts.

## Modes

| Command | Data | Served by | Greeting |
| --- | --- | --- | --- |
| `npm start` | real sessions | local service, `dist/` | none |
| `npm run launch` | real sessions | local service, `dist/` | boot, then map |
| `npm run demo` | fictional logs through the real observer | local service, `dist/` | none |
| `npm run build:pages` | fictional city in the browser | any static host, `dist-pages/` | boot, welcome |

**Launch.** The service adds `data-launch="<start time>"` to the `<html>` tag of the pages it sends. That is its only difference from `npm start`. An attribute needs no inline script, no extra request and no exception in the policy. `web/src/launch/mode.ts` decides once per page load whether to greet: only on the map’s own address without a session or district, and once per tab for each start.

**Public demo.** `vite.pages.config.ts` extends the normal build and replaces two modules: `live/api.ts` with `demo/api.ts`, which has the same types, and `live/edition.ts` with `demo/edition.ts`. Everything above that line is the same code. `PUBLIC_DEMO` is a constant in each build, so the bundler drops copy and links that only make sense locally. The build stops if a module from `server/` or a replaced module is bundled, looks for no `.env` file, and writes a content security policy into each page that blocks fetch and WebSocket connections.

The fictional city is a pure function of the time its story began, the time now and the replies typed so far. It has no timers, so the map, the desk and a reload all see the same city. A second tab does too, apart from the replies, which stay in their tab. It produces provider log records and reads them with the code in `shared/logs/`, which the local observer uses too. Replies go through the same Markdown rendering, with embedded HTML disabled.

## Windows

The City Map is the desktop itself. The Work Desk (`/desk.html`) opens over the map (`/`). The view in front owns the rest of the address. Previous `/district.html` bookmarks resolve to `/?view=3d` with their district and session on the map. The desktop turns links between views into history entries, so Back and Forward work, and any address also opens directly.

A minimized window stays mounted, inert and out of sight, which keeps its selection, search, drafts and scroll position without storing them anywhere. While it is minimized or, for the map, covered, a view must not poll, animate, react to page-wide keys or write the address. `useWindow()` in `web/src/desktop/window.ts` tells it. Closing unmounts it. When a view comes back, a session, `#briefing` or the Desk's `#queue` in the address wins. Without one, the view writes its present state back. Addresses hold session IDs and district names, never search text or conversation content.

## Rules worth keeping

- **Three separate things.** `state` is observed, with a `reason` and the evidence's timestamp. Priority is inferred in `shared/sessions.ts`. Snoozes and dismissals are browser preferences and never rewrite `state`.
- **Unknown is not zero.** A failed GitHub read removes the matches and reports `unavailable`. The briefing only says that nothing needs you when every source in use could be read.
- **Reads and commands are separate.** Every GET is free of side effects on agents. The POST routes are `/api/reply`, `/api/checkpoint` and optional local `/api/transcribe`. Only the first can contact an agent. Replies are never retried automatically.
- **Stable identities.** Sessions use provider plus thread ID, child tasks the agent ID, PRs their URL. Journal events are unique by session, kind and provider timestamp, so rereading a log after a restart adds nothing.
- **Scope applies when reading.** Each journal row, including PRs, keeps the session, provider and directory it came from. Reads filter by the projects and providers watched now, and leave out PRs unless a current GitHub read confirms their account.
- **The tour never acts.** It opens views and points at controls. Replies, snoozes and check-ins are left to the person.
- **One browser policy.** No page allows inline scripts, inline styles, frames or other origins. The server only sends the three pages and the files Vite wrote to `dist/assets`, looked up by name. Nothing else in the project has an address.

## Briefing coverage

Session events come from log timestamps, so turns that ended while no view was open still appear, as long as a scan happens within 24 hours. A longer pause is stored as a gap and shown. Only PRs matched to a watched session are recorded. A new match reports when GitHub says the PR was opened. Review changes and closures are noticed by comparing successful reads, so their time is when they were noticed. A PR only counts as closed when it is missing from a complete GitHub result, not when its session leaves the list. An answer with errors or missing fields counts as a failed read. The Desk must be open for GitHub to be read.

The journal keeps a shortened hash of the GitHub account ID, never the ID or login. When a successful read comes from another account, the stored PRs and PR events are deleted and following starts over. The briefing only includes PR events while the last read succeeded, is at most 90 seconds old and came from the account they were stored for. Otherwise it reports pull requests as unknown. They return with the next successful read, but a check-in made in the meantime covers them too.

A check-in covers everything up to the scan it was made from. Log records can arrive late, so an event first seen after a check-in is still reported if its own time is at most ten minutes before that check-in. Anything older is stored but not reported, for example a PR opened an hour before the check-in and matched to a session after it. The check-in time applies to this computer; checkpoints across devices are undecided.

## 3D evaluation

The map owns one session feed, selection, inspector and set of reply drafts. Both cameras use the scene descriptions from `district/scene/scene.ts`. The harbor projects their lots into the pixel art. Turning a district loads Three.js on demand, pauses harbor traffic and routes pointer and keyboard controls to the district renderer. The canvas extends behind the inspector, while the space left for labels determines the camera center and zoom.

The renderer takes a plain scene description and returns selection events. Lots have fixed world coordinates, and while the page is open a session keeps its address as others come and go. A reload assigns lots again by session ID. If graphics are unavailable, the roster and inspector keep working.

Badges adapt to the width of a lot on screen, so to density and zoom alike. Below 40 pixels, routine badges (working or idle) become dots in the colour of their state, and below 16 they are left out. The selected and hovered session, sessions that need you and those with background tasks always keep a full badge, on top of the others. `renderer/badges.ts` returns one list for drawing and picking, so a badge is hit exactly where it is visible, and the building below it can always be picked. Routine labels are limited to one per 30,000 square pixels. The hovered label moves clear of the selected one.

Before replacing the 2D renderer or adding free rotation, compare both at 10, 50 and 200 agents on a laptop and a phone:

1. `npm run demo -- --active=10` (then 50, 200) and open `/?view=3d&stats&district=Railway`. Railway then holds exactly that many working buildings.
2. Press Measure. Record average and p95 frame interval while rotating (capped by the display's refresh rate), script time (excludes the GPU), draw calls and visible labels. Record memory with the browser's tools.
3. Try to select ten named agents from each view. Record misses.
4. Repeat with reduced motion, keyboard only, touch, and WebGL disabled.

One desktop check in a 1280 × 720 in-app browser used synthetic working sessions with short office names, one district per count and one four-turn measurement per district. Each run recorded 187 frame intervals and eight draw calls in the final frame. These results depend on the display, browser and scene. Counts are labels placed by the renderer, including any beneath the debug panel.

| Offices | Average interval | p95 interval | p95 script time | Labels placed |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 8.3 ms | 9.6 ms | 0.5 ms | 10 |
| 50 | 8.3 ms | 9.7 ms | 0.6 ms | 16 |
| 200 | 8.3 ms | 9.5 ms | 0.9 ms | 16 |

Phone measurements, memory profiling and a controlled comparison with the 2D renderer remain open. The server only listens on this computer and should not be forwarded, so test on a phone with the static public demo, which has no crowd option. Browser touch emulation covers the gestures but not performance.
