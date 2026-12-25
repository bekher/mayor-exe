import test from 'node:test';
import assert from 'node:assert/strict';
import { transcriber, maxAudioBytes, whisperRunner } from '../server/whisper.ts';

function samples() {
  const pcm = Buffer.alloc(32000);
  for (let i = 0; i < 16000; i++)
    pcm.writeInt16LE(Math.round(Math.sin((i * Math.PI) / 20) * 12000), i * 2);
  return pcm;
}
test('local dictation pipes a bounded mono WAV and joins Whisper segments', async () => {
  const pcm = samples();
  let audio!: Buffer;
  const result = await transcriber(async (wav) => {
    audio = wav;
    return '  Run the tests\n and stop.\n';
  })(pcm, new AbortController().signal);
  assert.deepEqual(result, { text: 'Run the tests and stop.' });
  assert.equal(audio.toString('ascii', 0, 4), 'RIFF');
  assert.equal(audio.readUInt32LE(4), audio.length - 8);
  assert.equal(audio.toString('ascii', 8, 16), 'WAVEfmt ');
  assert.equal(audio.readUInt16LE(22), 1);
  assert.equal(audio.readUInt32LE(24), 16000);
  assert.equal(audio.readUInt16LE(34), 16);
  assert.equal(audio.readUInt32LE(40), pcm.length);
  assert.deepEqual(audio.subarray(44), pcm);
});
test('invalid, short and silent clips never start Whisper', async () => {
  let calls = 0;
  const run = transcriber(async () => {
    calls++;
    return '';
  });
  for (const [size, error] of [
    [1, 'invalid'],
    [maxAudioBytes + 2, 'invalid'],
    [1200, 'short'],
    [32000, 'silent'],
  ] as const)
    assert.deepEqual(await run(Buffer.alloc(size), new AbortController().signal), {
      error,
    });
  assert.equal(calls, 0);
});
test('canceling a transcription releases the single worker and suppresses stderr', async () => {
  const abort = new AbortController();
  const run = transcriber(async (wav, signal) =>
    signal === abort.signal
      ? new Promise<string>((resolve, reject) => {
          signal.onabort = () => reject(Error('private audio details'));
        })
      : '[BLANK_AUDIO]',
  );
  const pending = run(samples(), abort.signal);
  assert.deepEqual(await run(samples(), new AbortController().signal), { error: 'busy' });
  abort.abort();
  assert.deepEqual(await pending, { error: 'failed' });
  assert.deepEqual(await run(samples(), new AbortController().signal), {
    error: 'silent',
  });
});
test('an unavailable GPU falls back once and keeps later requests on the CPU', async () => {
  const modes: boolean[] = [];
  const run = transcriber(
    whisperRunner(async (audio, signal, cpu) => {
      modes.push(cpu);
      if (!cpu) throw Object.assign(Error('backend failed'), { backendFailed: true });
      return 'Run the tests.';
    }),
  );
  for (let i = 0; i < 2; i++)
    assert.deepEqual(await run(samples(), new AbortController().signal), {
      text: 'Run the tests.',
    });
  assert.deepEqual(modes, [false, true, true]);
});
test('cancellation and unrelated errors never trigger a second transcription', async () => {
  for (const canceled of [true, false]) {
    const controller = new AbortController();
    let attempts = 0;
    const run = transcriber(
      whisperRunner(async () => {
        attempts++;
        if (canceled) controller.abort();
        throw Object.assign(Error('failed'), { backendFailed: canceled });
      }),
    );
    assert.deepEqual(await run(samples(), controller.signal), { error: 'failed' });
    assert.equal(attempts, 1);
  }
});

import { createCity } from '../server/app.ts';
import { Readable } from 'node:stream';
import { EventEmitter } from 'node:events';

test('only the live same-origin binary endpoint can start transcription', async () => {
  const pcm = samples();
  let calls = 0;
  function request(demo = false, headers = {}) {
    const city = createCity({
      config: { roots: [], districts: [] },
      demo,
      transcribe: async (data) => {
        calls++;
        assert.deepEqual(data, pcm);
        return { text: 'Testing' };
      },
    });
    const req = Object.assign(Readable.from([pcm]), {
      method: 'POST',
      url: '/api/transcribe',
      socket: { localPort: 4242 },
      headers: {
        host: 'localhost:4242',
        origin: 'http://localhost:4242',
        'sec-fetch-site': 'same-origin',
        'x-mayor-exe': '1',
        'content-length': String(pcm.length),
        'content-type': 'application/octet-stream',
        ...headers,
      },
    });
    return new Promise((resolve) => {
      const res = Object.assign(new EventEmitter(), {
        status: 0,
        setHeader() {},
        writeHead(code: number) {
          this.status = code;
        },
        end(body: string) {
          resolve(this.status || JSON.parse(body));
        },
      });
      city.emit('request', req, res);
    });
  }
  assert.equal(await request(true), 404);
  assert.equal(await request(false, { origin: 'https://example.org' }), 403);
  assert.equal(await request(false, { 'x-mayor-exe': '' }), 403);
  assert.equal(await request(false, { 'content-type': 'application/json' }), 403);
  assert.equal(
    await request(false, { 'content-length': String(maxAudioBytes + 1) }),
    413,
  );
  assert.deepEqual(await request(), { text: 'Testing' });
  assert.equal(calls, 1);
});
