import type { Session, SessionState } from '../../../../shared/contracts.ts';
import { box, dot, NAVY, oval, sprite, STEEL, WHITE } from './canvas.ts';
import { letters, type Glyph } from './details.ts';

// One pixel per character. The body and status remain separate for animation.
const BODY = [
  '    kkkkkkk    ',
  '  kkwwwwbbbkk  ',
  ' kwbbbbbbaaabk ',
  ' kwbbbbbbbbbak ',
  ' kbkkkkkkkkkbk ',
  'akkkyykkkyykkka',
  'akkkyykkkyykkka',
  ' kkkyykkkyykkk ',
  '  kbbbbbbbbak  ',
  '   kkkkkkkkk   ',
  '  kwwbbbbbaak  ',
  ' kwbbkwwwkbaak ',
  ' kbakkyyykkbak ',
  ' kkakbbbbakakk ',
  '  kkkkkkkkkkk  ',
  '   kaaakaaak   ',
  '  kwwbakbbaak  ',
  '  kkkkkkkkkkk  ',
];

const BADGES: Record<SessionState, [Glyph, string]> = {
  decide: ['?', '#ffdd28'],
  failed: ['!', '#f52413'],
  quiet: ['…', '#dcacff'],
  waiting: ['Ⅱ', '#dadbe4'],
  running: ['▶', '#79ff69'],
  done: ['✓', WHITE],
};

/** The robot on a roof, with its status on a sign. */
export function robot({ provider, state }: Pick<Session, 'provider' | 'state'>) {
  const blue = provider === 'Codex';
  const colors: Record<string, string> = {
    k: '#101020',
    w: WHITE,
    a: blue ? '#1442a9' : '#ad3115',
    b: blue ? '#15baff' : '#ff8524',
    y: '#b3fffc',
  };
  const body = sprite(23, 32, 10, 29, () => {
    oval(1, 0, 8, 2, '#14203988');
    BODY.forEach((row, j) =>
      Array.from(row).forEach((pixel, k) => {
        if (colors[pixel]) dot(k - 7, j - 17, colors[pixel]);
      }),
    );
    if (blue) {
      box(-2, -19, 5, 2, NAVY);
      box(-1, -19, 3, 1, WHITE);
    } else {
      box(0, -21, 1, 4, NAVY);
      box(-1, -22, 3, 3, '#ff8524');
    }
    if (state === 'running') {
      // A laptop.
      box(-5, -7, 11, 6, NAVY);
      box(-4, -6, 9, 4, '#627493');
      box(-1, -5, 3, 2, '#86f8c2');
      box(-6, -1, 13, 1, WHITE);
    }
    if (state === 'decide') {
      // A sheet of questions.
      box(-9, -10, 7, 9, NAVY);
      box(-8, -9, 5, 7, WHITE);
      for (let j = -8; j < -3; j += 2) box(-7, j, 3, 1, STEEL);
    }
  });
  const [glyph, color] = BADGES[state];
  const badge = sprite(23, 32, 10, 29, () => {
    box(1, -29, 12, 12, NAVY);
    box(2, -28, 10, 10, color);
    box(2, -28, 10, 1, WHITE);
    box(3, -17, 3, 2, NAVY);
    dot(3, -14, NAVY);
    letters([glyph], 4, -26, state === 'failed' ? WHITE : NAVY);
  });
  return (
    `<image class="${state}" href="${body}" x="-20" y="-58" width="46" height="64"/>` +
    `<image href="${badge}" x="-20" y="-58" width="46" height="64"/>`
  );
}
