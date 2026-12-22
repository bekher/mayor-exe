import type { Session } from '../../../../shared/contracts.ts';
import type { Lot } from '../layout.ts';
import {
  BRICK,
  CONCRETE,
  cottage,
  dome,
  GLASS,
  LIMESTONE,
  office,
  waterTower,
  type Walls,
} from './buildings.ts';
import {
  block,
  box,
  NAVY,
  reseed,
  SAND,
  SHADOW,
  sprite,
  STEEL,
  WHITE,
} from './canvas.ts';
import { robot } from './robot.ts';

const RED: Walls = ['#bd5745', '#772c35', '#ffae76', '#46283e'];
const JADE: Walls = ['#59bfa3', '#236575', '#c8f8da', '#103e55'];
const BUFF: Walls = ['#f6c573', '#985f41', '#ffefb2', '#704336'];

/** Draws one of seven styles and returns the height of its roof. */
function building(kind: number, low: boolean) {
  switch (kind) {
    case 0: // double-fronted brick lofts with rooftop cistern
      office(0, -2, 27, 25, 2, BRICK);
      waterTower(-14, -34);
      return 39;
    case 1: {
      // curtain wall and stepped penthouse
      const roof = low ? 38 : 54;
      office(0, -2, 26, 26, low ? 2 : 4, GLASS, true);
      block(0, -roof + 7, 10, 10, 6, '#93eaff', '#296595', WHITE);
      return roof;
    }
    case 2: // corner hotel
      office(0, -2, 28, 28, 1, LIMESTONE);
      office(0, -21, 19, 19, low ? 1 : 3, BUFF);
      return low ? 43 : 56;
    case 3: // pitched roof market hall
      cottage(0, -3, 25, 24, 16, ['#ffba72', '#c63e32', '#78323c']);
      return 44;
    case 4: {
      // art deco with light stone fins
      const roof = low ? 36 : 52;
      office(0, -2, 23, 23, low ? 2 : 4, CONCRETE);
      for (const side of [-1, 1])
        for (let j = 4; j < 23; j += 7)
          box(side * j, -roof + 11 - j / 2, 2, roof - 13, side < 0 ? WHITE : '#adc0ce');
      block(0, -roof + 8, 14, 14, 5, LIMESTONE[0], LIMESTONE[1], WHITE);
      return roof;
    }
    case 5: {
      // verdigris rotunda
      const roof = low ? 41 : 49;
      office(0, -2, 27, 27, low ? 1 : 2, JADE);
      dome(0, -roof + 12, 13);
      return roof;
    }
    default: // masonry exchange with paired wings
      office(-11, -12, 16, 14, low ? 1 : 3, RED);
      office(12, -12, 14, 15, low ? 1 : 3, BUFF);
      office(0, -2, 23, 23, 1, BUFF);
      return low ? 39 : 51;
  }
}

/** SVG markup for the office of a session. Its style follows from the thread ID. */
export function tower(
  session: Pick<Session, 'provider' | 'thread' | 'state'>,
  { low, height }: Lot,
): string {
  const code = parseInt(session.thread.slice(-6), 16);
  const kind = code % 7;
  const accent = session.provider === 'Codex' ? '#36c4ff' : '#ff8739';
  let roof = 0;
  const image = sprite(64, 84, 32, 82, () => {
    reseed(code);
    block(0, 0, 30, 30, 2, SHADOW, STEEL, '#dfd3b6');
    roof = building(kind, low);
    // Striped shopfronts and glazed entrances on the street facades.
    for (const side of [-1, 1])
      for (let j = 3; j <= 21; j++) {
        const y = -9 - (j >> 1);
        box(side * j, y, 1, 6, NAVY);
        if (j % 5) box(side * j, y + 1, 1, 3, side < 0 ? '#9ac8dd' : '#46748f');
        box(side * j, y - 3, 1, 4, kind === 1 || j % 5 < 3 ? accent : WHITE);
      }
    box(-3, -11, 7, 9, NAVY);
    box(-2, -10, 2, 7, SAND);
    box(1, -10, 2, 7, WHITE);
  });
  return (
    `<svg viewBox="-32 -${height} 64 ${height}">` +
    `<image x="-32" y="-84" width="64" height="84" href="${image}"/>` +
    `<g transform="translate(0 ${-roof}) scale(.48)">${robot(session)}</g></svg>`
  );
}
