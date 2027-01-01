'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  decPoetsFrenchTwentieth,
  decPoetsFrenchActiveXX,
  decouvrirAuteurs,
  nextAgentInterval,
  runSecondAgent,
  isTwentiethCentury
} = require('./certificateur');

async function main() {
  let annualQuery = '';
  const bindings = [
    { item: { value: 'http://www.wikidata.org/entity/Q1' }, label: { value: 'Poète Multiple' }, birth: { value: '+1880-00-00T00:00:00Z' }, death: { value: '+1950-00-00T00:00:00Z' }, nat: { value: 'http://www.wikidata.org/entity/Q142' }, desc: { value: 'poète français' } },
    { item: { value: 'http://www.wikidata.org/entity/Q1' }, label: { value: 'Poète Multiple' }, birth: { value: '+1880-00-00T00:00:00Z' }, death: { value: '+1950-00-00T00:00:00Z' }, nat: { value: 'http://www.wikidata.org/entity/Q31' } },
    { item: { value: 'http://www.wikidata.org/entity/Q1' }, label: { value: 'Poète Multiple' }, birth: { value: '+1880-00-00T00:00:00Z' }, death: { value: '+1950-00-00T00:00:00Z' }, nat: { value: 'http://www.wikidata.org/entity/Q142' } }
  ];
  const annual = await decPoetsFrenchTwentieth(1880, {
    apiJSON: async url => {
      annualQuery = decodeURIComponent(url);
      return { results: { bindings } };
    }
  });
  assert.strictEqual(annual.length, 1);
  assert.deepStrictEqual(annual[0].natQids, ['Q142', 'Q31']);
  assert.strictEqual(annual[0].natQid, 'Q142');
  assert.ok(annualQuery.includes('wdt:P106/wdt:P279* wd:Q49757'));
  assert.ok(annualQuery.includes('?descEn'));

  let activeQuery = '';
  const active = await decPoetsFrenchActiveXX(1830, {
    apiJSON: async url => {
      activeQuery = decodeURIComponent(url);
      return { results: { bindings: [{
        item: { value: 'http://www.wikidata.org/entity/Q2' }, label: { value: 'Poète Sans Naissance' },
        death: { value: '+1950-00-00T00:00:00Z' }, nat: { value: 'http://www.wikidata.org/entity/Q142' }
      }] } };
    }
  });
  assert.strictEqual(active.length, 1);
  assert.strictEqual(active[0].birth, null);
  assert.ok(activeQuery.includes('!BOUND(?birth)'));
  assert.ok(activeQuery.includes('YEAR(?birth) < 1830'));
  assert.ok(activeQuery.includes('LIMIT 300'));
  assert.ok(activeQuery.includes('LIMIT 3000'));
  assert.strictEqual(isTwentiethCentury({ birth: '1800', death: '1950' }), true);
  assert.strictEqual(isTwentiethCentury({ birth: '1800', death: '1900' }), false);
  assert.strictEqual(isTwentiethCentury({}), true);

  assert.strictEqual(nextAgentInterval(60000, { pending: 10, changed: 2 }), 45000);
  assert.strictEqual(nextAgentInterval(60000, { pending: 0, changed: 0 }), 75000);
  assert.strictEqual(nextAgentInterval(60000, { pending: 10, changed: 0, failed: true }), 120000);
  assert.strictEqual(nextAgentInterval(60000, { pending: 10, changed: 0 }), 60000);

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-optimisation-'));
  try {
    let annualCalls = 0;
    let onceCalls = 0;
    const metrics = { requests: 0, rows: 0, added: 0, skipped: 0, unproven: 0 };
    const options = {
      recherche: true,
      metrics,
      decouvrirAnnees: 2,
      decouvrirAnnee: 1830,
      pointerFile: path.join(directory, 'pointeur.json'),
      removals: { ecartes: [], invalidations: [] },
      discoveryPistes: [{
        key: 'onceTest', unique: true,
        sources: [
          { fn: async () => { annualCalls++; return []; }, source: () => 'Annuel test' },
          { fn: async () => { onceCalls++; return []; }, source: () => 'Complément test', once: true }
        ]
      }],
      workers: 1,
      discoveryGap: 0,
      wikidataAuthorsWorksBulk: async () => new Map()
    };
    assert.strictEqual(await decouvrirAuteurs({ authors: [] }, options), 0);
    assert.strictEqual(annualCalls, 2);
    assert.strictEqual(onceCalls, 1, 'la source complémentaire ne doit être appelée qu’une fois par passage');
    assert.strictEqual(metrics.requests, 3);
    assert.strictEqual(metrics.added, 0);

    let defaultCalls = 0;
    const defaultOptions = Object.assign({}, options, {
      decouvrirAnnees: 1,
      pointerFile: path.join(directory, 'pointeur-defaut.json'),
      discoveryPistes: null,
      apiJSON: async () => { defaultCalls++; return { results: { bindings: [] } }; }
    });
    assert.strictEqual(await decouvrirAuteurs({ authors: [] }, defaultOptions), 0);
    assert.strictEqual(defaultCalls, 2, 'les deux sources par défaut doivent recevoir les options injectées');

    let delegated = null;
    const delegatedOptions = Object.assign({}, options, {
      decouvrirAnnees: 1,
      pointerFile: path.join(directory, 'pointeur-delegue.json'),
      delegateCertificationToAgent: true,
      discoveryPistes: [{
        key: 'delegueTest', unique: true,
        sources: [{
          fn: async () => [{ qid: 'Q1', label: 'Poète Délégué', birth: '1880', death: '1950', natQid: 'Q142', natQids: ['Q142', 'Q31'] }],
          source: () => 'Délégation test'
        }]
      }],
      wikidataAuthorsWorksBulk: async () => new Map([['Q1', [{ title: 'Poèmes', verdict: 'poetic' }]]]),
      onCandidate: async entry => { delegated = entry; return true; }
    });
    assert.strictEqual(await decouvrirAuteurs({ authors: [] }, delegatedOptions), 1);
    assert.deepStrictEqual(delegated.natQids, ['Q142', 'Q31']);
    assert.strictEqual(delegated.natQid, 'Q142');

    let failures = 0;
    await assert.rejects(runSecondAgent({
      recherche: true,
      agentContinuous: true,
      agentInterval: 1,
      localBase: path.join(directory, 'base-absente.json'),
      attenteFile: path.join(directory, 'attente-erreurs.json'),
      removals: { ecartes: [], invalidations: [] },
      downloadBase: async () => { failures++; throw new Error('panne fixture'); }
    }), /panne fixture/);
    assert.strictEqual(failures, 3, 'une panne durable doit être interrompue après trois essais');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }

  console.log('Tests d’optimisation de la recherche et de l’agent : OK');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
