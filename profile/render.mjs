// Draws every profile card as an animated SVG (dark mode only) and writes README.md.
// Everything is made of squares, in the olive palette of the portfolio:
// Olive Black #1F261A, Sage Mist #D7DEC8, Muted Sage #8B9678.
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as icons from 'simple-icons';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const cardsDir = join(__dirname, 'cards');
const fontFile = join(__dirname, 'fonts', 'JetBrainsMono-Regular.ttf');
const FONT_URL = 'https://github.com/JetBrains/JetBrainsMono/raw/master/fonts/ttf/JetBrainsMono-Regular.ttf';

const cfg = JSON.parse(await readFile(join(__dirname, 'config.json'), 'utf8'));

// ---------- colours (dark mode only) ----------
const C = {
  bg: '#1F261A',
  card: '#232B1C',
  deep: '#1A2116',
  border: '#3A4530',
  grid: '#2A3322',
  text: '#D7DEC8',
  muted: '#A9B39A',
  dim: '#8B9678',
  accent: '#8B9678',
  shades: ['#2A3322', '#36412D', '#485540', '#5E6D52', '#7A8A6B', '#A9B39A', '#D7DEC8'],
  lang: ['#D7DEC8', '#8B9678', '#A9B39A', '#5E6D52', '#3A4530'],
};

// ---------- small helpers ----------
const esc = (s) =>
  String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash7(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(7, '0').slice(0, 7);
}

function wrapWords(text, maxChars) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = '';
  for (const word of words) {
    if (!line) line = word;
    else if ((line + ' ' + word).length <= maxChars) line += ' ' + word;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function isoDay(d) {
  return d.toISOString().slice(0, 10);
}

function slug(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// 5x7 pixel font for the header name.
const PIXEL = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01111'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
};

// ---------- font + svg wrapper ----------
let fontBuf = null;
async function ensureFont() {
  try {
    await access(fontFile);
  } catch {
    try {
      const res = await fetch(FONT_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      await mkdir(dirname(fontFile), { recursive: true });
      await writeFile(fontFile, buf);
      console.log('Downloaded JetBrains Mono font.');
    } catch (err) {
      throw new Error(`JetBrains Mono font is missing and could not be downloaded: ${err.message}`);
    }
  }
  fontBuf = await readFile(fontFile);
}

const visibleText = (body) =>
  body
    .replace(/<[^>]*>/g, ' ')
    .replace(/&[a-zA-Z#0-9]+;/g, ' ')
    .replace(/\s+/g, ' ');

async function buildSvg({ w, h, label, body, css }) {
  const chars = Array.from(new Set(visibleText(body) + ' .,:;!?-+/()[]%#0123456789')).join('');
  const subset = await subsetFont(fontBuf, chars, { targetFormat: 'woff2' });
  const b64 = subset.toString('base64');
  const style =
    `@font-face{font-family:'JBM';src:url(data:font/woff2;base64,${b64}) format('woff2');}` +
    `text{font-family:'JBM',ui-monospace,'JetBrains Mono',monospace;}` +
    `.a{transform-box:fill-box;}` +
    `@media (prefers-reduced-motion: reduce){*{animation:none !important}}` +
    css;
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(label)}">` +
    `<style>${style}</style>` +
    `<rect width="${w}" height="${h}" rx="20" fill="${C.card}" stroke="${C.border}"/>` +
    body +
    `</svg>\n`
  );
}

// ---------- shared keyframes ----------
const KF = {
  rise: `@keyframes rise{0%{opacity:.1;transform:translateY(10px)}8%{opacity:1;transform:none}84%{opacity:1;transform:none}93%{opacity:.1;transform:translateY(10px)}100%{opacity:.1;transform:translateY(10px)}}.rise{animation:rise 12s cubic-bezier(.2,.8,.2,1) infinite both}`,
  pop: `@keyframes pop{0%{opacity:.1}7%{opacity:1}84%{opacity:1}93%{opacity:.1}100%{opacity:.1}}.pop{animation:pop 12s ease-in-out infinite both}`,
};

function sampleBadge(w) {
  return (
    `<g><rect x="${w - 36 - 110}" y="26" width="110" height="28" rx="14" fill="${C.accent}"/>` +
    `<text x="${w - 36 - 55}" y="45" text-anchor="middle" font-size="13" font-weight="700" fill="${C.bg}">Sample data</text></g>`
  );
}

// ---------- 1. header ----------
function monogramGrid() {
  const grid = Array.from({ length: 40 }, () => Array(40).fill(-1));
  const letters = ['Y', 'K'].map((ch) => PIXEL[ch]);
  const scale = 3;
  const width = letters.length * 5 + (letters.length - 1) * 2;
  const c0 = Math.floor((40 - width * scale) / 2);
  const r0 = Math.floor((40 - 7 * scale) / 2);
  letters.forEach((pat, li) => {
    const lc0 = li * 7;
    for (let rr = 0; rr < 7; rr++) {
      for (let cc = 0; cc < 5; cc++) {
        if (pat[rr][cc] !== '1') continue;
        for (let dr = 0; dr < scale; dr++) {
          for (let dc = 0; dc < scale; dc++) {
            const r = r0 + rr * scale + dr;
            const c = c0 + (lc0 + cc) * scale + dc;
            if (r >= 0 && r < 40 && c >= 0 && c < 40) grid[r][c] = 5;
          }
        }
      }
    }
  });
  return grid;
}

async function faceGrid() {
  const avatar = join(__dirname, 'avatar.jpg');
  if (!existsSync(avatar)) {
    console.warn('profile/avatar.jpg not found. Header uses the YK square monogram.');
    return monogramGrid();
  }
  try {
    const meta = await sharp(avatar).rotate().metadata();
    const side = Math.floor(Math.min(meta.width, meta.height) * 0.62);
    const left = Math.floor((meta.width - side) / 2);
    const top = Math.floor(meta.height * 0.04);
    const cropH = Math.min(side, meta.height - top);
    const { data } = await sharp(avatar)
      .rotate()
      .extract({ left, top, width: side, height: cropH })
      .resize(40, 40, { fit: 'fill' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    const px = (c, r) => {
      const i = (r * 40 + c) * 3;
      return [data[i], data[i + 1], data[i + 2]];
    };
    const corners = [px(0, 0), px(39, 0), px(0, 39), px(39, 39)];
    const bg = [0, 1, 2].map((k) => corners.reduce((s, c) => s + c[k], 0) / 4);
    const grid = Array.from({ length: 40 }, () => Array(40).fill(-1));
    for (let r = 0; r < 40; r++) {
      for (let c = 0; c < 40; c++) {
        const [R, G, B] = px(c, r);
        const dist = Math.hypot(R - bg[0], G - bg[1], B - bg[2]);
        if (dist < 30) continue;
        const lum = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255;
        grid[r][c] = Math.min(6, 2 + Math.round(lum * 4));
      }
    }
    return grid;
  } catch (err) {
    console.warn(`Could not read profile/avatar.jpg (${err.message}). Using the YK monogram.`);
    return monogramGrid();
  }
}

async function renderHeader() {
  const w = 1280;
  const h = 420;
  const grid = await faceGrid();
  let body = '';

  // Left: 40 x 40 face grid.
  const gx = 56;
  const gy = 38;
  const pitch = 8.6;
  const size = 7.4;
  body += '<g>';
  for (let r = 0; r < 40; r++) {
    for (let c = 0; c < 40; c++) {
      const x = (gx + c * pitch).toFixed(1);
      const y = (gy + r * pitch).toFixed(1);
      const v = grid[r][c];
      if (v < 0) {
        body += `<rect x="${x}" y="${y}" width="${size}" height="${size}" rx="1.6" fill="${C.grid}" opacity="0.55"/>`;
      } else {
        body += `<rect class="a face" x="${x}" y="${y}" width="${size}" height="${size}" rx="1.6" fill="${C.shades[v]}" style="animation-delay:${((c + r) * 0.006).toFixed(2)}s"/>`;
      }
    }
  }
  body += '</g>';

  // Right: name in the 5x7 pixel font on a grid of squares.
  const name = (cfg.headerName || cfg.name).toUpperCase();
  const cells = []; // lit cells in grid coordinates
  let colCursor = 0;
  const colsMeta = [];
  for (const ch of name) {
    if (ch === ' ') {
      colCursor += 2;
      continue;
    }
    const pat = PIXEL[ch];
    if (!pat) {
      colCursor += 5;
      continue;
    }
    for (let rr = 0; rr < 7; rr++) {
      for (let cc = 0; cc < 5; cc++) {
        if (pat[rr][cc] === '1') cells.push({ r: rr, c: colCursor + cc });
      }
    }
    colsMeta.push({ start: colCursor, end: colCursor + 4 });
    colCursor += 6;
  }
  const totalCols = Math.max(1, colCursor - 1);
  const rightX = 456;
  const rightW = w - rightX - 40;
  const cellPitch = Math.min(14, Math.floor(rightW / totalCols));
  const nameCell = cellPitch - 3;
  const gridW = totalCols * cellPitch - 3;
  const nameX = rightX + Math.floor((rightW - gridW) / 2);
  const nameY = 66;
  const lit = new Set(cells.map((x) => `${x.c},${x.r}`));
  const rnd = mulberry32(11);
  body += '<g>';
  for (let r = 0; r < 7; r++) {
    for (let c = 0; c < totalCols; c++) {
      const x = nameX + c * cellPitch;
      const y = nameY + r * cellPitch;
      const base = C.shades[Math.floor(rnd() * 3)];
      body += `<rect x="${x}" y="${y}" width="${nameCell}" height="${nameCell}" rx="2" fill="${base}" opacity="0.9"/>`;
    }
  }
  for (const cell of cells) {
    const x = nameX + cell.c * cellPitch;
    const y = nameY + cell.r * cellPitch;
    body += `<rect class="a lit" x="${x}" y="${y}" width="${nameCell}" height="${nameCell}" rx="2" fill="${C.text}" style="animation-delay:${(cell.c * 0.028).toFixed(3)}s"/>`;
  }
  body += '</g>';
  body += `<defs><linearGradient id="sweep" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="${C.text}" stop-opacity="0"/><stop offset="0.5" stop-color="${C.text}" stop-opacity="0.5"/><stop offset="1" stop-color="${C.text}" stop-opacity="0"/></linearGradient></defs>`;
  body += `<g transform="translate(${nameX - 120} ${nameY - 6})"><rect class="a sweep" x="0" y="0" width="120" height="${cellPitch * 7 + 12}" fill="url(#sweep)"/></g>`;

  // Role and location.
  const roleLines = wrapWords(cfg.role, 50);
  let ty = 262;
  for (const line of roleLines) {
    body += `<text x="${rightX}" y="${ty}" font-size="22" fill="${C.text}">${esc(line)}</text>`;
    ty += 32;
  }
  const locY = Math.max(ty + 18, 330);
  body += `<rect x="${rightX + 2}" y="${locY - 12}" width="9" height="9" rx="2" fill="${C.accent}"/>`;
  body += `<text x="${rightX + 24}" y="${locY}" font-size="18" fill="${C.dim}">${esc(cfg.location)}</text>`;

  const css =
    `@keyframes faceIn{0%{opacity:.2}6%{opacity:1}84%{opacity:1}93%{opacity:.2}100%{opacity:.2}}.face{animation:faceIn 12s ease-in-out infinite both}` +
    `@keyframes litIn{0%{opacity:.1}7%{opacity:1}84%{opacity:1}93%{opacity:.1}100%{opacity:.1}}.lit{animation:litIn 12s ease-in-out infinite both}` +
    `@keyframes sweep{0%{opacity:0;transform:translateX(0)}7%{opacity:0}11%{opacity:.9}26%{opacity:0;transform:translateX(${gridW + 140}px)}100%{opacity:0;transform:translateX(${gridW + 140}px)}}.sweep{animation:sweep 12s ease-in-out infinite both}`;
  return {
    name: 'header.svg',
    svg: await buildSvg({ w, h, label: `${cfg.name} — ${cfg.role}`, body, css }),
  };
}

// ---------- 2. about (git log --graph) ----------
async function renderAbout() {
  const w = 1280;
  const items = cfg.about;
  const n = items.length;
  const top = 86;
  const step = 56;
  const h = top + (n - 1) * step + 56;
  let body = '';
  body += `<text x="56" y="46" font-size="16" fill="${C.dim}">yash@github: ~ $ git log --graph --oneline --date=short</text>`;

  const lineX = 76;
  const y0 = top + 6;
  const y1 = top + (n - 1) * step + 10;
  const L = y1 - y0;
  body += `<line class="a branch" x1="${lineX}" y1="${y0}" x2="${lineX}" y2="${y1}" stroke="${C.accent}" stroke-width="3" stroke-linecap="round"/>`;
  const rnd = mulberry32(5);
  for (let i = 0; i < n; i++) {
    const cy = top + i * step;
    const hash = hash7(items[i].message + items[i].date);
    const delay = (0.1 + i * 0.14).toFixed(2);
    body += `<g class="a rise" style="animation-delay:${delay}s">`;
    body += `<rect x="${lineX - 5}" y="${cy - 5}" width="10" height="10" fill="${i === 0 ? C.text : C.accent}" transform="rotate(45 ${lineX} ${cy})"/>`;
    body += `<text x="${lineX + 30}" y="${cy + 5}" font-size="15" fill="${C.dim}">${hash}</text>`;
    body += `<text x="${lineX + 140}" y="${cy + 5}" font-size="19" fill="${C.text}">${esc(items[i].message)}</text>`;
    let dateX = w - 56;
    if (i === 0) {
      const tagX = lineX + 140 + items[i].message.length * 11.4 + 14;
      body += `<text x="${tagX.toFixed(0)}" y="${cy + 5}" font-size="16" fill="${C.dim}">(HEAD -&gt; main)</text>`;
    }
    body += `<text x="${dateX}" y="${cy + 4}" text-anchor="end" font-size="15" fill="${C.dim}">${esc(items[i].date)}</text>`;
    body += '</g>';
    void rnd;
  }
  const css =
    KF.rise +
    `@keyframes draw{0%{stroke-dashoffset:${L};opacity:0}3%{opacity:1}18%{stroke-dashoffset:0}84%{opacity:1;stroke-dashoffset:0}93%{opacity:0;stroke-dashoffset:${L}}100%{opacity:0;stroke-dashoffset:${L}}}.branch{stroke-dasharray:${L};animation:draw 12s ease-in-out infinite both}`;
  return {
    name: 'about.svg',
    svg: await buildSvg({ w, h, label: 'About Yash Koge as a git log', body, css }),
  };
}

// ---------- 3. stack ----------
const SI = {
  'C++': icons.siCplusplus,
  Python: icons.siPython,
  HTML: icons.siHtml5,
  CSS: icons.siCss,
  JavaScript: icons.siJavascript,
  Git: icons.siGit,
  GitHub: icons.siGithub,
  LeetCode: icons.siLeetcode,
  CodeChef: icons.siCodechef,
  HackerRank: icons.siHackerrank,
  GeeksforGeeks: icons.siGeeksforgeeks,
};

function iconMarkup(label, size) {
  const s = size / 24;
  let inner = '';
  if (SI[label]) {
    inner = `<path d="${SI[label].path}" fill="${C.text}"/>`;
  } else if (label === 'C') {
    inner = `<text x="12" y="18" text-anchor="middle" font-size="20" font-weight="700" fill="${C.text}">C</text>`;
  } else if (label === 'DSA') {
    inner =
      `<g fill="none" stroke="${C.text}" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5" fill="${C.accent}" stroke="none"/></g>`;
  } else if (label === 'Problem Solving') {
    inner =
      `<g fill="none" stroke="${C.text}" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.6 2.6 0 1 1 3.7 2.3c-.8.5-1.2 1-1.2 1.9"/><circle cx="12" cy="17.2" r="1" fill="${C.text}" stroke="none"/></g>`;
  } else if (label === 'AI Coding Tools') {
    inner = `<path d="M12 2 L14.2 9.8 L22 12 L14.2 14.2 L12 22 L9.8 14.2 L2 12 L9.8 9.8 Z" fill="${C.text}"/>`;
  } else {
    inner = `<rect x="4" y="4" width="16" height="16" rx="4" fill="none" stroke="${C.text}" stroke-width="2"/>`;
  }
  return `<g transform="translate(${(18 - 12 * s).toFixed(2)} ${(18 - 12 * s).toFixed(2)}) scale(${s.toFixed(3)})">${inner}</g>`;
}

async function renderStack() {
  const w = 1280;
  const tools = cfg.stack.slice(0, 16);
  const cols = 8;
  const padX = 48;
  const gapX = 16;
  const tileW = (w - padX * 2 - gapX * (cols - 1)) / cols;
  const tileH = 132;
  const gapY = 16;
  const rows = Math.ceil(tools.length / cols);
  const top = 36;
  const h = top + rows * tileH + (rows - 1) * gapY + 36;
  let body = '';
  tools.forEach((label, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = padX + col * (tileW + gapX);
    const y = top + row * (tileH + gapY);
    const delay = (i * 0.07).toFixed(2);
    body += `<g transform="translate(${x.toFixed(1)} ${y})"><g class="a flip" style="animation-delay:${delay}s">`;
    body += `<rect width="${tileW.toFixed(1)}" height="${tileH}" rx="14" fill="${C.deep}" stroke="${C.border}"/>`;
    body += `<g transform="translate(${(tileW / 2 - 18).toFixed(1)} 34)">${iconMarkup(label, 36)}</g>`;
    body += `<text x="${(tileW / 2).toFixed(1)}" y="104" text-anchor="middle" font-size="13" fill="${C.text}">${esc(label)}</text>`;
    body += '</g></g>';
  });
  const css =
    `@keyframes flip{0%{opacity:.1;transform:perspective(500px) rotateX(-70deg)}10%{opacity:1;transform:none}84%{opacity:1;transform:none}93%{opacity:.1;transform:perspective(500px) rotateX(-70deg)}100%{opacity:.1;transform:perspective(500px) rotateX(-70deg)}}.flip{animation:flip 12s cubic-bezier(.2,.8,.2,1) infinite both;transform-origin:50% 100%}`;
  return {
    name: 'stack.svg',
    svg: await buildSvg({ w, h, label: `Tools: ${tools.join(', ')}`, body, css }),
  };
}

// ---------- 4. stats ----------
async function renderStats(data) {
  const w = 630;
  const h = 380;
  const s = data.stats;
  const entries = [
    ['commits', s.commits || 0],
    ['PRs', s.prs || 0],
    ['issues', s.issues || 0],
    ['stars', s.stars || 0],
    ['repos', s.repos || 0],
  ];
  let body = `<text x="36" y="48" font-size="16" letter-spacing="2" fill="${C.dim}">GITHUB STATS</text>`;
  if (data.sample) body += sampleBadge(w);
  const pad = 36;
  const colW = (w - pad * 2) / entries.length;
  const baseY = 310;
  const blockW = 30;
  const blockH = 14;
  const pitchY = 17;
  entries.forEach(([label, value], i) => {
    const cx = pad + colW * i + colW / 2;
    const blocks = value > 0 ? Math.min(12, 1 + Math.round(Math.log2(value) * 1.6)) : 0;
    for (let b = 0; b < blocks; b++) {
      const y = baseY - (b + 1) * pitchY;
      const fill = C.shades[2 + Math.round((b / Math.max(1, blocks - 1)) * 4)];
      const delay = (i * 0.07 + b * 0.05).toFixed(2);
      body += `<g transform="translate(${(cx - blockW / 2).toFixed(1)} ${y})"><g class="a drop" style="animation-delay:${delay}s"><rect width="${blockW}" height="${blockH}" rx="3" fill="${fill}" stroke="${C.border}" stroke-width="0.6"/></g></g>`;
    }
    const numY = baseY - blocks * pitchY - 12;
    body += `<text class="a fade" style="animation-delay:${(i * 0.07 + 0.1).toFixed(2)}s" x="${cx.toFixed(1)}" y="${numY}" text-anchor="middle" font-size="26" font-weight="700" fill="${C.text}">${value}</text>`;
    body += `<text x="${cx.toFixed(1)}" y="${baseY + 36}" text-anchor="middle" font-size="14" fill="${C.dim}">${esc(label)}</text>`;
  });
  body += `<line x1="${pad}" y1="${baseY + 1}" x2="${w - pad}" y2="${baseY + 1}" stroke="${C.border}" stroke-width="1"/>`;
  const css =
    KF.fade +
    `@keyframes drop{0%{opacity:.1;transform:translateY(-18px)}9%{opacity:1;transform:none}84%{opacity:1;transform:none}93%{opacity:.1;transform:translateY(-18px)}100%{opacity:.1;transform:translateY(-18px)}}.drop{animation:drop 12s cubic-bezier(.2,.8,.2,1) infinite both}`;
  return {
    name: 'stats.svg',
    svg: await buildSvg({
      w,
      h,
      label: `GitHub stats: ${entries.map(([k, v]) => `${v} ${k}`).join(', ')}${data.sample ? ' (sample data)' : ''}`,
      body,
      css,
    }),
  };
}

// KF.fade must exist before renderStats runs.
Object.assign(KF, {
  fade: `@keyframes fade{0%{opacity:.1}8%{opacity:1}84%{opacity:1}93%{opacity:.1}100%{opacity:.1}}.fade{animation:fade 12s ease-in-out infinite both}`,
});

// ---------- 5. languages ----------
async function renderLanguages(data) {
  const w = 630;
  const h = 380;
  const langs = data.languages.slice(0, 5);
  let body = `<text x="36" y="48" font-size="16" letter-spacing="2" fill="${C.dim}">LANGUAGES</text>`;
  if (data.sample) body += sampleBadge(w);
  const gx = 38;
  const gy = 92;
  const cell = 22;
  const gap = 5;
  const pitch = cell + gap;
  const fills = [];
  langs.forEach((l, li) => {
    for (let k = 0; k < l.percent; k++) fills.push(li);
  });
  for (let i = 0; i < 100; i++) {
    const c = i % 10;
    const r = Math.floor(i / 10);
    const x = gx + c * pitch;
    const y = gy + r * pitch;
    if (i < fills.length) {
      const li = fills[i];
      body += `<rect class="a pop" style="animation-delay:${(0.1 + i * 0.025).toFixed(2)}s" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="4" fill="${C.lang[li]}"/>`;
    } else {
      body += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="4" fill="${C.grid}"/>`;
    }
  }
  const lx = 356;
  const ly = 108;
  langs.forEach((l, i) => {
    const y = ly + i * 44;
    body += `<rect x="${lx}" y="${y - 15}" width="16" height="16" rx="4" fill="${C.lang[i]}"/>`;
    body += `<text x="${lx + 28}" y="${y}" font-size="16" fill="${C.text}">${esc(l.name)}</text>`;
    body += `<text x="${w - 38}" y="${y}" text-anchor="end" font-size="15" fill="${C.dim}">${l.percent}%</text>`;
  });
  const css = KF.pop;
  return {
    name: 'languages.svg',
    svg: await buildSvg({
      w,
      h,
      label: `Languages: ${langs.map((l) => `${l.name} ${l.percent}%`).join(', ')}${data.sample ? ' (sample data)' : ''}`,
      body,
      css,
    }),
  };
}

// ---------- 6. streak ----------
function niceDates(streak) {
  if (!streak || !streak.length) return 'no streak yet';
  if (streak.start === streak.end) return streak.start;
  return `${streak.start} → ${streak.end}`;
}

async function renderStreak(data) {
  const w = 1280;
  const h = 360;
  const c = data.contributions;
  let body = `<text x="48" y="48" font-size="16" letter-spacing="2" fill="${C.dim}">CONTRIBUTIONS</text>`;
  if (data.sample) body += sampleBadge(w);
  const gx = 48;
  const gy = 92;
  const cell = 13;
  const gap = 3;
  const pitch = cell + gap;
  const weeks = c.weeks || [];
  const lg = c.longest || { start: null, end: null, length: 0 };
  const inLongest = (date) => lg.start && date >= lg.start && date <= lg.end;
  const levelFill = (count) => {
    if (!count) return C.grid;
    if (count <= 2) return C.shades[2];
    if (count <= 4) return C.shades[3];
    if (count <= 6) return C.shades[4];
    return C.shades[5];
  };
  const longestDates = [];
  weeks.forEach((week, wi) => {
    week.forEach((day, di) => {
      const x = gx + wi * pitch;
      const y = gy + di * pitch;
      body += `<rect x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${levelFill(day.count)}"/>`;
      if (inLongest(day.date)) longestDates.push({ x, y });
    });
  });
  longestDates.forEach((p, i) => {
    body += `<rect class="a pop" style="animation-delay:${(0.25 + i * 0.08).toFixed(2)}s" x="${p.x}" y="${p.y}" width="${cell}" height="${cell}" rx="3" fill="${C.text}"/>`;
  });
  // Legend.
  const legendY = gy + 7 * pitch + 22;
  body += `<text x="${gx}" y="${legendY}" font-size="14" fill="${C.dim}">Less</text>`;
  [C.grid, C.shades[2], C.shades[3], C.shades[4], C.shades[6]].forEach((fill, i) => {
    body += `<rect x="${gx + 52 + i * 20}" y="${legendY - 13}" width="14" height="14" rx="3" fill="${fill}"/>`;
  });
  body += `<text x="${gx + 52 + 5 * 20 + 6}" y="${legendY}" font-size="14" fill="${C.dim}">More</text>`;

  // Right: totals and streaks.
  const sx = 946;
  const blocks = [
    [`${c.total ?? 0}`, 'Total contributions', 'last 12 months'],
    [c.current && c.current.length ? `${c.current.length} day${c.current.length === 1 ? '' : 's'}` : '0 days', 'Current streak', niceDates(c.current)],
    [c.longest && c.longest.length ? `${c.longest.length} day${c.longest.length === 1 ? '' : 's'}` : '0 days', 'Longest streak', niceDates(c.longest)],
  ];
  blocks.forEach(([num, label, sub], i) => {
    const y = 104 + i * 90;
    body += `<text class="a fade" style="animation-delay:${(0.1 + i * 0.15).toFixed(2)}s" x="${sx}" y="${y}" font-size="34" font-weight="700" fill="${C.text}">${esc(num)}</text>`;
    body += `<text x="${sx}" y="${y + 26}" font-size="14" fill="${C.dim}">${esc(label)}</text>`;
    body += `<text x="${sx}" y="${y + 46}" font-size="13" fill="${C.muted}">${esc(sub)}</text>`;
  });
  const css = KF.pop + KF.fade;
  return {
    name: 'streak.svg',
    svg: await buildSvg({
      w,
      h,
      label: `${c.total ?? 0} contributions. Current streak ${c.current?.length ?? 0} days. Longest streak ${c.longest?.length ?? 0} days${data.sample ? ' (sample data)' : ''}.`,
      body,
      css,
    }),
  };
}

// ---------- 7. projects ----------
async function renderProjectsHeading() {
  const w = 1280;
  const h = 120;
  let body = `<text x="56" y="64" font-size="30" font-weight="700" fill="${C.text}">Projects</text>`;
  body += `<text x="56" y="94" font-size="16" fill="${C.dim}">Things I am building</text>`;
  [C.shades[2], C.shades[3], C.shades[4], C.shades[5], C.shades[6]].forEach((fill, i) => {
    body += `<rect x="${w - 56 - (4 - i) * 26}" y="44" width="18" height="18" rx="4" fill="${fill}"/>`;
  });
  return {
    name: 'projects-heading.svg',
    svg: await buildSvg({ w, h, label: 'Projects — Things I am building', body, css: '' }),
  };
}

async function renderProject(project) {
  const w = 630;
  const h = 232;
  let body = `<text x="40" y="62" font-size="26" font-weight="700" fill="${C.text}">${esc(project.name)}</text>`;
  const descLines = wrapWords(project.description, 60).slice(0, 3);
  descLines.forEach((line, i) => {
    body += `<text x="40" y="${106 + i * 26}" font-size="15" fill="${C.muted}">${esc(line)}</text>`;
  });
  body += `<circle cx="46" cy="177" r="6" fill="${C.accent}"/>`;
  body += `<text x="62" y="182" font-size="15" fill="${C.text}">${esc(project.language)}</text>`;
  let tx = 190;
  for (const tag of project.tags.slice(0, 4)) {
    const pillW = Math.round(tag.length * 7.4 + 24);
    body += `<rect x="${tx}" y="162" width="${pillW}" height="28" rx="14" fill="none" stroke="${C.border}" stroke-width="1.5"/>`;
    body += `<text x="${tx + pillW / 2}" y="181" text-anchor="middle" font-size="13" fill="${C.muted}">${esc(tag)}</text>`;
    tx += pillW + 8;
  }
  body += `<path d="M576 62 L594 44 M578 44 H594 V60" fill="none" stroke="${C.accent}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>`;
  return {
    name: `project-${slug(project.name)}.svg`,
    svg: await buildSvg({
      w,
      h,
      label: `${project.name} — ${project.description} (${project.language}; ${project.tags.join(', ')})`,
      body,
      css: '',
    }),
  };
}

// ---------- 8. link buttons ----------
function linkIcon(kind) {
  if (kind === 'github') return icons.siGithub;
  if (kind === 'leetcode') return icons.siLeetcode;
  return null;
}

async function renderLink(link) {
  const w = 300;
  const h = 88;
  let icon = '';
  const iconSize = 32;
  const s = iconSize / 24;
  const si = linkIcon(link.icon);
  if (si) {
    icon = `<g transform="translate(${40 - 0} ${44 - iconSize / 2}) scale(${s.toFixed(3)})"><path d="${si.path}" fill="${C.text}"/></g>`;
  } else if (link.icon === 'link') {
    icon =
      `<g transform="translate(40 ${44 - iconSize / 2}) scale(${s.toFixed(3)})"><rect x="3" y="3" width="18" height="18" rx="3.5" fill="none" stroke="${C.text}" stroke-width="2"/><text x="12" y="16.4" text-anchor="middle" font-size="11" font-weight="700" fill="${C.text}">in</text></g>`;
  } else {
    icon =
      `<g transform="translate(40 ${44 - iconSize / 2}) scale(${s.toFixed(3)})"><g fill="none" stroke="${C.text}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3.5 7 L12 13 L20.5 7"/></g></g>`;
  }
  const body = `<g class="a rise"><g>${icon}</g><text x="88" y="51" font-size="20" fill="${C.text}">${esc(link.label)}</text></g>`;
  return {
    name: `link-${link.icon}.svg`,
    svg: await buildSvg({
      w,
      h,
      label: link.label,
      body,
      css: KF.rise,
    }),
  };
}

// ---------- 9. footer ----------
async function renderFooter() {
  const w = 1280;
  const h = 170;
  let body = `<text x="56" y="58" font-size="20" fill="${C.text}">$ git push origin main</text>`;
  const count = 48;
  const size = 18;
  const gap = 6;
  const x0 = 56;
  const y = 86;
  for (let i = 0; i < count; i++) {
    body += `<rect class="a fill" style="animation-delay:${(i * 0.085).toFixed(2)}s" x="${x0 + i * (size + gap)}" y="${y}" width="${size}" height="${size}" rx="4" fill="${C.accent}"/>`;
  }
  body += `<text class="a appear" x="${w - 56}" y="142" text-anchor="end" font-size="16" fill="${C.dim}">Everything up-to-date</text>`;
  const css =
    `@keyframes fillIn{0%{opacity:.15}3%{opacity:1}84%{opacity:1}93%{opacity:.15}100%{opacity:.15}}.fill{animation:fillIn 12s ease-in-out infinite both}` +
    `@keyframes appear{0%{opacity:0}42%{opacity:0}48%{opacity:1}84%{opacity:1}93%{opacity:0}100%{opacity:0}}.appear{animation:appear 12s ease-in-out infinite both}`;
  return {
    name: 'footer.svg',
    svg: await buildSvg({
      w,
      h,
      label: '$ git push origin main — Everything up-to-date',
      body,
      css,
    }),
  };
}

// ---------- sample data (used when there is no fetched data) ----------
function sampleData() {
  const today = new Date(Date.UTC(2026, 11, 26));
  const days = [];
  const rnd = mulberry32(20261226);
  const totalDays = 53 * 7;
  const streakStart = 196;
  const streakLen = 14;
  for (let i = 0; i < totalDays; i++) {
    const d = new Date(today);
    d.setUTCDate(today.getUTCDate() - (totalDays - 1 - i));
    let count = 0;
    if (i >= streakStart && i < streakStart + streakLen) count = 1 + Math.floor(rnd() * 6);
    else if (i >= totalDays - 4) count = 1 + Math.floor(rnd() * 3);
    else if (rnd() < 0.5) count = 1 + Math.floor(rnd() * 7);
    days.push({ date: isoDay(d), count });
  }
  const weeks = [];
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7));
  const streak = (list) => {
    let longest = { length: 0, start: null, end: null };
    let runStart = null;
    let runLen = 0;
    for (const d of list) {
      if (d.count > 0) {
        if (!runStart) runStart = d.date;
        runLen += 1;
        if (runLen > longest.length) longest = { length: runLen, start: runStart, end: d.date };
      } else {
        runStart = null;
        runLen = 0;
      }
    }
    let cur = { length: 0, start: null, end: null };
    for (let i = list.length - 1; i >= 0; i--) {
      if (list[i].count > 0) cur.length += 1;
      else break;
    }
    if (cur.length) {
      cur.end = list[list.length - 1].date;
      cur.start = list[list.length - cur.length].date;
    } else cur = { length: 0, start: null, end: null };
    return { current: cur, longest };
  };
  const { current, longest } = streak(days);
  return {
    sample: true,
    fetchedAt: null,
    username: cfg.username,
    stats: { commits: 42, prs: 3, issues: 2, stars: 5, repos: 3 },
    languages: [
      { name: 'C++', percent: 46 },
      { name: 'C', percent: 24 },
      { name: 'Python', percent: 18 },
      { name: 'HTML', percent: 7 },
      { name: 'CSS', percent: 5 },
    ],
    contributions: {
      total: days.reduce((s, d) => s + d.count, 0),
      weeks,
      current,
      longest,
    },
  };
}

async function loadData() {
  try {
    const raw = JSON.parse(await readFile(join(__dirname, 'data', 'github.json'), 'utf8'));
    if (raw && raw.stats && raw.languages && raw.contributions) return raw;
  } catch {
    // No fetched data yet: fall through to sample data.
  }
  return sampleData();
}

// ---------- README + preview ----------
function buildReadme(data, files) {
  const card = (name) => `profile/cards/${name}`;
  const sampleNote = data.sample
    ? `\n> Sample data is shown on the stats, languages and streak cards. The GitHub Actions workflow replaces it with real numbers.\n`
    : '';
  const projectCards = cfg.projects
    .map(
      (p) =>
        `  <a href="${esc(p.url)}"><img src="${card(`project-${slug(p.name)}.svg`)}" width="49%" alt="${esc(p.name)} — ${esc(p.description)}"></a>`
    )
    .join('\n');
  const linkButtons = cfg.links
    .map(
      (l) =>
        `  <a href="${esc(l.url)}"><img src="${card(`link-${l.icon}.svg`)}" width="23%" alt="${esc(l.label)}"></a>`
    )
    .join('\n');
  const lines = [
    `<div align="center">`,
    `  <img src="${card('header.svg')}" width="100%" alt="${esc(cfg.name)} — ${esc(cfg.role)}">`,
    `</div>`,
    ``,
    `<img src="${card('about.svg')}" width="100%" alt="About ${esc(cfg.name)} as a git log">`,
    ``,
    `<img src="${card('stack.svg')}" width="100%" alt="Tools: ${esc(cfg.stack.join(', '))}">`,
    ``,
    `<p align="center">`,
    `  <img src="${card('stats.svg')}" width="49%" alt="GitHub stats: commits, pull requests, issues, stars and repositories">`,
    `  <img src="${card('languages.svg')}" width="49%" alt="Languages: 100 squares, each square is 1% of my code">`,
    `</p>`,
    ``,
    `<img src="${card('streak.svg')}" width="100%" alt="A year of contributions with my current and longest streak">`,
    ``,
    `<img src="${card('projects-heading.svg')}" width="100%" alt="Projects — Things I am building">`,
    ``,
    `<p align="center">`,
    projectCards,
    `</p>`,
    ``,
    `<p align="center">`,
    linkButtons,
    `</p>`,
    ``,
    `<img src="${card('footer.svg')}" width="100%" alt="$ git push origin main — Everything up-to-date">`,
    ``,
  ];
  void files;
  return lines.join('\n') + sampleNote;
}

function previewHtml() {
  const card = (name) => `profile/cards/${name}`;
  const projectCards = cfg.projects
    .map(
      (p) =>
        `      <a href="${esc(p.url)}"><img src="${card(`project-${slug(p.name)}.svg`)}" alt="${esc(p.name)}"></a>`
    )
    .join('\n');
  const linkButtons = cfg.links
    .map((l) => `      <a href="${esc(l.url)}"><img src="${card(`link-${l.icon}.svg`)}" alt="${esc(l.label)}"></a>`)
    .join('\n');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>GitHub README preview — dark</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; background: #0d1117; color: #D7DEC8; font-family: ui-monospace, monospace; }
  main { width: 880px; max-width: calc(100% - 32px); margin: 28px auto 64px; }
  h1 { font-size: 18px; font-weight: 600; color: #8B9678; margin: 0 0 20px; }
  img { max-width: 100%; display: inline-block; vertical-align: middle; }
  .full img { width: 100%; margin: 8px 0; }
  .half { text-align: center; }
  .half img { width: 48%; margin: 6px 0; }
  .links { text-align: center; }
  .links a { display: inline-block; width: 23%; margin: 0 0.6%; }
  .links img { width: 100%; }
</style>
</head>
<body>
<main>
  <h1>GitHub README preview — dark mode (880px)</h1>
  <div class="full"><img src="${card('header.svg')}" alt="Header"></div>
  <div class="full"><img src="${card('about.svg')}" alt="About"></div>
  <div class="full"><img src="${card('stack.svg')}" alt="Stack"></div>
  <div class="half">
    <img src="${card('stats.svg')}" alt="Stats">
    <img src="${card('languages.svg')}" alt="Languages">
  </div>
  <div class="full"><img src="${card('streak.svg')}" alt="Streak"></div>
  <div class="full"><img src="${card('projects-heading.svg')}" alt="Projects"></div>
  <div class="half">
${projectCards}
  </div>
  <div class="links">
${linkButtons}
  </div>
  <div class="full"><img src="${card('footer.svg')}" alt="Footer"></div>
</main>
</body>
</html>
`;
}

// ---------- main ----------
async function main() {
  await ensureFont();
  const data = await loadData();
  await mkdir(cardsDir, { recursive: true });
  const files = [];
  files.push(await renderHeader());
  files.push(await renderAbout());
  files.push(await renderStack());
  files.push(await renderStats(data));
  files.push(await renderLanguages(data));
  files.push(await renderStreak(data));
  files.push(await renderProjectsHeading());
  for (const p of cfg.projects) files.push(await renderProject(p));
  for (const l of cfg.links) files.push(await renderLink(l));
  files.push(await renderFooter());
  for (const f of files) {
    await writeFile(join(cardsDir, f.name), f.svg);
    console.log(`wrote profile/cards/${f.name} (${f.svg.length} bytes)`);
  }
  await writeFile(join(root, 'README.md'), buildReadme(data, files));
  await writeFile(join(root, 'preview.html'), previewHtml());
  console.log(`wrote README.md and preview.html (${data.sample ? 'sample data' : 'real GitHub data'})`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
