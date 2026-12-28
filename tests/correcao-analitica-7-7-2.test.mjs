import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

// 7.7.2 — regressão do erro ao vivo da 7.7.1: toast repetido
// "normalizeRankingName is not defined", painéis em "Aguardando os
// dados da House…". A remoção dos Rankings antigos apagou a definição
// de normalizeRankingName, mas findRosterBrawler (painéis, retratos e
// pódio da Analítica) continuou chamando ela. Este teste executa as
// duas funções reais extraídas do app.js: se a definição sumir de
// novo, ele quebra aqui, não no celular da Zilene.
const read = path => fs.readFile(new URL(path, import.meta.url), 'utf8');

function extractFunction(source, name) {
  const start = source.indexOf(`function ${name}(`);
  assert.notEqual(start, -1, `function ${name} precisa existir em public/app.js`);
  let depth = 0;
  for (let i = source.indexOf('{', start); i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}' && --depth === 0) return source.slice(start, i + 1);
  }
  throw new Error(`function ${name} sem fechamento`);
}

test('7.7.2 findRosterBrawler roda sem ReferenceError e acha Brawler por nome/chave', async () => {
  const app = await read('../public/app.js');
  const roster = [
    { name: 'Piper', key: 'piper' },
    { name: '8-Bit', key: '8-bit' },
    { name: 'El Primo', key: 'el-primo' },
  ];
  const factory = new Function('roster', `
    ${extractFunction(app, 'normalizeRankingName')}
    ${extractFunction(app, 'findRosterBrawler')}
    return { normalizeRankingName, findRosterBrawler };
  `);
  const { normalizeRankingName, findRosterBrawler } = factory(roster);
  assert.equal(normalizeRankingName('Él Prímo!'), 'elprimo');
  assert.equal(findRosterBrawler('PIPER')?.key, 'piper');
  assert.equal(findRosterBrawler('el-primo')?.name, 'El Primo');
  assert.equal(findRosterBrawler('8 Bit')?.key, '8-bit');
  assert.equal(findRosterBrawler(''), null);
  assert.equal(findRosterBrawler(null), null);
  assert.equal(findRosterBrawler('Inexistente'), null);
});

test('7.7.2 Analítica pública carrega pelo endpoint público e áreas antigas seguem fora', async () => {
  const [app, html] = await Promise.all([read('../public/app.js'), read('../public/index.html')]);
  assert.match(app, /\/api\/public\/analytics/);
  assert.match(html, /id="page-analytics"/);
  assert.doesNotMatch(html, /id="page-rankings"/);
  assert.doesNotMatch(html, /id="page-statistics"/);
  // nenhuma referência às rotinas removidas com as áreas antigas
  assert.doesNotMatch(app, /\brenderRankings\(|\brenderStatistics\(|\brenderBars\(/);
});
