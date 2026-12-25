import type { VoiceView, Controls, Recording, Trigger } from './types.ts';

export function createControls(
  window: typeof globalThis.window,
  current: () => Recording | null,
  start: (view: Controls, trigger: Trigger) => void,
  stop: (job: Recording) => void,
  cancel: () => void,
) {
  const { document, navigator } = window;
  const forms = new WeakMap<Element, Controls>();
  const hint =
    'Click to start or stop, or hold to talk (Ctrl + Shift + Space). Esc cancels.';
  async function listInputs(view: Controls) {
    const media = navigator.mediaDevices;
    if (!media?.enumerateDevices) return;
    try {
      const list = (await media.enumerateDevices()).filter(
        (d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default',
      );
      const { picker } = view,
        previous = picker.value;
      picker.replaceChildren(
        new window.Option('System input', ''),
        ...list.map(
          (d, i) => new window.Option(d.label || 'Microphone ' + (i + 1), d.deviceId),
        ),
      );
      picker.value = list.some((d) => d.deviceId === previous) ? previous : '';
      picker.hidden = !list.length;
    } catch {} // Names may be unavailable until the first permission grant.
  }
  navigator.mediaDevices?.addEventListener?.('devicechange', () => {
    const box = document.activeElement?.closest('.voice-form');
    const view = box && forms.get(box);
    if (view) listInputs(view);
  });
  function attach(view: VoiceView) {
    view.box.classList?.add('voice-form');
    const mic = document.createElement('button');
    mic.className = 'mic';
    mic.type = 'button';
    mic.setAttribute('aria-keyshortcuts', 'Control+Shift+Space');
    mic.innerHTML =
      '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="9" y="2" width="6" height="13" rx="3" fill="currentColor"/><path d="M5 11v1a7 7 0 0 0 14 0v-1M12 19v3m-4 0h8"/></svg>';
    const wave = document.createElement('canvas');
    wave.width = 164;
    wave.height = 36;
    wave.hidden = true;
    wave.setAttribute('aria-hidden', 'true');
    const label = document.createElement('span');
    label.setAttribute('role', 'status');
    const time = document.createElement('span');
    time.className = 'voice-time';
    const picker = document.createElement('select');
    picker.hidden = true;
    picker.setAttribute('aria-label', 'Microphone input');
    picker.onchange = () => {
      view.feedback = '';
      view.paint();
    };
    view.status.append(wave, time, label, picker);
    const controls = Object.assign(view, { mic, wave, label, time, picker });
    forms.set(view.box, controls);
    listInputs(controls);
    mic.setAttribute('aria-label', 'Dictate reply');
    mic.title = hint;
    view.send.before(mic);

    mic.onpointerdown = (e) => {
      if (e.button !== 0 || !e.isPrimary) return;
      const job = current();
      if (job) {
        stop(job);
        return;
      }
      mic.setPointerCapture?.(e.pointerId);
      start(controls, { pointer: e.pointerId, pressed: window.performance.now() });
    };
    // Keyboard activation and assistive tech synthesize clicks without a pointer.
    mic.onclick = (e) => {
      const job = current();
      if (e.detail === 0) job ? stop(job) : start(controls, {});
    };
    mic.oncontextmenu = (e) => e.preventDefault();
    return () => {
      if (current()?.view === view) cancel();
      forms.delete(view.box);
      view.box.classList.remove('voice-form');
      mic.remove();
      wave.remove();
      time.remove();
      label.remove();
      picker.remove();
    };
  }

  function paint(host: VoiceView, message: string) {
    const view = forms.get(host.box);
    if (!view) return;
    const active = current();
    const job = active?.view === view ? active : null;
    const recording = job?.phase === 'recording';
    view.picker.disabled = !!job;
    view.wave.hidden = !recording;
    if (!recording) view.time.textContent = '';
    view.mic.disabled = view.pending || job?.phase === 'transcribing';
    view.mic.title = job ? 'Stop dictation' : hint;
    view.mic.setAttribute('aria-pressed', String(!!recording));
    view.mic.setAttribute('aria-label', job ? 'Stop dictation' : 'Dictate reply');
    if (view.sync) {
      view.label.textContent = job?.message || '';
      view.sync(!!job);
      return;
    }
    view.send.textContent = job ? 'Cancel' : 'Send';
    view.input.readOnly = view.pending || !!job;
    view.send.disabled =
      !job && (view.pending || !view.input.value.trim() || !view.token);
    const text = job?.message || message;
    if (view.label.textContent !== text) view.label.textContent = text;
  }

  function draw(job: Recording, analyser: AnalyserNode) {
    const canvas = job.view.wave,
      ctx = canvas.getContext('2d');
    const data = new Float32Array(analyser.fftSize);
    const levels = new Float32Array(27);
    const since = window.performance.now();
    let last = -50;
    function tick(now: number) {
      if (!ctx) return;
      if (current() !== job || job.phase !== 'recording') return;
      job.frame = window.requestAnimationFrame(tick);
      if (now - last < 45) return;
      last = now;
      const sec = Math.floor((now - since) / 1000);
      job.view.time.textContent =
        Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
      analyser.getFloatTimeDomainData(data);
      let energy = 0;
      for (const sample of data) energy += sample * sample;
      levels.copyWithin(0, 1);
      levels[levels.length - 1] = Math.min(
        16,
        Math.round(65 * Math.sqrt(Math.sqrt(energy / data.length))),
      );
      ctx.fillStyle = '#071c25';
      ctx.fillRect(0, 0, 164, 36);
      ctx.fillStyle = '#62efbe';
      levels.forEach((v, i) => ctx.fillRect(2 + i * 6, 17 - v, 4, 2 + 2 * v));
    }
    job.frame = window.requestAnimationFrame(tick);
  }

  window.addEventListener(
    'pointerup',
    (e) => {
      const active = current();
      if (active?.pointer !== e.pointerId) return;
      active.pointer = undefined;
      if (window.performance.now() - (active.pressed ?? 0) >= 350) stop(active);
    },
    true,
  );
  window.addEventListener(
    'pointercancel',
    (e) => {
      const active = current();
      if (active?.pointer === e.pointerId) cancel();
    },
    true,
  );
  window.addEventListener(
    'keydown',
    (e) => {
      const active = current();
      if (e.key === 'Escape' && active) {
        e.preventDefault();
        e.stopImmediatePropagation();
        cancel();
      } else if (
        e.ctrlKey &&
        e.shiftKey &&
        e.code === 'Space' &&
        !e.altKey &&
        !e.metaKey &&
        !e.isComposing
      ) {
        const box = (e.target as Element | null)?.closest?.('.voice-form');
        const view = box && forms.get(box);
        if (!view) return;
        e.preventDefault();
        if (!e.repeat) start(view, { key: true });
      }
    },
    true,
  );
  window.addEventListener(
    'keyup',
    (e) => {
      const active = current();
      if (
        active?.key &&
        ['Space', 'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight'].includes(
          e.code,
        )
      )
        stop(active);
    },
    true,
  );
  window.addEventListener('blur', () => {
    if (current()?.phase === 'recording') cancel();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) cancel();
  });
  window.addEventListener('pagehide', cancel);

  return { attach, paint, listInputs, draw };
}
