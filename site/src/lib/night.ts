// Layout of the landing night scene. Coordinates are in the painted plate's pixels
// (public/hero/night-2560.*, 2560 × 1440); the SVG overlay uses the same viewBox.

export const W = 2560;
export const H = 1440;

/** Candle wicks measured in the plate: x, top of the wax, width of the candle. */
export const candles: [number, number, number][] = [
  [1249, 862, 4], [1311, 865, 5], [1329, 888, 6], [1236, 897, 7], [1212, 932, 7], [1359, 939, 10],
  [1174, 981, 12], [1401, 1014, 15], [1084, 1041, 16], [1493, 1103, 23], [992, 1138, 27],
];

/** The pixel U: 9 × 10 cells, sitting on the hilltop. */
const U = [
  'XX.....XX', 'XX.....XX', 'XX.....XX', 'XX.....XX', 'XX.....XX',
  'XX.....XX', 'XX.....XX', 'XXX...XXX', '.XXXXXXX.', '..XXXXX..',
];
const CELL = 28, PITCH = 34;
const uLeft = W / 2 - (9 * PITCH - (PITCH - CELL)) / 2;
const uTop = 845 - (U.length * PITCH - (PITCH - CELL));
export const uCells = U.flatMap((row, r) => [...row].flatMap((c, i) => (c === 'X' ? [{ x: uLeft + i * PITCH, y: uTop + r * PITCH }] : [])));
export const uBox = { x: uLeft, y: uTop, w: 9 * PITCH - (PITCH - CELL), h: U.length * PITCH - (PITCH - CELL), cell: CELL };

/** The orbit: centre, rings, and six modules mirrored about the vertical axis. */
export const orbit = { cx: W / 2, cy: 640, inner: 250, outer: 400, clipY: 845 };
const angles = [170, 138, 106, 74, 42, 10];
export const modules = angles.map((a) => {
  const t = (a * Math.PI) / 180;
  return { a, x: orbit.cx + orbit.outer * Math.cos(t), y: orbit.cy - orbit.outer * Math.sin(t) };
});

/** Seeded stars (left %, top %, size px, opacity, twinkle group), the same on every build. */
export function stars(n: number) {
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: n }, () => ({
    x: +(rnd() * 100).toFixed(2), y: +(rnd() * 100).toFixed(2),
    size: rnd() < 0.7 ? 1 : 2, o: +(0.3 + rnd() * 0.6).toFixed(2), g: Math.floor(rnd() * 3),
  }));
}
