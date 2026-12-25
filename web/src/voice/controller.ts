import type { Voice, Controls, Recording, Trigger } from './types.ts';

import { createControls } from './controls.ts';
import { createTranscription } from './transcript.ts';
// One capture at a time. A job owns its draft across observer refreshes.
export function createVoice(
  worklet: string,
  window: typeof globalThis.window = globalThis.window,
): Voice {
  const { document, navigator } = window;
  let active: Recording | null = null;
  const rate = 16000;
  const noInput = 'No audio from this input. Check mute or choose another microphone.';
  const listening = 'Listening · Esc cancels';
  const current = () => active;
  const { attach, paint, listInputs, draw } = createControls(
    window,
    current,
    start,
    stop,
    cancel,
  );
  const insert = createTranscription(window, rate, current, finish);
  function release(job: Recording) {
    if (active !== job) job.observer?.disconnect();
    window.clearTimeout(job.timer);
    window.clearTimeout(job.check);
    if (job.node) {
      job.node.port.onmessage = null;
      job.node.disconnect();
    }
    if (job.frame !== undefined) window.cancelAnimationFrame(job.frame);
    if (job.recorder?.state === 'recording') job.recorder.stop();
    job.stream?.getTracks().forEach((track) => track.stop());
    if (job.context && job.context.state !== 'closed')
      job.context.close().catch(() => {});
  }
  function finish(job: Recording, message = '') {
    if (active !== job) return;
    active = null;
    job.controller.abort();
    release(job);
    const { view } = job;
    if (message && job.previewed) {
      view.input.value = job.original;
      view.input.setSelectionRange(job.start, job.end);
    }
    view.feedback = message;
    view.paint();
    if (
      view.box.isConnected &&
      !view.box.closest('[inert],[hidden]') &&
      document.hasFocus()
    )
      view.input.focus({ preventScroll: true });
  }
  function cancel() {
    if (active) finish(active, 'Dictation canceled.');
  }
  function useRecorder(job: Recording, stream: MediaStream) {
    const recorder = (job.recorder = new window.MediaRecorder(stream));
    const chunks: Blob[] = [];
    const snapshot = () => new Blob(chunks, { type: recorder.mimeType });
    recorder.ondataavailable = (e) => {
      if (active !== job || !e.data.size) return;
      chunks.push(e.data);
      // Individual chunks can lack the audio container header.
      if (job.phase !== 'recording' || job.preview) return;
      job.preview = insert(job, snapshot(), true).finally(() => {
        job.preview = undefined;
      });
    };
    recorder.onerror = () => finish(job, 'Microphone error. Try again.');
    recorder.onstop = async () => {
      await job.preview;
      if (active === job) insert(job, snapshot());
    };
    recorder.start(2500);
  }

  function capture(job: Recording, block: Float32Array) {
    if (active !== job || job.phase !== 'recording') return;
    for (const sample of block) {
      if (job.length === job.pcm.length) return stop(job);
      const v = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
      job.pcm[job.length++] = v;
      if (Math.abs(v) >= 32) job.lastSound = job.length;
    }
    if (job.lastSound && job.message === noInput) {
      job.message = listening;
      job.view.paint();
    }
    if (
      job.preview ||
      job.lastSound <= job.lastPreview ||
      job.length - job.lastPreview < rate * 1.6
    )
      return;
    // Bound preview work on long takes. Prefer to split during a pause.
    const end = (job.lastPreview = job.length);
    const cut =
      end - job.offset >= rate * 15 ||
      (end - job.offset >= rate * 7 && end - job.lastSound > rate * 0.25);
    job.preview = insert(job, job.pcm.slice(job.offset, end), true)
      .then((words) => {
        if (words && cut) {
          job.prefix = words + ' ';
          job.offset = end;
        }
      })
      .finally(() => {
        job.preview = undefined;
      });
  }

  async function start(view: Controls, trigger: Trigger) {
    if (active || view.pending) return;
    const { input } = view;
    const job: Recording = {
      pcm: new Int16Array(0),
      length: 0,
      lastSound: 0,
      lastPreview: 0,
      offset: 0,
      prefix: '',
      view,
      ...trigger,
      controller: new AbortController(),
      phase: 'opening',
      original: input.value,
      message: 'Opening microphone… · Esc cancels',
      start: input.selectionStart,
      end: input.selectionEnd,
    };
    active = job;
    if (window.MutationObserver) {
      job.observer = new window.MutationObserver(() => {
        if (
          active === job &&
          (!view.box.isConnected || view.box.closest('[inert],[hidden]'))
        )
          cancel();
      });
      job.observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ['inert', 'hidden'],
      });
    }

    if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext)
      return finish(
        job,
        'Open localhost in a browser that supports microphone recording.',
      );
    view.paint();
    try {
      job.timer = window.setTimeout(() => {
        if (active === job && job.phase === 'opening')
          finish(
            job,
            'Microphone timed out. Allow access for localhost or try opening the desk in Chrome.',
          );
      }, 20000);
      const context = (job.context = new window.AudioContext({ sampleRate: rate }));
      const ready = context.resume().then(
        () => true,
        () => false,
      );
      const id = view.picker.value;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: id ? { deviceId: { exact: id } } : true,
      });
      if (active !== job) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      job.stream = stream;
      listInputs(view);
      if (!(await ready)) return finish(job, 'Could not start audio. Try again.');
      if (active !== job) return;
      const track = stream.getAudioTracks()[0];
      if (!track || track.readyState === 'ended')
        return finish(
          job,
          'No active microphone. Select a sound input in System Settings.',
        );
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      track.onended = () => finish(job, 'Microphone disconnected.');
      const source = context.createMediaStreamSource(stream);
      source.connect(analyser);
      if (context.audioWorklet && context.sampleRate === rate) {
        try {
          await context.audioWorklet.addModule(worklet);
          if (active !== job) return;
          const node = new window.AudioWorkletNode(context, 'city-mic', {
            channelCount: 1,
            channelCountMode: 'explicit',
          });
          node.port.onmessage = (e) => capture(job, e.data);
          node.onprocessorerror = () =>
            finish(job, 'Audio capture stopped. Retry in Chrome.');
          source.connect(node);
          node.connect(context.destination);
          Object.assign(job, {
            node,
            pcm: new Int16Array(rate * 120),
            length: 0,
            lastSound: 0,
            lastPreview: 0,
            offset: 0,
            prefix: '',
          });
        } catch {} // Fall back to the browser's encoded recording below.
      }
      if (active !== job) return;
      if (!job.node) useRecorder(job, stream);
      job.phase = 'recording';
      job.message = job.node ? listening : 'Recording · Esc cancels';
      window.clearTimeout(job.timer);
      job.timer = window.setTimeout(() => stop(job), 120000);
      job.check = window.setTimeout(() => {
        if (track.muted || (job.node && !job.lastSound)) {
          job.message = noInput;
          view.paint();
        }
      }, 2500);
      view.paint();
      draw(job, analyser);
    } catch (error) {
      listInputs(view);
      const reasons: Record<string, string> = {
        NotAllowedError:
          'Allow microphone access for localhost and your browser in macOS Privacy & Security.',
        NotFoundError:
          'No microphone visible to this browser. Check Sound → Input in macOS or open localhost in Chrome.',
        OverconstrainedError:
          'Selected microphone unavailable. Choose a different input and retry.',
        NotReadableError:
          'Microphone unavailable. Close other recording apps or select another input.',
      };
      finish(
        job,
        reasons[
          typeof error === 'object' && error && 'name' in error ? String(error.name) : ''
        ] || 'Could not open the microphone. Check the input device.',
      );
    }
  }

  async function stop(job: Recording) {
    if (job.phase === 'opening') return cancel();
    if (job.phase !== 'recording') return;
    job.phase = 'transcribing';
    job.message = 'Transcribing locally… · Esc cancels';
    release(job);
    job.view.paint();
    if (job.node) {
      if (!job.lastSound) return finish(job, noInput);
      await job.preview;
      if (active === job) insert(job, job.pcm.subarray(0, job.length));
    }
  }
  return {
    attach,
    paint,
    cancel,
    get current() {
      return active?.view ?? null;
    },
  };
}
