'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  bnfWorkVerdict,
  applyCertification,
  certifyAuthor,
  authorCertStatus,
  mergeRemovalsData
} = require('./certificateur');
const { secondControl } = require('./controleur');
const { integrateCertified, saveQueue } = require('./pipeline');

const record = (title, subjects, deweys, types) => ({ title, subjects: subjects || [], deweys: deweys || [], types: types || ['txt'], authors: [] });

const essay = bnfWorkVerdict([
  record("La Poétique de l'espace", ['Philosophie', 'Esthétique'], ['841.91'])
], "La Poétique de l'espace", 'Gaston Bachelard');
assert.strictEqual(essay.verdict, 'texte');
assert.strictEqual(essay.proofType, 'subject-review');

const flame = bnfWorkVerdict([
  record("La Flamme d'une chandelle", [], ['841.91'])
], "La Flamme d'une chandelle", 'Gaston Bachelard');
assert.strictEqual(flame.verdict, 'texte');
assert.strictEqual(flame.proofType, 'dewey');

const titleOnly = bnfWorkVerdict([
  record('L’Écriture poétique chinoise', [], [])
], 'L’Écriture poétique chinoise', 'François Cheng');
assert.strictEqual(titleOnly.verdict, 'texte');
assert.strictEqual(titleOnly.proofType, 'title');

const explicitSubject = bnfWorkVerdict([
  record('Recueil', ['Poésie'], ['841.91'])
], 'Recueil', 'Auteur Test');
assert.strictEqual(explicitSubject.verdict, 'poetic');
assert.strictEqual(explicitSubject.proofType, 'subject');
assert.deepStrictEqual(explicitSubject.subjects, ['Poésie']);

const evidence = {
  title: 'Recueil',
  verdict: 'poetic',
  src: 'BnF : sujet (606/608) poésie — Poésie',
  proofType: 'subject',
  reason: 'Sujet BnF 606/608 explicitement poétique',
  subjects: ['Poésie'],
  types: ['txt'],
  deweys: ['841.91'],
  arks: ['ark:/12148/test']
};
const author = { fullName: 'Auteur Test', works: ['Recueil'], workCert: {} };
const result = applyCertification(author, [evidence], null, {});
assert.strictEqual(result.cert.recueil, 'bnf');
assert.strictEqual(result.certTrace.recueil.proofType, 'subject');
assert.strictEqual(result.certTrace.recueil.sourceCode, 'bnf');
assert.strictEqual(result.certTrace.recueil.subjects[0], 'Poésie');
assert.strictEqual(result.certTrace.recueil.arks[0], 'ark:/12148/test');
const controlled = secondControl(author, result, [evidence]);
assert.strictEqual(controlled.cert.recueil, 'bnf');
assert.strictEqual(controlled.certTrace.recueil.proofType, 'subject');

const legacy = {
  fullName: 'Gaston Bachelard',
  works: ['La Poétique de l espace'],
  workCert: { 'poetique de l espace': 'bnf' },
  description: 'philosophe et essayiste'
};
const legacyResult = applyCertification(legacy, [], null, {});
assert.strictEqual(legacyResult.cert['poetique de l espace'], undefined);
assert.ok(legacyResult.flagged >= 1);
assert.notStrictEqual(authorCertStatus(legacy, legacyResult.cert).status, 'certifie');

const userAuthor = { fullName: 'Utilisateur', works: ['Recueil'], workCert: { recueil: 'fiable' } };
const userResult = applyCertification(userAuthor, [], null, {});
assert.strictEqual(userResult.cert.recueil, 'fiable');
assert.strictEqual(userResult.certTrace.recueil.proofType, 'user');

const orphanAuthor = {
  fullName: 'Verdicts orphelins',
  works: ['Recueil'],
  workCert: { recueil: 'wd', disparu: 'wd' },
  workCertTrace: { disparu: { proofType: 'source' } }
};
const orphanDetail = [];
const orphanResult = applyCertification(orphanAuthor, [], null, { detail: orphanDetail });
assert.strictEqual(orphanResult.cert.disparu, undefined);
assert.ok(!orphanDetail.some(item => item.oeuvre === 'disparu' && item.action.includes('retirée')));
assert.strictEqual(orphanAuthor.workCert.disparu, undefined);
assert.strictEqual(orphanResult.certTrace.disparu, undefined);
assert.strictEqual(orphanResult.removed, 1);

const protectedOrphan = {
  fullName: 'Oeuvre manuelle orpheline',
  works: [],
  manualWorks: ['Recueil manuel'],
  workCert: { 'recueil manuel': 'fiable' }
};
const protectedOrphanResult = applyCertification(protectedOrphan, [], null, {});
assert.strictEqual(protectedOrphanResult.cert['recueil manuel'], 'fiable');

const chengInvalidation = {
  nom: 'François Cheng',
  statut: 'analyse',
  raison: 'Essai sur la poésie pris pour un recueil original',
  analyse: 'Exiger une source fiable et indépendante.'
};
const merged = mergeRemovalsData(
  { invalidations: [chengInvalidation], ecartes: [] },
  { invalidations: [], ecartes: [] }
);
assert.strictEqual(merged.invalidations.length, 1);
assert.strictEqual(merged.invalidations[0].nom, 'François Cheng');
const mergedWithNew = mergeRemovalsData(
  { invalidations: [chengInvalidation] },
  { invalidations: [{ nom: 'Autre Auteur', statut: 'a-analyser' }] }
);
assert.strictEqual(mergedWithNew.invalidations.length, 2);

const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-preuves-'));
try {
  const legacyQueue = path.join(directory, 'legacy.json');
  saveQueue(legacyQueue, [{
    id: 'legacy-bnf', fullName: 'Ancien BnF', works: ['Recueil'],
    workCert: { recueil: 'bnf' }, authorCert: { status: 'certifie' }, state: 'certifie'
  }]);
  const legacyBase = { authors: [] };
  assert.strictEqual(integrateCertified(legacyBase, legacyQueue, false), 0);
  assert.strictEqual(legacyBase.authors.length, 0);

  const tracedQueue = path.join(directory, 'traced.json');
  saveQueue(tracedQueue, [{
    id: 'traced-bnf', fullName: 'BnF Trace', works: ['Recueil'],
    workCert: { recueil: 'bnf' },
    workCertTrace: { recueil: { proofType: 'subject', sourceCode: 'bnf', verdict: 'poetic' } },
    authorCert: { status: 'certifie' }, state: 'certifie'
  }]);
  const tracedBase = { authors: [] };
  assert.strictEqual(integrateCertified(tracedBase, tracedQueue, false), 1);
  assert.strictEqual(tracedBase.authors.length, 1);
} finally {
  fs.rmSync(directory, { recursive: true, force: true });
}

async function verifyQuickControl() {
  const quickLegacy = {
    fullName: 'Ancien rapide', works: ['Recueil'], workCert: { recueil: 'bnf' },
    researchEvidence: []
  };
  const legacyResult = await certifyAuthor(quickLegacy, {
    quickOnly: true,
    sources: { bnfCatalog: async () => [] }
  });
  assert.strictEqual(legacyResult.cert.recueil, undefined);
  assert.strictEqual(legacyResult.certTrace.recueil, undefined);
  assert.strictEqual(quickLegacy.workCertTrace.recueil, undefined);

  const quickPositive = {
    fullName: 'Preuve rapide', works: ['Recueil'], workCert: {}, researchEvidence: [evidence]
  };
  const positiveResult = await certifyAuthor(quickPositive, {
    quickOnly: true,
    sources: { bnfCatalog: async () => { throw new Error('le catalogue ne doit pas être nécessaire'); } }
  });
  assert.strictEqual(positiveResult.cert.recueil, 'bnf');
  assert.strictEqual(positiveResult.certTrace.recueil.proofType, 'subject');
  assert.strictEqual(quickPositive.workCertTrace.recueil.proofType, 'subject');
}

verifyQuickControl().then(() => {
  console.log('Tests des preuves Bachelard/Cheng et des invalidations : OK');
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
