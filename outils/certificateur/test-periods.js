'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  periodOfYear, getWorkYear, getWorkPeriod, findWorkCert, syncWorkYears, countCertifiedByPeriod, authorPeriod, authorHasPeriod,
  centuryOfYear, authorCenturies, authorCentury, authorHasCentury
} = require('./periods');
const { applyCertification, authorCertStatus, repairBase } = require('./certificateur');
const { secondControl } = require('./controleur');
const { integrateCertified } = require('./pipeline');

assert.strictEqual(periodOfYear(2000), 'xxe');
assert.strictEqual(periodOfYear(2001), 'xxi');
assert.strictEqual(periodOfYear(null), 'inconnu');
assert.strictEqual(periodOfYear(''), 'inconnu');
assert.strictEqual(centuryOfYear(2000), 20);
assert.strictEqual(centuryOfYear(2001), 21);
assert.strictEqual(centuryOfYear(1900), 19);
const datedCoulon = { birth: 1990, works: ['Les Ronces', 'Œuvre sans date'], workYears: { 'Les Ronces': 2018 } };
assert.deepStrictEqual(authorCenturies(datedCoulon), [21]);
assert.strictEqual(authorCentury(datedCoulon), 21);
assert.strictEqual(authorHasCentury(datedCoulon, 20), false);
assert.strictEqual(authorHasCentury(datedCoulon, 21), true);
const mixedCenturies = { birth: 1950, works: ['Recueil ancien', 'Les Ronces'], workYears: { 'Recueil ancien': 1980, 'Les Ronces': 2018 } };
assert.deepStrictEqual(authorCenturies(mixedCenturies), [20, 21]);
assert.strictEqual(authorHasCentury(mixedCenturies, 20), true);
assert.strictEqual(authorHasCentury(mixedCenturies, 21), true);
const birthFallback = { birth: 1950, works: ['Œuvre sans date'], workYears: {} };
assert.deepStrictEqual(authorCenturies(birthFallback), [20]);
const lifeRange = { birth: 1850, death: 1950, works: [], workYears: {} };
assert.deepStrictEqual(authorCenturies(lifeRange), [19, 20]);
const undated = { works: ['Œuvre sans date'], workYears: {} };
assert.deepStrictEqual(authorCenturies(undated), []);
assert.strictEqual(authorHasCentury(undated, 20), false);
assert.strictEqual(authorHasCentury(undated, 20, true), true);
const aliases = { works: ['Les Ronces'], workYears: { ronces: 2018 }, workCertTrace: {} };
assert.strictEqual(getWorkYear(aliases, 'LES  RONCES'), 2018);
const traceAlias = { works: ['Les Ronces'], workYears: {}, workCertTrace: { 'Les Ronces': { year: 2018 } } };
assert.strictEqual(getWorkYear(traceAlias, 'ronces'), 2018);
const protectedWork = { works: [], manualWorks: ['Recueil manuel'], workYears: { 'recueil manuel': 1999 }, workCert: { 'recueil manuel': 'fiable' } };
assert.strictEqual(getWorkPeriod(protectedWork, 'Recueil manuel'), 'xxe');
assert.strictEqual(countCertifiedByPeriod(protectedWork, protectedWork.workCert, 'xxe', () => true), 1);
const variant = { works: ['Les Ronces'], workYears: {}, workCertTrace: { ronces: { sourceCode: 'wd' } } };
syncWorkYears(variant, [{ title: 'Ronces', year: 2018 }]);
assert.strictEqual(getWorkYear(variant, 'Les Ronces'), 2018);
assert.strictEqual(variant.workCertTrace.ronces.year, 2018);

const coulon = {
  fullName: 'Cécile Coulon',
  works: ['Trois Saisons d’orage', 'Une bête au paradis', 'Les Ronces'],
  workCert: { ronces: 'wd' },
  workCertTrace: { ronces: { source: 'Wikidata', sourceCode: 'wd', verdict: 'poetic', proofType: 'source' } },
  authorCert: { status: 'certifie' }
};
const coulonResult = applyCertification(coulon, [
  { title: 'Les Ronces', verdict: 'poetic', src: 'Wikidata', year: 2018 }
], null, {});
assert.strictEqual(coulonResult.cert.ronces, 'wd');
assert.strictEqual(coulon.workYears['Les Ronces'], 2018);
assert.strictEqual(getWorkYear(coulon, 'ronces'), 2018);
assert.strictEqual(getWorkPeriod(coulon, 'Les Ronces'), 'xxi');
assert.strictEqual(getWorkPeriod(coulon, 'ronces'), 'xxi');
assert.strictEqual(countCertifiedByPeriod(coulon, coulonResult.cert, null, (a, key, value) => value === 'wd'), 1);
assert.strictEqual(countCertifiedByPeriod(coulon, coulonResult.cert, 'xxe', (a, key, value) => value === 'wd'), 0);
assert.strictEqual(countCertifiedByPeriod(coulon, coulonResult.cert, 'xxi', (a, key, value) => value === 'wd'), 1);
assert.strictEqual(authorPeriod(coulon), 'xxi');
assert.strictEqual(authorCertStatus(coulon, coulonResult.cert).status, 'certifie');

const mixed = {
  works: ['Recueil du XXe', 'Les Ronces', 'Œuvre sans date'],
  workYears: { 'Recueil du XXe': 1999, 'Les Ronces': 2018 },
  workCert: { 'recueil du xxe': 'wd', ronces: 'wd', 'oeuvre sans date': 'wd' },
  workCertTrace: {
    'recueil du xxe': { sourceCode: 'wd', verdict: 'poetic' },
    ronces: { sourceCode: 'wd', verdict: 'poetic' },
    'oeuvre sans date': { sourceCode: 'wd', verdict: 'poetic' }
  }
};
assert.strictEqual(authorPeriod(mixed), 'mixte');
assert.strictEqual(authorHasPeriod(mixed, 'xxe'), true);
assert.strictEqual(authorHasPeriod(mixed, 'xxi'), true);
assert.strictEqual(getWorkPeriod(mixed, 'Œuvre sans date'), 'inconnu');
assert.strictEqual(countCertifiedByPeriod(mixed, mixed.workCert, 'inconnu', (a, key, value) => value === 'wd'), 1);
assert.strictEqual(authorCertStatus(mixed, mixed.workCert).status, 'certifie');

const certAliases = {
  works: ['L’Écriture poétique chinoise', 'Les Ronces'],
  workCert: { 'ecriture poetique chinoise': 'bnf', ronces: 'gb', disappeared: 'wd' },
  workCertTrace: { 'ecriture poetique chinoise': { sourceCode: 'bnf', verdict: 'poetic', proofType: 'genre' } }
};
assert.strictEqual(findWorkCert(certAliases.workCert, 'L’Écriture poétique chinoise').value, 'bnf');
assert.strictEqual(findWorkCert(certAliases.workCert, 'LES  RONCES').value, 'gb');
assert.strictEqual(countCertifiedByPeriod(certAliases, certAliases.workCert, null, (a, key, value) => value === 'gb' || (value === 'bnf' && a.workCertTrace[key].proofType === 'genre')), 2);
assert.strictEqual(countCertifiedByPeriod(certAliases, certAliases.workCert, null, () => true), 2);

const unknown = {
  works: ['Œuvre sans date'],
  workCert: { 'oeuvre sans date': 'wd' },
  workCertTrace: { 'oeuvre sans date': { sourceCode: 'wd', verdict: 'poetic' } },
  authorCert: { status: 'certifie' }
};
assert.strictEqual(authorPeriod(unknown), 'inconnu');
assert.strictEqual(authorHasPeriod(unknown, 'inconnu'), true);
assert.strictEqual(authorCertStatus(unknown, unknown.workCert).status, 'certifie');

const existing = {
  id: 'existing', fullName: 'Cécile Coulon', wikidataId: 'Q3009720', status: 'library',
  works: ['Les Ronces'], workCert: { ronces: 'fiable' },
  workCertTrace: { ronces: { sourceCode: 'fiable', verdict: 'poetic', proofType: 'user' } },
  workYears: { 'Les Ronces': 2018 }
};
const candidate = {
  id: 'candidate', fullName: 'Cécile Coulon', wikidataId: 'Q3009720', status: 'library', state: 'certifie',
  authorCert: { status: 'certifie' }, works: ['Les Ronces'], workCert: { ronces: 'wd' },
  workCertTrace: { ronces: { sourceCode: 'wd', verdict: 'poetic' } }, workYears: { 'Les Ronces': 2020 }
};
const integrationBase = { authors: [existing] };
assert.strictEqual(integrateCertified(integrationBase, path.join(os.tmpdir(), 'laniakeon-periods-unused.json'), false, {}, [candidate]), 1);
assert.strictEqual(existing.workCert.ronces, 'fiable');
assert.strictEqual(existing.workYears['Les Ronces'], 2018);

const duplicateBase = { authors: [
  { fullName: 'Cécile Coulon', works: ['Les Ronces'], workYears: { 'Les Ronces': 2018 } },
  { fullName: 'Cécile Coulon', works: ['Recueil du XXe'], workYears: { 'Recueil du XXe': 1999 } }
] };
repairBase(duplicateBase);
assert.strictEqual(duplicateBase.authors.length, 1);
assert.deepStrictEqual(duplicateBase.authors[0].works.slice().sort(), ['Les Ronces', 'Recueil du XXe'].sort());
assert.strictEqual(duplicateBase.authors[0].workYears['Les Ronces'], 2018);
assert.strictEqual(duplicateBase.authors[0].workYears['Recueil du XXe'], 1999);

const controlled = secondControl(
  { fullName: 'Cécile Coulon', works: ['Les Ronces'], workCertTrace: {} },
  { works: ['Les Ronces'], cert: { ronces: 'llm' }, certTrace: { ronces: { sourceCode: 'llm', verdict: 'poetic' } } },
  [{ title: 'Les Ronces', verdict: 'poetic', src: 'BnF : sujet poésie', proofType: 'subject', year: 2018 }]
);
assert.strictEqual(controlled.cert.ronces, 'bnf');
assert.strictEqual(controlled.certTrace.ronces.year, 2018);
const sameSource = secondControl(
  { fullName: 'Cécile Coulon', works: ['Les Ronces'], workCertTrace: {} },
  { works: ['Les Ronces'], cert: { ronces: 'wd' }, certTrace: { ronces: { sourceCode: 'wd', verdict: 'poetic' } } },
  [{ title: 'Les Ronces', verdict: 'poetic', src: 'Wikidata', year: 2018 }]
);
assert.strictEqual(sameSource.certTrace.ronces.year, 2018);

const page = require('./interface-page');
assert.ok(page.includes('id="bperiode"'));
assert.ok(!page.includes('id="e-oeuvres-xxe"'));
assert.ok(!page.includes('id="e-oeuvres-xxi"'));
assert.ok(page.includes('countryHtml'));
assert.ok(page.includes('workDateRangeLabel'));
assert.ok(!page.includes('certCounts'));
assert.ok(!page.includes('(a.naissance ? escHtml(a.naissance)'), 'la liste compacte ne doit pas afficher les dates de naissance');
assert.ok(page.includes('role="img" aria-label='), 'les drapeaux de la liste doivent avoir un libellé accessible');
const apk = fs.readFileSync(path.join(__dirname, '..', '..', 'poesie-xxe', 'index.html'), 'utf8');
assert.ok(!apk.includes("          '<div class=\"dates\">' + esc(datesLabel(a)) + '</div>' +"), 'la liste PWA ne doit pas afficher les dates de naissance');
assert.ok(!apk.includes('qids.slice(0, 3)'));
assert.ok(apk.includes('WORK_PERIOD_LABEL'));
assert.ok(apk.includes('authorCenturiesOf'));
assert.ok(apk.includes('authorHasCenturyOf'));
assert.ok(!apk.includes("n.flag + ' ' + esc(n.name)"));
assert.ok(apk.includes('tag gold flag'));
assert.ok(apk.includes('role="img" aria-label='), 'les drapeaux PWA doivent avoir un libellé accessible');

console.log('Tests des périodes et des nationalités : OK');
