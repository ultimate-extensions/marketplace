// Layout of the landing night scene. Coordinates are in the painted plate's pixels
// (public/hero/night-2560.*, 2560 × 1440); the SVG overlay uses the same viewBox.

export const W = 2560;
export const H = 1440;

/** Glowing flower heads measured in the plate: x, y, radius of the bloom. Big ones at the
 *  bottom of the path, small ones near the hilltop. */
export const flowers: [number, number, number][] = [
  [992, 1206, 10], [925, 1176, 10], [970, 1163, 10], [1540, 1201, 10], [1585, 1166, 7], [1423, 1152, 10],
  [1091, 1098, 9], [1070, 1076, 9], [1030, 1053, 9], [1526, 1094, 9], [1531, 1060, 8], [1476, 1039, 9],
  [1174, 1025, 6], [1158, 1010, 6], [1126, 1011, 5], [1399, 1020, 6], [1374, 1007, 6],
  [1159, 987, 4], [1188, 935, 4], [1205, 947, 4], [1348, 953, 4], [1348, 932, 4], [1370, 933, 4],
  [1233, 904, 3], [1328, 892, 3], [1245, 874, 3], [1311, 868, 3],
];

/** Fireflies: a resting point near the path and the size of the small loop each one drifts in. */
export const fireflies: [number, number, number][] = [
  [905, 1112, 26], [1012, 1128, 22], [1122, 1062, 20], [1048, 990, 18], [1218, 972, 14], [1288, 902, 10],
  [1392, 968, 14], [1458, 996, 18], [1612, 1104, 24], [1497, 1146, 22], [1170, 1172, 24], [1356, 1060, 16],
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
