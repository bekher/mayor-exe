import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { isAbsolute, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';
import type { District, Provider } from '../shared/contracts.ts';
import type { Roots } from './sessions/observer.ts';

/**
 * `.env.local` in the project folder, next to `server.ts`. The optional settings can also
 * come from the environment.
 */
export function localConfig() {
  let source = '';
  try {
    source = readFileSync(new URL('../.env.local', import.meta.url), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const file = parseEnv(source);
  return { ...settings(file.CITY_DISTRICTS), ...options({ ...file, ...process.env }) };
}

// A Map, because an object would also find inherited names such as `constructor`.
const names = new Map<string, Provider>([
  ['claude', 'Claude'],
  ['codex', 'Codex'],
]);
export function options(env: Record<string, string | undefined>, home = homedir()) {
  const providers = (env.CITY_PROVIDERS || 'claude,codex').split(',').map((name) => {
    const provider = names.get(name.trim().toLowerCase());
    if (!provider)
      throw Error(
        'Invalid CITY_PROVIDERS. Use claude, codex or both, separated by a comma.',
      );
    return provider;
  });
  const github = (env.CITY_GITHUB || 'off').trim().toLowerCase();
  if (!['on', 'off'].includes(github)) throw Error('Invalid CITY_GITHUB. Use on or off.');
  let data = fileURLToPath(new URL('../.city', import.meta.url));
  if (env.CITY_DATA_DIR) {
    data = env.CITY_DATA_DIR.startsWith('~/')
      ? resolve(home, env.CITY_DATA_DIR.slice(2))
      : env.CITY_DATA_DIR;
    if (!isAbsolute(data))
      throw Error('Invalid CITY_DATA_DIR. Use an absolute or ~/ path.');
  }
  return { providers: [...new Set(providers)], github: github === 'on', data };
}

export function settings(
  value = '[]',
  home = homedir(),
): { districts: District[]; roots: Roots } {
  const invalid = () =>
    Error('Invalid CITY_DISTRICTS. Check .env.example for the expected format.');
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw invalid();
  }
  if (!Array.isArray(parsed) || parsed.length > 8) throw invalid();
  const rows: unknown[] = parsed;
  const roots = new Map<string, number>();
  const districts = Array.from({ length: 8 }, (_, i): District => {
    if (i >= rows.length) return { name: 'District ' + (i + 1), monitored: false };
    const row = rows[i];
    if (!Array.isArray(row)) throw invalid();
    const [name, ...paths]: unknown[] = row;
    if (typeof name !== 'string' || !name.trim()) throw invalid();
    for (const path of paths) {
      if (typeof path !== 'string' || !(isAbsolute(path) || path.startsWith('~/')))
        throw invalid();
      const root = path.startsWith('~/') ? resolve(home, path.slice(2)) : resolve(path);
      if (root === '/' || root === home || roots.has(root)) throw invalid();
      roots.set(root, i);
    }
    return { name: name.trim(), monitored: paths.length > 0 };
  });
  // Match nested projects before their enclosing workspaces.
  return { districts, roots: [...roots].sort(([a], [b]) => b.length - a.length) };
}
