import test from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import { buildMemberRosterPdf } from '../lib/member-roster-pdf.mjs';

// 7.6.5 — PDF bonito: identidade STAR PARK, fontes Unicode embutidas,
// nomes decorados completos e todas as informações do membro.

function extractText(pdf) {
  const latin = pdf.toString('latin1');
  const streams = new Map();
  for (const m of latin.matchAll(/(\d+) 0 obj\n<<[^>]*>>\nstream\n/g)) {
    const start = m.index + m[0].length;
    const end = latin.indexOf('\nendstream', start);
    try { streams.set(Number(m[1]), zlib.inflateSync(pdf.subarray(start, end)).toString('latin1')); } catch { /* binário */ }
  }
  // Fonte (chave do recurso) -> mapa glifo -> Unicode do seu ToUnicode.
  const fontMaps = new Map();
  for (const m of latin.matchAll(/\/BaseFont \/SP-(\w+) \/Encoding \/Identity-H \/DescendantFonts \[\d+ 0 R\] \/ToUnicode (\d+) 0 R/g)) {
    const map = new Map();
    for (const e of (streams.get(Number(m[2])) || '').matchAll(/<([0-9a-f]{4})> <([0-9a-f]+)>/g)) {
      const bytes = Buffer.from(e[2], 'hex');
      let text = '';
      for (let i = 0; i + 1 < bytes.length; i += 2) text += String.fromCharCode(bytes.readUInt16BE(i));
      map.set(e[1], text);
    }
    fontMaps.set(m[1], map);
  }
  let out = '';
  for (const stream of streams.values()) {
    let current = null;
    for (const m of stream.matchAll(/\/(\w+) [\d.]+ Tf|<([0-9a-f]+)> Tj/g)) {
      if (m[1]) { current = fontMaps.get(m[1]); continue; }
      if (!current) continue;
      for (let i = 0; i + 4 <= m[2].length; i += 4) out += current.get(m[2].slice(i, i + 4)) || '';
      out += '\n';
    }
  }
  return out;
}

const base = {
  status: 'ACTIVE', brawlerName: 'Alli', gameNickname: '𝕄𝕖𝕝𝕝𝕠 ♡',
  playerTag: 'ABC123', phone: '+55 91 90000-0000', ageRange: '15-17',
  inClub: true, clubName: 'STAR PARK ⭐', currentTrophies: 52340,
  baselineTrophies: 48120, joinedAt: '2026-11-02T12:00:00Z',
  applicationLinked: true, username: 'mello.teste', roleLabel: 'Administrador',
};

test('7.6.5 PDF com fontes embutidas e nomes decorados completos', () => {
  const pdf = buildMemberRosterPdf({
    items: [
      { ...base, id: '1', displayName: '𝒳𝓊𝓁𝒾𝒶 ★ Mello 🦇' },
      { ...base, id: '2', displayName: '𝔾𝔼ℕ𝔼ℝ𝟜𝕃 ⚡🔥', inClub: false, clubName: 'Clube Vizinho', ageRange: '18-24' },
      { ...base, id: '3', displayName: 'Ágata Çãõé 👑', status: 'SUSPENDED' },
      { ...base, id: '4', displayName: 'Ｓｏｐｈｉｉ 🌸', status: 'LEFT' },
    ],
    generatedAt: '2026-12-26T17:30:00.000Z', hiddenCount: 2, withoutPhone: 1,
  });
  assert.equal(pdf.subarray(0, 5).toString('latin1'), '%PDF-');
  const latin = pdf.toString('latin1');
  assert.match(latin, /\/FontFile2/, 'fonte embutida no PDF');
  assert.match(latin, /\/ToUnicode/, 'mapa Unicode presente');
  assert.match(latin, /\/Subtype \/Image/, 'emoji desenhado como imagem');
  const text = extractText(pdf).replace(/\s+/g, ' ');
  assert.match(text, /STAR PARK/);
  assert.match(text, /Relação oficial de membros/);
  assert.match(text, /𝒳/, 'letra estilizada 𝒳 preservada');
  assert.match(text, /𝕄/, 'letra vazada 𝕄 preservada');
  assert.match(text, /★/, 'estrela preservada');
  assert.match(text, /♡/, 'coração vazado preservado');
  assert.match(text, /Ágata Çãõé/, 'acentos preservados');
  assert.match(text, /Sophii/, 'forma larga vira letra comum, não some');
});

test('7.6.5 PDF com todas as informações do membro', () => {
  const pdf = buildMemberRosterPdf({
    items: [{ ...base, id: '1', displayName: 'Pessoa Teste' }],
    generatedAt: '2026-12-26T17:30:00.000Z', hiddenCount: 3, withoutPhone: 0,
  });
  const text = extractText(pdf).replace(/\s+/g, ' ');
  for (const trecho of [
    'MEMBROS ATIVOS (1)', 'Brawler representante: Alli', 'Nickname no jogo:',
    'Tag: #ABC123', 'Telefone: +55 91 90000-0000', 'Faixa etária: 15-17',
    'Clube da casa:', 'Sim — STAR PARK', 'Troféus atuais: 52.340',
    'Baseline (entrada): 48.120', 'Entrou em: 02/11/2026',
    'Candidatura vinculada: Sim', 'Conta: @mello.teste', 'Cargo: Administrador',
    '1 no clube da casa', '3 ocultos fora', 'Documento interno', 'Página 1 de',
  ]) {
    assert.ok(text.includes(trecho), `PDF contém "${trecho}"`);
  }
});

test('7.6.5 PDF fora do clube e sem dados não inventa informação', () => {
  const pdf = buildMemberRosterPdf({
    items: [{
      id: '9', displayName: 'Sem Dados', status: 'ACTIVE', brawlerName: null,
      gameNickname: null, playerTag: null, phone: null, ageRange: null,
      inClub: false, clubName: null, currentTrophies: null,
      baselineTrophies: null, joinedAt: null, applicationLinked: false,
      username: null, roleLabel: 'Membro',
    }],
    generatedAt: '2026-12-26T17:30:00.000Z', hiddenCount: 0, withoutPhone: 1,
  });
  const text = extractText(pdf).replace(/\s+/g, ' ');
  assert.match(text, /Clube da casa:.*Não/);
  assert.match(text, /Faixa etária: Não informada/);
  assert.match(text, /Telefone: Não cadastrado/);
  assert.match(text, /Sem conta vinculada/);
});
