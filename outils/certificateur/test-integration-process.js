'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runParallelResearch, integrateCertified, saveQueue } = require('./pipeline');

async function main() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-integration-process-'));
  try {
    const duplicateFile = path.join(directory, 'doublons.json');
    saveQueue(duplicateFile, [
      { id: 'dup1', fullName: 'Dupliqué', wikidataId: 'Qdup', status: 'library', works: ['Un'], state: 'attente' },
      { id: 'dup2', fullName: 'Dupliqué', wikidataId: 'Qdup', status: 'library', works: ['Deux'], state: 'attente' }
    ]);
    const duplicateEvents = [];
    await runParallelResearch({ authors: [] }, {
      attenteFile: duplicateFile, workers: 1, researchQueueLimit: 2, workTriedVersion: '137'
    }, {
      certify: async author => {
        duplicateEvents.push(author.id);
        author.authorCert = { status: 'inconnu' };
        author.workCert = {};
        return author;
      }
    });
    assert.deepStrictEqual(duplicateEvents, ['dup1'], 'un même QID ne doit pas être certifié deux fois dans le même passage');

    const retryFile = path.join(directory, 'retry.json');
    saveQueue(retryFile, [
      { id: 'fail', fullName: 'Panne', status: 'library', works: ['Un'], state: 'attente' },
      { id: 'fresh', fullName: 'Fraîche', status: 'library', works: ['Deux'], state: 'attente' }
    ]);
    const retryEvents = [];
    let failAttempts = 0;
    const retryOptions = { attenteFile: retryFile, workers: 1, researchQueueLimit: 1, workTriedVersion: '137' };
    const retryHandlers = {
      certify: async author => {
        retryEvents.push(author.id);
        if (author.id === 'fail' && failAttempts++ === 0) throw new Error('source indisponible');
        author.authorCert = { status: 'inconnu' };
        author.workCert = {};
        return author;
      }
    };
    await runParallelResearch({ authors: [] }, retryOptions, retryHandlers);
    await runParallelResearch({ authors: [] }, retryOptions, retryHandlers);
    assert.deepStrictEqual(retryEvents, ['fail', 'fresh'], 'une fiche en panne ne doit pas bloquer les candidats suivants');

    const base = { authors: [{
      id: 'base', fullName: 'Existant', wikidataId: 'Q1', status: 'library', addedBy: 'admin',
      bio: 'Biographie riche', birth: '1900', natQid: 'Q142', natQids: ['Q142'],
      imageUrl: 'https://example.test/existant.jpg', works: ['Ancienne'],
      workCert: { ancienne: 'fiable' }, workCertTrace: {}, workYears: { Ancienne: 1950 }
    }] };
    const candidate = {
      id: 'candidate', fullName: 'Existant', wikidataId: 'Q1', status: 'library', addedBy: 'certificateur',
      state: 'certifie', authorCert: { status: 'certifie' }, workCert: { nouvelle: 'wd' }, workCertTrace: {},
      works: ['Nouvelle'], bio: '', birth: null, natQid: null, natQids: [], imageUrl: '',
      researchTried: true, researchFailed: true
    };
    const duplicate = Object.assign({}, candidate, { id: 'candidate-2', wikidataId: null, works: ['Autre'], workCert: { autre: 'wd' } });
    const integrated = integrateCertified(base, path.join(directory, 'unused.json'), false, { ecartes: [], invalidations: [] }, [candidate, duplicate]);
    assert.strictEqual(integrated, 1, 'deux entrées pour un même QID doivent compter comme une seule intégration');
    assert.strictEqual(base.authors.length, 1);
    const merged = base.authors[0];
    assert.strictEqual(merged.bio, 'Biographie riche');
    assert.strictEqual(merged.birth, '1900');
    assert.strictEqual(merged.natQid, 'Q142');
    assert.deepStrictEqual(merged.natQids, ['Q142']);
    assert.strictEqual(merged.imageUrl, 'https://example.test/existant.jpg');
    assert.deepStrictEqual(merged.works, ['Ancienne', 'Nouvelle', 'Autre']);
    assert.strictEqual(merged.researchTried, undefined);
    assert.strictEqual(merged.researchFailed, undefined);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
  console.log('Tests du processus de file et d’intégration : OK');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
