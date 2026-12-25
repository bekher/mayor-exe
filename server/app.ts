import { voiceReady, transcriber, maxAudioBytes } from './whisper.ts';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Provider, ReplyRequest, Snapshot } from '../shared/contracts.ts';
import { renderHistory } from '../shared/logs/conversation.ts';
import { UNTITLED } from '../shared/logs/progress.ts';
import { openJournal, type JournalStore } from './journal.ts';
import { pullTracker, type FetchPulls, type ReadOrigin } from './pulls.ts';
import { observer, type Roots } from './sessions/observer.ts';
import { replies, type Run, type Verify } from './sessions/replies.ts';

export interface CityOptions {
  config: {
    roots: Roots;
    districts: Snapshot['districts'];
    providers?: Provider[];
    github?: boolean;
  };
  home?: string;
  journal?: JournalStore;
  demo?: boolean;
  /** Show the boot screen before the live map. Changes nothing about what is served or read. */
  launch?: boolean;
  dist?: string;
  fetchPulls?: FetchPulls;
  readOrigin?: ReadOrigin;
  run?: Run;
  verify?: Verify;
  transcribe?: ReturnType<typeof transcriber>;
}

// Each page starts the same desktop. Its address decides what is open.
const pages = ['index.html', 'desk.html', 'district.html'];
/** The only formats the build writes to dist/assets. The build test fails when that changes. */
const assetTypes = new Map([
  ['css', 'text/css'],
  ['js', 'text/javascript'],
]);
const policy =
  "default-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
const unbuilt = `<!doctype html><html lang="en"><meta charset="utf-8"><title>mayor.exe</title>
<h1>This page has not been built</h1><p>Run <code>npm run build</code> and reload.</p></html>`;
const limit = 50000;

/**
 * The local service as an HTTP server that is not listening yet. It must only listen on
 * loopback: see `listen`. Nothing outside the arguments is configured or read at import.
 */
export function createCity({
  config,
  home,
  journal = openJournal(':memory:'),
  demo = false,
  launch = false,
  dist = fileURLToPath(new URL('../dist', import.meta.url)),
  fetchPulls,
  readOrigin,
  run,
  verify,
  transcribe = demo || !voiceReady() ? undefined : transcriber(),
}: CityOptions) {
  const { roots, districts, providers, github = false } = config;
  const scan = observer(roots, home, { providers });
  const reply = replies(scan, run, verify);
  const pulls = pullTracker(fetchPulls, readOrigin, {
    enabled: github && roots.length > 0,
    onMatch: (read) => journal.pulls(read, { roots, providers }),
  });
  /** Differs between starts, so a tab that stays open greets once for each of them. */
  const greeting = launch ? ' data-launch="' + Date.now() + '"' : '';
  let checked = 0;
  let snapshot: Snapshot | undefined;

  function current() {
    if (!snapshot || Date.now() - checked > 1500) {
      const data = reply.list();
      snapshot = { version: 1, ...data, districts, demo };
      checked = Date.now();
      journal.record(
        scan.events(),
        data.scannedAt,
        data.providers.some((p) => p.available),
      );
    }
    return snapshot;
  }

  /** Hashed Vite output. Look the name up instead of resolving a path. */
  function built(name: string) {
    try {
      const dir = join(dist, 'assets');
      if (
        readdirSync(dir, { withFileTypes: true }).some(
          (file) => file.isFile() && file.name === name,
        )
      )
        return readFileSync(join(dir, name));
    } catch {
      /* There is no build. */
    }
  }

  return createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', policy);
    const deny = (code: number) => {
      res.writeHead(code);
      res.end();
    };
    const send = (body: unknown) => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(body));
    };
    const h = req.headers;
    const url = req.url || '/';
    const port = req.socket.localPort;
    if (
      !['localhost:' + port, '127.0.0.1:' + port].includes(h.host || '') ||
      (h.origin && h.origin !== 'http://' + h.host)
    )
      return deny(403);
    const path = url.split('?')[0].slice(1) || 'index.html';
    try {
      const audio = path === 'api/transcribe';
      if (
        req.method === 'POST' &&
        (audio || ['api/reply', 'api/checkpoint'].includes(path))
      ) {
        if (
          h.origin !== 'http://' + h.host ||
          h['sec-fetch-site'] !== 'same-origin' ||
          h['x-mayor-exe'] !== '1' ||
          h['content-type'] !== (audio ? 'application/octet-stream' : 'application/json')
        )
          return deny(403);
        if (audio && (demo || !transcribe)) return deny(404);
        const maximum = audio ? maxAudioBytes : limit;
        if (!h['content-length'] || Number(h['content-length']) > maximum)
          return deny(413);
        const chunks: Buffer[] = [];
        let size = 0;
        for await (const chunk of req as AsyncIterable<Buffer>) {
          size += chunk.length;
          if (size > maximum) return deny(413);
          chunks.push(chunk);
        }
        if (audio && transcribe) {
          const controller = new AbortController();
          res.once('close', () => {
            if (!res.writableEnded) controller.abort();
          });
          const result = await transcribe(Buffer.concat(chunks), controller.signal);
          if (!res.destroyed) send(result);
          return;
        }
        // Valid JSON, but nothing else is known about it. Each field is checked where it is used.
        let body: { [K in keyof ReplyRequest | 'at']?: unknown } | null;
        try {
          body = JSON.parse(Buffer.concat(chunks).toString());
        } catch {
          return deny(400);
        }
        if (path === 'api/reply') {
          if (demo) return send({ status: 'simulated' });
          const result = await reply.send(body || {});
          checked = 0;
          return send(result);
        }
        const at = body?.at;
        if (!Number.isFinite(at)) return deny(400);
        // After a restart, the times shown in an open page need a scan to compare with.
        if (!checked) current();
        const checkpoint = journal.checkpoint(at);
        if (!journal.available) return deny(503);
        return checkpoint === null ? deny(400) : send({ checkpoint });
      }
      if (req.method !== 'GET') return deny(403);
      if (
        ['api/sessions', 'api/briefing'].includes(path) ||
        path.startsWith('api/history/')
      ) {
        if (
          h['x-mayor-exe'] !== '1' ||
          (h['sec-fetch-site'] && h['sec-fetch-site'] !== 'same-origin')
        )
          return deny(403);
        const data = current();
        if (path === 'api/sessions') {
          if (url !== '/api/sessions?desk') return send(data);
          const sessions = data.sessions.map((t) => ({ ...t }));
          const pullStatus = pulls(sessions, scan.signals);
          return send({ ...data, sessions, pullStatus });
        }
        if (path === 'api/briefing') {
          const report = journal.read({
            scannedAt: data.scannedAt,
            roots,
            providers,
            account: pulls.account(),
          });
          // Prompts stand in for missing titles on screen, but are never written to the journal.
          const names = new Map(data.sessions.map((t) => [t.id, t.text]));
          return send({
            ...report,
            events: report.events.map((event) =>
              event.session && event.title === UNTITLED
                ? { ...event, title: names.get(event.session) || UNTITLED }
                : event,
            ),
          });
        }
        const history = scan.history(path.slice('api/history/'.length));
        return history ? send(renderHistory(history)) : deny(404);
      }
      if (pages.includes(path)) {
        res.setHeader('Content-Type', 'text/html');
        let page;
        try {
          page = readFileSync(join(dist, path), 'utf8');
          // An attribute, because the policy allows no inline script.
          if (!demo && transcribe)
            page = page.replace(
              '<head>',
              '<head><script src="/assets/voice.js"></script>',
            );
          if (greeting) page = page.replace('<html', '<html' + greeting);
        } catch {
          res.statusCode = 503;
        }
        return res.end(page || unbuilt);
      }
      const type = assetTypes.get(path.split('.').pop() || '');
      const body =
        type && path.startsWith('assets/')
          ? built(path.slice('assets/'.length))
          : undefined;
      if (!type || !body) return deny(404);
      res.setHeader('Content-Type', type);
      res.end(body);
    } catch {
      if (res.headersSent) res.destroy();
      else deny(500);
    }
  });
}

/** Loopback only. Use port 0 for any free port. */
export function listen(city: Server, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    city.once('error', reject);
    city.listen(port, '127.0.0.1', () => resolve((city.address() as AddressInfo).port));
  });
}
