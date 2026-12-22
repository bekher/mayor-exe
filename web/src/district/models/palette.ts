// Colours and glyphs, matching those of the City Map in web/src/city/art.
import type { Provider, SessionState } from '../../../../shared/contracts.ts';

export const NAVY = '#142039',
  WHITE = '#fffdeb',
  SAND = '#ffe1a0',
  STEEL = '#758598',
  SHADOW = '#37465e';
export const ACCENT: Record<Provider, string> = { Codex: '#36c4ff', Claude: '#ff8739' };

/** Light wall, dark wall, trim, line. */
export type Masonry = readonly [string, string, string, string];
export const FACADES = {
  brick: ['#e1875c', '#893c37', '#ffcca0', '#542839'],
  glass: ['#60b7ce', '#235487', '#d9faff', '#173358'],
  limestone: ['#ffe4af', '#ac8168', WHITE, '#865443'],
  concrete: ['#ccdae1', '#74849c', WHITE, '#455170'],
  red: ['#bd5745', '#772c35', '#ffae76', '#46283e'],
  jade: ['#59bfa3', '#236575', '#c8f8da', '#103e55'],
  buff: ['#f6c573', '#985f41', '#ffefb2', '#704336'],
  timber: ['#ffe8b4', '#cea477', WHITE, '#a5714e'],
} satisfies Record<string, Masonry>;
export type Facade = keyof typeof FACADES;

export const BADGES: Record<
  Exclude<SessionState, 'done'>,
  [glyph: string, color: string]
> = {
  decide: ['?', '#ffdd28'],
  failed: ['!', '#f52413'],
  quiet: ['…', '#dcacff'],
  waiting: ['Ⅱ', '#dadbe4'],
  running: ['▶', '#79ff69'],
};

/** Five by seven pixels, one string per row. */
export const GLYPHS: Record<string, string> = {
  '?': '11110 00011 00011 01110 01100 00000 01100',
  '!': '01110 01110 01110 01110 00100 00000 01110',
  '…': '00000 00000 00000 10101 10101 00000 00000',
  '▶': '10000 11000 11110 11111 11110 11000 10000',
  Ⅱ: '11011 11011 11011 11011 11011 11011 11011',
  '+': '00000 00100 00100 11111 00100 00100 00000',
  1: '00100 01100 00100 00100 00100 00100 01110',
  2: '01110 10001 00001 00110 01000 10000 11111',
  3: '11110 00001 00001 01110 00001 00001 11110',
  4: '00010 00110 01010 10010 11111 00010 00010',
  5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110',
  7: '11111 00001 00010 00100 01000 01000 01000',
  8: '01110 10001 10001 01110 10001 10001 01110',
  9: '01110 10001 10001 01111 00001 00010 01100',
};

/** The seeded generator of pixels.js. Decoration must not change between frames. */
export function random(seed: number) {
  let state = seed >>> 0;
  return (n: number) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return Math.floor((state / 4294967296) * n);
  };
}
