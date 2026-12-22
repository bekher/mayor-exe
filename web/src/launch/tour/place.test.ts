import { expect, test } from 'vitest';
import { overlap, place, union, type Box } from './place.ts';

const box = (left: number, top: number, width: number, height: number): Box => ({
  left,
  top,
  width,
  height,
});
const screen = { width: 1280, height: 720 };
const card = { width: 340, height: 200 };
/** The map between its bars. */
const area = box(0, 72, 1280, 606);

test('the card goes below, above, right or left of its target, whichever has room', () => {
  expect(place({ target: box(600, 100, 80, 30), card, screen })).toEqual({
    left: 470,
    top: 142,
  });
  expect(place({ target: box(600, 600, 80, 30), card, screen })).toEqual({
    left: 470,
    top: 388,
  });
  expect(place({ target: box(100, 20, 80, 680), card, screen })).toEqual({
    left: 192,
    top: 20,
  });
  expect(place({ target: box(1100, 20, 80, 680), card, screen })).toEqual({
    left: 748,
    top: 20,
  });
});

test('it stays between the bars and clear of an open panel', () => {
  // The lens in the header, with the list it opens right below.
  const panel = box(900, 88, 362, 500);
  const lens = box(1180, 45, 90, 25);
  const spot = { ...place({ target: lens, card, screen, area, avoid: panel }), ...card };
  expect([overlap(spot, lens), overlap(spot, panel)]).toEqual([0, 0]);
  expect(spot.top).toBeGreaterThan(72);
  // The button in the footer is outside the area.
  expect(place({ target: box(560, 684, 160, 30), card, screen, area }).top).toBe(470);
});

test('a target without room around it pushes the card to the edge away from it', () => {
  const big = box(300, 60, 900, 600);
  expect(place({ target: big, card, screen })).toEqual({ left: 8, top: 512 });
  // Nothing to point at.
  expect(place({ target: null, card, screen, area })).toEqual({ left: 932, top: 470 });
});

test('no target on the screen is ever covered while there is room elsewhere', () => {
  for (const size of [screen, { width: 844, height: 390 }, { width: 1920, height: 1080 }])
    for (let left = 0; left < size.width - 60; left += 47)
      for (let top = 0; top < size.height - 30; top += 31) {
        const target = box(left, top, 60, 30);
        const spot = { ...place({ target, card, screen: size }), ...card };
        expect(overlap(spot, target)).toBe(0);
        expect(spot.left).toBeGreaterThanOrEqual(8);
        expect(spot.top).toBeGreaterThanOrEqual(8);
        expect(spot.left + card.width).toBeLessThanOrEqual(size.width - 8);
        expect(spot.top + card.height).toBeLessThanOrEqual(size.height - 8);
      }
});

test('on a phone it is a sheet at the bottom, or at the top when the target is below', () => {
  const phone = { width: 375, height: 735 };
  const sheet = { card: { width: 359, height: 190 }, screen: phone, sheet: true };
  const between = box(0, 96, 375, 591);
  expect(place({ ...sheet, target: box(280, 60, 80, 25), area: between })).toEqual({
    left: 8,
    top: 489,
  });
  expect(place({ ...sheet, target: box(20, 560, 80, 25), area: between }).top).toBe(104);
  // The inspector fills the lower part. The header may be covered, the target may not.
  expect(place({ ...sheet, target: box(6, 231, 363, 456), area: between }).top).toBe(8);
});

test('a screen smaller than the card still shows its beginning', () => {
  const tiny = { width: 300, height: 150 };
  expect(place({ target: null, card, screen: tiny })).toEqual({ left: 8, top: 8 });
});

test('several controls share one box', () => {
  expect(union([])).toBeNull();
  expect(union([box(10, 10, 20, 20), box(50, 40, 10, 10)])).toEqual(box(10, 10, 50, 40));
});
