// 7.6.5 — PDF da relação completa de membros (Conferência do grupo).
// A Zilene achou o PDF da 7.6.4 horrível e sem caracteres: ele usava
// Helvetica padrão e apagava tudo fora do WinAnsi (nomes decorados sumiam).
// Agora o documento usa a identidade real da STAR PARK (Lilita One + DM Sans,
// cores do site) com fontes Unicode embutidas (subconjuntos em lib/fonts,
// licenças OFL — ver lib/fonts/LICENCAS.md) e imagens dos emoji comuns
// (lib/emoji-images.mjs). Letras estilizadas (𝒳, 𝕏), símbolos (★, ♡) e
// emoji aparecem de verdade, sem caixinha nem interrogação.

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { EMOJI_IMAGES } from './emoji-images.mjs';

const FONT_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fonts');

// ---------- Leitura de fonte TTF (cmap + larguras) ----------
function parseTtf(buffer) {
  const u16 = (o) => buffer.readUInt16BE(o);
  const i16 = (o) => buffer.readInt16BE(o);
  const u32 = (o) => buffer.readUInt32BE(o);
  const tables = {};
  const numTables = u16(4);
  for (let i = 0; i < numTables; i++) {
    const o = 12 + i * 16;
    tables[buffer.toString('latin1', o, o + 4)] = { offset: u32(o + 8), length: u32(o + 12) };
  }
  const head = tables.head.offset;
  const unitsPerEm = u16(head + 18);
  const bbox = [i16(head + 36), i16(head + 38), i16(head + 40), i16(head + 42)];
  const hhea = tables.hhea.offset;
  const ascender = i16(hhea + 4);
  const descender = i16(hhea + 6);
  const numberOfHMetrics = u16(hhea + 34);
  const numGlyphs = u16(tables.maxp.offset + 4);
  const widths = new Array(numGlyphs).fill(0);
  const hmtx = tables.hmtx.offset;
  for (let g = 0; g < numGlyphs; g++) {
    widths[g] = u16(hmtx + Math.min(g, numberOfHMetrics - 1) * 4);
  }
  const cmapOff = tables.cmap.offset;
  const numSub = u16(cmapOff + 2);
  let sub12 = null; let sub4 = null;
  for (let i = 0; i < numSub; i++) {
    const platform = u16(cmapOff + 4 + i * 8);
    const off = cmapOff + u32(cmapOff + 8 + i * 8);
    const format = u16(off);
    if (format === 12 && (platform === 3 || platform === 0)) sub12 = off;
    if (format === 4 && (platform === 3 || platform === 0)) sub4 = off;
  }
  const cmap = new Map();
  if (sub12 !== null) {
    const nGroups = u32(sub12 + 12);
    for (let i = 0; i < nGroups; i++) {
      const o = sub12 + 16 + i * 12;
      const start = u32(o); const end = u32(o + 4); const gid = u32(o + 8);
      for (let cp = start; cp <= end; cp++) cmap.set(cp, gid + (cp - start));
    }
  } else if (sub4 !== null) {
    const segCount = u16(sub4 + 6) / 2;
    const endOff = sub4 + 14;
    const startOff = endOff + 2 * segCount + 2;
    const deltaOff = startOff + 2 * segCount;
    const rangeOff = deltaOff + 2 * segCount;
    for (let s = 0; s < segCount; s++) {
      const end = u16(endOff + s * 2);
      const start = u16(startOff + s * 2);
      const delta = i16(deltaOff + s * 2);
      const range = u16(rangeOff + s * 2);
      for (let cp = start; cp <= end && cp !== 0xFFFF; cp++) {
        let gid;
        if (range === 0) gid = (cp + delta) & 0xFFFF;
        else {
          gid = u16(rangeOff + s * 2 + range + (cp - start) * 2);
          if (gid) gid = (gid + delta) & 0xFFFF;
        }
        if (gid) cmap.set(cp, gid);
      }
    }
  }
  return { buffer, unitsPerEm, bbox, ascender, descender, numGlyphs, widths, cmap };
}

const FONT_FILES = {
  display: 'lilita-one.ttf',
  regular: 'dm-sans.ttf',
  bold: 'dm-sans-bold.ttf',
  fallback: 'dejavu-sans.ttf',
  math: 'noto-sans-math.ttf',
};
let fontCache = null;
function loadFonts() {
  if (fontCache) return fontCache;
  fontCache = {};
  for (const [key, file] of Object.entries(FONT_FILES)) {
    fontCache[key] = { ...parseTtf(fs.readFileSync(path.join(FONT_DIR, file))), used: new Map() };
  }
  return fontCache;
}

// ---------- PNG mínimo (RGBA 8 bits, sem entrelaçamento) ----------
function decodePng(buffer) {
  let off = 8; let width = 0; let height = 0; const idat = [];
  while (off < buffer.length) {
    const len = buffer.readUInt32BE(off);
    const type = buffer.toString('latin1', off + 4, off + 8);
    const data = buffer.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') { width = data.readUInt32BE(0); height = data.readUInt32BE(4); }
    if (type === 'IDAT') idat.push(data);
    off += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * 4;
  const pixels = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const row = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const prev = y ? pixels.subarray((y - 1) * stride, y * stride) : null;
    const out = pixels.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? out[x - 4] : 0;
      const b = prev ? prev[x] : 0;
      const c = x >= 4 && prev ? prev[x - 4] : 0;
      let v = row[x];
      if (filter === 1) v = (v + a) & 255;
      else if (filter === 2) v = (v + b) & 255;
      else if (filter === 3) v = (v + ((a + b) >> 1)) & 255;
      else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a); const pb = Math.abs(p - b); const pc = Math.abs(p - c);
        v = (v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
      out[x] = v;
    }
  }
  const rgb = Buffer.alloc(width * height * 3);
  const alpha = Buffer.alloc(width * height);
  for (let i = 0; i < width * height; i++) {
    rgb[i * 3] = pixels[i * 4]; rgb[i * 3 + 1] = pixels[i * 4 + 1]; rgb[i * 3 + 2] = pixels[i * 4 + 2];
    alpha[i] = pixels[i * 4 + 3];
  }
  return { width, height, rgb, alpha };
}

// ---------- Identidade visual (cores reais do site) ----------
const C = {
  ink: '#14243E', navy: '#143D75', blue: '#1686E7', blue2: '#42C5F1',
  yellow: '#FFD83F', orange: '#FF8A32', pink: '#FF568B', purple: '#8662E8',
  mint: '#53D4A2', paper: '#FFFDF7', sky: '#E1F6FF', muted: '#68829D',
  line: '#C7DFEF', outline: '#101D32', white: '#FFFFFF',
  greenDark: '#177A52', redDark: '#B3261E',
};
function rgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
const fmt = (n) => Number(n.toFixed(2)).toString();
const PAGE_W = 595.28;
const PAGE_H = 841.89;
const MARGIN = 36;
const CONTENT_W = PAGE_W - MARGIN * 2;

export function buildMemberRosterPdf({ items = [], generatedAt = new Date().toISOString(), hiddenCount = 0, withoutPhone = 0 } = {}) {
  const fonts = loadFonts();
  for (const font of Object.values(fonts)) font.used = new Map();
  const emojiUsed = new Map();
  const stamp = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'full', timeStyle: 'short', timeZone: 'America/Fortaleza',
  }).format(new Date(generatedAt));
  const groups = [
    { status: 'ACTIVE', title: 'MEMBROS ATIVOS', color: C.blue, chip: C.mint },
    { status: 'SUSPENDED', title: 'MEMBROS SUSPENSOS', color: C.orange, chip: C.yellow },
    { status: 'LEFT', title: 'PARTICIPAÇÃO ENCERRADA', color: C.purple, chip: C.pink },
  ];
  const counts = Object.fromEntries(groups.map(g => [g.status, items.filter(i => i.status === g.status).length]));
  const inClubCount = items.filter(i => i.inClub).length;

  function pickFont(cp, style) {
    if (style === 'display' && fonts.display.cmap.has(cp)) return 'display';
    const primary = style === 'bold' ? 'bold' : 'regular';
    if (fonts[primary].cmap.has(cp)) return primary;
    if (fonts.math.cmap.has(cp)) return 'math';
    if (fonts.fallback.cmap.has(cp)) return 'fallback';
    if (fonts.bold.cmap.has(cp)) return 'bold';
    if (fonts.regular.cmap.has(cp)) return 'regular';
    return null;
  }
  function segments(text, style) {
    const out = [];
    for (const ch of String(text ?? '')) {
      const cp = ch.codePointAt(0);
      if (cp === 0xFE0F || cp === 0x200D || (cp >= 0x1F3FB && cp <= 0x1F3FF)) continue;
      if (EMOJI_IMAGES[cp.toString(16).toUpperCase()]) { out.push({ emoji: cp }); continue; }
      const fontKey = pickFont(cp, style);
      if (!fontKey) {
        // Forma larga e afins (Ｓｏｐｈｉｉ) viram a letra comum em vez de sumir.
        const decomposed = ch.normalize('NFKC');
        if (decomposed !== ch) {
          for (const seg of segments(decomposed, style)) {
            const last = out[out.length - 1];
            if (seg.fontKey && last && last.fontKey === seg.fontKey) last.chars.push(...seg.chars);
            else out.push(seg);
          }
          continue;
        }
        out.push({ emoji: 0x2B50 }); continue;
      }
      const last = out[out.length - 1];
      if (last && last.fontKey === fontKey) last.chars.push(cp);
      else out.push({ fontKey, chars: [cp] });
    }
    return out;
  }
  function segWidth(seg, size) {
    if (seg.emoji) return size * 1.12;
    const font = fonts[seg.fontKey];
    let w = 0;
    for (const cp of seg.chars) w += font.widths[font.cmap.get(cp)] / font.unitsPerEm;
    return w * size;
  }
  function textWidth(text, style, size) {
    return segments(text, style).reduce((sum, seg) => sum + segWidth(seg, size), 0);
  }
  function wrapText(text, style, size, maxWidth) {
    const words = String(text ?? '').split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    const lines = [];
    let line = '';
    for (const word of words) {
      const trial = line ? `${line} ${word}` : word;
      if (textWidth(trial, style, size) <= maxWidth || !line) line = trial;
      else { lines.push(line); line = word; }
    }
    if (line) lines.push(line);
    return lines;
  }

  const pages = [];
  let ops = [];
  let y = 0;
  const newPage = () => { ops = []; pages.push(ops); y = PAGE_H - MARGIN; };
  function fill(hex) { const [r, g, b] = rgb(hex); ops.push(`${fmt(r)} ${fmt(g)} ${fmt(b)} rg`); }
  function stroke(hex, width = 1) { const [r, g, b] = rgb(hex); ops.push(`${fmt(r)} ${fmt(g)} ${fmt(b)} RG ${fmt(width)} w`); }
  function rect(x, yTop, w, h, hex) { fill(hex); ops.push(`${fmt(x)} ${fmt(yTop - h)} ${fmt(w)} ${fmt(h)} re f`); }
  function roundRect(x, yTop, w, h, r, fillHex, strokeHex = null, strokeW = 1) {
    const yb = yTop - h;
    const k = 0.5523 * r;
    ops.push([
      `${fmt(x + r)} ${fmt(yb)} m`,
      `${fmt(x + w - r)} ${fmt(yb)} l`,
      `${fmt(x + w - r + k)} ${fmt(yb)} ${fmt(x + w)} ${fmt(yb + r - k)} ${fmt(x + w)} ${fmt(yb + r)} c`,
      `${fmt(x + w)} ${fmt(yTop - r)} l`,
      `${fmt(x + w)} ${fmt(yTop - r + k)} ${fmt(x + w - r + k)} ${fmt(yTop)} ${fmt(x + w - r)} ${fmt(yTop)} c`,
      `${fmt(x + r)} ${fmt(yTop)} l`,
      `${fmt(x + r - k)} ${fmt(yTop)} ${fmt(x)} ${fmt(yTop - r + k)} ${fmt(x)} ${fmt(yTop - r)} c`,
      `${fmt(x)} ${fmt(yb + r)} l`,
      `${fmt(x)} ${fmt(yb + r - k)} ${fmt(x + r - k)} ${fmt(yb)} ${fmt(x + r)} ${fmt(yb)} c`,
      'h',
    ].join(' '));
    if (fillHex && strokeHex) { fill(fillHex); stroke(strokeHex, strokeW); ops.push('B'); }
    else if (fillHex) { fill(fillHex); ops.push('f'); }
    else if (strokeHex) { stroke(strokeHex, strokeW); ops.push('S'); }
  }
  function star(cx, cy, r, hex) {
    const pts = [];
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 === 0 ? r : r * 0.45;
      const ang = Math.PI / 2 + (i * Math.PI) / 5;
      pts.push(`${fmt(cx + rad * Math.cos(ang))} ${fmt(cy + rad * Math.sin(ang))} ${i === 0 ? 'm' : 'l'}`);
    }
    fill(hex);
    ops.push(`${pts.join(' ')} h f`);
  }
  function drawText(text, x, baseline, { style = 'regular', size = 10, color = C.ink } = {}) {
    let cx = x;
    for (const seg of segments(text, style)) {
      if (seg.emoji) {
        const key = seg.emoji.toString(16).toUpperCase();
        if (!emojiUsed.has(key)) emojiUsed.set(key, `E${emojiUsed.size + 1}`);
        const s = size * 1.12;
        ops.push(`q ${fmt(s)} 0 0 ${fmt(s)} ${fmt(cx)} ${fmt(baseline - size * 0.18)} cm /${emojiUsed.get(key)} Do Q`);
        cx += s;
        continue;
      }
      const font = fonts[seg.fontKey];
      const glyphs = seg.chars.map(cp => {
        const gid = font.cmap.get(cp);
        if (!font.used.has(gid)) font.used.set(gid, cp);
        return gid.toString(16).padStart(4, '0');
      }).join('');
      const [r, g, b] = rgb(color);
      ops.push(`BT /${seg.fontKey} ${fmt(size)} Tf ${fmt(r)} ${fmt(g)} ${fmt(b)} rg 1 0 0 1 ${fmt(cx)} ${fmt(baseline)} Tm <${glyphs}> Tj ET`);
      cx += segWidth(seg, size);
    }
    return cx - x;
  }
  function chip(x, yTop, label, bg, fg = C.ink, size = 8) {
    const w = textWidth(label, 'bold', size) + 16;
    roundRect(x, yTop, w, size + 9, (size + 9) / 2, bg, C.outline, 1.1);
    drawText(label, x + 8, yTop - size - 3.5, { style: 'bold', size, color: fg });
    return w;
  }

  function coverHeader() {
    const bandH = 118;
    const top = PAGE_H - 24;
    ops.push('q');
    roundRect(MARGIN, top, CONTENT_W, bandH, 16, null, null);
    ops.push('W n');
    const steps = 24;
    const from = rgb('#0871C9'); const mid = rgb('#168FE8'); const to = rgb('#6852CA');
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1);
      const c = t < 0.5
        ? from.map((v, j) => v + (mid[j] - v) * (t * 2))
        : mid.map((v, j) => v + (to[j] - v) * ((t - 0.5) * 2));
      ops.push(`${fmt(c[0])} ${fmt(c[1])} ${fmt(c[2])} rg ${fmt(MARGIN + (CONTENT_W * i) / steps)} ${fmt(top - bandH)} ${fmt(CONTENT_W / steps + 1)} ${bandH} re f`);
    }
    ops.push('Q');
    roundRect(MARGIN, top, CONTENT_W, bandH, 16, null, C.outline, 2.5);
    star(MARGIN + 34, top - 40, 17, C.yellow);
    drawText('STAR PARK', MARGIN + 60, top - 52, { style: 'display', size: 34, color: C.white });
    drawText('Relação oficial de membros', MARGIN + 62, top - 76, { style: 'bold', size: 14, color: C.yellow });
    drawText(`Gerada em ${stamp} (horário de Fortaleza) • Documento interno`, MARGIN + 62, top - 95, { style: 'regular', size: 9.5, color: C.sky });
    y = top - bandH - 16;
    const summary = [
      [`${counts.ACTIVE} ativos`, C.mint],
      [`${counts.SUSPENDED} suspensos`, C.yellow],
      [`${counts.LEFT} encerrados`, C.pink],
      [`${inClubCount} no clube da casa`, C.sky],
      [`${withoutPhone} sem telefone`, withoutPhone ? C.orange : C.sky],
    ];
    if (hiddenCount) summary.push([`${hiddenCount} ocultos fora`, C.line]);
    let cx = MARGIN;
    for (const [label, bg] of summary) {
      const w = textWidth(label, 'bold', 8.5) + 16;
      if (cx + w > MARGIN + CONTENT_W) { cx = MARGIN; y -= 24; }
      cx += chip(cx, y, label, bg, C.ink, 8.5) + 7;
    }
    y -= 30;
  }
  function pageHeader() {
    star(MARGIN + 9, y - 6, 8, C.yellow);
    drawText('STAR PARK — Relação oficial de membros', MARGIN + 24, y - 10, { style: 'bold', size: 11, color: C.navy });
    const right = 'Documento interno';
    drawText(right, PAGE_W - MARGIN - textWidth(right, 'regular', 8.5), y - 10, { style: 'regular', size: 8.5, color: C.muted });
    y -= 20;
    rect(MARGIN, y, CONTENT_W, 2, C.line);
    y -= 14;
  }
  function ensureSpace(needed) {
    if (y - needed < MARGIN + 16) { newPage(); pageHeader(); }
  }

  const STATUS_LABEL = { ACTIVE: 'Ativo', SUSPENDED: 'Suspenso', LEFT: 'Encerrado' };
  const dateOnly = (value) => {
    if (!value) return 'Não informado';
    const d = new Date(value);
    if (Number.isNaN(d.getTime())) return 'Não informado';
    return new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeZone: 'America/Fortaleza' }).format(d);
  };
  const number = (value) => (value === null || value === undefined || !Number.isFinite(Number(value))
    ? 'Não informado'
    : new Intl.NumberFormat('pt-BR').format(Number(value)));

  function memberCard(item, index, group) {
    const fields = [
      ['Brawler representante', item.brawlerName || 'Não informado'],
      ['Nickname no jogo', item.gameNickname || 'Ainda não sincronizado'],
      ['Tag', item.playerTag ? `#${String(item.playerTag).replace(/^#/, '')}` : 'Não informada'],
      ['Telefone', item.phone || 'Não cadastrado'],
      ['Faixa etária', item.ageRange || 'Não informada'],
      ['Gênero', item.gender || 'Não informado'],
      ['Clube da casa', item.inClub
        ? `✅ Sim${item.clubName ? ` — ${item.clubName}` : ''}`
        : `❌ Não${item.clubName ? ` (clube atual: ${item.clubName})` : ''}`],
      ['Troféus atuais', number(item.currentTrophies)],
      ['Baseline (entrada)', number(item.baselineTrophies)],
      ['Entrou em', dateOnly(item.joinedAt)],
      ['Candidatura vinculada', item.applicationLinked ? 'Sim' : 'Não'],
      ['Conta', item.username ? `@${item.username}` : 'Sem conta vinculada'],
      ['Cargo', item.roleLabel || 'Membro'],
    ];
    const pad = 12;
    const colW = (CONTENT_W - pad * 2 - 14) / 2;
    const nameLines = wrapText(`${index + 1}. ${item.displayName || 'Nome não informado'}`, 'bold', 12, CONTENT_W - pad * 2 - 170);
    const fieldLines = fields.map(([label, value]) => ({
      label,
      lines: wrapText(value, 'regular', 9.5, Math.max(40, colW - textWidth(`${label}: `, 'bold', 8) - 2)),
    }));
    const rows = Math.ceil(fields.length / 2);
    let height = pad + nameLines.length * 15 + 6;
    for (let r = 0; r < rows; r++) {
      const lines = Math.max(fieldLines[r * 2].lines.length, fieldLines[r * 2 + 1]?.lines.length || 1);
      height += lines * 12.5 + 3;
    }
    height += pad - 4;
    ensureSpace(height + 10);
    const top = y;
    roundRect(MARGIN, top, CONTENT_W, height, 12, C.white, C.line, 1.4);
    rect(MARGIN, top - 10, 6, height - 20, group.color);
    let cy = top - pad - 11;
    for (const line of nameLines) {
      drawText(line, MARGIN + pad + 6, cy, { style: 'bold', size: 12, color: C.ink });
      cy -= 15;
    }
    const statusLabel = STATUS_LABEL[item.status] || item.status;
    const clubLabel = item.inClub ? '✅ No clube' : '❌ Fora do clube';
    const clubW = textWidth(clubLabel, 'bold', 8) + 16;
    const statusW = textWidth(statusLabel, 'bold', 8) + 16;
    chip(PAGE_W - MARGIN - pad - clubW, top - 8, clubLabel, item.inClub ? '#D9F5E7' : '#FFE3E3', item.inClub ? C.greenDark : C.redDark, 8);
    chip(PAGE_W - MARGIN - pad - clubW - 7 - statusW, top - 8, statusLabel, group.chip, C.ink, 8);
    cy -= 1;
    for (let r = 0; r < rows; r++) {
      const rowFields = [fieldLines[r * 2], fieldLines[r * 2 + 1]].filter(Boolean);
      const lines = Math.max(...rowFields.map(f => f.lines.length));
      rowFields.forEach((field, c) => {
        const x = MARGIN + pad + 6 + c * (colW + 14);
        const labelW = drawText(`${field.label}: `, x, cy, { style: 'bold', size: 8, color: C.muted });
        field.lines.forEach((line, li) => {
          drawText(line, x + (li === 0 ? labelW : 0), cy - li * 12.5, { style: 'regular', size: 9.5, color: C.ink });
        });
      });
      cy -= lines * 12.5 + 3;
    }
    y = top - height - 10;
  }

  newPage();
  rect(0, PAGE_H, PAGE_W, PAGE_H, C.paper);
  coverHeader();
  for (const group of groups) {
    const selected = items.filter(i => i.status === group.status)
      .slice().sort((a, b) => String(a.displayName || '').localeCompare(String(b.displayName || ''), 'pt-BR'));
    ensureSpace(64);
    roundRect(MARGIN, y, CONTENT_W, 30, 10, group.color, C.outline, 1.6);
    star(MARGIN + 18, y - 15, 8, C.yellow);
    drawText(`${group.title} (${selected.length})`, MARGIN + 34, y - 20, { style: 'display', size: 14, color: C.white });
    y -= 42;
    if (!selected.length) {
      drawText('Nenhum membro nesta situação.', MARGIN + 6, y - 4, { style: 'regular', size: 10, color: C.muted });
      y -= 26;
      continue;
    }
    selected.forEach((item, index) => memberCard(item, index, group));
    y -= 6;
  }
  ensureSpace(34);
  rect(MARGIN, y, CONTENT_W, 2, C.line);
  y -= 16;
  drawText('STAR PARK • DOCUMENTO INTERNO • CONFERÊNCIA DE MEMBROS', MARGIN, y, { style: 'bold', size: 8.5, color: C.navy });

  pages.forEach((pageOps, i) => {
    if (i > 0) pageOps.unshift(`${rgb(C.paper).map(fmt).join(' ')} rg 0 0 ${fmt(PAGE_W)} ${fmt(PAGE_H)} re f`);
    const footer = `Página ${i + 1} de ${pages.length}`;
    const saved = ops;
    ops = pageOps;
    drawText('STAR PARK • Documento interno', MARGIN, MARGIN - 14, { style: 'regular', size: 8, color: C.muted });
    drawText(footer, PAGE_W - MARGIN - textWidth(footer, 'regular', 8), MARGIN - 14, { style: 'regular', size: 8, color: C.muted });
    ops = saved;
  });

  // ---------- montagem do PDF ----------
  const objects = [];
  const addObject = (body) => { objects.push(body); return objects.length; };
  const streamObject = (data, extra = '') => {
    const compressed = zlib.deflateSync(data);
    return addObject(Buffer.concat([
      Buffer.from(`<< /Length ${compressed.length} /Filter /FlateDecode ${extra}>>\nstream\n`, 'latin1'),
      compressed,
      Buffer.from('\nendstream', 'latin1'),
    ]));
  };

  const fontObjectIds = {};
  for (const [key, font] of Object.entries(fonts)) {
    const scale = 1000 / font.unitsPerEm;
    const fontFileId = streamObject(font.buffer, `/Length1 ${font.buffer.length} `);
    const descriptorId = addObject(`<< /Type /FontDescriptor /FontName /SP-${key} /Flags 4 /FontBBox [${font.bbox.map(v => Math.round(v * scale)).join(' ')}] /Ascent ${Math.round(font.ascender * scale)} /Descent ${Math.round(font.descender * scale)} /CapHeight 700 /StemV 80 /FontFile2 ${fontFileId} 0 R >>`);
    const used = [...font.used.entries()].sort((a, b) => a[0] - b[0]);
    const widths = used.map(([gid]) => `${gid} [${Math.round(font.widths[gid] * scale)}]`).join(' ');
    const cidFontId = addObject(`<< /Type /Font /Subtype /CIDFontType2 /BaseFont /SP-${key} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${descriptorId} 0 R /DW 600 /W [${widths}] >>`);
    const toUnicodeLines = used.map(([gid, cp]) => {
      const utf16 = Buffer.from(String.fromCodePoint(cp), 'utf16le');
      let hex = '';
      for (let i = 0; i + 1 < utf16.length; i += 2) hex += utf16.readUInt16LE(i).toString(16).padStart(4, '0');
      return `<${gid.toString(16).padStart(4, '0')}> <${hex}>`;
    });
    const cmapText = [
      '/CIDInit /ProcSet findresource begin', '12 dict begin', 'begincmap',
      '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
      '/CMapName /Adobe-Identity-UCS def', '/CMapType 2 def',
      '1 begincodespacerange', '<0000> <FFFF>', 'endcodespacerange',
      `${toUnicodeLines.length} beginbfchar`, ...toUnicodeLines, 'endbfchar',
      'endcmap', 'CMapName currentdict /CMap defineresource pop', 'end', 'end',
    ].join('\n');
    const toUnicodeId = streamObject(Buffer.from(cmapText, 'latin1'));
    fontObjectIds[key] = addObject(`<< /Type /Font /Subtype /Type0 /BaseFont /SP-${key} /Encoding /Identity-H /DescendantFonts [${cidFontId} 0 R] /ToUnicode ${toUnicodeId} 0 R >>`);
  }

  const emojiObjectIds = {};
  for (const [key, name] of emojiUsed.entries()) {
    const png = decodePng(Buffer.from(EMOJI_IMAGES[key], 'base64'));
    const smaskId = streamObject(png.alpha, `/Type /XObject /Subtype /Image /Width ${png.width} /Height ${png.height} /ColorSpace /DeviceGray /BitsPerComponent 8 `);
    emojiObjectIds[name] = streamObject(png.rgb, `/Type /XObject /Subtype /Image /Width ${png.width} /Height ${png.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /SMask ${smaskId} 0 R `);
  }

  const resources = `<< /Font << ${Object.entries(fontObjectIds).map(([k, id]) => `/${k} ${id} 0 R`).join(' ')} >> /XObject << ${Object.entries(emojiObjectIds).map(([name, id]) => `/${name} ${id} 0 R`).join(' ')} >> >>`;
  const contentIds = pages.map(pageOps => streamObject(Buffer.from(pageOps.join('\n'), 'latin1')));
  const pagesId = objects.length + pages.length + 1;
  const pageIds = contentIds.map(contentId => addObject(
    `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W} ${PAGE_H}] /Resources ${resources} /Contents ${contentId} 0 R >>`,
  ));
  addObject(`<< /Type /Pages /Kids [${pageIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  const infoId = addObject('<< /Title (STAR PARK - Relação oficial de membros) /Author (STAR PARK) /Creator (STAR PARK 7.6.5) >>');
  const catalogId = addObject(`<< /Type /Catalog /Pages ${pagesId} 0 R /PageMode /UseNone >>`);

  const chunks = [Buffer.from('%PDF-1.5\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
  let length = chunks[0].length;
  const offsets = [0];
  objects.forEach((body, i) => {
    offsets.push(length);
    const buf = Buffer.isBuffer(body) ? body : Buffer.from(body, 'latin1');
    const wrapped = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`, 'latin1'), buf, Buffer.from('\nendobj\n', 'latin1')]);
    chunks.push(wrapped);
    length += wrapped.length;
  });
  const xrefAt = length;
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  xref += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R /Info ${infoId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  chunks.push(Buffer.from(xref, 'latin1'));
  return Buffer.concat(chunks);
}
