import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { demoPulls, earlierMatches, earlierPulls } from '../../shared/demo/pulls.ts';
import { createCity } from '../app.ts';
import { openJournal } from '../journal.ts';
import { readPage } from '../pulls.ts';
import { demoConfig, demoOrigin, writeLogs, type Crowd } from './fixtures.ts';

const hour = 3600000;

/** Read `--agents=50` or `--active=50`. */
export function crowdSize(args: string[]): Crowd {
  const [value, second] = args.filter((arg) => /^--(agents|active)/.test(arg));
  if (!value) return {};
  const [, kind, count] = /^--(agents|active)=(\d+)$/.exec(value) || [];
  if (second || !(Number(count) >= 1 && Number(count) <= 200))
    throw Error('Use either --agents=1 to --agents=200 or --active=1 to --active=200.');
  return { [kind]: Number(count) };
}

/**
 * The real service on fictional logs in a temporary directory. It never reads local
 * settings or provider data, and never starts git, gh or a provider CLI.
 * `close` stops it and deletes the directory.
 */
export function demoCity({
  agents,
  active,
  now = Date.now(),
  dist,
}: Crowd & { now?: number; dist?: string } = {}) {
  const home = mkdtempSync(join(tmpdir(), 'mayor-exe-demo-'));
  const journal = openJournal(':memory:');
  let timer: NodeJS.Timeout | undefined;
  try {
    const { advance } = writeLogs(home, { now, agents, active });
    const config = demoConfig();
    // The last check-in was eight hours ago. One PR has changed and one has closed since.
    journal.record([], now - 8 * hour);
    journal.pulls(
      { ...readPage(earlierPulls(now), now - 8 * hour), matched: earlierMatches },
      config,
    );
    journal.checkpoint(now - 8 * hour);
    journal.pulls({ ...readPage(demoPulls(now), now - 3 * hour), matched: [] }, config);
    const city = createCity({
      config,
      home,
      journal,
      dist,
      demo: true,
      fetchPulls: async () => demoPulls(now),
      readOrigin: demoOrigin,
      run: async () => ({ ok: true, stdout: '', stderr: '' }),
      verify: () => false,
    });
    timer = setInterval(() => {
      try {
        advance(Date.now());
      } catch {
        /* The directory is gone. The sessions turn quiet. */
      }
    }, 60000).unref();
    return { city, home, advance, close };
  } catch (error) {
    close();
    throw error;
  }
  function close() {
    clearInterval(timer);
    journal.close();
    rmSync(home, { recursive: true, force: true });
  }
}
