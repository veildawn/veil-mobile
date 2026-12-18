import assert from 'node:assert/strict';
import test from 'node:test';
import { morphFactor, orbDots, staticGlyph } from '../src/orbGeometry.ts';

test('the Mac thinking orb holds a symmetric V, then returns to its dotted sphere', () => {
  assert.equal(orbDots(0, 0).length, 35);
  assert.equal(orbDots(6.4, 1), staticGlyph);
  assert.equal(staticGlyph.length, 25);
  for (const p of staticGlyph) assert.ok(staticGlyph.some(q => q.x === 20 - p.x && q.y === p.y));
  for (const [t, s] of [[5, 0], [5.648, 0.5], [6.296, 1], [7.16, 1], [7.556, 0.5], [7.952, 0], [8.24, 0]] as const) {
    assert.ok(Math.abs(morphFactor(t) - s) < 1e-10);
    assert.ok(Math.abs(morphFactor(t + 8.24) - s) < 1e-10);
  }
});

test('orb rotation is independent of morph time and repeats every 2.5 seconds', () => {
  const dots = orbDots(5.648, 0.25);
  const after = orbDots(5.648, 2.75);
  for (const [i, dot] of dots.entries()) {
    assert.ok(dot.opacity > 0 && dot.opacity <= 1);
    assert.ok(Math.abs(dot.x - after[i]!.x) < 1e-10);
    assert.ok(Math.abs(dot.opacity - after[i]!.opacity) < 1e-10);
  }
});
