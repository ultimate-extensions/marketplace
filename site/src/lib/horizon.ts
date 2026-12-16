// The landing hero's ASCII art: category lanes run over a perspective floor to one
// Ultimate core on the horizon. It is drawn at build time into a character grid,
// so the page ships plain text in a <pre>, with spans only where colour changes.

type Cell = { ch: string; cls: string };

export type Horizon = { html: string; cols: number; lanes: { x: number }[] };

/** Draws the art `cols` wide and `rows` high with `lanes` labelled lanes; lane `lit` is violet. */
export function horizon(cols: number, rows: number, lanes: number, lit: number): Horizon {
  const grid: Cell[][] = Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ ch: ' ', cls: '' })));
  const put = (x: number, y: number, ch: string, cls: string) => {
    if (x >= 0 && x < cols && y >= 0 && y < rows) grid[y][x] = { ch, cls };
  };
  const cx = Math.floor(cols / 2);
  const hz = Math.round(rows * 0.42); // the horizon row
  const depth = rows - 1 - hz;

  // Sky: a faint dotted orbit arc over the core, and a few stars.
  const rx = cols * 0.34, ry = hz - 0.6;
  for (let a = 0.12; a < Math.PI - 0.1; a += 0.9 / rx) {
    const x = Math.round(cx + rx * Math.cos(a)), y = Math.round(hz - ry * Math.sin(a));
    if ((x + y) % 2 === 0 && y < hz - 1) put(x, y, '·', 's');
  }
  for (const [fx, fy] of [[0.08, 0.2], [0.2, 0.55], [0.3, 0.15], [0.7, 0.3], [0.86, 0.12], [0.93, 0.6]] as const)
    put(Math.round(cols * fx), Math.round(hz * fy), '+', 's');

  // Floor: perspective cross lines, denser near the horizon.
  for (let k = 1; ; k++) {
    const y = hz + Math.round((depth * (k * k)) / 16);
    if (y >= rows) break;
    const far = y - hz < depth / 3;
    for (let x = 0; x < cols; x++) if (far ? x % 2 === 0 : x % 3 === 0) put(x, y, far ? '-' : '.', 'g');
  }
  // The horizon itself.
  for (let x = 0; x < cols; x++) put(x, hz, '─', 'g');

  // Lanes: straight lines from the core to the bottom edge. Unlabelled grid lines run off the sides.
  const draw = (xb: number, cls: string) => {
    for (let y = hz + 1; y < rows; y++) {
      const t0 = (y - 0.5 - hz) / depth, t1 = (y + 0.5 - hz) / depth;
      const x0 = cx + (xb - cx) * t0, x1 = cx + (xb - cx) * t1;
      const s = x1 - x0;
      const ch = Math.abs(s) < 0.4 ? ':' : s > 0 ? '\\' : '/';
      if (y === rows - 1 && cls !== 'g') { put(Math.round(x1), y, '•', cls); continue; }
      put(Math.round((x0 + x1) / 2), y, ch, cls);
    }
  };
  for (const f of [-0.35, 1.35]) draw(cols * f, 'g');
  const lanePos = Array.from({ length: lanes }, (_, i) => ({ x: Math.round((cols * (i + 0.5)) / lanes) }));
  lanePos.forEach((l, i) => draw(l.x, i === lit ? 'l lit' : 'l'));

  // The core: a small socket with a U, sitting on the horizon.
  const box = ['╭─────╮', '│  U  │', '╰──┬──╯'];
  box.forEach((line, r) => [...line].forEach((ch, i) => put(cx - 3 + i, hz - 3 + r, ch, ch === 'U' ? 'core u' : 'core')));
  put(cx, hz, '┴', 'core');

  // Lit lane: number its cells from the bottom so a slow pulse can climb toward the core.
  const html = grid
    .map((row, y) => {
      let out = '', cur = '', buf = '';
      const flush = () => {
        if (!buf) return;
        const style = cur === 'l lit' ? ` style="--d:${rows - 1 - y}"` : '';
        out += cur ? `<span class="${cur}"${style}>${buf}</span>` : buf;
        buf = '';
      };
      for (const c of row) {
        const ch = c.ch === '<' ? '&lt;' : c.ch === '&' ? '&amp;' : c.ch;
        if (c.cls !== cur) { flush(); cur = c.cls; }
        buf += ch;
      }
      flush();
      return out.replace(/\s+$/, '');
    })
    .join('\n');
  return { html, cols, lanes: lanePos };
}
