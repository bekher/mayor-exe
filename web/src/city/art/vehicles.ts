// Sprites that move, as data URLs. They face right.
import { box, dot, NAVY, oval, SAND, sprite, STEEL, WHITE } from './canvas.ts';

export function taxi() {
  return sprite(22, 15, 11, 12, () => {
    box(-10, -5, 20, 7, NAVY);
    box(-7, -9, 13, 6, NAVY);
    box(-9, -5, 18, 6, '#ffac00');
    box(-6, -8, 11, 4, '#ffdb19');
    box(-5, -8, 9, 3, '#12335a');
    box(-1, -8, 1, 3, '#ffd10b');
    box(-6, -9, 11, 1, SAND);
    box(-2, -11, 5, 2, NAVY);
    box(-1, -11, 3, 1, WHITE);
    box(5, -5, 4, 1, '#ffed74');
    box(8, -4, 2, 2, WHITE);
    for (let j = -5; j < 5; j += 2) dot(j, -3, NAVY);
    for (const x of [-6, 6]) {
      box(x - 2, -1, 5, 3, NAVY);
      box(x - 1, 0, 3, 1, STEEL);
    }
  });
}

export function ferry(color: string) {
  return sprite(76, 40, 38, 32, () => {
    for (let j = 0; j < 8; j++)
      box(-35 + j * 2, -7 + j, 70 - 4 * j, 1, j < 3 ? NAVY : color);
    box(-30, -22, 59, 15, color);
    for (const y of [-19, -12]) {
      box(-32, y - 2, 64, 2, WHITE);
      for (let x = -27; x < 29; x += 5) box(x, y, 3, 4, '#122c4a');
    }
    // Funnel, bridge and flag.
    box(-23, -28, 8, 6, NAVY);
    box(-22, -27, 6, 5, color);
    box(7, -28, 16, 6, WHITE);
    box(9, -26, 13, 3, NAVY);
    box(14, -26, 2, 3, WHITE);
    box(14, -35, 2, 7, NAVY);
    box(16, -35, 7, 3, '#ef323c');
    box(-33, -7, 67, 1, WHITE);
    for (const x of [-26, -14, 0, 14, 26]) oval(x, -5, 2, 2, NAVY);
  });
}
