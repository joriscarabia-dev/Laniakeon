'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  emptyPersonal, normalizePersonal, readPersonal, writePersonal, applyPersonal,
  addAuthor, addWork, setOwned
} = require('./personnel');

const base = {
  authors: [{
    id: 'a1', first: 'Alice', last: 'Test', fullName: 'Alice Test', status: 'library',
    works: ['Ancien'], manualWorks: [], owned: [], natQid: 'Q142', natQids: [],
    workCert: {}, workCertTrace: {}, workYears: { Ancien: '1920' }
  }]
};
let personal = emptyPersonal();
let result = addAuthor(personal, { first: 'Bob', last: 'Local', natQid: 'Q31' }, base);
personal = result.personal;
const localId = result.author.id;
let merged = applyPersonal(base, personal);
assert.strictEqual(merged.authors.length, 2);
assert.strictEqual(merged.authors[1].natQid, 'Q31');
assert.throws(() => addAuthor(personal, { first: 'Bob', last: 'Local' }, base), /déjà/);

result = addWork(personal, merged, 'a1', { title: 'Nouvelle', year: '1950' });
personal = result.personal;
merged = applyPersonal(base, personal);
const shared = merged.authors.find(author => author.id === 'a1');
assert.ok(shared.works.includes('Nouvelle'));
assert.ok(shared.manualWorks.includes('Nouvelle'));
assert.strictEqual(shared.workYears.Nouvelle, '1950');

result = addWork(personal, merged, localId, { title: 'Recueil local', year: '2001' });
personal = result.personal;
merged = applyPersonal(base, personal);
assert.ok(merged.authors.find(author => author.id === localId).works.includes('Recueil local'));

result = setOwned(personal, merged, 'a1', 'Nouvelle', true);
personal = result.personal;
merged = applyPersonal(base, personal);
assert.ok(merged.authors.find(author => author.id === 'a1').owned.includes('Nouvelle'));
result = setOwned(personal, merged, 'a1', 'Nouvelle', false);
personal = result.personal;
merged = applyPersonal(base, personal);
assert.ok(!merged.authors.find(author => author.id === 'a1').owned.includes('Nouvelle'));
assert.throws(() => setOwned(personal, merged, 'a1', 'Inconnue', true), /introuvable/);

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-personnel-'));
try {
  const file = path.join(directory, 'personnel.json');
  writePersonal(file, personal);
  const restored = readPersonal(file);
  assert.deepStrictEqual(restored, personal);
  const normalized = normalizePersonal({ authors: [], works: { a1: { 0: { title: 'Titre', year: 1950 } } }, owned: { a1: { Titre: true } } });
  assert.strictEqual(normalized.works.a1[0].title, 'Titre');
  assert.deepStrictEqual(normalized.owned.a1, ['Titre']);
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}

const page = require('./interface-page');
assert.ok(page.includes('id="add-author"'));
assert.ok(page.includes('id="btn-add-work"'));
assert.ok(page.includes('data-work-title'));
assert.ok(page.includes('flagcdn.com'));
const interfaceSource = fs.readFileSync(path.join(__dirname, 'interface.js'), 'utf8');
for (const route of ['/api/authors', '/api/works', '/api/owned', '/api/countries']) {
  assert.ok(interfaceSource.includes("u.pathname === '" + route + "'"), route);
}

console.log('Tests du stockage personnel du certificateur : OK');
