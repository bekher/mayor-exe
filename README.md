# mayor.exe

You're the mayor. Your local Claude Code and Codex agents are the citizens, each with an office and a rooftop robot in a retro desktop city. See who's working on the City Map, find out who needs you at the Work Desk, catch up on the news in the briefing, or rotate a district in 3D right on the map.

## Four ways to run it

| Command | City | Needs |
| --- | --- | --- |
| `npm start` | Your real agents. Opens straight on the map. | Node, `.env.local` |
| `npm run launch` | A skippable boot screen followed immediately by your live map. | Node, `.env.local` |
| `npm run demo` | Synthetic agents, written as provider logs and read by the real service. For development and offline trials. | Node |
| `npm run build:pages` | The public demo as static files in `dist-pages/`. A fictional city that runs entirely in the visitor's browser. | Any static host |

`launch` reads and sends exactly what `start` does. The boot can be skipped with any key or a click, appears once per tab and start, and never on direct links to a session, the desk or a district. The tour is also in the `?` help of every mode. It explains and points, but never sends a reply, snoozes or checks in for you.

## Try it with fictional data

Needs Node 26.15.1 or later. `.nvmrc` pins that version.

```sh
npm ci --ignore-scripts
npm run demo
```

Open the [city](http://localhost:4242/), [desk](http://localhost:4242/desk.html), [briefing](http://localhost:4242/desk.html#briefing) or [map focused on Lighthouse](http://localhost:4242/?view=3d&district=Lighthouse). The demo works offline and skips your settings, sessions, GitHub and provider CLIs. Every live view is marked as a demo, replies are simulated, and links to agents, resume commands and pull requests are left out. If the port is taken, use `PORT=4343 npm run demo`. `npm run demo -- --agents=50` adds a crowd in mixed states to every project. `npm run demo -- --active=50` instead puts exactly 50 working sessions in the Railway district, for comparing 10, 50 and 200.

## Watch your own projects

1. Copy `.env.example` to `.env.local` and list your project directories in `CITY_DISTRICTS`. With no configuration the city watches nothing.
2. Run `npm start`, or `npm run launch` for the boot screen. Both build the web pages, then serve them on `127.0.0.1:4242`. Set `PORT` to change the port. Stop with Ctrl-C. Restart after editing settings.

| Setting in `.env.local` | Meaning |
| --- | --- |
| `CITY_DISTRICTS` | Up to eight rows of a district name followed by absolute or `~/` paths. A name alone leaves the district decorative. The most specific directory wins. Include worktrees explicitly. |
| `CITY_PROVIDERS` | `claude`, `codex` or both (default). A provider left out is never read. |
| `CITY_GITHUB` | `on` tracks your open pull requests with your `gh` login. Off by default, and nothing contacts GitHub until you turn it on. Everything else works without it. |

Provider logins stay in the `claude`, `codex` and `gh` tools. macOS is the main target. Read [SECURITY.md](SECURITY.md) before sharing a screen or exposing anything beyond this computer.

## The public demo

The skyline lights up, then a welcome window offers a guided tour. Choose **Leave me to it** to explore on your own. Open **?** on the map to replay the boot or take the tour later.

`npm run build:pages` writes a complete site to `dist-pages/`: three pages, their scripts and styles, the license and the third-party notices. It uses relative assets and can run at the root or under a project path such as `/mayor-exe/`. The build keeps `district.html` so old bookmarks open directly on the City Map.

It has the same map with 3D rotation, desk and briefing. The city is computed in the page from fictional scripts. Replies get a scripted answer in the conversation, and snoozes and check-ins work as usual. All of that stays in the visitor's browser. The pages carry a policy that blocks fetch and WebSocket connections. Keep replies fictional, as your tab can remember them across reloads. The build reads no `.env` file, settings or sessions, and fails if a module of the server ends up in it.

To preview the static site locally after building, run `python3 -m http.server 4473 --bind 127.0.0.1 --directory dist-pages` and visit [localhost:4473](http://localhost:4473/).

Pull requests build and test both editions. In `bekher/mayor-exe`, only a push to `main` that passes both Node builds and the credential scan publishes `dist-pages/` to GitHub Pages. Forks and manual check runs skip publication.

## The views

**Windows.** The Work Desk opens over the map. Minimize returns to the City Map and leaves a button in the bar at the bottom, which brings the window back as you left it, with its selection, search and scroll position. Close also returns to the map, but discards the window. Back, Forward and direct links work. A minimized window stops reading data. Window state is kept in memory, so a reload only keeps what the address names: the view, session and district.

**City Map.** Each visible open session has an office with a rooftop robot, blue for Codex and orange for Claude. Select a district for its roster or a building for the conversation. Green markers show active offices and their background agents. Press N for the next possible intervention, 0 for the overview and Escape to back out. The inspector can be minimized to the bottom bar too, and keeps its draft. `/#Claude-<session UUID>` or `/#Codex-<thread UUID>` links to a session.

**Map camera.** Start in 2D. Select an island or office on the map, or choose a district in the toolbar. Use the curved arrows, Q and E or a two-finger twist to rotate the district in quarter turns. From the overview, a turn or the 3D button focuses the busiest monitored district. The compass lets you choose which direction faces up. Drag to pan, scroll or pinch to zoom, and press F to recenter. In 3D you can also focus the canvas and pan with the arrow keys.

Choose **2D** to keep the district, session and draft, or **Overview** to see the whole harbor. Both cameras use the same office locations and inspector. If 3D graphics are unavailable, the 2D map and roster keep working. See the [evaluation notes](docs/architecture.md#3d-evaluation).

**Work Desk.** Reply directly to a selected live session. Search titles, updates, directories, PRs and session IDs, and filter by status or project. Arrow keys move through the queue and `/` jumps to search. `/desk.html#<session ID>` links to a session. Snooze and dismiss only affect this browser, and a new event brings the session back.

**Live output.** Open [both readers](http://localhost:4242/desk.html#live) to watch Claude Code and Codex together. Each side follows its most recently active working session or falls back to the most recent visible session. Choosing a session, scrolling back or expanding a reader keeps it on that session. Select Auto to follow activity again. The desk checks local logs every three seconds while visible. Messages appear when the provider writes a record, with a spinner during observed work. Scroll back to read and use “New output” to catch up. “Open in queue” takes you to the selected session.

**Follow-up.** The queue puts errors, possible input and quiet sessions first. Use “Pin for follow-up” to keep a session in the Pinned filter across updates and check-ins. Pins stay in this browser and only appear while the session is visible in the desk’s normal time window. “Prepare for Dot” in the briefing makes an editable draft from visible pins. Check project names, titles and recent signals for private information before copying. The desk never sends this draft to a model.

**Open PRs.** Needs `CITY_GITHUB=on`. Counts visible sessions linked to your open pull requests, including drafts, each session once. While the desk is open, the server uses your `gh` login at most once a minute to read your 100 most recently updated open PRs with a fixed query. It sends no prompts, paths or transcript text. Every match shows its evidence: a PR link recorded by the provider, an exact URL in an agent message, or the same source repository and branch. Default branches never match. A mention can be incidental, and a match is not proof of authorship. A question mark means GitHub is off or could not be read, not that there are no PRs.

**Since last check-in.** Decisions that could unblock work, what changed, what went quiet, open PRs (each once, with every linked agent) and what is still running. The rules are deterministic and no model is involved. Opening it changes nothing. "Mark as caught up" moves the checkpoint for this computer. Unavailable sources are listed. A finished turn is not finished work, and merges and deployments are not tracked.

**Local dictation (optional).** On macOS with Homebrew, run `npm run setup:voice` once, then restart with `npm start`. This installs whisper.cpp if needed and verifies the 488 MB English model in `~/.cache/mayor-exe/`. An existing Bekher City installation works without setup.

In a live reply, click the microphone to start and stop, or hold the button or Ctrl+Shift+Space to talk. Allow microphone access on localhost. Check the waveform and select another input if needed. Chrome supports live previews. Other browsers may show text only after stopping. Each take stops after two minutes. Escape, Cancel or switching sessions restores your draft.

The browser sends audio to the loopback server for local transcription. Whisper reads it from memory. The final pass replaces the selected text or inserts at the cursor. Review the draft before sending. Demos skip dictation.

**Replies.** Send from the Work Desk or City Map with Send or Cmd/Ctrl+Enter. Claude needs a running session with Remote Control enabled. Codex queues to the exact thread and tries to resume it. A reply can trigger work under the agent's existing permissions. Acceptance doesn't guarantee that the agent has started, and an uncertain delivery is never resent for you.

## Limits

- Sources are Codex JSONL files in `~/.codex/sessions` and top-level Claude Code transcripts in `~/.claude/projects`, with the last 24 hours of events. Matching running Claude processes keep older sessions visible. Archived threads and remote sessions are not covered.
- Status is inferred from local, version-dependent records. Some prompts, approvals and silent jobs leave no usable signal. Ten minutes without progress prompts a check.
- Raw tool arguments, results and thinking blocks are omitted. Background agents expose only a name, last tool name and time.
- The server only reads while a view is open. The briefing rebuilds events from provider logs, so up to 24 hours without a view is covered. Longer gaps are reported as gaps.

## Local storage

- Conversations stay in provider logs. The server keeps a bounded window in memory.
- `.city/journal.sqlite` (ignored by Git, readable only by you) keeps 14 days of event types, times, session IDs, titles and directories for the briefing, plus the check-in time. With GitHub on, it also keeps the title, URL and state of PRs matched to a watched session, never of your other PRs, and a hash that tells it when `gh` uses another account. It then deletes the previous account's PR records. It holds no message text. The briefing leaves out projects and providers you no longer watch, and PRs while GitHub is off or has not just confirmed the account. Their records expire with the 14 days. `CITY_DATA_DIR` moves the file. The server refuses a journal that is a link, that others can access, or that this version did not create, and a folder that is a link or that others can write to. It leaves them untouched, and the briefing says that changes are unknown. To reset it, stop the server and delete the file.
- Browser storage holds snoozes and dismissals. After `npm run launch`, a tab also remembers that it has shown the boot screen.
- The public demo keeps its snoozes, check-in and the start time of its story in the visitor's browser storage, and typed replies until the tab closes. Its keys differ from those of the local app.

## Development

`npm run build` and `npm test` (types, server and web tests) are the common commands. The server runs its TypeScript directly with Node's type stripping, and Vite bundles the browser code into `dist/`, which the server needs to show any page. `npm run build:pages` is independent of it and only writes `dist-pages/`. Both folders are ignored by Git. `npm run format` formats the server, `web/`, the newer parts of `shared/` and the Vite settings. [docs/architecture.md](docs/architecture.md) explains the parts and their boundaries.

## License

mayor.exe is licensed under the [Apache License, Version 2.0](LICENSE). Dependencies retain their own [licenses and notices](THIRD_PARTY_NOTICES.txt).
