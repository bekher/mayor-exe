import test from 'node:test';
import assert from 'node:assert/strict';
import { cityPlan, districtPlan } from '../web/src/city/layout.ts';

test('every address faces an avenue and stays clear of the landmark and shoreline', () => {
  let width = 0,
    height = 0;
  for (let count = 0; count <= 256; count++) {
    const p = districtPlan(count, 0);
    assert.equal(p.lots.length, count);
    assert.ok(p.width >= width && p.height >= height);
    width = p.width;
    height = p.height;
    const occupied = new Set();
    for (const { a, b, u, v, dx, dy } of [...p.lots, ...p.gardens]) {
      assert.ok(a >= 2 || b >= 2);
      assert.ok(!occupied.has(a + ',' + b));
      occupied.add(a + ',' + b);
      assert.equal(dx, u - v);
      assert.equal(dy, (u + v - p.radius) / 2 + 14);
      for (const pos of [u, v]) {
        assert.equal(Math.min(...p.streets.map((k) => Math.abs(k - pos))), 50);
        assert.ok(pos >= 38 && pos <= p.radius - 38);
      }
    }
  }
});

test('projected roof badges and clickable building bounds remain separate', () => {
  for (const n of [1, 5, 12, 18, 19, 32, 65, 128, 256]) {
    const { lots } = districtPlan(n, 0);
    for (const [i, a] of lots.entries())
      for (const b of lots.slice(i + 1)) {
        assert.ok(
          Math.abs(a.dx - b.dx) >= (a.size + b.size) / 2 ||
            a.dy <= b.dy - b.height ||
            b.dy <= a.dy - a.height,
        );
      }
  }
});

test('districts do not overlap in wide or tall layouts', () => {
  for (const tall of [false, true])
    for (const n of [0, 1, 18, 39, 100, 256]) {
      const { plans, width, height } = cityPlan([n, 37, 0, 12, 0, 0, 0, 0], tall);
      const boxes = plans.map((p) => ({
        x: p.x - p.half,
        y: p.y - p.top,
        w: p.width,
        h: p.height,
      }));
      for (const [i, a] of boxes.entries()) {
        assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.w <= width && a.y + a.h <= height);
        for (const b of boxes.slice(i + 1)) {
          assert.ok(
            a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y,
          );
        }
      }
    }
});
