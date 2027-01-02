'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { certifiedWorkYearRange } = require('./periods');
const { hasReliableWorkCert } = require('./controleur');

const reliable = (author, key, value) => value === 'fiable' || value === 'admin' || hasReliableWorkCert(author, { [key]: value });
const author = {
  works: ['Ancien', 'Récent', 'Sans date', 'Non certifiée'],
  workYears: { Ancien: '1920', Récent: '1999', 'Sans date': null },
  workCert: { ancien: 'wd', recent: 'ol', 'sans date': 'wd', 'non certifiee': 'llm', orpheline: 'wd' }
};
assert.deepStrictEqual(certifiedWorkYearRange(author, author.workCert, reliable), { min: 1920, max: 1999 });
const invalidBnf = {
  works: ['Poème'],
  workYears: { 'Poème': '1950' },
  workCert: { poeme: 'bnf' },
  workCertTrace: { poeme: { sourceCode: 'bnf', verdict: 'poetic', proofType: 'dewey' } }
};
assert.deepStrictEqual(certifiedWorkYearRange(invalidBnf, invalidBnf.workCert, reliable), { min: null, max: null });
invalidBnf.workCertTrace.poeme.proofType = 'subject';
assert.deepStrictEqual(certifiedWorkYearRange(invalidBnf, invalidBnf.workCert, reliable), { min: 1950, max: 1950 });

const apk = fs.readFileSync(path.join(__dirname, '..', '..', 'poesie-xxe', 'index.html'), 'utf8');
const normalizeStart = apk.indexOf('function collectionArray');
const normalizeEnd = apk.indexOf('function authorCompleteness', normalizeStart);
assert.ok(normalizeStart >= 0 && normalizeEnd > normalizeStart);
const normalizeContext = {
  db: { authors: [{
    id: 'malformed', status: 'library', works: { 0: 'Oeuvre' }, manualWorks: { Manuel: true },
    owned: { Oeuvre: true }, natQids: { Q142: 'France' }, natQid: ['Q142'], workCert: 'invalide'
  }, { id: 'normal', status: 'library' }] }
};
vm.createContext(normalizeContext);
vm.runInContext(apk.slice(normalizeStart, normalizeEnd) + '\nthis.normalized = normalizeDb(db);', normalizeContext);
const normalized = normalizeContext.normalized.authors[0];
assert.deepStrictEqual(Array.from(normalized.works), ['Oeuvre']);
assert.deepStrictEqual(Array.from(normalized.manualWorks), ['Manuel']);
assert.deepStrictEqual(Array.from(normalized.owned), ['Oeuvre']);
assert.deepStrictEqual(Array.from(normalized.natQids), ['Q142']);
assert.strictEqual(normalized.natQid, 'Q142');
assert.strictEqual(Object.keys(normalized.workCert).length, 0);
assert.strictEqual(Object.prototype.hasOwnProperty.call(normalizeContext.normalized.authors[1], 'works'), false);

const workStart = apk.indexOf('function normWorkKey');
const workEnd = apk.indexOf('function authorCertified', workStart);
assert.ok(workStart >= 0 && workEnd > workStart);
const workContext = { console };
vm.createContext(workContext);
vm.runInContext(apk.slice(workStart, workEnd) + '\nthis.range = workDateRangeLabel(author);', Object.assign(workContext, {
  author: {
    works: ['Ancien', 'Récent', 'Non certifiée'],
    workYears: { Ancien: '1920', Récent: '1999' },
    workCert: { ancien: 'wd', recent: 'ol', 'non certifiee': 'llm' }
  }
}));
assert.strictEqual(workContext.range, '1920 – 1999');

const revueStart = apk.indexOf('function revueYear');
const revueEnd = apk.indexOf('/* ================= Service worker', revueStart);
assert.ok(revueStart >= 0 && revueEnd > revueStart);
let saves = 0;
const elements = {};
const revueContext = {
  console, URL, encodeURIComponent,
  db: { authors: [], revueIssues: {}, revueOwned: {}, revueBios: {} },
  revueCatalogRows: [], revueCatalogLocalRows: [], revueCatalogLoaded: true, revueCatalogSource: 'test',
  save: () => { saves += 1; },
  toast: () => {},
  $: id => elements[id] || null,
  esc: value => String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'),
  safeUrl: value => /^https?:\/\//i.test(String(value || '')) ? String(value) : '',
  fetch: async () => { throw new Error('réseau non attendu'); }
};
vm.createContext(revueContext);
vm.runInContext(apk.slice(revueStart, revueEnd), revueContext);
const revue = { qid: 'Q1', titre: 'Revue test', issues: [{ title: 'Numéro un', year: '1950' }] };
let issues = revueContext.revueIssues(revue);
assert.strictEqual(issues.length, 1);
assert.strictEqual(issues[0].owned, false);
revueContext.setRevueIssueOwned('Q1', issues[0].key, true);
issues = revueContext.revueIssues(revue);
assert.strictEqual(issues[0].owned, true);
revueContext.addRevueIssue('Q1', 'Numéro deux, 1951', '');
issues = revueContext.revueIssues(revue);
assert.strictEqual(issues.length, 2);
assert.strictEqual(issues[1].title, 'Numéro deux');
assert.strictEqual(issues[1].year, '1951');
assert.strictEqual(issues[0].owned, true);
assert.ok(saves >= 2);
revueContext.addRevueIssue('Q1', 'Numéro deux, 1951', '');
assert.strictEqual(revueContext.revueIssues(revue).length, 2);
const merged = revueContext.mergeRevuePersonalData({ authors: [], revueOwned: { Q2: ['remote'] }, revueIssues: {}, revueBios: {} });
assert.strictEqual(merged.revueOwned.Q1.length, 1);
assert.strictEqual(merged.revueOwned.Q2[0], 'remote');

assert.ok(apk.includes('mselState.pays.has(x.q)'));
assert.ok(apk.includes('data-tab="owned"'));
assert.ok(apk.includes('id="revue-detail"'));
assert.ok(!apk.includes("? 'AR' : 'FR'"));
assert.ok(apk.includes("const APP_VERSION = 'v100';"));

console.log('Tests de la bibliothèque, des revues et des possessions : OK');
