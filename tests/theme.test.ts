import assert from 'node:assert/strict';
import { test } from 'node:test';
import { theme } from '../src/theme.ts';

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((offset) => {
    const v = parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  });
  return .2126 * r! + .7152 * g! + .0722 * b!;
}

for (const mode of ['light', 'dark'] as const) {
  test(`${mode}: text and visible control ink preserve WCAG AA contrast`, () => {
    const t = theme(mode);
    const pairs = [
      [t.composerInk, t.composer], [t.promptInk, t.prompt], [t.disclosure, t.prompt], [t.disclosure, t.canvas], [t.activity, t.canvas], [t.secondary, t.shell], [t.ink, t.shell],
      [t.ink, t.canvas], [t.ink, t.paper], [t.secondary, t.canvas],
      [t.secondary, t.paper], [t.accent, t.canvas], [t.accent, t.tint],
      [t.ink, t.attention], [t.secondary, t.attention], [t.warning, t.attention], [t.actionInk, t.action], [t.danger, t.canvas], [t.danger, t.paper],
    ] as const;
    for (const [ink, paper] of pairs) {
      const a = luminance(ink), b = luminance(paper);
      const contrast = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      assert.ok(contrast >= 4.5, `${ink} on ${paper} scores ${contrast.toFixed(2)}`);
    }
  });
}
