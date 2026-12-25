import type { Recording } from './types.ts';

// Preview and final text replace the same range. Never append to a previous preview.
export function createTranscription(
  window: typeof globalThis.window,
  rate: number,
  current: () => Recording | null,
  finish: (job: Recording, message?: string) => void,
) {
  const errors: Record<string, string> = {
    short: 'Hold a little longer, then release.',
    silent: 'No speech detected. Check your microphone and try again.',
    busy: 'Whisper is busy. Try again in a moment.',
    failed: 'Local transcription failed. Check whisper-cli and the model.',
  };
  async function insert(
    job: Recording,
    pcm: Blob | Int16Array<ArrayBuffer>,
    preview = false,
  ) {
    const { view, start, end } = job;
    try {
      // Decode the browser's native format and resample before leaving the tab.
      if (pcm instanceof Blob) {
        if (!pcm.size) return preview ? undefined : finish(job, errors.short);
        const audio = await new window.OfflineAudioContext(1, 1, rate).decodeAudioData(
          await pcm.arrayBuffer(),
        );
        if (current() !== job || (preview && job.phase !== 'recording')) return;
        pcm = Int16Array.from(audio.getChannelData(0), (v) =>
          Math.round(Math.max(-1, Math.min(1, v)) * 32767),
        );
      }
      let peak = 0;
      for (const v of pcm) peak = Math.max(peak, Math.abs(v));
      if (peak >= 32 && peak < 1500) pcm = pcm.map((v) => v * 4);
      const response = await window.fetch('/api/transcribe', {
        method: 'POST',
        body: pcm,
        headers: { 'Content-Type': 'application/octet-stream', 'X-Mayor-Exe': '1' },
        signal: AbortSignal.any([
          job.controller.signal,
          AbortSignal.timeout(preview ? 15000 : 95000),
        ]),
      });
      if (!response.ok) throw Error();
      const result: { text: string; error?: never } | { error: string; text?: never } =
        await response.json();
      if (current() !== job || (preview && (!result.text || job.phase !== 'recording')))
        return;
      if (!result.text)
        return finish(job, errors[result.error ?? 'failed'] || errors.failed);
      const text = preview && job.prefix ? job.prefix + result.text : result.text;
      const { input } = view;
      const before = job.original.slice(0, start),
        after = job.original.slice(end);
      const left = /\S$/.test(before) && !/^\p{P}/u.test(text) ? ' ' : '';
      const right = /^[\p{L}\p{N}]/u.test(after) ? ' ' : '';
      if ((before + left + text + right + after).length > input.maxLength)
        return preview
          ? undefined
          : finish(job, 'Draft too long. Shorten it before dictating again.');
      input.setRangeText(
        left + text + right,
        start,
        input.value.length - after.length,
        'end',
      );
      if (preview) {
        job.previewed = true;
        view.sync?.(true);
        input.scrollTop = input.scrollHeight;
        return text;
      }
      finish(job);
    } catch {
      // Some browsers can only decode a finalized recording.
      if (!preview) finish(job, 'Could not transcribe this recording. Try again.');
    }
  }

  return insert;
}
