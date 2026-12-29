// Gera public/banco-imagens.json (catálogo compacto de TODAS as categorias)
// a partir do catalogo.json do mega pack.
// Uso: node scripts/build-banco-imagens-catalog.mjs <catalogo.json do pack>
// As imagens NÃO entram no repositório: o catálogo só guarda nome + caminho
// relativo; a base (onde as imagens moram) fica no campo "base":
// hospedagem publicada e conferida em https://star-park-imagens.pages.dev/
// Habilidades com/sem moldura são o mesmo item em dois arquivos: o catálogo
// guarda uma entrada por habilidade (prefere sem moldura) e o total de
// imagens continua contado em totals.habilidades.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = process.argv[2];
if (!source) { console.error('Informe o caminho do catalogo.json do mega pack.'); process.exit(1); }
const pack = JSON.parse(fs.readFileSync(source, 'utf8'));
const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/brawlers.json'), 'utf8'));

const brawlers = {};
for (const item of roster) brawlers[item.key] = { m: [], s: [], p: [], h: [], r: [] };
const totals = { principais: 0, skins: 0, pins: 0, habilidades: 0, habilidadesUnicas: 0, prestigio: 0, total: 0 };
const habilidadePorChave = new Map();

for (const img of pack.imagens) {
  if (/lightyear/i.test(img.brawler) || /lightyear/i.test(img.slug)) continue; // apagado permanente
  const entry = brawlers[img.slug];
  if (!entry) { console.error(`Slug fora do roster: ${img.slug}`); process.exit(1); }
  const file = img.arquivo.split('/').pop();
  if (!/^[a-z0-9-]+\.webp$/i.test(file)) { console.error(`Arquivo inesperado: ${img.arquivo}`); process.exit(1); }
  totals.total++;
  if (img.categoria === 'principais') {
    entry.m.push(img.forma);
    totals.principais++;
  } else if (img.categoria === 'skins') {
    const label = /default$/i.test(img.rotulo) ? 'Padrão' : img.rotulo.replace(/\\n/g, ' ');
    entry.s.push([label, file]);
    totals.skins++;
  } else if (img.categoria === 'pins') {
    entry.p.push(Number(file.match(/pin-(\d+)\.webp$/)[1]));
    totals.pins++;
  } else if (img.categoria === 'habilidades') {
    totals.habilidades++;
    const chave = `${img.slug}|${img.forma}|${img.rotulo}`;
    const atual = habilidadePorChave.get(chave);
    if (!atual || /sem-moldura\.webp$/i.test(file)) {
      habilidadePorChave.set(chave, [img.forma, img.rotulo.replace(/\\n/g, ' '), file]);
    }
  } else if (img.categoria === 'prestigio') {
    entry.r.push(Number(img.forma.match(/(\d+)$/)[1]));
    totals.prestigio++;
  } else {
    console.error(`Categoria desconhecida: ${img.categoria}`); process.exit(1);
  }
}
for (const [chave, habilidade] of habilidadePorChave) {
  brawlers[chave.split('|')[0]].h.push(habilidade);
  totals.habilidadesUnicas++;
}
const ordemForma = ['corpo-inteiro', 'arte-grande', 'arte-quadrada', 'retrato-largo', 'retrato-largo-2', 'retrato-hub', 'com-moldura', 'sem-moldura', 'pin-padrao', 'skin-padrao-quadrada', 'arte-extra'];
const ordemHabilidade = { acessorio: 0, 'poder-de-estrela': 1, hipercarga: 2 };
for (const entry of Object.values(brawlers)) {
  entry.m.sort((a, b) => ordemForma.indexOf(a) - ordemForma.indexOf(b));
  entry.s.sort((a, b) => (a[0] === 'Padrão' ? -1 : b[0] === 'Padrão' ? 1 : a[0].localeCompare(b[0], 'pt-BR')));
  entry.p.sort((a, b) => a - b);
  entry.h.sort((a, b) => ordemHabilidade[a[0]] - ordemHabilidade[b[0]] || a[1].localeCompare(b[1], 'pt-BR'));
  entry.r.sort((a, b) => a - b);
}
const catalog = { v: '7.7.6', base: 'https://star-park-imagens.pages.dev/', totals, brawlers };
const out = path.join(ROOT, 'public/banco-imagens.json');
fs.writeFileSync(out, JSON.stringify(catalog));
console.log(`banco-imagens.json: ${totals.total} imagens (${totals.principais} principais, ${totals.skins} skins, ${totals.pins} pins, ${totals.habilidades} habilidades/${totals.habilidadesUnicas} únicas, ${totals.prestigio} prestígio), ${Object.keys(brawlers).length} Brawlers, ${fs.statSync(out).size} bytes`);
