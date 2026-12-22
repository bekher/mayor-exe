// `node server.ts` starts the local city, `--launch` the same one with a boot screen,
// and `--demo` the synthetic one.
import { join } from 'node:path';
import { createCity, listen } from './server/app.ts';
import { openJournal } from './server/journal.ts';

async function main() {
  const args = process.argv.slice(2);
  const port = Number(process.env.PORT || 4242);
  const launch = args.includes('--launch');
  let city;
  if (args.includes('--demo')) {
    if (launch) throw Error('Use either --demo or --launch.');
    const { demoCity, crowdSize } = await import('./server/demo/demo.ts');
    const demo = demoCity(crowdSize(args));
    process.on('exit', demo.close);
    for (const [signal, code] of [
      ['SIGINT', 130],
      ['SIGTERM', 143],
      ['SIGHUP', 129],
    ] as const)
      process.on(signal, () => process.exit(code));
    city = demo.city;
  } else {
    const { localConfig } = await import('./server/config.ts');
    const config = localConfig();
    city = createCity({
      config,
      journal: openJournal(join(config.data, 'journal.sqlite')),
      launch,
    });
  }
  console.log(
    'mayor.exe' +
      (args.includes('--demo') ? ' demo' : '') +
      ' · http://localhost:' +
      (await listen(city, port)),
  );
}

// Importing the service must never start a real scan or open a journal.
export { createCity, listen };
if (import.meta.main)
  main().catch((error: NodeJS.ErrnoException & { port?: number }) => {
    console.error(
      error.code === 'EADDRINUSE'
        ? 'Port ' + error.port + ' is already in use. Set PORT to choose another one.'
        : error.message,
    );
    process.exit(1);
  });
