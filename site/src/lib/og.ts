// Social preview cards (1200 × 630 JPEG): the landing night plate with the live layers
// redrawn (pixel U, flower glow, fireflies, stars) and crisp text on top. sharp renders the SVG.
import sharp from 'sharp';
import { W as PW, H as PH, flowers, fireflies, uCells, uBox, stars } from './night';
import { categoryLabel, type Extension } from './data';
import { icons } from './icons';

export const OG_W = 1200;
export const OG_H = 630;

// librsvg finds fonts through fontconfig. A text render with `fontfile` adds the file to
// fontconfig for this process, so the SVGs below can name the families.
const fonts = ['Inter-Regular', 'Inter-Medium', 'Inter-SemiBold', 'JetBrainsMono-Bold'];
let ready: Promise<unknown> | null = null;
const loadFonts = () => (ready ??= Promise.all(fonts.map((f) => sharp({ text: { text: '.', fontfile: `scripts/og-fonts/${f}.ttf` } }).toBuffer())));

const plateFile = 'public/hero/night-2560.webp';
const plates = new Map<string, Promise<Buffer>>();
/** The plate scaled by s and placed at (x, y), cropped to the card. */
const plate = (s: number, x: number, y: number) => {
  const key = `${s}:${x}:${y}`;
  if (!plates.has(key)) {
    const w = Math.round(PW * s), h = Math.round(PH * s);
    plates.set(key, sharp(plateFile).resize(w, h).extract({ left: -x, top: -y, width: OG_W, height: OG_H }).png().toBuffer());
  }
  return plates.get(key)!;
};

const esc = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const defs = `<defs>
  <radialGradient id="bloom-amber"><stop offset="0" stop-color="#ffb347" stop-opacity="0.8"/><stop offset="0.3" stop-color="#ff9a2e" stop-opacity="0.3"/><stop offset="1" stop-color="#ff8a1e" stop-opacity="0"/></radialGradient>
  <radialGradient id="bloom-gold"><stop offset="0" stop-color="#fff0b0" stop-opacity="0.85"/><stop offset="0.3" stop-color="#ffd166" stop-opacity="0.28"/><stop offset="1" stop-color="#ffd166" stop-opacity="0"/></radialGradient>
  <radialGradient id="bloom-teal"><stop offset="0" stop-color="#e8ffd8" stop-opacity="0.7"/><stop offset="0.3" stop-color="#7fe0c8" stop-opacity="0.22"/><stop offset="1" stop-color="#5fd0c0" stop-opacity="0"/></radialGradient>
  <radialGradient id="fly"><stop offset="0" stop-color="#fffbe0"/><stop offset="0.25" stop-color="#ffe08a" stop-opacity="0.8"/><stop offset="1" stop-color="#ffc94d" stop-opacity="0"/></radialGradient>
  <radialGradient id="halo"><stop offset="0" stop-color="#b48cff" stop-opacity="0.55"/><stop offset="1" stop-color="#7c4dff" stop-opacity="0"/></radialGradient>
  <linearGradient id="u-fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#e6d9ff"/><stop offset="1" stop-color="#a77bff"/></linearGradient>
  <filter id="blur" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
</defs>`;

/** The live layers in plate coordinates, mapped onto the card by scale s and offset (x, y). */
function scene(s: number, x: number, y: number, skyH: number) {
  const sky = stars(70).filter((p) => p.y < 60).map((p) => {
    const r = p.size > 1 ? 1.5 : 1;
    return `<circle cx="${((p.x / 100) * OG_W).toFixed(1)}" cy="${((p.y / 100) * skyH).toFixed(1)}" r="${r}" fill="#fff" opacity="${p.o}"/>`;
  }).join('');
  const lights = flowers.map(([cx, cy, r], i) => `
    <circle cx="${cx}" cy="${cy}" r="${r * 5 + 12}" fill="url(#bloom-amber)" opacity="0.8"/>
    <circle cx="${cx}" cy="${cy}" r="${r * 4 + 10}" fill="url(#bloom-${i % 4 === 2 ? 'teal' : 'gold'})" opacity="0.6"/>`).join('')
    + fireflies.filter((_, i) => i % 2 === 0).map(([fx, fy]) => `<circle cx="${fx}" cy="${fy}" r="10" fill="url(#fly)"/>`).join('');
  const cells = (rx: number) => uCells.map((c) => `<rect x="${c.x}" y="${c.y}" width="${uBox.cell}" height="${uBox.cell}" rx="${rx}"/>`).join('');
  return `${sky}<g transform="translate(${x} ${y}) scale(${s})">
    <ellipse cx="${PW / 2}" cy="${uBox.y + uBox.h * 0.6}" rx="300" ry="240" fill="url(#halo)"/>
    <g filter="url(#blur)" fill="#9b6bff" opacity="0.9">${cells(0)}</g>
    <g fill="url(#u-fill)">${cells(3)}</g>
    ${lights}
  </g>`;
}

const pill = (x: number, y: number, size: number, anchor: 'start' | 'middle' = 'start') => {
  const w = Math.round(size * 0.6 * 19 + size * 1.6), h = Math.round(size * 2);
  const left = anchor === 'middle' ? x - w / 2 : x;
  return `<rect x="${left}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="#0a1440" fill-opacity="0.55" stroke="#e4dcff" stroke-opacity="0.45" stroke-width="1.5"/>
  <text x="${left + w / 2}" y="${y + h / 2 + size * 0.36}" text-anchor="middle" font-family="JetBrains Mono" font-weight="700" font-size="${size}" fill="#e9e2ff">Community catalogue</text>`;
};

const render = async (bg: Buffer, svg: string) => {
  await loadFonts();
  const over = `<svg xmlns="http://www.w3.org/2000/svg" width="${OG_W}" height="${OG_H}" viewBox="0 0 ${OG_W} ${OG_H}">${defs}${svg}</svg>`;
  return sharp(bg).composite([{ input: Buffer.from(over) }]).jpeg({ quality: 86, mozjpeg: true, chromaSubsampling: '4:4:4' }).toBuffer();
};

/** The home card: the title and pill in the sky, the U on the hill, the flower path below. */
export async function homeCard() {
  const s = 0.56, x = Math.round(OG_W / 2 - (PW * s) / 2), y = -40;
  return render(await plate(s, x, y), `
    <defs><linearGradient id="top" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#030d2e" stop-opacity="0.55"/><stop offset="0.7" stop-color="#030d2e" stop-opacity="0.3"/><stop offset="1" stop-color="#030d2e" stop-opacity="0"/></linearGradient></defs>
    <rect width="${OG_W}" height="300" fill="url(#top)"/>
    ${scene(s, x, y, 300)}
    ${pill(OG_W / 2, 52, 20, 'middle')}
    <text x="${OG_W / 2}" y="168" text-anchor="middle" font-family="JetBrains Mono" font-weight="700" font-size="76" fill="#fff" letter-spacing="-1">Ultimate Extensions</text>
    <text x="${OG_W / 2}" y="222" text-anchor="middle" font-family="Inter" font-weight="400" font-size="34" fill="#d9ccff">Extensions for your Ultimate</text>`);
}

const tints: Record<string, string> = {
  agents: '#c49bff', 'code-and-reviews': '#8fb0ff', 'docs-and-notes': '#7fd3e6', integrations: '#b0b3c4',
  phone: '#7fdc9c', 'usage-and-costs': '#f2bd5c', appearance: '#f08fc0', workflow: '#f2867e',
};

/** Break text into at most `max` lines of about `per` characters; the last one ends in an ellipsis. */
function wrap(text: string, per: number, max: number) {
  const lines: string[] = [];
  let cur = '';
  for (const w of text.split(/\s+/)) {
    if (cur && (cur + ' ' + w).length > per) { lines.push(cur); cur = w; } else cur = cur ? `${cur} ${w}` : w;
  }
  if (cur) lines.push(cur);
  if (lines.length > max) { lines.length = max; lines[max - 1] = lines[max - 1].replace(/\s*\S*$/, '') + '…'; }
  return lines;
}

/** An extension card: text on the left over the dark sky, the lit hill on the right. */
export async function extCard(e: Extension, works: { ok: boolean; label: string }) {
  const s = 0.7, x = 880 - Math.round((PW * s) / 2), y = -190;
  const tint = tints[e.category] ?? '#c49bff';
  // Inter SemiBold averages about 0.58 em per character; keep the name left of the U.
  const name = Math.min(76, Math.floor(660 / (e.name.length * 0.58)));
  const desc = wrap(e.description, 38, 3);
  const cat = categoryLabel(e.category);
  const chipW = Math.round(cat.length * 13.2 + 64);
  const L = 72;
  const dot = works.ok ? '#5fd69a' : '#f0c35a';
  return render(await plate(s, x, y), `
    <defs><linearGradient id="fade" x1="0" x2="1"><stop offset="0" stop-color="#040c2c" stop-opacity="0.96"/><stop offset="0.45" stop-color="#040c2c" stop-opacity="0.88"/><stop offset="0.7" stop-color="#040c2c" stop-opacity="0"/></linearGradient></defs>
    ${scene(s, x, y, 330)}
    <rect width="${OG_W}" height="${OG_H}" fill="url(#fade)"/>
    <g transform="translate(${L} 70)">
      <rect width="${chipW}" height="44" rx="10" fill="${tint}" fill-opacity="0.14" stroke="${tint}" stroke-opacity="0.45" stroke-width="1.5"/>
      <g transform="translate(14 10) scale(1)" fill="none" stroke="${tint}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icons[e.category] ?? ''}</g>
      <text x="48" y="30" font-family="Inter" font-weight="500" font-size="22" fill="${tint}">${esc(cat)}</text>
    </g>
    <text x="${L}" y="${70 + 44 + 30 + name * 0.8}" font-family="Inter" font-weight="600" font-size="${name}" fill="#fff" letter-spacing="-1.5">${esc(e.name)}</text>
    ${desc.map((l, i) => `<text x="${L}" y="${260 + name * 0.4 + i * 44}" font-family="Inter" font-weight="400" font-size="32" fill="#d6d2ea">${esc(l)}</text>`).join('')}
    <circle cx="${L + 8}" cy="${452}" r="7" fill="${dot}"/>
    <text x="${L + 26}" y="${461}" font-family="Inter" font-weight="500" font-size="26" fill="#eef0ff">${esc(works.label)}</text>
    <g transform="translate(${L} 524)">
      <rect width="30" height="30" rx="7" fill="#b48cff"/>
      <text x="15" y="22" text-anchor="middle" font-family="JetBrains Mono" font-weight="700" font-size="19" fill="#1e1036">U</text>
      <text x="44" y="22" font-family="JetBrains Mono" font-weight="700" font-size="21" fill="#fff">Ultimate Extensions</text>
      <text x="${44 + 19 * 12.6 + 12}" y="22" font-family="Inter" font-weight="400" font-size="21" fill="#b7b2d4">· Community catalogue</text>
    </g>`);
}
