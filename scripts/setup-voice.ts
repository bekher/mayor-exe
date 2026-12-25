import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdir, mkdtemp, rename, rm } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { binary, modelFile } from '../server/whisper.ts';

const hash = 'c6138d6d58ecc8322097e0f987c32f1be8bb0a18532a3f88f734d1bbf9c41e5d';
const directory = join(homedir(), '.cache', 'mayor-exe');
const target = join(directory, modelFile);

async function verified(path: string) {
  const digest = createHash('sha256');
  try {
    for await (const chunk of createReadStream(path)) digest.update(chunk);
    return digest.digest('hex') === hash;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT')
      return false;
    throw error;
  }
}

async function installModel() {
  if (await verified(target)) return;
  await mkdir(directory, { recursive: true });
  const temp = await mkdtemp(join(directory, 'whisper-'));
  try {
    const file = join(temp, modelFile);
    const legacy = join(homedir(), '.cache', 'bekher-city', modelFile);
    if (await verified(legacy)) await copyFile(legacy, file);
    else
      execFileSync(
        'curl',
        [
          '--fail',
          '--location',
          '--proto',
          '=https',
          '--retry',
          '3',
          '--progress-bar',
          'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/' + modelFile,
          '-o',
          file,
        ],
        { stdio: 'inherit' },
      );
    if (!(await verified(file))) throw Error('Whisper model checksum mismatch');
    await rename(file, target);
  } finally {
    await rm(temp, { recursive: true, force: true });
  }
}

if (!binary()) {
  execFileSync('brew', ['install', 'whisper.cpp'], {
    stdio: 'inherit',
    env: {
      ...process.env,
      PATH: [process.env.PATH, '/opt/homebrew/bin', '/usr/local/bin']
        .filter(Boolean)
        .join(':'),
    },
  });
  if (!binary()) throw Error('Cannot find whisper-cli after installation.');
}
await installModel();
console.log('Local dictation ready. Restart mayor.exe and reload the city.');
