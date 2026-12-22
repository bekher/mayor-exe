# Architecture

```
provider logs ──> sessions/observer.ts ──┐
gh (opt-in) ────> pulls.ts ──────────────┼──> app.ts ──> /api ──> desktop (web/): City Map, and the
.city journal <─> journal.ts ────────────┘                        Work Desk and 3D district as windows
```

```
server.ts            start command: settings, port, --demo
server/              HTTP service, settings, journal, pull requests
  sessions/          provider logs, conversations, replies
  demo/              fictional logs and the demo service
shared/              contracts and rules used by the server and the browser
web/*.html           one address per view; all three start the same desktop
web/src/desktop/     windows, taskbar entries, addresses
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
| `server/pulls.ts` | One fixed read-only GitHub query and PR matching with evidence. |
| `server/journal.ts` | SQLite event journal, check-in time, observation gaps. |
| `server/sessions/observer.ts` | Reads Codex and Claude logs into sessions, bounded histories and journal events. |
| `server/sessions/records.ts` | Shapes of the untrusted provider files. Fields stay `unknown` until checked. |
| `server/sessions/replies.ts` | The only code that sends anything to an agent. |
| `server/demo` | Fictional provider logs and PRs, fed through the real observer. |
| `web/src/desktop` | Decides from the path which window is in front, and keeps minimized ones mounted. |
| `web/src/city` | City Map. React renders the frame once. Plain TypeScript owns the camera, markers, inspector and traffic. |
| `web/src/live` | API client, and the polling hook of the two windows. |
| `web/src/inspector` | Reader, session details and reply composer, shared by the Desk (without replies) and the 3D district. |
| `web/src/district` | 3D window. React owns panels. `renderer/renderer.ts` owns camera, animation, picking and visibility. |

Node runs the server's TypeScript directly by stripping the types, so imports name `.ts` files and only erasable syntax is allowed. The browser code is bundled by Vite. `npm run typecheck` checks both sides against the contracts.

## Windows

The City Map is the desktop itself. The Desk and the 3D district cover it as maximized windows, one in front at a time. The path names the window in front (`/`, `/desk.html`, `/district.html`), and the view in front owns the rest of the address. The desktop turns links between views into history entries, so Back and Forward work, and any address also opens directly.

A minimized window stays mounted, inert and out of sight, which keeps its selection, search, drafts and scroll position without storing them anywhere. While it is minimized or, for the map, covered, a view must not poll, animate, react to page-wide keys or write the address. `useWindow()` in `web/src/desktop/window.ts` tells it. Closing unmounts it. When a view comes back, a session or `#briefing` in the address wins. Without one, the view writes its present state back. Addresses hold session IDs and district names, never search text or conversation content.

## Rules worth keeping

- **Three separate things.** `state` is observed, with a `reason` and the evidence's timestamp. Priority is inferred in `shared/sessions.ts`. Snoozes and dismissals are browser preferences and never rewrite `state`.
- **Unknown is not zero.** A failed GitHub read removes the matches and reports `unavailable`. The briefing only says that nothing needs you when every source in use could be read.
- **Reads and commands are separate.** Every GET is free of side effects on agents. The two POST routes are `/api/reply` and `/api/checkpoint`. Neither is retried automatically.
- **Stable identities.** Sessions use provider plus thread ID, child tasks the agent ID, PRs their URL. Journal events are unique by session, kind and provider timestamp, so rereading a log after a restart adds nothing.
- **Scope applies when reading.** Each journal row, including PRs, keeps the session, provider and directory it came from. Reads filter by the projects and providers watched now, and leave out PRs unless a current GitHub read confirms their account.
- **One browser policy.** No page allows inline scripts, inline styles, frames or other origins. The server only sends the three pages and the files Vite wrote to `dist/assets`, looked up by name. Nothing else in the project has an address.

## Briefing coverage

Session events come from log timestamps, so turns that ended while no view was open still appear, as long as a scan happens within 24 hours. A longer pause is stored as a gap and shown. Only PRs matched to a watched session are recorded. A new match reports when GitHub says the PR was opened. Review changes and closures are noticed by comparing successful reads, so their time is when they were noticed. A PR only counts as closed when it is missing from a complete GitHub result, not when its session leaves the list. An answer with errors or missing fields counts as a failed read. The Desk must be open for GitHub to be read.

The journal keeps a shortened hash of the GitHub account ID, never the ID or login. When a successful read comes from another account, the stored PRs and PR events are deleted and following starts over. The briefing only includes PR events while the last read succeeded, is at most 90 seconds old and came from the account they were stored for. Otherwise it reports pull requests as unknown. They return with the next successful read, but a check-in made in the meantime covers them too.

A check-in covers everything up to the scan it was made from. Log records can arrive late, so an event first seen after a check-in is still reported if its own time is at most ten minutes before that check-in. Anything older is stored but not reported, for example a PR opened an hour before the check-in and matched to a session after it. The check-in time applies to this computer; checkpoints across devices are undecided.

## 3D evaluation

The renderer takes a plain scene description and returns selection events. Lots have fixed world coordinates, and while the page is open a session keeps its address as others come and go. A reload assigns lots again by session ID. If graphics are unavailable, the roster and inspector keep working.

Badges adapt to the width of a lot on screen, so to density and zoom alike. Below 40 pixels, routine badges (working or idle) become dots in the colour of their state, and below 16 they are left out. The selected and hovered session, sessions that need you and those with background tasks always keep a full badge, on top of the others. `renderer/badges.ts` returns one list for drawing and picking, so a badge is hit exactly where it is visible, and the building below it can always be picked. Routine labels are limited to one per 30,000 square pixels. The hovered label moves clear of the selected one.

Before replacing the 2D renderer or adding free rotation, compare both at 10, 50 and 200 agents on a laptop and a phone:

1. `npm run demo -- --active=10` (then 50, 200) and open `/district.html?stats&district=Railway`. Railway then holds exactly that many working buildings.
2. Press Measure. Record average and p95 frame interval while rotating (capped by the display's refresh rate), script time (excludes the GPU), draw calls and visible labels. Record memory with the browser's tools.
3. Try to select ten named agents from each view. Record misses.
4. Repeat with reduced motion, keyboard only, touch, and WebGL disabled.

One desktop check in a 1280 × 720 in-app browser used synthetic working sessions with short office names, one district per count and one four-turn measurement per district. Each run recorded 187 frame intervals and eight draw calls in the final frame. These results depend on the display, browser and scene. Counts are labels placed by the renderer, including any beneath the debug panel.

| Offices | Average interval | p95 interval | p95 script time | Labels placed |
| ---: | ---: | ---: | ---: | ---: |
| 10 | 8.3 ms | 9.6 ms | 0.5 ms | 10 |
| 50 | 8.3 ms | 9.7 ms | 0.6 ms | 16 |
| 200 | 8.3 ms | 9.5 ms | 0.9 ms | 16 |

Phone measurements, memory profiling and a controlled comparison with the 2D renderer remain open. The server only listens on this computer and should not be forwarded, so a phone test needs its own demo-only setup, which is not provided here. Browser touch emulation covers the gestures but not performance.
