// Use the same local script as the audio worklet. The output stays silent.
if (typeof AudioWorkletProcessor !== 'undefined') {
  registerProcessor(
    'city-mic',
    class extends AudioWorkletProcessor {
      process([input]) {
        if (input?.[0]) this.port.postMessage(input[0]);
        return true;
      }
    },
  );
}

// One capture at a time. A job owns its draft, even across observer refreshes.
const dictation =
  typeof window === 'undefined'
    ? null
    : (() => {
        let active = null;
        const rate = 16000;
        const noInput =
          'No audio from this input. Check mute or choose another microphone.';
        const listening = 'Listening · Esc cancels';
        const errors = {
          setup: 'Run ./setup-voice.sh in mayor.exe, then reload.',
          short: 'Hold a little longer, then release.',
          silent: 'No speech detected. Check your microphone and try again.',
          busy: 'Whisper is busy. Try again in a moment.',
          failed: 'Local transcription failed. Check whisper-cli and the model.',
        };
        const hint =
          'Click to start or stop, or hold to talk (Ctrl + Shift + Space). Esc cancels.';
        async function listInputs(view) {
          const media = navigator.mediaDevices;
          if (!media?.enumerateDevices) return;
          try {
            const list = (await media.enumerateDevices()).filter(
              (d) => d.kind === 'audioinput' && d.deviceId && d.deviceId !== 'default',
            );
            const { picker } = view,
              previous = picker.value;
            picker.replaceChildren(
              new Option('System input', ''),
              ...list.map(
                (d, i) => new Option(d.label || 'Microphone ' + (i + 1), d.deviceId),
              ),
            );
            picker.value = list.some((d) => d.deviceId === previous) ? previous : '';
            picker.hidden = !list.length;
          } catch {} // Names may be unavailable until the first permission grant.
        }
        navigator.mediaDevices?.addEventListener?.('devicechange', () => {
          const view = document.activeElement?.closest?.('.voice-form')?.voiceView;
          if (view) listInputs(view);
        });
        function attach(view) {
          view.box.voiceView = view;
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
          const picker = (view.picker = document.createElement('select'));
          picker.hidden = true;
          picker.setAttribute('aria-label', 'Microphone input');
          picker.onchange = () => {
            view.feedback = '';
            view.paint();
          };
          view.status.append(wave, time, label, picker);
          listInputs(view);
          mic.setAttribute('aria-label', 'Dictate reply');
          mic.title = hint;
          view.send.before(mic);
          Object.assign(view, { mic, wave, label, time });
          mic.onpointerdown = (e) => {
            if (e.button !== 0 || !e.isPrimary) return;
            if (active) {
              stop(active);
              return;
            }
            mic.setPointerCapture?.(e.pointerId);
            start(view, { pointer: e.pointerId, pressed: performance.now() });
          };
          // Keyboard activation and assistive tech synthesize clicks without a pointer.
          mic.onclick = (e) => {
            if (e.detail === 0) active ? stop(active) : start(view, {});
          };
          mic.oncontextmenu = (e) => e.preventDefault();
          return () => {
            if (active?.view === view) cancel();
            delete view.box.voiceView;
            view.box.classList.remove('voice-form');
            mic.remove();
            wave.remove();
            time.remove();
            label.remove();
            picker.remove();
          };
        }

        function paint(view, message) {
          const job = active?.view === view ? active : null;
          const recording = job?.phase === 'recording';
          view.picker.disabled = !!job;
          view.wave.hidden = !recording;
          if (!recording) view.time.textContent = '';
          view.mic.disabled = view.pending || job?.phase === 'transcribing';
          view.mic.title = !window.voiceAvailable
            ? errors.setup
            : job
              ? 'Stop dictation'
              : hint;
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

        function release(job) {
          if (active !== job) job.observer?.disconnect();
          clearTimeout(job.timer);
          clearTimeout(job.check);
          if (job.node) {
            job.node.port.onmessage = null;
            job.node.disconnect();
          }
          cancelAnimationFrame(job.frame);
          if (job.recorder?.state === 'recording') job.recorder.stop();
          job.stream?.getTracks().forEach((track) => track.stop());
          if (job.context && job.context.state !== 'closed')
            job.context.close().catch(() => {});
        }
        function finish(job, message = '') {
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
        function draw(job, analyser) {
          const canvas = job.view.wave,
            ctx = canvas.getContext('2d');
          const data = new Float32Array(analyser.fftSize);
          const levels = new Float32Array(27);
          const since = performance.now();
          let last = -50;
          function tick(now) {
            if (active !== job || job.phase !== 'recording') return;
            job.frame = requestAnimationFrame(tick);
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
          job.frame = requestAnimationFrame(tick);
        }

        function useRecorder(job) {
          const recorder = (job.recorder = new MediaRecorder(job.stream));
          const chunks = [];
          const snapshot = () => new Blob(chunks, { type: recorder.mimeType });
          recorder.ondataavailable = (e) => {
            if (active !== job || !e.data.size) return;
            chunks.push(e.data);
            // Individual chunks can lack the audio container header.
            if (job.phase !== 'recording' || job.preview) return;
            job.preview = insert(job, snapshot(), true).finally(() => {
              job.preview = null;
            });
          };
          recorder.onerror = () => finish(job, 'Microphone error. Try again.');
          recorder.onstop = async () => {
            await job.preview;
            if (active === job) insert(job, snapshot());
          };
          recorder.start(2500);
        }

        function capture(job, block) {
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
              job.preview = null;
            });
        }

        async function start(view, trigger) {
          if (active || view.pending) return;
          const { input } = view;
          const job = (active = {
            view,
            ...trigger,
            controller: new AbortController(),
            phase: 'opening',
            original: input.value,
            message: 'Opening microphone… · Esc cancels',
            start: input.selectionStart,
            end: input.selectionEnd,
          });
          if (window.MutationObserver) {
            job.observer = new MutationObserver(() => {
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
          if (!window.voiceAvailable) return finish(job, errors.setup);
          if (!navigator.mediaDevices?.getUserMedia || !window.AudioContext)
            return finish(
              job,
              'Open localhost in a browser that supports microphone recording.',
            );
          view.paint();
          try {
            job.timer = setTimeout(() => {
              if (active === job && job.phase === 'opening')
                finish(
                  job,
                  'Microphone timed out. Allow access for localhost or try opening the desk in Chrome.',
                );
            }, 20000);
            const context = (job.context = new AudioContext({ sampleRate: rate }));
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
                await context.audioWorklet.addModule('/assets/voice.js');
                if (active !== job) return;
                const node = new AudioWorkletNode(context, 'city-mic', {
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
            if (!job.node) useRecorder(job);
            job.phase = 'recording';
            job.message = job.node ? listening : 'Recording · Esc cancels';
            clearTimeout(job.timer);
            job.timer = setTimeout(() => stop(job), 120000);
            job.check = setTimeout(() => {
              if (track.muted || (job.node && !job.lastSound)) {
                job.message = noInput;
                view.paint();
              }
            }, 2500);
            view.paint();
            draw(job, analyser);
          } catch (error) {
            listInputs(view);
            const reasons = {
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
              reasons[error.name] ||
                'Could not open the microphone. Check the input device.',
            );
          }
        }

        async function stop(job) {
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
        async function insert(job, pcm, preview = false) {
          const { view, start, end } = job;
          try {
            // Decode the browser's native format and resample before leaving the tab.
            if (pcm instanceof Blob) {
              if (!pcm.size) return preview ? undefined : finish(job, errors.short);
              const audio = await new OfflineAudioContext(1, 1, rate).decodeAudioData(
                await pcm.arrayBuffer(),
              );
              if (active !== job || (preview && job.phase !== 'recording')) return;
              pcm = Int16Array.from(audio.getChannelData(0), (v) =>
                Math.round(Math.max(-1, Math.min(1, v)) * 32767),
              );
            }
            let peak = 0;
            for (const v of pcm) peak = Math.max(peak, Math.abs(v));
            if (peak >= 32 && peak < 1500) pcm = pcm.map((v) => v * 4);
            const response = await fetch('/api/transcribe', {
              method: 'POST',
              body: pcm,
              headers: { 'Content-Type': 'application/octet-stream', 'X-Mayor-Exe': '1' },
              signal: AbortSignal.any([
                job.controller.signal,
                AbortSignal.timeout(preview ? 15000 : 95000),
              ]),
            });
            if (!response.ok) throw Error();
            const result = await response.json();
            if (
              active !== job ||
              (preview && (!result.text || job.phase !== 'recording'))
            )
              return;
            if (!result.text) return finish(job, errors[result.error] || errors.failed);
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

        window.addEventListener(
          'pointerup',
          (e) => {
            if (active?.pointer !== e.pointerId) return;
            active.pointer = null;
            if (performance.now() - active.pressed >= 350) stop(active);
          },
          true,
        );
        window.addEventListener(
          'pointercancel',
          (e) => {
            if (active?.pointer === e.pointerId) cancel();
          },
          true,
        );
        window.addEventListener(
          'keydown',
          (e) => {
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
              const box = e.target.closest?.('.voice-form');
              if (!box?.voiceView) return;
              e.preventDefault();
              if (!e.repeat) start(box.voiceView, { key: true });
            }
          },
          true,
        );
        window.addEventListener(
          'keyup',
          (e) => {
            if (
              active?.key &&
              [
                'Space',
                'ControlLeft',
                'ControlRight',
                'ShiftLeft',
                'ShiftRight',
              ].includes(e.code)
            )
              stop(active);
          },
          true,
        );
        window.addEventListener('blur', () => {
          if (active?.phase === 'recording') cancel();
        });
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) cancel();
        });
        window.addEventListener('pagehide', cancel);
        return {
          attach,
          paint,
          cancel,
          get current() {
            return active?.view;
          },
        };
      })();

if (typeof window !== 'undefined') {
  window.voiceAvailable = true;
  window.mayorVoice = dictation;
}
