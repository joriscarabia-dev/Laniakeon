'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const vm = require('vm');
const { decouvrirAuteurs } = require('./certificateur');
const page = require('./interface-page');
const { certificationState, integrateCertified, saveQueue, finalizeIntegration, queueStats } = require('./pipeline');

async function main() {
  const desktopScript = page.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(desktopScript && desktopScript[1], 'le script-inline du certificateur doit exister');
  new vm.Script(desktopScript[1], { filename: 'interface-page-inline.js' });
  const yearLine = desktopScript[1].split('\n').find(line => line.includes('const match = title.match'));
  assert.ok(yearLine, 'la séparation titre/année doit être présente');
  const yearLiteral = yearLine.match(/title\.match\((\/.*)\);/)[1];
  const yearRegex = vm.runInNewContext(yearLiteral, {});
  assert.strictEqual('Recueil test, 1950'.match(yearRegex)[1], '1950');

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-robustesse-'));
  try {
    const years = [];
    const pointerFile = path.join(directory, 'pointeur.json');
    const options = {
      recherche: true,
      decouvrirAnnee: 1999,
      decouvrirAnnees: undefined,
      pointerFile,
      removals: { ecartes: [], invalidations: [] },
      discoveryPistes: [{
        key: 'continuousTest',
        unique: true,
        sources: [{
          fn: async year => { years.push(year); return []; },
          source: year => 'Test Wikidata ' + year
        }]
      }],
      workers: 1,
      discoveryGap: 0,
      wikidataAuthorsWorksBulk: async () => new Map()
    };
    assert.strictEqual(await decouvrirAuteurs({ authors: [] }, options), 0);
    assert.deepStrictEqual(years, [1999, 2000], 'la passe continue ne doit pas repartir de 1830 après 2000');
    assert.strictEqual(JSON.parse(fs.readFileSync(pointerFile, 'utf8')).continuousTest, 1830);

    const viafRecord = '<html><div>Occupation : poet</div></html>';
    const discoveryOnly = {
      id: 'discovery-only',
      fullName: 'Prosateur Test',
      addedBy: 'certificateur',
      status: 'library',
      works: ['Roman'],
      workCert: {},
      viafRecord,
      authorCert: { status: 'certifie', src: 'VIAF' },
      state: 'certifie'
    };
    assert.strictEqual(certificationState(discoveryOnly), 'attente', 'une preuve d’auteur seule ne doit pas intégrer une candidate de découverte');
    const queueFile = path.join(directory, 'attente.json');
    saveQueue(queueFile, [discoveryOnly]);
    const base = { authors: [] };
    assert.strictEqual(integrateCertified(base, queueFile, false), 0);
    assert.strictEqual(base.authors.length, 0);
    finalizeIntegration(queueFile);
    assert.strictEqual(queueStats(queueFile).enAttente, 1, 'la candidate sans preuve doit rester en attente');
    assert.strictEqual(queueStats(queueFile).certifiesAttente, 0, 'la candidate sans preuve ne doit pas être marquée intégrée');

    const authorityOnly = Object.assign({}, discoveryOnly, { addedBy: undefined });
    assert.strictEqual(certificationState(authorityOnly), 'certifie', 'la règle VIAF hors découverte reste inchangée');

    const adminProof = Object.assign({}, discoveryOnly, {
      authorCert: { status: 'certifie', proof: { type: 'user', source: 'admin' } }
    });
    assert.strictEqual(certificationState(adminProof), 'certifie', 'une validation admin explicite reste intégrable');

    const reliableWork = Object.assign({}, discoveryOnly, {
      workCert: { roman: 'wd' },
      workCertTrace: { roman: { sourceCode: 'wd', verdict: 'poetic' } }
    });
    assert.strictEqual(certificationState(reliableWork), 'certifie', 'une œuvre poétique fiable reste intégrable');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
  console.log('Tests de robustesse de la recherche : OK');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
