// The loopback server loads the optional capture script only for a configured live city.
import './voice.css';
interface VoiceView {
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
interface Voice {
  attach(view: VoiceView): () => void;
  paint(view: VoiceView, message: string): void;
  cancel(): void;
  current: VoiceView | null;
}
declare global {
  interface Window {
    mayorVoice?: Voice;
  }
}
export const voice = typeof window === 'undefined' ? undefined : window.mayorVoice;
