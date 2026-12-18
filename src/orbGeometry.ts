// Geometry from VeilUI/ThinkingOrbView.swift. Times in seconds, coordinates in a 20 × 20 canvas.
const count = 105;
const glyph = [
  [3, 5, 15, 17], [4, 6, 14, 16], [5, 7, 13, 15], [6, 8, 12, 14],
  [7, 9, 11, 13], [8, 10, 12], [9, 11],
].flatMap((row, i) => row.map(x => ({ x, y: 4 + 2 * i })));
const targets = new Map(glyph.map((point, i) => [Math.floor(i * count / glyph.length), point]));
const sphere = Array.from({ length: count }, (_, i) => {
  const y = 1 - 2 * i / (count - 1);
  const r = Math.sqrt(Math.max(0, 1 - y * y));
  const theta = Math.PI * (3 - Math.sqrt(5)) * i;
  return { i, x: Math.cos(theta) * r, y, z: Math.sin(theta) * r, target: targets.get(i) };
}).filter(p => p.i % 3 === 0 || p.target);

function ease(t: number) {
  return t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2;
}

export function morphFactor(elapsed: number) {
  const t = elapsed % 8.24;
  if (t < 5) return 0;
  if (t < 6.296) return ease((t - 5) / 1.296);
  if (t < 7.16) return 1;
  return t < 7.952 ? 1 - ease((t - 7.16) / 0.792) : 0;
}

export const staticGlyph = glyph.map(({ x, y }, i) => ({
  i: Math.floor(i * count / glyph.length), x, y, opacity: 1,
}));

export function orbDots(elapsed: number, rotationTime: number) {
  const s = morphFactor(elapsed);
  if (s === 1) return staticGlyph;
  const angle = rotationTime / 2.5 * 2 * Math.PI;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const dots: typeof staticGlyph = [];
  for (const { i, x, y, z, target } of sphere) {
    const depth = (-x * sin + z * cos + 1) / 2;
    const base = i % 3 === 0 ? 0.35 + 0.6 * depth : 0;
    const g = s === 0 ? 0 : Math.min(1, Math.max(0, s + (i / count - 0.5) * 0.06));
    const opacity = base + ((target ? 1 : 0) - base) * g;
    if (opacity <= 0.005) continue;
    const px = 10 + 8.5 * (x * cos + z * sin);
    const py = 10 - 8.5 * y;
    const dx = (target?.x ?? px) - px, dy = (target?.y ?? py) - py;
    const arc = Math.sin(Math.PI * g) * (i % 2 ? 0.45 : -0.45) / Math.max(1, Math.hypot(dx, dy));
    dots.push({ i, x: px + dx * g - dy * arc, y: py + dy * g + dx * arc, opacity });
  }
  return dots;
}
