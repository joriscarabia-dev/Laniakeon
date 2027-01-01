'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const {
  WIKIDATA_QUERY,
  normalizeRevue,
  isTwentiethRevue,
  filterRevues,
  fetchWikidataRevues,
  searchRevues,
  loadFallbackRevues,
  fetchRevueBio,
  wikipediaApiUrl,
  normText
} = require('./revues');
const { decouvrirRevues, parseArgs } = require('./certificateur');

async function main() {
  const cheval = {
    item: { value: 'http://www.wikidata.org/entity/Q2962920' },
    label: { value: "Cheval d'attaque" },
    inception: { value: '+1968-00-00T00:00:00Z' },
    desc: { value: 'revue poétique' }
  };
  const normalized = normalizeRevue(cheval);
  assert.strictEqual(normalized.qid, 'Q2962920');
  assert.strictEqual(normalized.inception, 1968);
  assert.strictEqual(normalized.source, 'Wikidata');
  assert.strictEqual(isTwentiethRevue(cheval), true);
  assert.strictEqual(isTwentiethRevue({ qid: 'Q1', titre: 'Tardive', inception: 2001 }), false);
  assert.strictEqual(isTwentiethRevue({ qid: 'Q2', titre: 'Ancienne', inception: 1800, fin: 1900 }), false);
  assert.strictEqual(isTwentiethRevue({ qid: 'Q3', titre: 'Sans date' }), false);

  const rows = [
    cheval,
    cheval,
    { qid: 'Q17586486', titre: 'Vers et Prose', inception: 1905, description: 'revue de poésie française' },
    { qid: 'Q15766654', titre: 'Beloit Poetry Journal', inception: 1950 },
    { qid: 'Q7207482', titre: 'Poetry', inception: 1912 },
    { qid: 'Q95487370', titre: 'Message', inception: 1965, description: 'revue poétique française' },
    { qid: 'Q6301766', titre: 'Jubilat', inception: 2000 },
    { qid: 'Q1', titre: 'Invalide', inception: 2100 },
    { qid: '', titre: 'Sans QID', inception: 1950 },
    { qid: 'Q9', titre: '', inception: 1950 }
  ];
  const filtered = filterRevues(rows);
  assert.strictEqual(filtered.length, 6);
  assert.strictEqual(new Set(filtered.map((r) => r.qid)).size, 6);
  assert.strictEqual(filterRevues(rows, { q: 'poesie' }).length >= 2, true);
  assert.strictEqual(filterRevues(rows, { q: 'message' })[0].qid, 'Q95487370');
  assert.strictEqual(normText('Poésie française'), 'poesie francaise');

  let requestedUrl = '';
  const simulated = await fetchWikidataRevues({
    apiJSON: async (url) => {
      requestedUrl = url;
      return { results: { bindings: [cheval] } };
    }
  });
  assert.strictEqual(simulated.length, 1);
  assert.ok(requestedUrl.startsWith('https://query.wikidata.org/sparql?'));
  assert.ok(decodeURIComponent(requestedUrl).includes('LIMIT 1000'));
  assert.ok(WIKIDATA_QUERY.includes('wd:Q1368848'));
  assert.ok(WIKIDATA_QUERY.includes('YEAR(?inception) <= 2000'));

  const fromRows = await searchRevues({ rows: [cheval, cheval] });
  assert.strictEqual(fromRows.length, 1);

  let researcherRows = null;
  const discovered = await decouvrirRevues({ revueRows: rows, onRevues: (value) => { researcherRows = value; } });
  assert.strictEqual(discovered.length, 6);
  assert.strictEqual(researcherRows.length, 6);
  assert.strictEqual(parseArgs(['node', 'x', '--revues']).revues, true);
  assert.strictEqual(parseArgs(['node', 'x', '--revues', '--sans-revues']).revues, false);

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-revues-'));
  const file = path.join(dir, 'revues.json');
  fs.writeFileSync(file, JSON.stringify({ revues: [cheval, { qid: 'Q17586486', titre: 'Vers et Prose', inception: 1905 }] }));
  const fallback = loadFallbackRevues(file);
  assert.strictEqual(fallback.length, 2);
  assert.ok(/^https?:\/\//.test(normalizeRevue(fallback[0]).url));
  fs.rmSync(dir, { recursive: true, force: true });

  const bioRevue = { qid: 'Q1', titre: 'Revue Test', description: 'Description de repli', wikiUrl: 'https://fr.wikipedia.org/wiki/Revue_Test' };
  assert.ok(decodeURIComponent(wikipediaApiUrl(bioRevue.wikiUrl)).includes('titles=Revue Test'));
  assert.strictEqual(await fetchRevueBio({ description: 'Sans lien' }), 'Sans lien');
  assert.strictEqual(await fetchRevueBio(bioRevue, { apiJSON: async () => ({ query: { pages: { 1: { extract: 'Biographie intégrée de la revue.' } } } }) }), 'Biographie intégrée de la revue.');
  assert.strictEqual(await fetchRevueBio(bioRevue, { apiJSON: async () => { throw new Error('hors ligne'); } }), 'Description de repli');

  const apk = fs.readFileSync(path.join(__dirname, '..', '..', 'poesie-xxe', 'index.html'), 'utf8');
  const pwaStart = apk.indexOf('const REVUE_SPARQL');
  const pwaEnd = apk.indexOf('/* ================= Service worker', pwaStart);
  assert.ok(pwaStart >= 0 && pwaEnd > pwaStart);
  const catalogData = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'poesie-xxe', 'data', 'revues.json'), 'utf8'));
  const elements = {
    'in-revue-search': { value: '', addEventListener() {} },
    'revue-status': { textContent: '' },
    'revue-list': { innerHTML: '' },
    'btn-revue-search': { addEventListener() {} },
    'btn-revue-wikidata': { addEventListener() {} }
  };
  let pwaMode = 'local';
  const pwaContext = {
    console, URL, encodeURIComponent,
    $: (id) => elements[id] || null,
    esc: (value) => String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
    safeUrl: (value) => /^https?:\/\//i.test(String(value || '')) ? String(value) : '',
    fetch: async (url) => {
      if (String(url).includes('query.wikidata.org')) {
        if (pwaMode === 'fail') throw new Error('hors ligne');
        return { ok: true, json: async () => ({ results: { bindings: [
          { item: { value: 'http://www.wikidata.org/entity/Q2962920' }, label: { value: "Cheval d'attaque" }, inception: { value: '+1968-00-00T00:00:00Z' } },
          { item: { value: 'http://www.wikidata.org/entity/Q2962920' }, label: { value: "Cheval d attaque" }, inception: { value: '+1968-00-00T00:00:00Z' } },
          { item: { value: 'http://www.wikidata.org/entity/Q17586486' }, label: { value: 'Vers et Prose' }, inception: { value: '+1905-00-00T00:00:00Z' } },
          { item: { value: 'http://www.wikidata.org/entity/Q999999' }, label: { value: 'Revue en ligne' }, inception: { value: '+1950-00-00T00:00:00Z' } }
        ] } }) };
      }
      return { ok: true, json: async () => catalogData };
    }
  };
  vm.createContext(pwaContext);
  vm.runInContext(apk.slice(pwaStart, pwaEnd), pwaContext);
  await pwaContext.loadRevues(false);
  assert.ok(elements['revue-status'].textContent.startsWith(catalogData.revues.length + ' revue(s)'));
  elements['in-revue-search'].value = 'message';
  await pwaContext.loadRevues(false);
  assert.ok(elements['revue-list'].innerHTML.includes('Message'));
  assert.ok(!elements['revue-list'].innerHTML.includes('Cheval d'));
  elements['in-revue-search'].value = '';
  pwaMode = 'wikidata';
  await pwaContext.loadRevues(true);
  assert.ok(elements['revue-status'].textContent.includes('Wikidata'));
  assert.ok(!elements['revue-list'].innerHTML.includes('Wikidata ↗'));
  assert.ok(!elements['revue-list'].innerHTML.includes('Wikipédia ↗'));
  assert.strictEqual((elements['revue-list'].innerHTML.match(/data-revue-open=/g) || []).length, catalogData.revues.length + 1);
  assert.ok(elements['revue-list'].innerHTML.includes('Action poétique'));
  assert.ok(elements['revue-list'].innerHTML.includes('Revue en ligne'));
  await pwaContext.loadRevues(true);
  assert.ok(!elements['revue-list'].innerHTML.includes('Wikidata ↗'));
  assert.strictEqual((elements['revue-list'].innerHTML.match(/data-revue-open=/g) || []).length, catalogData.revues.length + 1);
  pwaMode = 'fail';
  await pwaContext.loadRevues(true);
  assert.ok(elements['revue-status'].textContent.includes('catalogue de secours'));
  assert.ok(elements['revue-list'].innerHTML.includes('Cheval d'));

  const desktopPage = require('./interface-page');
  const interfaceSource = fs.readFileSync(path.join(__dirname, 'interface.js'), 'utf8');
  assert.ok(desktopPage.includes('id="tabbtn-revues"'));
  assert.ok(desktopPage.includes('data-revue-qid'));
  assert.ok(desktopPage.includes('data-revue-open'));
  assert.ok(!desktopPage.includes('Wikidata ↗'));
  assert.ok(desktopPage.includes('data-revue-key'));
  assert.ok(desktopPage.includes('async function doRevue'));
  assert.ok(desktopPage.includes('id="tabbtn-owned"'));
  assert.ok(desktopPage.includes('async function doOwned'));
  assert.ok(desktopPage.includes('revues: true'));
  assert.ok(interfaceSource.includes("u.pathname === '/api/revues'"));
  assert.ok(interfaceSource.includes('local.rows.concat(rows)'));
  assert.ok(interfaceSource.includes("args.push('--revues')"));
  assert.ok(apk.includes('id="view-revues"'));
  assert.ok(apk.includes('data-tab="revues"'));
  assert.ok(apk.includes('id="in-revue-search"'));
  assert.ok(apk.includes("const APP_VERSION = 'v98';"));
  const sw = fs.readFileSync(path.join(__dirname, '..', '..', 'poesie-xxe', 'sw.js'), 'utf8');
  assert.ok(sw.includes("poetes-xxe-v98"));
  assert.ok(sw.includes("'./data/revues.json'"));

  console.log('Tests des revues : OK');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
