import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(new URL('../package.json', import.meta.url)));

export const stageFixture = {
  title: 'Jornal STAR PARK',
  subtitle: 'A semana da House em números reais',
  periodStart: '2026-12-11',
  periodEnd: '2026-12-17',
  heroBrawler: {
    name: 'Rey', key: 'rey',
    modelImageUrl: 'https://cdn.brawlify.com/brawlers/model/16000110.png',
    imageUrl2: 'https://cdn.brawlhub.gg/assets/brawler-portraits/rey.webp',
  },
  chapters: [
    {
      id: 'capa', type: 'cover', kicker: 'Retrospectiva', title: 'JORNAL STAR PARK',
      description: 'A semana da House em números reais, sem inventar dado.',
      brawler: {
        name: 'Rey', key: 'rey',
        modelImageUrl: 'https://cdn.brawlify.com/brawlers/model/16000110.png',
        imageUrl2: 'https://cdn.brawlhub.gg/assets/brawler-portraits/rey.webp',
      },
      items: [
        { name: 'Edição', label: 'edição', value: 1 },
        { name: 'Membros ativos', label: 'membros ativos', value: 34 },
        { name: 'Registros observados', label: 'registros observados', value: 2726 },
        { name: 'Representantes ocupados', label: 'representantes ocupados', value: 34 },
      ],
    },
    { id: 'numeros', type: 'house-numbers', title: 'Números da House', value: 34, unit: 'membros', description: 'Base real da semana.', items: [] },
    { id: 'evolucao', type: 'house-growth', title: 'Evolução da House', value: '+3.499', unit: 'troféus', description: 'Subida observada no período.', items: [], series: [{ label: 'início', value: 22712 }, { label: 'fim', value: 26211 }] },
    {
      id: 'nome-semana', type: 'member-spotlight', kicker: 'Maior evolução', title: 'O NOME DA SEMANA',
      value: '3.499', unit: 'TROFÉUS',
      description: 'Isa saiu de 22.712 para 26.211 troféus entre 10/12/2026 e 17/12/2026, a maior evolução observada da semana.',
      // Defeito reproduzido: retrato gravado no campo de modelo. Não é corpo
      // inteiro validado; a Fatia 1 deve mostrar Fang como medalhão assumido.
      brawler: {
        name: 'Fang', key: 'fang',
        modelImageUrl: 'https://cdn.brawlhub.gg/assets/brawler-portraits/fang.webp',
        imageUrl2: 'https://cdn.brawlhub.gg/assets/brawler-portraits/fang.webp',
      },
      items: [{ name: 'Isa', value: '3.499', detail: 'maior evolução' }],
    },
  ],
};

export function loadJournalApi() {
  const code = fs.readFileSync(path.join(ROOT, 'public/journal-replay.js'), 'utf8');
  const window = { matchMedia: () => ({ matches: true }), addEventListener() {} };
  const context = vm.createContext({ window, document: { querySelectorAll: () => [], addEventListener() {}, documentElement: {} }, location: { href: 'http://localhost/' }, sessionStorage: { getItem: () => null, setItem() {} }, navigator: {}, console, setInterval, clearInterval, setTimeout, clearTimeout, structuredClone });
  vm.runInContext(code, context, { filename: 'journal-replay.js' });
  return window.StarParkJournalReplay;
}

function textLines(text, fontSize, width, factor = 0.56) {
  const chars = Math.max(1, Math.floor(width / (fontSize * factor)));
  return Math.max(1, Math.ceil(String(text || '').length / chars));
}

export function estimateLayout(chapter, width = 390, height = 693) {
  const pad = 36;
  const contentW = width - pad;
  const chrome = 150;
  const sceneH = height - chrome;
  const titleSize = Math.min(width * 0.105, sceneH * 0.062, 56);
  const valueSize = Math.min(width * 0.15, sceneH * 0.086, 80);
  const descSize = 16;
  const titleH = textLines(chapter.title, titleSize, contentW, 0.58) * titleSize * 0.98;
  const nameH = chapter.base === 'member-spotlight' ? Math.min(width * 0.11, sceneH * 0.068, 58) : 0;
  const valueH = chapter.value ? valueSize : 0;
  const descH = chapter.description ? textLines(chapter.description, descSize, contentW * 0.94, 0.52) * descSize * 1.32 + 14 : 0;
  const essentialH = 24 + titleH + nameH + valueH + descH + 48;
  const art = chapter.artKind === 'medallion'
    ? { left: width / 2 - 95, top: chrome + sceneH * 0.20, right: width / 2 + 95, bottom: chrome + sceneH * 0.20 + 218 }
    : { left: 12, top: chrome + sceneH * 0.24, right: width - 12, bottom: height - sceneH * 0.12 };
  const essentialTop = chapter.base === 'member-spotlight' ? height - 70 - essentialH : chrome;
  const essential = { left: pad / 2, top: essentialTop, right: width - pad / 2, bottom: essentialTop + essentialH };
  const overlapW = Math.max(0, Math.min(essential.right, art.right) - Math.max(essential.left, art.left));
  const overlapH = Math.max(0, Math.min(essential.bottom, art.bottom) - Math.max(essential.top, art.top));
  return {
    width, height, sceneH: Math.round(sceneH), essentialH: Math.round(essentialH),
    overflow: essentialH > sceneH, artOverlapPx2: Math.round(overlapW * overlapH),
    note: 'estimativa geométrica; measureStageDom mede retângulos reais no navegador',
  };
}

export function runHarness() {
  const api = loadJournalApi();
  const audit = api.auditStage(stageFixture, 'weekly');
  const sizes = [[360, 640], [390, 693], [390, 844], [430, 932]];
  const chapters = audit.chapters.map((chapter) => ({
    ...chapter,
    layouts: sizes.map(([w, h]) => estimateLayout(chapter, w, h)),
  }));
  const cover = chapters.find((c) => c.base === 'cover');
  const spotlight = chapters.find((c) => c.base === 'member-spotlight');
  return {
    logicalStage: audit.logicalStage,
    cover: { artKind: cover.artKind, artBrawler: cover.artBrawler, layouts: cover.layouts },
    chapter4: { artKind: spotlight.artKind, artBrawler: spotlight.artBrawler, layouts: spotlight.layouts },
    chapters,
    screenshots: 'pendente: ambiente sem navegador; aceite visual com screenshots do celular real da Zilene',
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  console.log(JSON.stringify(runHarness(), null, 2));
}
