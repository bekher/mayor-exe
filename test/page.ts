// Runs a built page: jsdom has the document, Node runs the module scripts.
import type { DOMWindow } from 'jsdom';
import { runInNewContext } from 'node:vm';

export const wait = setTimeout;
const repeat = setInterval;
/** Object, Infinity and everything else that is not specific to a page. */
const language = new Set(runInNewContext('Object.getOwnPropertyNames(globalThis)'));

/** What jsdom lacks. Drawing is stubbed, and reduced motion is on. */
export function complete(window: DOMWindow) {
  const createImageData = (width: number, height: number) => ({
    width,
    height,
    data: new Uint8ClampedArray(width * height * 4),
  });
  Object.defineProperty(window.HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: function (this: HTMLCanvasElement, kind: string) {
      if (kind !== '2d') return null;
      const known = { canvas: this, createImageData };
      return new Proxy(known, {
        get: (_, name) => Reflect.get(known, name) ?? (() => {}),
        set: () => true,
      });
    },
  });
  window.HTMLCanvasElement.prototype.toDataURL = () => 'data:,';
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  window.matchMedia = () =>
    Object.assign(new window.EventTarget(), { matches: true }) as MediaQueryList;
}

/** Gives Node the globals of the page. Returns a way to take them back. */
export function installGlobals(window: DOMWindow) {
  const saved = new Map<string, PropertyDescriptor | undefined>();
  // Node's own event and abort classes do not work with the elements of jsdom.
  const names = new Set([
    ...Object.getOwnPropertyNames(window),
    'addEventListener',
    'removeEventListener',
    'dispatchEvent',
  ]);
  for (const name of names) {
    const own = Object.getOwnPropertyDescriptor(globalThis, name);
    // jsdom itself uses Node's clock, timers and similar functions.
    if (
      language.has(name) ||
      name === 'performance' ||
      (name !== 'fetch' && /^[a-z]/.test(name) && typeof own?.value === 'function')
    )
      continue;
    saved.set(name, own);
    const value = window[name];
    const bound =
      typeof value === 'function' && !value.prototype ? value.bind(window) : undefined;
    Object.defineProperty(globalThis, name, {
      configurable: true,
      get: () => bound ?? window[name],
      set: (next) => {
        window[name] = next;
      },
    });
  }
  // The page ends with its test, and so does its polling.
  const timers = new Set<ReturnType<typeof setTimeout>>();
  function tracked<T extends typeof setTimeout | typeof setInterval>(timer: T): T {
    return new Proxy(timer, {
      apply(target, receiver, args) {
        const handle = Reflect.apply(target, receiver, args);
        timers.add(handle);
        return handle;
      },
    });
  }
  globalThis.setInterval = tracked(repeat);
  globalThis.setTimeout = tracked(wait);
  return async () => {
    // What React has started ends while the page still has its globals. Otherwise it would
    // go on in the next page, and write its address there.
    timers.forEach(clearTimeout);
    await new Promise((resolve) => wait(resolve, 50));
    globalThis.setTimeout = wait;
    globalThis.setInterval = repeat;
    timers.forEach(clearTimeout);
    for (const [name, descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  };
}
