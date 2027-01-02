'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runParallelResearch, saveQueue } = require('./pipeline');
const { decPoetsFrenchTwentieth, decPoetsFrenchActiveXX, decouvrirAuteurs, runRecherche, parseArgs, enrichAgentAuthors } = require('./certificateur');

async function main() {
  const bindings = [
    { item: { value: 'http://www.wikidata.org/entity/Q1' }, label: { value: 'Poète Français' }, birth: { value: '+1880-00-00T00:00:00Z' }, death: { value: '+1950-00-00T00:00:00Z' }, nat: { value: 'http://www.wikidata.org/entity/Q142' } },
    { item: { value: 'http://www.wikidata.org/entity/Q2' }, label: { value: 'Poète Canadien' }, birth: { value: '+1880-00-00T00:00:00Z' }, death: { value: '+1950-00-00T00:00:00Z' }, nat: { value: 'http://www.wikidata.org/entity/Q16' } },
    { item: { value: 'http://www.wikidata.org/entity/Q3' }, label: { value: 'Poète Double Nationalité' }, birth: { value: '+1880-00-00T00:00:00Z' }, death: { value: '+1950-00-00T00:00:00Z' }, nat: { value: 'http://www.wikidata.org/entity/Q142' } },
    { item: { value: 'http://www.wikidata.org/entity/Q3' }, label: { value: 'Poète Double Nationalité' }, birth: { value: '+1880-00-00T00:00:00Z' }, death: { value: '+1950-00-00T00:00:00Z' }, nat: { value: 'http://www.wikidata.org/entity/Q16' } }
  ];
  let strictQuery = '';
  const strictRows = await decPoetsFrenchTwentieth(1880, {
    apiJSON: async url => {
      strictQuery = decodeURIComponent(url);
      return { results: { bindings } };
    }
  });
  assert.ok(strictQuery.includes('?item wdt:P27 wd:Q142'));
  assert.ok(!strictQuery.includes('wdt:P1412 wd:Q150'));
  assert.deepStrictEqual(strictRows.map(row => row.qid), ['Q1', 'Q3']);

  let broadQuery = '';
  const broadRows = await decPoetsFrenchTwentieth(1880, {
    francophone: true,
    apiJSON: async url => {
      broadQuery = decodeURIComponent(url);
      return { results: { bindings } };
    }
  });
  assert.ok(broadQuery.includes('wdt:P1412 wd:Q150'));
  assert.deepStrictEqual(broadRows.map(row => row.qid), ['Q1', 'Q2', 'Q3']);

  let activeQuery = '';
  const activeRows = await decPoetsFrenchActiveXX(1830, {
    apiJSON: async url => {
      activeQuery = decodeURIComponent(url);
      return { results: { bindings: [
        { item: { value: 'http://www.wikidata.org/entity/Q4' }, label: { value: 'Poète Sans Date' }, nat: { value: 'http://www.wikidata.org/entity/Q142' } },
        { item: { value: 'http://www.wikidata.org/entity/Q5' }, label: { value: 'Poète Actif' }, death: { value: '+1950-00-00T00:00:00Z' }, nat: { value: 'http://www.wikidata.org/entity/Q142' } }
      ] } };
    }
  });
  assert.ok(activeQuery.includes('FILTER(BOUND(?birth) || BOUND(?death))'));
  assert.deepStrictEqual(activeRows.map(row => row.qid), ['Q5']);

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-ciblage-'));
  try {
    const candidates = [];
    const added = await decouvrirAuteurs({ authors: [] }, {
      recherche: true,
      decouvrirAnnees: 1,
      decouvrirAnnee: 1880,
      pointerFile: path.join(directory, 'pointeur-integration.json'),
      removals: { ecartes: [], invalidations: [] },
      workers: 1,
      discoveryGap: 0,
      delegateCertificationToAgent: true,
      apiJSON: async url => {
        const query = decodeURIComponent(url);
        if (query.includes('!BOUND(?birth)')) return { results: { bindings: [] } };
        return { results: { bindings: bindings.slice(0, 2) } };
      },
      wikidataAuthorsWorksBulk: async qids => new Map(qids.map(qid => [qid, [{ title: 'Poemes', verdict: 'poetic' }]])),
      onCandidate: async entry => {
        candidates.push(entry);
        return true;
      }
    });
    assert.strictEqual(added, 1);
    assert.deepStrictEqual(candidates.map(entry => entry.wikidataId), ['Q1']);
    assert.strictEqual(candidates[0].natQid, 'Q142');

    const queueFile = path.join(directory, 'attente.json');
    saveQueue(queueFile, [
      { id: 'canadien', fullName: 'Poète Canadien', wikidataId: 'Q2', natQid: 'Q16', status: 'library', works: ['Poemes'], state: 'attente' },
      { id: 'francais', fullName: 'Poète Français', wikidataId: 'Q1', natQid: 'Q142', status: 'library', works: ['Poemes'], state: 'attente' }
    ]);
    const events = [];
    const options = {
      attenteFile: queueFile,
      researchQueueLimit: 1,
      workers: 1,
      workTriedVersion: '135'
    };
    const handlers = {
      certify: async author => {
        events.push(author.id);
        author.authorCert = { status: 'inconnu', src: 'fixture' };
        author.workCert = {};
        return author;
      }
    };
    await runParallelResearch({ authors: [] }, options, handlers);
    assert.deepStrictEqual(events, ['francais'], 'les candidats français doivent passer avant les autres nationalités');
    let queued = JSON.parse(fs.readFileSync(queueFile, 'utf8')).authors;
    assert.strictEqual(queued.find(author => author.id === 'francais').researchTried, true);
    await runParallelResearch({ authors: [] }, options, handlers);
    assert.deepStrictEqual(events, ['francais', 'canadien'], 'chaque ancien candidat doit être tentée une seule fois par cycle');
    await runParallelResearch({ authors: [] }, options, handlers);
    assert.deepStrictEqual(events, ['francais', 'canadien'], 'une version logicielle ne doit pas relancer toute la file');
    queued = JSON.parse(fs.readFileSync(queueFile, 'utf8')).authors;
    assert.strictEqual(queued.find(author => author.id === 'canadien').researchTried, true);

    const retryFile = path.join(directory, 'retry.json');
    saveQueue(retryFile, [{ id: 'retry', fullName: 'Nouvel Essai', status: 'library', works: ['Poemes'], state: 'attente' }]);
    let attempts = 0;
    const retryHandlers = {
      certify: async author => {
        attempts++;
        if (attempts === 1) throw new Error('source indisponible');
        author.authorCert = { status: 'certifie' };
        author.workCert = { poemes: 'wd' };
        return author;
      }
    };
    await runParallelResearch({ authors: [] }, { attenteFile: retryFile, workers: 1, workTriedVersion: '135' }, retryHandlers);
    await runParallelResearch({ authors: [] }, { attenteFile: retryFile, workers: 1, workTriedVersion: '135' }, retryHandlers);
    assert.strictEqual(attempts, 2, 'une panne réseau doit rester réessayable');

    const enriched = { fullName: 'Fiche Enrichie', researchTried: true };
    await enrichAgentAuthors([enriched], {
      enrichProfiles: false,
      enrichWorkDates: false,
      enrichAuthorities: async authors => {
        authors[0].natQid = 'Q142';
        return { natFlags: 1 };
      }
    });
    assert.strictEqual(enriched.researchTried, undefined, 'un nouvel enrichissement doit rouvrir la certification');

    const initialBase = path.join(directory, 'base-initiale.json');
    const initialOutput = path.join(directory, 'base-initiale-out.json');
    const initialQueue = path.join(directory, 'attente-initiale.json');
    fs.writeFileSync(initialBase, JSON.stringify({ authors: [{
      id: 'base', fullName: 'Fiche Existante', status: 'library', works: ['Poemes'], authorCert: { status: 'inconnu' }
    }] }));
    saveQueue(initialQueue, []);
    let initialCalls = 0;
    await runRecherche({
      in: initialBase,
      out: initialOutput,
      attenteFile: initialQueue,
      removals: { ecartes: [], invalidations: [] },
      recherche: true,
      decouvrir: true,
      discoverAuthors: async () => 0,
      workers: 1,
      agentEnrich: false,
      agentCertify: false,
      enrichWorkDates: false,
      certifyResearch: async author => {
        initialCalls++;
        return { works: author.works, cert: {}, certTrace: {}, authorDecision: { status: 'inconnu' } };
      }
    });
    assert.strictEqual(initialCalls, 0, 'la recherche automatique ne doit pas recertifier la base avant les nouveautés');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }

  const pwa = fs.readFileSync(path.join(__dirname, '..', '..', 'poesie-xxe', 'index.html'), 'utf8');
  assert.ok(pwa.includes('value="wikidata:french-nat" selected'));
  assert.ok(pwa.includes('wikidataYearStep(wdFrenchNatCfg())'));
  assert.ok(pwa.includes("const APP_VERSION = 'v100';"));
  assert.strictEqual(parseArgs(['node', 'certificateur.js', '--decouvrir-francophone']).francophone, true);
  assert.strictEqual(parseArgs(['node', 'certificateur.js', '--research-base-initial']).researchBaseInitial, true);

  console.log('Tests de ciblage français et de rotation de la file : OK');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
