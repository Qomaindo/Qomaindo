// Builds the GitHub profile README and its SVG panels from the public web-profile data.
// usage: node scripts/build.mjs [profile.json path or URL]
// default source: https://qomaindo.com/assets/data/profile.generated.json
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SOURCE = process.argv[2] || 'https://qomaindo.com/assets/data/profile.generated.json';
const OUT = path.join(root, 'assets');

// ---------- design tokens (DevPulse Dark)
// Each panel is rendered once per theme; the README swaps them with <picture> and GitHub's theme.
const THEMES = {
  dark: {
    canvas: '#0d1117', surface: '#161b22', raised: '#1c2430', raised2: '#21262d', border: '#30363d', borderSoft: '#262d36',
    text: '#f0f6fc', body: '#c9d1d9', muted: '#8b949e', faint: '#6e7681', chip: '#ffffff08',
    green: '#3fb950', greenSoft: '#6fdd78', cyan: '#7bd0ff', cyanDeep: '#38bdf8', blue: '#2f81f7', violet: '#ddb7ff', violetDeep: '#a855f7',
  },
  light: {
    canvas: '#ffffff', surface: '#ffffff', raised: '#f6f8fa', raised2: '#f6f8fa', border: '#d0d7de', borderSoft: '#d8dee4',
    text: '#1f2328', body: '#31373d', muted: '#59636e', faint: '#6e7781', chip: '#ffffff',
    green: '#1a7f37', greenSoft: '#1a7f37', cyan: '#0969da', cyanDeep: '#0969da', blue: '#0550ae', violet: '#8250df', violetDeep: '#8250df',
  },
};
const C = {
  ...THEMES.dark,
};
const tone = (color) => C[color] || color;
const SANS = "'Inter','Segoe UI',-apple-system,BlinkMacSystemFont,'Noto Sans',Helvetica,Arial,sans-serif";
const MONO = "'Geist Mono',ui-monospace,SFMono-Regular,'SF Mono',Menlo,Consolas,'Liberation Mono',monospace";
const W = 840;

// ---------- text measurement (Helvetica metrics, padded for Inter/Segoe UI)
const HELV = {
  r: [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584],
  b: [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584],
};
const measure = (value, size, bold = false) => {
  let units = 0;
  for (const char of String(value)) {
    const code = char.codePointAt(0);
    units += code >= 32 && code <= 126 ? HELV[bold ? 'b' : 'r'][code - 32] : (code > 0x2000 ? 1000 : 556);
  }
  return (units / 1000) * size * 1.06;
};
const monoWidth = (value, size) => String(value).length * size * 0.61;
const wrap = (value, maxWidth, size, bold = false) => {
  const words = String(value || '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean);
  const lines = [];
  let line = '';
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (!line || measure(next, size, bold) <= maxWidth) line = next;
    else { lines.push(line); line = word; }
  }
  if (line) lines.push(line);
  return lines;
};
const clamp = (lines, max, width, size) => {
  if (lines.length <= max) return lines;
  const kept = lines.slice(0, max);
  let last = `${kept[max - 1]} ${lines[max]}`;
  while (last.length > 1 && measure(`${last}…`, size) > width) last = last.slice(0, -1).trimEnd();
  kept[max - 1] = `${last.replace(/[,.;:]$/, '')}…`;
  return kept;
};
const esc = (value) => String(value ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const list = (value) => (Array.isArray(value) ? value : String(value || '').split(/\s*,\s*/)).map((item) => String(item).trim()).filter(Boolean);
const slug = (value) => String(value).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------- shared SVG pieces
const svg = (height, body, title) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}" role="img" aria-label="${esc(title)}">
<title>${esc(title)}</title>
<style>
  .sans{font-family:${SANS}}
  .mono{font-family:${MONO}}
  @keyframes blink{0%,49%{opacity:1}50%,100%{opacity:0}}
  @keyframes pulse{0%,100%{opacity:.25}50%{opacity:.7}}
  .cursor{animation:blink 1.1s steps(1) infinite}
  .halo{animation:pulse 2.6s ease-in-out infinite}
  @media (prefers-reduced-motion:reduce){.cursor,.halo{animation:none}}
</style>
<defs>
  <linearGradient id="sheen" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff" stop-opacity=".045"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/></linearGradient>
  <radialGradient id="glowG" cx=".12" cy="0" r=".9"><stop offset="0" stop-color="${C.green}" stop-opacity=".16"/><stop offset="1" stop-color="${C.green}" stop-opacity="0"/></radialGradient>
  <radialGradient id="glowC" cx=".95" cy="1" r=".8"><stop offset="0" stop-color="${C.cyanDeep}" stop-opacity=".12"/><stop offset="1" stop-color="${C.cyanDeep}" stop-opacity="0"/></radialGradient>
</defs>
${body}
</svg>
`;
const panel = (x, y, w, h, { r = 12, fill = C.surface, stroke = C.border, sheen = true } = {}) =>
  `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="${r}" fill="${fill}" stroke="${stroke}"/>${sheen ? `<rect x="${x + 1}" y="${y + 1}" width="${w - 2}" height="${Math.min(h - 2, 60)}" rx="${r - 1}" fill="url(#sheen)"/>` : ''}`;
const text = (x, y, value, { size = 14, weight = 400, fill = C.body, mono = false, anchor = 'start', spacing = 0, extra = '' } = {}) =>
  `<text x="${x}" y="${y}" class="${mono ? 'mono' : 'sans'}" font-size="${size}" font-weight="${weight}" fill="${fill}"${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}${spacing ? ` letter-spacing="${spacing}"` : ''}${extra}>${esc(value)}</text>`;
const pill = (x, y, label, { size = 11, color = C.muted, fill = 'none', stroke = C.border, mono = true, dot = '', height = 22, pad = 9 } = {}) => {
  const textW = mono ? monoWidth(label, size) : measure(label, size, true);
  const w = textW + pad * 2 + (dot ? 12 : 0);
  const body = `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${height - 1}" rx="${height / 2}" fill="${fill}" stroke="${stroke}"/>`
    + (dot ? `<circle cx="${x + pad + 3.5}" cy="${y + height / 2}" r="3.5" fill="${dot}"/>` : '')
    + text(x + pad + (dot ? 12 : 0), y + height / 2 + size * 0.36, label, { size, weight: 600, fill: color, mono });
  return { w, body };
};
// Material-style glyphs as tiny paths (24px grid)
const ICONS = {
  code: 'M9.4 16.6 4.8 12l4.6-4.6L8 6l-6 6 6 6 1.4-1.4Zm5.2 0 4.6-4.6-4.6-4.6L16 6l6 6-6 6-1.4-1.4Z',
  terminal: 'M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2Zm0 14h16V8H4v10Zm2.5-1L5 15.5 7.5 13 5 10.5 6.5 9l4 4-4 4Zm5.5 0v-2h6v2h-6Z',
  bolt: 'M11 21h-1l1-7H7.5c-.88 0-.33-.75-.31-.78C8.48 10.94 10.42 7.54 13 3h1l-1 7h3.51c.4 0 .62.19.4.66C12.97 17.55 11 21 11 21Z',
  donut: 'M13 2.05v3.03c3.39.49 6 3.39 6 6.92 0 .9-.18 1.75-.48 2.54l2.6 1.53c.56-1.24.88-2.62.88-4.07 0-5.18-3.95-9.45-9-9.95ZM12 19c-3.87 0-7-3.13-7-7 0-3.53 2.61-6.43 6-6.92V2.05c-5.06.5-9 4.76-9 9.95 0 5.52 4.47 10 9.99 10 3.31 0 6.24-1.61 8.06-4.09l-2.6-1.53A6.95 6.95 0 0 1 12 19Z',
  repo: 'M5 3.5A2.5 2.5 0 0 1 7.5 1h11a.5.5 0 0 1 .5.5v17a.5.5 0 0 1-.5.5h-3v-1.5h2.5v-3h-10a1 1 0 0 0-1 1v1a1 1 0 0 0 1 1h.5V19H7.5A2.5 2.5 0 0 1 5 16.5v-13ZM18 13.5v-11H7.5a1 1 0 0 0-1 1v10.27A2.5 2.5 0 0 1 7.5 13.5H18ZM9 18h4v5l-2-1.5L9 23v-5Z',
  pin: 'M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3Z',
  history: 'M13 3a9 9 0 0 0-9 9H1l3.89 3.89.07.14L9 12H6c0-3.87 3.13-7 7-7s7 3.13 7 7-3.13 7-7 7c-1.93 0-3.68-.79-4.94-2.06l-1.42 1.42A8.95 8.95 0 0 0 13 21a9 9 0 0 0 0-18Zm-1 5v5l4.28 2.54.72-1.21-3.5-2.08V8H12Z',
  branch: 'M6 3a3 3 0 0 1 1 5.83v6.34A3 3 0 1 1 5 15.17V8.83A3 3 0 0 1 6 3Zm12 0a3 3 0 0 1 1 5.83V10a4 4 0 0 1-4 4H9.5v-2H15a2 2 0 0 0 2-2V8.83A3 3 0 0 1 18 3ZM6 5a1 1 0 1 0 0 2 1 1 0 0 0 0-2Zm12 0a1 1 0 1 0 0 2 1 1 0 0 0 0-2ZM6 17a1 1 0 1 0 0 2 1 1 0 0 0 0-2Z',
  arrow: 'M7 17 17 7M9 7h8v8',
  globe: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm6.93 6h-2.95a15.65 15.65 0 0 0-1.38-3.56A8.03 8.03 0 0 1 18.93 8ZM12 4.04c.83 1.2 1.48 2.53 1.91 3.96h-3.82c.43-1.43 1.08-2.76 1.91-3.96ZM4.26 14a8.2 8.2 0 0 1 0-4h3.38a16.5 16.5 0 0 0 0 4H4.26Zm.81 2h2.95c.32 1.25.78 2.45 1.38 3.56A7.99 7.99 0 0 1 5.07 16Zm2.95-8H5.07A7.99 7.99 0 0 1 9.4 4.44C8.8 5.55 8.34 6.75 8.02 8ZM12 19.96c-.83-1.2-1.48-2.53-1.91-3.96h3.82c-.43 1.43-1.08 2.76-1.91 3.96ZM14.34 14H9.66a14.7 14.7 0 0 1 0-4h4.68a14.6 14.6 0 0 1 0 4Zm.25 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8.03 8.03 0 0 1-4.33 3.56ZM16.36 14a16.5 16.5 0 0 0 0-4h3.38a8.2 8.2 0 0 1 0 4h-3.38Z',
  mail: 'M20 4H4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2Zm0 4-8 5-8-5V6l8 5 8-5v2Z',
  link: 'M3.9 12a3.1 3.1 0 0 1 3.1-3.1h4V7H7a5 5 0 0 0 0 10h4v-1.9H7A3.1 3.1 0 0 1 3.9 12ZM8 13h8v-2H8v2Zm9-6h-4v1.9h4a3.1 3.1 0 0 1 0 6.2h-4V17h4a5 5 0 0 0 0-10Z',
  doc: 'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm2 16H8v-2h8v2Zm0-4H8v-2h8v2Zm-3-5V3.5L18.5 9H13Z',
};
const icon = (name, x, y, size = 16, fill = C.muted) =>
  name === 'arrow'
    ? `<path d="${ICONS.arrow}" transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${fill}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`
    : `<path d="${ICONS[name]}" transform="translate(${x} ${y}) scale(${size / 24})" fill="${fill}"/>`;

// ---------- data helpers
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const point = (value) => {
  const raw = String(value || '').trim();
  if (/present|current|now/i.test(raw)) return { label: 'Present', date: new Date() };
  if (/^\d{5}$/.test(raw)) { const date = new Date(Date.UTC(1899, 11, 30) + Number(raw) * 86400000); return { label: `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`, date }; }
  const iso = raw.match(/^(\d{4})-(\d{1,2})/);
  if (iso) return { label: `${MONTHS[Number(iso[2]) - 1]} ${iso[1]}`, date: new Date(Date.UTC(+iso[1], +iso[2] - 1, 1)) };
  const year = raw.match(/^(\d{4})$/);
  return year ? { label: year[1], date: new Date(Date.UTC(+year[1], 0, 1)) } : { label: raw, date: null };
};
const period = (value) => String(value || '').split(/\s+[—–-]\s+/).map(point);

// Technology catalogue: how a name in the data maps to a display label, group and colour.
const TECH = [
  { key: 'go', label: 'Go', group: 'lang', color: '#00ADD8', match: /^(go|golang)$/i },
  { key: 'php', label: 'PHP', group: 'lang', color: '#777BB4', match: /^php$/i },
  { key: 'ts', label: 'TypeScript', group: 'lang', color: '#3178c6', match: /^typescript$/i },
  { key: 'js', label: 'JavaScript', group: 'lang', color: '#f1e05a', match: /^(javascript|js|css\/js)$/i },
  { key: 'py', label: 'Python', group: 'lang', color: '#3572A5', match: /^python$/i },
  { key: 'sql', label: 'SQL · PL/pgSQL', group: 'lang', color: '#e38c00', match: /^(sql|pl\/pgsql)$/i },
  { key: 'html', label: 'HTML/CSS', group: 'lang', color: '#e34c26', match: /^(html|css|html\/css)$/i },
  { key: 'shell', label: 'Shell', group: 'lang', color: '#89e051', match: /^shell$/i },
  { key: 'pg', label: 'PostgreSQL', group: 'sys', color: '#336791', match: /^(postgres|postgresql)$/i },
  { key: 'arango', label: 'ArangoDB', group: 'sys', color: '#68a063', match: /^arangodb$/i },
  { key: 'mysql', label: 'MySQL', group: 'sys', color: '#00758f', match: /^mysql$/i },
  { key: 'nosql', label: 'NoSQL', group: 'sys', color: '#4db33d', match: /^nosql$/i },
  { key: 'linux', label: 'Linux Server', group: 'sys', color: '#f0c419', match: /^linux server$/i },
  { key: 'gcp', label: 'Google Cloud', group: 'sys', color: '#4285f4', match: /^google cloud platform$/i },
  { key: 'ali', label: 'Alibaba Cloud', group: 'sys', color: '#ff6a00', match: /^alibaba cloud$/i },
  { key: 'supabase', label: 'Supabase', group: 'sys', color: '#3ecf8e', match: /^supabase$/i },
  { key: 'heroku', label: 'Heroku', group: 'sys', color: '#9e7cc1', match: /^heroku$/i },
  { key: 'rest', label: 'REST API', group: 'sys', color: '#7bd0ff', match: /^rest api$/i },
  { key: 'beego', label: 'Beego', group: 'fw', color: '#00ADD8', match: /^beego( framework)?$/i },
  { key: 'laravel', label: 'Laravel', group: 'fw', color: '#ff2d20', match: /^laravel$/i },
  { key: 'ci', label: 'CodeIgniter', group: 'fw', color: '#ee4323', match: /^codeigniter$/i },
  { key: 'wp', label: 'WordPress', group: 'fw', color: '#21759b', match: /^wordpress$/i },
  { key: 'tailwind', label: 'Tailwind', group: 'fw', color: '#38bdf8', match: /^tailwind$/i },
  { key: 'bootstrap', label: 'Bootstrap', group: 'fw', color: '#7952b3', match: /^bootstrap$/i },
  { key: 'flutterflow', label: 'FlutterFlow', group: 'fw', color: '#4b39ef', match: /^flutter ?flow$/i },
  { key: 'git', label: 'Git', group: 'fw', color: '#f05032', match: /^version control system \(git\)$|^git$/i },
  { key: 'postman', label: 'Postman', group: 'fw', color: '#ff6c37', match: /^postman$/i },
  { key: 'claude', label: 'Claude Code', group: 'fw', color: '#d97757', match: /^claude( code)?$/i },
  { key: 'cursor', label: 'Cursor', group: 'fw', color: '#c9d1d9', match: /^cursor$/i },
];
const techOf = (name) => TECH.find((entry) => entry.match.test(String(name).trim()));

async function loadProfile() {
  if (/^https?:/i.test(SOURCE)) {
    const response = await fetch(SOURCE, { headers: { accept: 'application/json' } });
    if (!response.ok) throw new Error(`Profile data request failed: ${response.status}`);
    return response.json();
  }
  return JSON.parse(await readFile(path.resolve(SOURCE), 'utf8'));
}

// ---------- panels
function heroPanel(d, facts) {
  const first = String(d.name || '').split(/\s+/).filter((part) => !/^abd?\.?$/i.test(part))[0] || d.name;
  const tagline = wrap(facts.tagline, 744, 17);
  const heroH = 104 + tagline.length * 26 + 18;
  const cellW = (W - 48 - 24) / 2;
  const cells = facts.items.map((item) => ({ ...item, lines: wrap(item.text, cellW - 36, 14) }));
  const rows = [];
  for (let i = 0; i < cells.length; i += 2) rows.push(cells.slice(i, i + 2));
  const rowH = rows.map((row) => Math.max(...row.map((cell) => cell.lines.length)) * 21 + 14);
  const top = 50 + 22 + heroH + 22;
  const height = top + rowH.reduce((a, b) => a + b, 0) + 10;
  let body = panel(0, 0, W, height);
  body += `<rect x="1" y="1" width="${W - 2}" height="${height - 2}" rx="11" fill="url(#glowG)"/>`;
  // file header
  body += `<line x1="1" y1="44" x2="${W - 1}" y2="44" stroke="${C.borderSoft}"/>`;
  body += icon('code', 18, 13, 18, C.muted);
  body += text(44, 27, '', { size: 13 }).replace('></text>', `><tspan fill="${C.muted}">${esc(d.github_name || 'Qomaindo')}</tspan><tspan fill="${C.faint}"> / </tspan><tspan fill="${C.text}" font-weight="600">README.md</tspan></text>`);
  const badge = pill(W - 112, 12, 'Markdown', { size: 10.5, color: C.faint, stroke: C.borderSoft, height: 20 });
  body += badge.body.replace(`x="${W - 112 + 0.5}"`, `x="${W - 18 - badge.w + 0.5}"`).replace(new RegExp(`x="${W - 112 + 9}"`), `x="${W - 18 - badge.w + 9}"`);
  // hero box
  const hx = 24; const hy = 66;
  body += `<rect x="${hx + 0.5}" y="${hy + 0.5}" width="${W - 48 - 1}" height="${heroH - 1}" rx="10" fill="${C.raised}" stroke="${C.border}"/>`;
  body += `<rect x="${hx + 1}" y="${hy + 1}" width="${W - 50}" height="${heroH - 2}" rx="9" fill="url(#glowC)"/>`;
  body += icon('terminal', hx + 22, hy + 20, 15, C.green);
  body += text(hx + 44, hy + 32, '$ whoami --verbose', { size: 12.5, weight: 600, fill: C.green, mono: true });
  body += `<rect class="cursor" x="${hx + 44 + monoWidth('$ whoami --verbose ', 12.5)}" y="${hy + 21}" width="7" height="14" rx="1" fill="${C.green}"/>`;
  body += text(hx + 22, hy + 82, `Hi there, I'm ${first} 👋`, { size: 40, weight: 800, fill: C.text, spacing: -1.2 });
  tagline.forEach((line, i) => { body += text(hx + 22, hy + 114 + i * 26, line, { size: 17, weight: 500, fill: C.cyan }); });
  // facts
  let y = top;
  rows.forEach((row, r) => {
    row.forEach((cell, c) => {
      const x = 24 + c * (cellW + 24);
      body += `<text x="${x + 2}" y="${y + 17}" font-size="17">${cell.emoji}</text>`;
      cell.lines.forEach((line, i) => { body += text(x + 34, y + 16 + i * 21, line, { size: 14, fill: C.body }); });
    });
    y += rowH[r];
  });
  return svg(height, body, `Hi there, I'm ${first}. ${facts.tagline}`);
}

function stackPanel(groups, version) {
  const colW = (W - 48 - 16) / 2;
  const layout = (items, width) => {
    const placed = []; let x = 0; let y = 0;
    for (const item of items) {
      const chip = pill(0, 0, item.label, { size: 11.5, color: C.body, fill: C.chip, stroke: C.borderSoft, dot: item.color, height: 24, pad: 9 });
      if (x && x + chip.w > width) { x = 0; y += 30; }
      placed.push({ item, x, y });
      x += chip.w + 8;
    }
    return { placed, height: items.length ? y + 24 : 0 };
  };
  const boxes = [
    { title: 'Languages', items: groups.lang, width: colW },
    { title: 'Systems, data & cloud', items: groups.sys, width: colW },
    { title: 'Frameworks & tooling', items: groups.fw, width: W - 48 },
  ].map((box) => ({ ...box, ...layout(box.items, box.width - 28) }));
  const row1 = Math.max(boxes[0].height, boxes[1].height) + 54;
  const row2 = boxes[2].height + 54;
  const height = 46 + row1 + 14 + row2 + 24;
  let body = panel(0, 0, W, height);
  body += text(24, 31, 'TECH STACK & TOOLING', { size: 11, weight: 700, fill: C.faint, mono: true, spacing: 1.6 });
  body += text(W - 24, 31, version, { size: 11, fill: C.faint, mono: true, anchor: 'end' });
  const drawBox = (box, x, y, h) => {
    let out = `<rect x="${x + 0.5}" y="${y + 0.5}" width="${box.width - 1}" height="${h - 1}" rx="10" fill="${C.raised}" stroke="${C.borderSoft}"/>`;
    out += text(x + 14, y + 26, box.title, { size: 13, weight: 600, fill: C.text });
    for (const { item, x: cx, y: cy } of box.placed) {
      out += pill(x + 14 + cx, y + 40 + cy, item.label, { size: 11.5, color: C.body, fill: C.chip, stroke: C.borderSoft, dot: item.color, height: 24, pad: 9 }).body;
    }
    return out;
  };
  body += drawBox(boxes[0], 24, 46, row1);
  body += drawBox(boxes[1], 24 + colW + 16, 46, row1);
  body += drawBox(boxes[2], 24, 46 + row1 + 14, row2);
  return svg(height, body, `Tech stack: ${[...groups.lang, ...groups.sys, ...groups.fw].map((item) => item.label).join(', ')}`);
}

function glancePanel(metrics, distribution, badge) {
  const height = 236;
  const colW = (W - 16) / 2;
  let body = '';
  // left: metrics
  body += panel(0, 0, colW, height);
  body += `<rect x="1" y="1" width="${colW - 2}" height="${height - 2}" rx="11" fill="url(#glowG)"/>`;
  body += icon('branch', 20, 19, 18, C.green);
  body += text(46, 34, 'Engineering at a glance', { size: 16, weight: 650, fill: C.text });
  const b = pill(0, 0, badge, { size: 10.5, color: C.green, fill: '#2ea0431f', stroke: '#2ea04366', height: 20 });
  body += pill(colW - 20 - b.w, 20, badge, { size: 10.5, color: C.green, fill: '#2ea0431f', stroke: '#2ea04366', height: 20 }).body;
  const cellW = (colW - 40 - 10) / 2;
  metrics.forEach((metric, i) => {
    const x = 20 + (i % 2) * (cellW + 10); const y = 56 + Math.floor(i / 2) * 84;
    body += `<rect x="${x + 0.5}" y="${y + 0.5}" width="${cellW - 1}" height="73" rx="9" fill="${C.raised}" stroke="${C.borderSoft}"/>`;
    body += text(x + 14, y + 23, metric.label, { size: 11.5, fill: C.muted });
    body += text(x + 14, y + 57, metric.value, { size: 28, weight: 750, fill: tone(metric.color), spacing: -0.6 });
  });
  // right: distribution
  const x0 = colW + 16;
  body += panel(x0, 0, colW, height);
  body += icon('donut', x0 + 20, 19, 18, C.cyan);
  body += text(x0 + 46, 34, 'Stack distribution', { size: 16, weight: 650, fill: C.text });
  body += text(x0 + colW - 20, 34, distribution.note, { size: 11.5, fill: C.muted, anchor: 'end' });
  const barW = colW - 40; let bx = x0 + 20;
  body += `<clipPath id="bar"><rect x="${x0 + 20}" y="82" width="${barW}" height="10" rx="5"/></clipPath><g clip-path="url(#bar)"><rect x="${x0 + 20}" y="82" width="${barW}" height="10" fill="${C.raised2}"/>`;
  distribution.items.forEach((item, i) => {
    const w = barW * item.share;
    body += `<rect x="${bx.toFixed(1)}" y="82" width="${(w + (i < distribution.items.length - 1 ? 0.6 : 0)).toFixed(1)}" height="10" fill="${tone(item.color)}"/>`;
    bx += w;
  });
  body += '</g>';
  distribution.items.forEach((item, i) => {
    const lx = x0 + 20 + (i % 2) * (barW / 2 + 8); const ly = 132 + Math.floor(i / 2) * 30;
    body += `<circle cx="${lx + 5}" cy="${ly - 4}" r="5" fill="${tone(item.color)}"/>`;
    body += text(lx + 17, ly, item.label, { size: 13, fill: C.body });
    body += text(lx + barW / 2 - 12, ly, `${Math.round(item.share * 100)}%`, { size: 12.5, fill: C.muted, mono: true, anchor: 'end' });
  });
  body += text(x0 + 20, height - 16, distribution.caption, { size: 11, fill: C.faint });
  return svg(height, body, `${metrics.map((m) => `${m.label}: ${m.value}`).join(', ')}. Stack distribution: ${distribution.items.map((i) => `${i.label} ${Math.round(i.share * 100)}%`).join(', ')}`);
}

function sectionTitle(name, label, right = '') {
  const height = 52;
  let body = panel(0, 0, W, height, { r: 10 });
  body += icon(name, 20, 17, 18, C.muted);
  body += text(48, 32, label, { size: 17, weight: 650, fill: C.text });
  if (right) body += text(W - 20, 32, right, { size: 12.5, weight: 600, fill: C.cyanDeep, anchor: 'end' });
  return svg(height, body, label);
}

function projectCard(project, width = 412) {
  const height = 176;
  const description = clamp(wrap(project.description, width - 40, 13), 3, width - 40, 13);
  const tags = [...new Map(project.tech.map((t) => [t.label, t])).values()].slice(0, 3);
  let body = panel(0, 0, width, height, { r: 10 });
  body += icon('repo', 18, 19, 17, C.muted);
  body += text(44, 33, project.name, { size: 16, weight: 650, fill: C.cyanDeep });
  const state = pill(0, 0, project.state, { size: 10.5, color: C.muted, stroke: C.border, height: 20 });
  body += pill(width - 18 - state.w, 18, project.state, { size: 10.5, color: C.muted, stroke: C.border, height: 20 }).body;
  description.forEach((line, i) => { body += text(18, 62 + i * 19, line, { size: 13, fill: C.body }); });
  let tx = 18;
  tags.forEach((tag) => { const t = `#${slug(tag.label.split(' · ')[0])}`; body += text(tx, 128, t, { size: 11.5, weight: 600, fill: C.cyanDeep, mono: true }); tx += monoWidth(t, 11.5) + 14; });
  const lead = project.tech[0];
  if (lead) {
    body += `<circle cx="24" cy="${height - 19}" r="5.5" fill="${lead.color}"/>`;
    body += text(36, height - 15, lead.label, { size: 12, fill: C.muted, mono: true });
  }
  if (project.host) {
    const hostX = lead ? 36 + monoWidth(lead.label, 12) + 18 : 18;
    body += icon('link', hostX, height - 27, 15, C.faint);
    body += text(hostX + 20, height - 15, project.host, { size: 12, fill: C.muted, mono: true });
  }
  return svg(height, body, `${project.name}: ${project.description}`).replace(`width="${W}" height="${height}" viewBox="0 0 ${W} ${height}"`, `width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"`);
}

function activityPanel(entries, footer) {
  const rowH = 86;
  const height = 64 + entries.length * rowH + 58;
  let body = panel(0, 0, W, height);
  body += icon('history', 22, 21, 19, C.muted);
  body += text(50, 37, 'Career activity', { size: 17, weight: 650, fill: C.text });
  body += text(W - 24, 37, footer.summary, { size: 12, fill: C.muted, anchor: 'end' });
  entries.forEach((entry, i) => {
    const y = 64 + i * rowH;
    if (i < entries.length - 1) body += `<line x1="33" y1="${y + 12}" x2="33" y2="${y + rowH + 6}" stroke="${C.border}" stroke-width="2"/>`;
    if (entry.current) body += `<circle class="halo" cx="33" cy="${y + 6}" r="10" fill="${C.green}"/>`;
    body += `<circle cx="33" cy="${y + 6}" r="6" fill="${entry.current ? C.green : C.cyanDeep}" stroke="${C.surface}" stroke-width="2"/>`;
    body += text(52, y + 11, entry.when, { size: 13.5, weight: 650, fill: C.text });
    body += text(W - 24, y + 11, entry.right, { size: 12, fill: C.muted, anchor: 'end' });
    const bx = 52; const by = y + 22; const bw = W - 24 - bx;
    body += `<rect x="${bx + 0.5}" y="${by + 0.5}" width="${bw - 1}" height="50" rx="8" fill="${C.raised}" stroke="${C.borderSoft}"/>`;
    body += icon('branch', bx + 12, by + 9, 14, C.muted);
    body += text(bx + 34, by + 21, '', {}).replace('></text>', `><tspan font-size="13.5" font-weight="600" fill="${C.text}">${esc(entry.role)}</tspan><tspan font-size="13.5" fill="${C.muted}"> · ${esc(entry.company)}</tspan></text>`);
    body += text(bx + 34, by + 40, entry.tech, { size: 11.5, fill: C.cyanDeep, mono: true });
  });
  const fy = height - 46;
  body += `<rect x="24.5" y="${fy + 0.5}" width="${W - 49}" height="31" rx="8" fill="${C.raised}" stroke="${C.borderSoft}"/>`;
  body += text(W / 2 - 6, fy + 21, footer.cta, { size: 12.5, weight: 600, fill: C.body, anchor: 'middle' });
  body += icon('arrow', W / 2 + measure(footer.cta, 12.5, true) / 2 + 2, fy + 9, 13, C.muted);
  return svg(height, body, `Career: ${entries.map((e) => `${e.role} at ${e.company} (${e.when})`).join('; ')}`);
}

function button(label, iconName, { accent = false } = {}) {
  const height = 40;
  const width = Math.ceil(measure(label, 13.5, true) + 58);
  let body = `<rect x=".5" y=".5" width="${width - 1}" height="${height - 1}" rx="8" fill="${accent ? '#238636' : C.raised2}" stroke="${accent ? '#2ea043' : C.border}"/>`;
  body += `<rect x="1" y="1" width="${width - 2}" height="18" rx="7" fill="url(#sheen)"/>`;
  body += icon(iconName, 16, 12, 16, accent ? '#ffffff' : C.muted);
  body += text(40, 25, label, { size: 13.5, weight: 600, fill: accent ? '#ffffff' : C.text });
  return svg(height, body, label).replace(`width="${W}" height="${height}" viewBox="0 0 ${W} ${height}"`, `width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"`);
}

function availability(label) {
  const height = 52;
  let body = panel(0, 0, W, height, { r: 10 });
  body += `<circle class="halo" cx="28" cy="26" r="9" fill="${C.green}"/><circle cx="28" cy="26" r="5" fill="${C.green}"/>`;
  body += text(46, 31, label, { size: 13.5, weight: 600, fill: C.body });
  body += icon('arrow', W - 36, 18, 15, C.faint);
  return svg(height, body, label);
}

// ---------- build
const d = await loadProfile();
const experience = d.experience_list || [];
const projects = d.projects || [];
const skills = d.skills || [];
const current = experience.find((item) => /present/i.test(item.period)) || experience[0];

// every technology mentioned anywhere, de-duplicated through the catalogue
const mentions = [
  ...list(d.core_stack),
  ...skills.flatMap((group) => (group.items || []).map((item) => item.name)),
  ...experience.flatMap((item) => list(item.techstack)),
  ...projects.flatMap((item) => list(item.techstack)),
];
const seen = new Set();
const stack = { lang: [], sys: [], fw: [] };
for (const name of mentions) {
  const tech = techOf(name);
  if (tech && !seen.has(tech.key)) { seen.add(tech.key); stack[tech.group].push(tech); }
}
const order = (group) => TECH.filter((tech) => seen.has(tech.key) && tech.group === group);
stack.lang = order('lang'); stack.sys = order('sys'); stack.fw = order('fw');

// stack distribution across shipped projects
const FAMILIES = [
  { label: 'Go', color: 'cyan', test: /^(go|golang|beego( framework)?)$/i },
  { label: 'Web (HTML/CSS/JS)', color: 'greenSoft', test: /^(html|css|js|javascript|css\/js|tailwind|bootstrap|jquery)$/i },
  { label: 'PHP', color: 'violet', test: /^(php|laravel|codeigniter|wordpress)$/i },
  { label: 'Data & cloud', color: 'blue', test: /^(sql|nosql|postgres|postgresql|mysql|arangodb|supabase|google cloud platform|linux server|heroku|alibaba cloud)$/i },
];
const familyCounts = FAMILIES.map((family) => projects.filter((project) => list(project.techstack).some((name) => family.test.test(name))).length);
const familyTotal = familyCounts.reduce((a, b) => a + b, 0) || 1;
const distribution = {
  note: `${projects.length} projects`,
  caption: 'Share of shipped projects using each part of the stack',
  items: FAMILIES.map((family, i) => ({ label: family.label, color: family.color, share: familyCounts[i] / familyTotal })).filter((item) => item.share > 0),
};

const years = (String(d.experience || d.brief_introduction || '').match(/(\d+)\s*\+*/) || [])[1];
const metrics = [
  { label: 'Years shipping software', value: years ? `${years}+` : `${experience.length}`, color: 'text' },
  { label: 'Projects shipped', value: String(projects.length), color: 'greenSoft' },
  { label: 'Roles & placements', value: String(experience.length), color: 'cyan' },
  { label: 'Certificates', value: String((d.certificates || []).length), color: 'violet' },
];

const aiTools = (skills.find((group) => /^ai$/i.test(group.title))?.items || []).map((item) => item.name);
const certNames = (d.certificates || []).map((item) => item.name);
const networking = certNames.filter((name) => /cisco|mikrotik/i.test(name));
const facts = {
  tagline: d.role && current
    ? `${d.role} turned ${current.role} — building dependable backends, APIs and operational tools from analysis to go-live.`
    : 'Building dependable backends, APIs and operational tools from analysis to go-live.',
  items: [
    current && { emoji: '🔭', text: `Currently ${current.role} at ${current.company}${current.contract_company ? ` (via ${current.contract_company})` : ''}, working on ${String(current.detail || '').split('\n')[0].replace(/^Development across the /i, 'the ').replace(/\.$/, '')}.` },
    aiTools.length && { emoji: '🌱', text: `Leveling up on AI-assisted engineering with ${aiTools.slice(0, -1).join(', ')}${aiTools.length > 1 ? ' and ' : ''}${aiTools.slice(-1)}.` },
    { emoji: '💬', text: `Ask me about ${list(d.core_stack).slice(0, 4).join(', ')} and B2B e-commerce flows.` },
    networking.length
      ? { emoji: '⚡', text: `Fun fact: I started out in networking — ${networking.length} Cisco & MikroTik certificates before writing Go for a living.` }
      : { emoji: '⚡', text: `Fun fact: ${projects.length} projects shipped so far.` },
  ].filter(Boolean),
};

const featured = [...projects.map((project, index) => ({ project, index }))]
  .sort((a, b) => (Number(b.project.featured) - Number(a.project.featured)) || (String(b.project.description).length - String(a.project.description).length))
  .slice(0, 6)
  .sort((a, b) => a.index - b.index)
  .map(({ project }) => {
    const tech = list(project.techstack).map((name) => techOf(name) || { label: name, color: C.muted });
    let host = '';
    try { host = project.link ? new URL(project.link).host.replace(/^www\./, '') : ''; } catch { host = ''; }
    return { name: project.name, description: project.description, tech, link: project.link, host, state: project.link ? (/github\.com/.test(project.link) ? 'Open source' : 'Live') : 'Internal' };
  });

const timeline = experience.map((item) => {
  const [from, to] = period(item.period);
  return {
    current: /present/i.test(item.period),
    when: to ? `${from.label} – ${to.label}` : from.label,
    right: item.work_mode || item.engagement_type?.split('·')[0]?.trim() || '',
    role: item.role,
    company: item.company,
    tech: list(item.techstack).slice(0, 5).join('  ·  '),
  };
});

const now = new Date();
const version = `v${now.getUTCFullYear()}.${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
await mkdir(OUT, { recursive: true });
const renderPanels = () => {
const files = new Map([
  ['hero.svg', heroPanel(d, facts)],
  ['stack.svg', stackPanel(stack, version)],
  ['glance.svg', glancePanel(metrics, distribution, String(d.availability || '').split('/')[0].trim() ? 'Open to work' : 'Shipping')],
  ['title-projects.svg', sectionTitle('pin', 'Featured projects', `${projects.length} total on qomaindo.com`)],
  ['activity.svg', activityPanel(timeline, { summary: `${experience.length} roles since ${Math.min(...experience.map((item) => period(item.period)[0]?.date?.getUTCFullYear()).filter(Boolean))}`, cta: 'Full history, projects and CV on qomaindo.com' })],
  ['available.svg', availability(`Available for ${String(d.availability || 'new work').toLowerCase()} · ${d.location || ''}`.replace(/ · $/, ''))],
  ['btn-website.svg', button('Website', 'globe', { accent: true })],
  ['btn-linkedin.svg', button('LinkedIn', 'link')],
  ['btn-medium.svg', button('Medium', 'doc')],
  ['btn-email.svg', button('Email', 'mail')],
]);
featured.forEach((project) => files.set(`project-${slug(project.name)}.svg`, projectCard(project)));
return files;
};
const files = new Map();
for (const [theme, palette] of Object.entries(THEMES)) {
  Object.assign(C, palette);
  for (const [name, content] of renderPanels()) files.set(theme === 'dark' ? name : name.replace(/.svg$/, `-${theme}.svg`), content);
}
Object.assign(C, THEMES.dark);
for (const [name, content] of files) await writeFile(path.join(OUT, name), content);

const site = d.website || 'https://qomaindo.com';
const projectLinks = featured.map((project) => {
  const href = project.link || `${site}/#projects`;
  return `<a href="${esc(href)}"><img src="assets/project-${slug(project.name)}.svg" width="49%" alt="${esc(`${project.name} — ${project.description}`)}"></a>`;
});
const pairs = [];
for (let i = 0; i < projectLinks.length; i += 2) pairs.push(`<p>\n  ${projectLinks.slice(i, i + 2).join('\n  ')}\n</p>`);
const buttons = [
  [site, 'btn-website.svg', 'Website'],
  [d.linkedin_link, 'btn-linkedin.svg', 'LinkedIn'],
  [d.medium_link, 'btn-medium.svg', 'Medium'],
  [d.email ? `mailto:${d.email}` : '', 'btn-email.svg', 'Email'],
].filter(([href]) => href).map(([href, file, alt]) => `<a href="${esc(href)}"><img src="assets/${file}" height="40" alt="${alt}"></a>`);

const readme = `<!-- Generated by scripts/build.mjs from ${SOURCE.startsWith('http') ? SOURCE : 'local profile data'}. Edit the web profile, then rebuild. -->

<p>
  <img src="assets/hero.svg" width="100%" alt="${esc(`Hi there, I'm ${d.name}. ${facts.tagline}`)}">
</p>

<p>
  <img src="assets/stack.svg" width="100%" alt="${esc(`Tech stack: ${[...stack.lang, ...stack.sys, ...stack.fw].map((t) => t.label).join(', ')}`)}">
</p>

<p>
  <img src="assets/glance.svg" width="100%" alt="${esc(metrics.map((m) => `${m.label}: ${m.value}`).join(' · '))}">
</p>

<p>
  <a href="${esc(site)}/#projects"><img src="assets/title-projects.svg" width="100%" alt="Featured projects"></a>
</p>

${pairs.join('\n\n')}

<p>
  <a href="${esc(site)}/#experience"><img src="assets/activity.svg" width="100%" alt="${esc(`Career activity: ${timeline.map((t) => `${t.role} at ${t.company}`).join(', ')}`)}"></a>
</p>

<p>
  <a href="${esc(site)}/#contact"><img src="assets/available.svg" width="100%" alt="${esc(`Available for ${d.availability}`)}"></a>
</p>

<p align="center">
  ${buttons.join('\n  ')}
</p>
`;
// Each image becomes a <picture>: GitHub shows the light file in its light theme and the dark one otherwise.
// URLs are absolute and carry a content hash so GitHub's caches pick up every rebuild at once.
const REPO = process.env.GITHUB_REPOSITORY || 'Qomaindo/Qomaindo';
const url = (file) => `https://raw.githubusercontent.com/${REPO}/main/assets/${file}?v=${createHash('sha1').update(files.get(file)).digest('hex').slice(0, 8)}`;
const versioned = readme.replace(/<img src="assets\/([\w-]+)\.svg"([^>]*)>/g, (match, name, rest) => {
  const dark = `${name}.svg`; const light = `${name}-light.svg`;
  if (!files.has(dark) || !files.has(light)) return match;
  return `<picture><source media="(prefers-color-scheme: light)" srcset="${url(light)}"><source media="(prefers-color-scheme: dark)" srcset="${url(dark)}"><img src="${url(dark)}"${rest}></picture>`;
});
await writeFile(path.join(root, 'README.md'), versioned);
console.log(`Built README.md and ${files.size} SVG panels from ${SOURCE}`);
