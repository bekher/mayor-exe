/**
 * The letters of the wordmark, drawn by hand for mayor.exe. Strokes are three pixels, the
 * corners are clipped, and the o is a window with somebody home. Row 11 is the baseline.
 */
const GLYPHS: Record<string, string[]> = {
  m: [
    '###.####..####.',
    '###############',
    '###############',
    '####..####..###',
    '###...###...###',
    '###...###...###',
    '###...###...###',
    '###...###...###',
    '###...###...###',
    '###...###...###',
    '###...###...###',
    '###...###...###',
  ],
  a: [
    '.#########.',
    '.##########',
    '.##########',
    '........###',
    '.##########',
    '###########',
    '###########',
    '###.....###',
    '###.....###',
    '###########',
    '###########',
    '.######.###',
  ],
  y: [
    '###.....###',
    '###.....###',
    '###.....###',
    '###.....###',
    '###.....###',
    '###.....###',
    '###.....###',
    '###.....###',
    '###########',
    '###########',
    '.##########',
    '........###',
    '........###',
    '.##########',
    '.##########',
    '.#########.',
  ],
  o: [
    '.#########.',
    '###########',
    '###########',
    '###.....###',
    '###.ooo.###',
    '###.ooo.###',
    '###.ooo.###',
    '###.ooo.###',
    '###.....###',
    '###########',
    '###########',
    '.#########.',
  ],
  r: [
    '###.#####',
    '#########',
    '#########',
    '####.....',
    '###......',
    '###......',
    '###......',
    '###......',
    '###......',
    '###......',
    '###......',
    '###......',
  ],
  '.': ['', '', '', '', '', '', '', '', '', '###', '###', '###'],
  e: [
    '.#########.',
    '###########',
    '###########',
    '###.....###',
    '###.....###',
    '###########',
    '###########',
    '###........',
    '###........',
    '###########',
    '###########',
    '.##########',
  ],
  x: [
    '###.....###',
    '###.....###',
    '####...####',
    '.####.####.',
    '..#######..',
    '...#####...',
    '...#####...',
    '..#######..',
    '.####.####.',
    '####...####',
    '###.....###',
    '###.....###',
  ],
};

export interface LetterPixel {
  x: number;
  y: number;
  /** Part of the lit window inside the o, not of the letter itself. */
  lamp: boolean;
}

export interface Lettering {
  width: number;
  pixels: LetterPixel[];
}

const GAP = 2;

/** Sets a word in the typeface above. */
export function lettering(word: string): Lettering {
  const pixels: LetterPixel[] = [];
  let left = 0;
  for (const letter of word) {
    const rows = GLYPHS[letter];
    if (!rows) throw Error('No glyph for ' + letter);
    rows.forEach((row, y) =>
      Array.from(row).forEach((pixel, x) => {
        if (pixel !== '.') pixels.push({ x: left + x, y, lamp: pixel === 'o' });
      }),
    );
    left += Math.max(...rows.map((row) => row.length)) + GAP;
  }
  return { width: left - GAP, pixels };
}
