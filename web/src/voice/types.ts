export interface VoiceView {
  box: HTMLElement;
  input: HTMLTextAreaElement;
  send: HTMLButtonElement;
  status: HTMLElement;
  pending: boolean;
  feedback: string;
  paint(): void;
  sync?(active: boolean): void;
  token?: string;
}
export interface Voice {
  attach(view: VoiceView): () => void;
  paint(view: VoiceView, message: string): void;
  cancel(): void;
  current: VoiceView | null;
}

export interface Controls extends VoiceView {
  picker: HTMLSelectElement;
  mic: HTMLButtonElement;
  wave: HTMLCanvasElement;
  label: HTMLSpanElement;
  time: HTMLSpanElement;
}
export interface Trigger {
  key?: boolean;
  pointer?: number;
  pressed?: number;
}
export interface Recording extends Trigger {
  view: Controls;
  controller: AbortController;
  phase: 'opening' | 'recording' | 'transcribing';
  original: string;
  start: number;
  end: number;
  message: string;
  observer?: MutationObserver;
  timer?: number;
  check?: number;
  frame?: number;
  stream?: MediaStream;
  context?: AudioContext;
  node?: AudioWorkletNode;
  recorder?: MediaRecorder;
  preview?: Promise<unknown>;
  previewed?: boolean;
  pcm: Int16Array<ArrayBuffer>;
  length: number;
  lastSound: number;
  lastPreview: number;
  offset: number;
  prefix: string;
}
