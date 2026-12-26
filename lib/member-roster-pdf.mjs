// 7.6.3 — PDF da relação completa de membros (Conferência do grupo).
// Gerador simples, sem biblioteca: PDF A4 com fontes padrão (Helvetica),
// texto em WinAnsi (acentos do português funcionam; emoji é removido).
// A Zilene pediu PDF de verdade para baixar, em vez de texto copiado.

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 42;
const COLUMNS = [
  { key: 'index', title: '#', x: MARGIN, width: 26 },
  { key: 'displayName', title: 'Nome', x: MARGIN + 26, width: 150 },
  { key: 'brawlerName', title: 'Brawler', x: MARGIN + 176, width: 92 },
  { key: 'gameNickname', title: 'Nickname', x: MARGIN + 268, width: 118 },
  { key: 'phone', title: 'Telefone', x: MARGIN + 386, width: 125 },
];

function pdfText(value) {
  return String(value ?? '')
    .replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function fitText(value, width, fontSize) {
  const text = String(value ?? '').replace(/[^\u0020-\u007e\u00a0-\u00ff]/g, '').trim() || '—';
  const maxChars = Math.max(4, Math.floor(width / (fontSize * 0.52)));
  return text.length > maxChars ? `${text.slice(0, maxChars - 1)}…`.replace('…', '...') : text;
}

export function buildMemberRosterPdf({ items = [], generatedAt = new Date().toISOString(), hiddenCount = 0, withoutPhone = 0 } = {}) {
  const stamp = new Intl.DateTimeFormat('pt-BR', {
    dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Fortaleza',
  }).format(new Date(generatedAt));
  const groups = [
    { status: 'ACTIVE', title: 'MEMBROS ATIVOS' },
    { status: 'SUSPENDED', title: 'MEMBROS SUSPENSOS' },
    { status: 'LEFT', title: 'PARTICIPAÇÃO ENCERRADA' },
  ];
  const counts = Object.fromEntries(groups.map(g => [g.status, items.filter(i => i.status === g.status).length]));

  const pages = [];
  let lines = [];
  let y = 0;
  const newPage = () => { lines = []; pages.push(lines); y = PAGE_HEIGHT - MARGIN; };
  const text = (value, x, size = 10, bold = false) => {
    lines.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${pdfText(value)}) Tj ET`);
  };
  const rule = () => {
    lines.push(`0.75 g ${MARGIN} ${(y + 4).toFixed(1)} m ${(PAGE_WIDTH - MARGIN).toFixed(1)} ${(y + 4).toFixed(1)} l S 0 g`);
  };
  const ensureSpace = (needed) => { if (y - needed < MARGIN + 18) { newPage(); header(); } };
  function header() {
    text('STAR PARK', MARGIN, 20, true); y -= 24;
    text('Relação oficial de membros', MARGIN, 13, true); y -= 17;
    text(`Gerada em: ${stamp} (horário de Fortaleza)`, MARGIN, 10); y -= 14;
    text(`${items.length} registros: ${counts.ACTIVE} ativos, ${counts.SUSPENDED} suspensos, ${counts.LEFT} com participação encerrada.`, MARGIN, 10); y -= 14;
    if (hiddenCount) { text(`${hiddenCount} registro(s) oculto(s) não entram nesta relação.`, MARGIN, 10); y -= 14; }
    if (withoutPhone) { text(`Atenção: ${withoutPhone} registro(s) sem telefone cadastrado.`, MARGIN, 10); y -= 14; }
    y -= 6; rule(); y -= 10;
  }
  function tableHead() {
    ensureSpace(30);
    for (const col of COLUMNS) text(col.title, col.x, 9, true);
    y -= 6; rule(); y -= 14;
  }

  newPage();
  header();
  for (const group of groups) {
    const selected = items.filter(i => i.status === group.status)
      .slice().sort((a, b) => String(a.displayName || '').localeCompare(String(b.displayName || ''), 'pt-BR'));
    ensureSpace(52);
    y -= 8;
    text(`${group.title} (${selected.length})`, MARGIN, 12, true); y -= 18;
    if (!selected.length) { text('Nenhum membro nesta situação.', MARGIN, 10); y -= 16; continue; }
    tableHead();
    selected.forEach((item, index) => {
      ensureSpace(18);
      const row = {
        index: String(index + 1),
        displayName: item.displayName || 'Nome não informado',
        brawlerName: item.brawlerName || 'Não informado',
        gameNickname: item.gameNickname || 'Ainda não sincronizado',
        phone: item.phone || 'Não cadastrado',
      };
      for (const col of COLUMNS) text(fitText(row[col.key], col.width - 6, 9.5), col.x, 9.5);
      y -= 15;
    });
    y -= 6;
  }
  ensureSpace(30);
  y -= 8; rule(); y -= 14;
  text('STAR PARK - DOCUMENTO INTERNO - CONFERÊNCIA DE MEMBROS', MARGIN, 9, true);

  // Rodapé com número de página.
  pages.forEach((pageLines, i) => {
    pageLines.push(`BT /F1 9 Tf ${MARGIN} ${(MARGIN - 16).toFixed(1)} Td (${pdfText(`Página ${i + 1} de ${pages.length}`)}) Tj ET`);
  });

  const objects = [];
  const addObject = (body) => { objects.push(body); return objects.length; };
  const fontRegular = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const fontBold = addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
  const pageObjectIds = [];
  const contentObjectIds = pages.map(pageLines => {
    const stream = pageLines.join('\n');
    return addObject(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
  });
  const pagesId = objects.length + pages.length + 1;
  pages.forEach((_, i) => {
    pageObjectIds.push(addObject(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 ${fontRegular} 0 R /F2 ${fontBold} 0 R >> >> /Contents ${contentObjectIds[i]} 0 R >>`));
  });
  addObject(`<< /Type /Pages /Kids [${pageObjectIds.map(id => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  const catalogId = addObject(`<< /Type /Catalog /Pages ${pagesId} 0 R >>`);

  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefAt = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i++) pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}
