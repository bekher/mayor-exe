import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mergeConfig, normalizePath, type Plugin } from 'vite';
import base from './vite.config.ts';

const path = (name: string) =>
  normalizePath(fileURLToPath(new URL(name, import.meta.url)));

/** The public demo answers these modules' callers inside the browser. */
const REPLACED = new Map([
  [path('./web/src/live/api.ts'), path('./web/src/demo/api.ts')],
  [path('./web/src/live/edition.ts'), path('./web/src/demo/edition.ts')],
]);

/**
 * A static host sends no policy of ours, so each page carries it. `connect-src 'none'` makes
 * the browser refuse fetches and WebSocket connections. `frame-ancestors` only works as
 * a header and is left out.
 */
const POLICY = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

const DESCRIPTION =
  'Run a retro desktop city of Claude Code and Codex agents. A fictional demo that lives entirely in your browser.';

/** The skyline of the title bars, as an icon. */
const ICON =
  'data:image/svg+xml,' +
  encodeURIComponent(
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16' shape-rendering='crispEdges'>" +
      "<path fill='#087c80' d='M0 0h16v16H0z'/>" +
      "<path fill='#14394c' d='M1 6h4V2h6v5h4v9H1z'/>" +
      "<path fill='#ffe57c' d='M2 8h1v1H2zM2 11h1v1H2zM6 4h1v1H6zM9 4h1v1H9zM6 7h1v1H6zM9 7h1v1H9zM6 10h1v1H6zM9 10h1v1H9zM12 9h1v1h-1zM12 12h1v1h-1z'/>" +
      '</svg>',
  );

function publicDemo(): Plugin {
  return {
    name: 'public-demo',
    enforce: 'pre',
    async resolveId(source, importer, options) {
      if (!importer || !/\/(api|edition)\.ts$/.test(source)) return null;
      const found = await this.resolve(source, importer, { ...options, skipSelf: true });
      return (found && REPLACED.get(found.id)) ?? null;
    },
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: { 'http-equiv': 'Content-Security-Policy', content: POLICY },
        injectTo: 'head-prepend',
      },
      {
        tag: 'meta',
        attrs: { name: 'referrer', content: 'no-referrer' },
        injectTo: 'head',
      },
      {
        tag: 'meta',
        attrs: { name: 'description', content: DESCRIPTION },
        injectTo: 'head',
      },
      { tag: 'link', attrs: { rel: 'icon', href: ICON }, injectTo: 'head' },
    ],
    generateBundle() {
      // Nothing that could read this computer or call the local service may be published.
      const service = path('./server/');
      const modules = new Set(this.getModuleIds());
      for (const replacement of REPLACED.values())
        if (!modules.has(replacement))
          this.error('Missing public demo module: ' + replacement);
      for (const id of modules)
        if (id.startsWith(service) || REPLACED.has(id))
          this.error('Local-only module in the public demo: ' + id);

      for (const [fileName, source] of [
        ['LICENSE.txt', './LICENSE'],
        ['THIRD_PARTY_NOTICES.txt', './THIRD_PARTY_NOTICES.txt'],
      ])
        this.emitFile({ type: 'asset', fileName, source: readFileSync(path(source)) });
    },
  };
}

// A portable static site, written to dist-pages/. It shares the pages and
// views with the local app, but none of its server.
export default mergeConfig(base, {
  // The same artifact works at /, a Pages project path, or a custom domain.
  base: './',
  plugins: [publicDemo()],
  // No .env file is looked for, wherever the build runs.
  envDir: false,
  // Publish only the generated files. Never copy an unreviewed web/public/ tree.
  publicDir: false,
  build: {
    outDir: path('./dist-pages'),
    // The polyfill would add a request that the policy forbids.
    modulePreload: { polyfill: false },
  },
});
