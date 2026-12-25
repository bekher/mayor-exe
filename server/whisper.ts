import { execFile } from 'node:child_process';
import { accessSync, constants } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const modelFile = 'ggml-small.en.bin';
// Reuse the original installation when upgrading from Bekher City.
function model() {
  const file = (dir: string) => join(homedir(), '.cache', dir, modelFile);
  return readable(file('mayor-exe'), constants.R_OK)
    ? file('mayor-exe')
    : file('bekher-city');
}
const paths = [
  ...(process.env.PATH || '').split(':'),
  '/opt/homebrew/bin',
  '/usr/local/bin',
];
const rate = 16000;
export const maxAudioBytes = rate * 2 * 121; // Two minutes plus encoder padding

function readable(path: string, mode: number) {
  try {
    accessSync(path, mode);
    return true;
  } catch {
    return false;
  }
}
export function binary() {
  return paths
    .filter((p) => p.startsWith('/'))
    .map((p) => join(p, 'whisper-cli'))
    .find((p) => readable(p, constants.X_OK));
}
export function voiceReady() {
  return readable(model(), constants.R_OK) && !!binary();
}

// Accept only mono 16 kHz signed little-endian samples. Construct our own
// WAV header and pipe the entire recording to Whisper without a temp file.
export function wav(pcm: Buffer) {
  const header = Buffer.alloc(44);
  header.write('RIFF');
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write('WAVEfmt ', 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function invoke(audio: Buffer, signal: AbortSignal, cpu: boolean) {
  return new Promise<string>((resolve, reject) => {
    // With stdin, whisper-cli 1.9.6 needs an explicit output format on stdout.
    const args = [
      '-m',
      model(),
      '-l',
      'en',
      '-np',
      '-nt',
      '-otxt',
      '-of',
      '-',
      '-f',
      '-',
    ];
    if (cpu) args.unshift('-ng');
    const child = execFile(
      binary()!,
      args,
      { signal, timeout: 90000, maxBuffer: 256 * 1024 },
      (error, out, err) => {
        if (!error) return resolve(out);
        Object.assign(error, {
          backendFailed:
            error.signal === 'SIGABRT' || /GGML_ASSERT|Metal.*failed/i.test(err),
        });
        reject(error);
      },
    );
    // An abort during model loading closes stdin before the exit callback.
    child.stdin?.on('error', (error: NodeJS.ErrnoException) => {
      if (error.code !== 'EPIPE') reject(error);
    });
    child.stdin?.end(audio);
  });
}

export function whisperRunner(exec = invoke) {
  let cpu = false;
  return async (audio: Buffer, signal: AbortSignal) => {
    try {
      return await exec(audio, signal, cpu);
    } catch (error) {
      if (
        cpu ||
        signal?.aborted ||
        !(error instanceof Error && 'backendFailed' in error && error.backendFailed)
      )
        throw error;
      const text = await exec(audio, signal, true);
      cpu = true;
      return text;
    }
  };
}

export function transcriber(run = whisperRunner()) {
  let busy = false;
  return async (pcm: Buffer, signal: AbortSignal) => {
    if (pcm.length > maxAudioBytes || pcm.length % 2) return { error: 'invalid' };
    if (pcm.length < rate) return { error: 'short' };
    if (busy) return { error: 'busy' };
    let peak = 0;
    for (let i = 0; i < pcm.length; i += 2)
      peak = Math.max(peak, Math.abs(pcm.readInt16LE(i)));
    if (peak < 100) return { error: 'silent' };
    busy = true;
    try {
      const text = (await run(wav(pcm), signal)).trim().replace(/\s+/g, ' ');
      return text && !/^\[BLANK_AUDIO\]$/i.test(text) ? { text } : { error: 'silent' };
    } catch {
      return { error: 'failed' };
    } finally {
      busy = false;
    }
  };
}
