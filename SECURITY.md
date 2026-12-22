# Security and release checks

This dashboard is for a trusted single-user computer. Keep the server on loopback. A process running locally can read the API and impersonate a browser. Origin checks and reply tokens reduce accidental use from unrelated websites. They do not authenticate the person at the keyboard. Do not port-forward this server or run it on a shared host.

## Data boundaries

- Watch only project directories whose sessions you want to display. Session titles, paths, prompts, assistant output and PR metadata may contain confidential data. Check the screen before sharing it. Hiding a row is a display preference.
- Keep credentials in the provider CLIs. Never put credentials in district names, browser settings or client build variables. Keep local paths in the ignored `.env.local`. Use synthetic data for screenshots, tests and bug reports.
- With `CITY_GITHUB=on`, opening the Work Desk queries GitHub with the local CLI account. This is a read operation and is off by default. A session can mention a PR it did not create. Check the repository and match reason before acting.
- `npm run launch` has the same access and trust model as `npm start`. The boot screen and optional tour only make the reads that the open view makes anyway.
- Sending a reply can trigger changes with the permissions of an existing agent. Check the target first. Do not send secrets. CLI arguments may be visible to other local programs. Check the target session before retrying an uncertain delivery.

## The public demo

Only `dist-pages/` from `npm run build:pages` is meant for the internet. Never publish `dist/` or expose the server. The static build replaces the API client with a fictional city that runs in the page, looks for no `.env` file, and stops with an error if a server module or the real API client is bundled. Each page has a content security policy with `connect-src 'none'`, which blocks fetch and WebSocket connections, including to a local server.

A policy in a page cannot forbid other sites to embed it in a frame. If your host lets you set headers, send `Content-Security-Policy: frame-ancestors 'none'` and `X-Content-Type-Options: nosniff`. GitHub Pages does not. Keep demo replies fictional. They are stored in the tab’s session storage and can be restored with the tab. Never type confidential information into the demo.

## Before publishing

1. Build and test a clean checkout with no local settings or authenticated providers. Check the demo with network access disabled.
2. Review tracked files, history, browser bundles, screenshots, fixtures and sample configuration for personal data. Run a redacted secret scan on history and the release artifact. Automated detection cannot rule out all secrets.
3. Check dependency advisories and include the project license and third-party notices with distributed builds.
4. Run PR checks with a read-only token and no project credentials. Never run untrusted PR code on a laptop with real provider sessions or in a privileged workflow.

Report suspected leaks privately to the repository owner. Include only a redacted file location and affected revision. Revoke exposed credentials promptly. Removing a file from the latest commit does not remove it from history.
