'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runParallelResearch, integrateCertified, finalizeIntegration, queueStats, saveQueue } = require('./pipeline');
const { quickAuthorDecision, normKey } = require('./controleur');
const { certificationStats, certifyAuthor, parseArgs, runRecherche, runIntegration, runSecondAgent, runAgentCycle, loadRunBase, responseText, isTwentiethCentury, wikidataAuthorsWorksBulk, parseWikidataWorksRows, decouvrirAuteurs, decPoetsFrenchTwentieth, enrichAgentAuthors, enrichAuthorProfiles } = require('./certificateur');
const { getWorkYear } = require('./periods');

async function main() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-pipeline-'));
  const file = path.join(directory, 'attente.json');
  const events = [];
  let releaseDiscovery;
  const discoveryGate = new Promise(resolve => { releaseDiscovery = resolve; });
  const initial = { id: 'base1', fullName: 'Existant', status: 'library', works: ['Recueil'], workCert: {} };
  const candidate = {
    id: 'new1', fullName: 'Nouveau', wikidataId: 'Q2', status: 'library', works: ['Poèmes'],
    researchEvidence: [{ title: 'Poèmes', verdict: 'poetic', src: 'Wikidata' }]
  };
  try {
    const running = runParallelResearch({ authors: [initial] }, { workers: 2, attenteFile: file }, {
      initial: [initial],
      discover: async (base, opts) => {
        events.push('discover-start');
        await discoveryGate;
        await opts.onCandidate(candidate);
        await opts.onCandidate(Object.assign({}, candidate, { wikidataId: 'Q3' }));
        events.push('discover-end');
      },
      certify: async author => {
        events.push('certify:' + author.fullName);
        author.authorCert = { status: 'certifie', src: 'test' };
        author.workCert = { [normKey(author.works[0])]: 'wd' };
        return author;
      }
    });
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(events.includes('discover-start'));
    assert.ok(events.includes('certify:Existant'));
    releaseDiscovery();
    const result = await running;
    assert.strictEqual(result.certified.length, 2);
    assert.strictEqual(JSON.parse(fs.readFileSync(file, 'utf8')).authors.length, 2);
    assert.ok(events.includes('certify:Nouveau'));
    assert.strictEqual(queueStats(file).certifiesAttente, 2);

    const base = { authors: [initial] };
    assert.strictEqual(integrateCertified(base, file, false), 2);
    assert.strictEqual(queueStats(file).certifiesAttente, 2);
    finalizeIntegration(file);
    assert.strictEqual(queueStats(file).certifiesAttente, 0);
  } finally {
    releaseDiscovery();
    fs.rmSync(directory, { recursive: true, force: true });
  }

  const discoveryDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-discovery-'));
  try {
    let discoveryQuery = '';
    const discovered = await decPoetsFrenchTwentieth(1880, {
      apiJSON: async url => {
        discoveryQuery = decodeURIComponent(url);
        return { results: { bindings: [] } };
      }
    });
    assert.deepStrictEqual(discovered, []);
    assert.ok(discoveryQuery.includes('FILTER(YEAR(?birth) = 1880)'), 'la recherche continue doit cibler une année');
    assert.ok(!discoveryQuery.includes('YEAR(?birth) >='), 'la requête annuelle ne doit pas utiliser le filtre large');
    assert.ok(discoveryQuery.includes('?item wdt:P27 wd:Q142'), 'la découverte par défaut doit cibler la nationalité française');
    assert.ok(!discoveryQuery.includes('wdt:P1412 wd:Q150'), 'la langue française ne doit pas élargir la découverte par défaut');

    const base = { authors: [] };
    const rows = [
      { qid: 'Q1001', label: 'Poète Continu Un', birth: '1830', death: '1950' },
      { qid: 'Q1002', label: 'Poète Continu Deux', birth: '1831', death: '1951' }
    ];
    let sourceCalls = 0;
    let bulkCalls = 0;
    const options = {
      recherche: true,
      decouvrirAnnees: 2,
      decouvrirAnnee: 1830,
      pointerFile: path.join(discoveryDir, 'pointeur.json'),
      removals: { ecartes: [], invalidations: [] },
      discoveryPistes: [{
        key: 'continuousTest', unique: true,
        sources: [{
          fn: async () => { sourceCalls++; return rows; },
          source: year => 'Test Wikidata ' + year
        }]
      }],
      workers: 1,
      discoveryGap: 0,
      wikidataAuthorsWorksBulk: async qids => {
        bulkCalls++;
        return new Map(qids.map(qid => [qid, [{ title: 'Poèmes ' + qid, verdict: 'poetic' }]]));
      }
    };
    assert.strictEqual(await decouvrirAuteurs(base, options), 2);
    assert.strictEqual(base.authors.length, 2);
    assert.strictEqual(sourceCalls, 2, 'la discovery bornée doit avancer sur deux années');
    assert.strictEqual(bulkCalls, 2, 'les deux lots initiaux doivent être récupérés une seule fois');
    assert.strictEqual(await decouvrirAuteurs(base, options), 0);
    assert.strictEqual(base.authors.length, 2, 'un nouveau passage ne doit pas dupliquer les auteurs');
    assert.strictEqual(bulkCalls, 2, 'les auteurs de la base sont exclus avant la récupération des œuvres');

    const invalidatedBase = { authors: [] };
    const invalidatedOptions = Object.assign({}, options, {
      decouvrirAnnees: 1,
      pointerFile: path.join(discoveryDir, 'pointeur-invalidations.json'),
      removals: { ecartes: [], invalidations: [{ nom: 'Nom différent', wikidataId: 'Q1001' }] }
    });
    assert.strictEqual(await decouvrirAuteurs(invalidatedBase, invalidatedOptions), 1);
    assert.deepStrictEqual(invalidatedBase.authors.map(author => author.wikidataId), ['Q1002'], 'une invalidation bloque aussi le QID sous un autre libellé');

    const savedWithoutProof = [];
    let fullDiscoveryCalls = 0;
    const withoutProofOptions = Object.assign({}, options, {
      decouvrirAnnees: 1,
      pointerFile: path.join(discoveryDir, 'pointeur-sans-preuve.json'),
      discoveryPistes: [{
        key: 'withoutProof', unique: true,
        sources: [{ fn: async () => [{ qid: 'Q9001', label: 'Sans Preuve', birth: '1840', death: '1950' }], source: () => 'Test sans preuve' }]
      }],
      wikidataAuthorsWorksBulk: async () => new Map([['Q9001', [{ title: 'Recueil neutre', verdict: 'neutral' }]]]),
      certifyDiscovery: async (entry, opts) => {
        fullDiscoveryCalls++;
        assert.strictEqual(opts.quickOnly, false);
        return { works: entry.works, cert: {}, certTrace: {}, authorDecision: { status: 'inconnu' } };
      },
      onCandidate: async entry => { savedWithoutProof.push(entry); return true; }
    });
    assert.strictEqual(await decouvrirAuteurs({ authors: [] }, withoutProofOptions), 0);
    assert.strictEqual(fullDiscoveryCalls, 1, 'une œuvre neutre doit passer par la certification complète');
    assert.strictEqual(savedWithoutProof.length, 0, 'un profil sans œuvre poétique prouvée ne doit pas être sauvegardé');

    const savedFullProof = [];
    let fullProofOptionsValid = false;
    const fullProofOptions = Object.assign({}, options, {
      decouvrirAnnees: 1,
      pointerFile: path.join(discoveryDir, 'pointeur-preuve-complete.json'),
      discoveryPistes: [{
        key: 'fullProof', unique: true,
        sources: [{ fn: async () => [{ qid: 'Q9003', label: 'Preuve Complète', birth: '1840', death: '1950' }], source: () => 'Test certification complète' }]
      }],
      wikidataAuthorsWorksBulk: async () => new Map([['Q9003', [{ title: 'Recueil à identifier', verdict: 'neutral' }]]]),
      certifyDiscovery: async (entry, opts) => {
        fullProofOptionsValid = opts.quickOnly === false && opts.webCap <= 8;
        return certifyAuthor(entry, Object.assign({}, opts, {
          sources: {
            bnfCatalog: async author => [{ title: 'Recueil à identifier', types: ['txt'], subjects: ['Poésie'], authors: [author], deweys: [], arks: [] }],
            ol: async () => [],
            gb: async () => []
          }
        }));
      },
      onCandidate: async entry => { savedFullProof.push(entry); return true; }
    });
    assert.strictEqual(await decouvrirAuteurs({ authors: [] }, fullProofOptions), 1);
    assert.strictEqual(savedFullProof.length, 1, 'une preuve BnF obtenue pendant la découverte doit être transmise immédiatement');
    assert.strictEqual(savedFullProof[0].state, 'certifie');
    assert.strictEqual(savedFullProof[0].workCert[normKey('Recueil à identifier')], 'bnf');
    assert.strictEqual(savedFullProof[0].workCertTrace[normKey('Recueil à identifier')].proofType, 'subject');
    assert.strictEqual(fullProofOptionsValid, true, 'le repli de découverte doit être complet et borné');

    const savedWithProof = [];
    const withProofOptions = Object.assign({}, options, {
      decouvrirAnnees: 1,
      pointerFile: path.join(discoveryDir, 'pointeur-avec-preuve.json'),
      discoveryPistes: [{
        key: 'withProof', unique: true,
        sources: [{ fn: async () => [{ qid: 'Q9002', label: 'Avec Preuve', birth: '1840', death: '1950' }], source: () => 'Test avec preuve' }]
      }],
      wikidataAuthorsWorksBulk: async () => new Map([['Q9002', [{ title: 'Poèmes prouvés', verdict: 'poetic' }]]]),
      onCandidate: async entry => { savedWithProof.push(entry); return true; }
    });
    assert.strictEqual(await decouvrirAuteurs({ authors: [] }, withProofOptions), 1);
    assert.strictEqual(savedWithProof.length, 1);
    assert.strictEqual(savedWithProof[0].state, 'certifie');
    assert.ok(Object.values(savedWithProof[0].workCert).includes('wd'));
    assert.strictEqual(savedWithProof[0].authorCert.status, 'certifie');

    const streamRows = [
      { qid: 'Q3001', label: 'Premier Flux', birth: '1840', death: '1950' },
      { qid: 'Q3002', label: 'Second Flux', birth: '1841', death: '1951' },
      { qid: 'Q3003', label: 'Troisième Flux', birth: '1842', death: '1952' }
    ];
    let releaseSlowBatch;
    let slowReleased = false;
    const slowBatch = new Promise(resolve => {
      releaseSlowBatch = () => { slowReleased = true; resolve(); };
    });
    let markFirstCertification;
    const firstCertification = new Promise(resolve => { markFirstCertification = resolve; });
    const streamed = [];
    let recertified = 0;
    const streamRun = runParallelResearch({ authors: [] }, Object.assign({}, options, {
      attenteFile: path.join(discoveryDir, 'attente-stream.json'),
      decouvrirAnnees: 1,
      decouvrirAnnee: 1850,
      pointerFile: path.join(discoveryDir, 'pointeur-stream.json'),
      discoveryPistes: [{
        key: 'streamTest', unique: true,
        sources: [{ fn: async () => streamRows, source: () => 'Test flux Wikidata' }]
      }],
      bulkSize: 2,
      workers: 1,
      sourceWorkers: 2,
      wikidataAuthorsWorksBulk: async qids => {
        if (qids.length === 1 && qids[0] === 'Q3001') {
          return new Map([['Q3001', [{ title: 'Poème initial', verdict: 'poetic' }]]]);
        }
        await slowBatch;
        return new Map(qids.map(qid => [qid, [{ title: 'Poème ' + qid, verdict: 'poetic' }]]));
      }
    }), {
      discover: (base, opts) => decouvrirAuteurs(base, opts),
      certify: async author => {
        recertified++;
        author.authorCert = { status: 'certifie' };
        author.workCert = { [normKey(author.works[0])]: 'wd' };
        return author;
      },
      onProcessed: async item => {
        streamed.push(item.wikidataId);
        if (item.wikidataId === 'Q3001') markFirstCertification();
      }
    });
    const fallbackTimer = setTimeout(() => releaseSlowBatch(), 250);
    await firstCertification;
    assert.strictEqual(slowReleased, false, 'la première certification ne doit pas attendre les autres lots');
    clearTimeout(fallbackTimer);
    releaseSlowBatch();
    const streamResult = await streamRun;
    assert.strictEqual(streamResult.certified.length, 3);
    assert.deepStrictEqual(streamed.slice().sort(), ['Q3001', 'Q3002', 'Q3003']);
    assert.strictEqual(recertified, 0, 'une fiche déjà certifiée ne doit pas être recertifiée par le chercheur');

    const controller = new AbortController();
    let continuousCalls = 0;
    const continuousOptions = Object.assign({}, options, {
      decouvrirAnnees: undefined,
      signal: controller.signal,
      discoveryPistes: [{
        key: 'continuousTest', unique: true,
        sources: [{
          fn: async () => {
            continuousCalls++;
            if (continuousCalls === 2) controller.abort();
            return [];
          },
          source: year => 'Test Wikidata ' + year
        }]
      }]
    });
    assert.strictEqual(await decouvrirAuteurs({ authors: [] }, continuousOptions), 0);
    assert.strictEqual(continuousCalls, 2, 'l’arrêt doit interrompre la boucle continue');
  } finally {
    fs.rmSync(discoveryDir, { recursive: true, force: true });
  }

  const stopDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-stop-'));
  try {
    const controller = new AbortController();
    const stopFile = path.join(stopDir, 'attente.json');
    let markCertificationStarted;
    let releaseCertification;
    const certificationStarted = new Promise(resolve => { markCertificationStarted = resolve; });
    const certificationGate = new Promise(resolve => { releaseCertification = resolve; });
    const first = { id: 'first', fullName: 'Premier', wikidataId: 'Q2001', works: ['Poèmes'], status: 'library' };
    const second = { id: 'second', fullName: 'Second', wikidataId: 'Q2002', works: ['Poèmes'], status: 'library' };
    const running = runParallelResearch({ authors: [] }, { workers: 1, attenteFile: stopFile, signal: controller.signal }, {
      discover: async (base, opts) => {
        await opts.onCandidate(first, true);
        await certificationStarted;
        await opts.onCandidate(second, true);
        controller.abort();
        releaseCertification();
      },
      certify: async author => {
        markCertificationStarted();
        await certificationGate;
        author.authorCert = { status: 'certifie' };
        author.workCert = { [normKey(author.works[0])]: 'wd' };
        return author;
      }
    });
    const result = await running;
    assert.strictEqual(result.certified.length, 1, 'la certification active doit se terminer après l’arrêt');
    const stoppedEntries = JSON.parse(fs.readFileSync(stopFile, 'utf8')).authors;
    assert.strictEqual(stoppedEntries.find(author => author.id === 'first').state, 'certifie');
    assert.strictEqual(stoppedEntries.find(author => author.id === 'second').state, 'attente', 'les candidats non commencés restent en file');
  } finally {
    fs.rmSync(stopDir, { recursive: true, force: true });
  }

  const searchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-search-'));
  try {
    const baseFile = path.join(searchDir, 'base.json');
    const queueFile = path.join(searchDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [{
      id: 'search1', fullName: 'Recherche Locale', wikidataId: 'Qsearch', status: 'library', works: ['Poemes'],
      researchEvidence: [{ title: 'Poemes', verdict: 'poetic', src: 'Wikidata' }]
    }] }));
    await runRecherche({ in: baseFile, decouvrir: false, attenteFile: queueFile, workers: 1 });
    const queued = JSON.parse(fs.readFileSync(queueFile, 'utf8')).authors[0];
    assert.strictEqual(queued.state, 'certifie');
    assert.strictEqual(queued.workCert.poemes, 'wd');
    assert.strictEqual(queued.authorCert.status, 'certifie');
  } finally {
    fs.rmSync(searchDir, { recursive: true, force: true });
  }

  const deweyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-dewey-'));
  try {
    const baseFile = path.join(deweyDir, 'base.json');
    const queueFile = path.join(deweyDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [{
      id: 'dewey1', fullName: 'Poète Dewey', wikidataId: 'Qdewey', status: 'library', works: ['Recueil'],
      poetProfile: true,
      researchEvidence: [{ title: 'Recueil', verdict: 'neutral', src: 'Wikidata' }]
    }] }));
    let catalogCalls = 0;
    await runRecherche({
      in: baseFile,
      decouvrir: false,
      attenteFile: queueFile,
      workers: 1,
      sources: {
        bnfCatalog: async author => {
          catalogCalls++;
          return [{ title: 'Recueil', types: ['txt'], subjects: [], authors: [author], deweys: ['841.91'] }];
        }
      }
    });
    const queued = JSON.parse(fs.readFileSync(queueFile, 'utf8')).authors[0];
    assert.strictEqual(catalogCalls, 1, 'le second contrôle BnF doit être consulté pour un candidat sans preuve fiable');
    assert.strictEqual(queued.state, 'attente');
    assert.strictEqual(queued.workCert.recueil, undefined, 'Dewey 841.91 seul ne doit pas certifier l’œuvre');
    assert.notStrictEqual(queued.authorCert.status, 'certifie');

    const authorProof = await certifyAuthor({
      fullName: 'Poète Dewey', wikidataId: 'Qdewey2', works: ['Titre introuvable'], poetProfile: true,
      researchEvidence: []
    }, {
      quickOnly: true,
      sources: {
        bnfCatalog: async author => [{ title: 'Autre titre', types: ['txt'], subjects: [], authors: [author], deweys: ['841'] }]
      }
    });
    assert.notStrictEqual(authorProof.authorDecision.status, 'certifie', 'Dewey 841 seul ne doit pas certifier l’auteur');
    assert.notStrictEqual(authorProof.authorDecision.proof && authorProof.authorDecision.proof.proofType, 'dewey');

    let unnecessaryCalls = 0;
    const reliable = await certifyAuthor({
      fullName: 'Déjà prouvé', wikidataId: 'Qreliable', works: ['Poèmes'],
      researchEvidence: [{ title: 'Poèmes', verdict: 'poetic', src: 'Wikidata' }]
    }, {
      quickOnly: true,
      sources: { bnfCatalog: async () => { unnecessaryCalls++; return []; } }
    });
    assert.strictEqual(unnecessaryCalls, 0, 'une preuve Wikidata fiable évite le catalogue BnF');
    assert.strictEqual(reliable.cert[normKey('Poèmes')], 'wd');
  } finally {
    fs.rmSync(deweyDir, { recursive: true, force: true });
  }

  const waitingDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-waiting-'));
  try {
    const waitingFile = path.join(waitingDir, 'attente.json');
    const poet = { id: 'poet', fullName: 'Poète seul', wikidataId: 'Qpoet', status: 'library', works: ['Inconnu'], workCert: {} };
    await runParallelResearch({ authors: [poet] }, { workers: 1, attenteFile: waitingFile }, {
      initial: [poet],
      certify: async author => {
        author.authorCert = { status: 'poete', src: 'biographie' };
        return author;
      }
    });
    assert.strictEqual(queueStats(waitingFile).enAttente, 1);
    assert.strictEqual(queueStats(waitingFile).certifiesAttente, 0);
    assert.strictEqual(integrateCertified({ authors: [] }, waitingFile, false), 0);

    const fastPoet = {
      id: 'fast-poet', fullName: 'Poète rapide', wikidataId: 'Qfastpoet', status: 'library', works: ['Inconnu'],
      poetProfile: true, researchEvidence: []
    };
    const fastPoetResult = await certifyAuthor(fastPoet, { quickOnly: true });
    assert.strictEqual(fastPoetResult.authorDecision.status, 'poete');
    assert.deepStrictEqual(fastPoetResult.cert, {});
  } finally {
    fs.rmSync(waitingDir, { recursive: true, force: true });
  }

  const integrationDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-integration-'));
  try {
    const queueFile = path.join(integrationDir, 'attente.json');
    const baseFile = path.join(integrationDir, 'base.json');
    const outputFile = path.join(integrationDir, 'base-out.json');
    saveQueue(queueFile, [
      { id: 'certified', fullName: 'Certifié', wikidataId: 'Q10', status: 'library', works: ['Poèmes'], workCert: { poemes: 'wd' }, authorCert: { status: 'certifie' }, state: 'certifie' },
      { id: 'llm-only', fullName: 'LLM seul', status: 'library', works: ['Poèmes'], workCert: { poemes: 'llm' }, authorCert: { status: 'certifie' }, state: 'certifie' },
      { id: 'waiting', fullName: 'En attente', status: 'library', works: ['Inconnu'], state: 'attente' }
    ]);
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [] }));
    await runIntegration({ in: baseFile, out: outputFile, attenteFile: queueFile });
    const output = JSON.parse(fs.readFileSync(outputFile, 'utf8'));
    assert.strictEqual(output.authors.length, 1);
    assert.strictEqual(output.authors[0].fullName, 'Certifié');
    assert.strictEqual(output.authors[0].researchEvidence, undefined);
    assert.ok(!output.authors.some(author => author.fullName === 'LLM seul'));
    const states = JSON.parse(fs.readFileSync(queueFile, 'utf8')).authors.map(author => author.state);
    assert.ok(states.includes('integre'));
    assert.ok(states.includes('attente'));

    const blockedFile = path.join(integrationDir, 'blocked.json');
    saveQueue(blockedFile, [
      { id: 'blocked', fullName: 'Invalidé', wikidataId: 'Qblocked', status: 'library', works: ['Poèmes'], workCert: { poemes: 'wd' }, authorCert: { status: 'certifie' }, state: 'certifie' }
    ]);
    const blockedBase = { authors: [] };
    assert.strictEqual(integrateCertified(blockedBase, blockedFile, false, { invalidations: [{ nom: 'Invalidé' }] }), 0);
    assert.strictEqual(blockedBase.authors.length, 0);
    assert.strictEqual(JSON.parse(fs.readFileSync(blockedFile, 'utf8')).authors[0].state, 'ecarte');

    const bulkFile = path.join(integrationDir, 'bulk.json');
    saveQueue(bulkFile, Array.from({ length: 237 }, (_, index) => ({
      id: 'bulk' + index,
      fullName: 'Poète Bulk ' + index,
      wikidataId: 'Qbulk' + index,
      status: 'library',
      works: ['Poèmes'],
      workCert: { poemes: 'wd' },
      authorCert: { status: 'certifie' },
      state: 'certifie'
    })));
    const bulkBase = { authors: [] };
    assert.strictEqual(integrateCertified(bulkBase, bulkFile, false), 237);
    assert.strictEqual(bulkBase.authors.length, 237, 'tous les candidats certifiés existants doivent être intégrés en une passe');
    assert.strictEqual(queueStats(bulkFile).certifiesAttente, 237);
    assert.strictEqual(finalizeIntegration(bulkFile), 237);
    assert.strictEqual(queueStats(bulkFile).certifiesAttente, 0);

    const mergeBase = { authors: [{
      id: 'merge-existing', fullName: 'Fusion Exemple', wikidataId: 'Qmerge', status: 'library',
      works: ['Poème existant', 'Ancien'],
      workCert: { [normKey('Poème existant')]: 'wd', [normKey('Ancien')]: 'wd' },
      workCertTrace: {
        [normKey('Poème existant')]: { sourceCode: 'wd', verdict: 'poetic' },
        [normKey('Ancien')]: { sourceCode: 'wd', verdict: 'poetic' }
      },
      workYears: { [normKey('Poème existant')]: 1950, [normKey('Ancien')]: 1940 },
      authorCert: { status: 'certifie' }
    }] };
    const mergeCandidate = {
      id: 'merge-candidate', fullName: 'Fusion Exemple', wikidataId: 'Qmerge', status: 'library',
      works: ['Poème existant', 'Autre'],
      workCert: { [normKey('Poème existant')]: 'llm', [normKey('Autre')]: 'wd' },
      workYears: { [normKey('Poème existant')]: 2001 },
      authorCert: { status: 'certifie' }, state: 'certifie'
    };
    assert.strictEqual(integrateCertified(mergeBase, path.join(integrationDir, 'merge-queue.json'), false, { ecartes: [], invalidations: [] }, [mergeCandidate]), 1);
    const merged = mergeBase.authors[0];
    assert.deepStrictEqual(merged.works, ['Poème existant', 'Ancien', 'Autre'], 'la fusion ne doit pas perdre les œuvres existantes');
    assert.strictEqual(merged.workCert[normKey('Poème existant')], 'wd', 'une certification fiable existante ne doit pas être remplacée par LLM');
    assert.strictEqual(merged.workCert[normKey('Ancien')], 'wd', 'une certification absente du candidat doit être conservée');
    assert.strictEqual(merged.workCert[normKey('Autre')], 'wd', 'la nouvelle certification du candidat doit être ajoutée');
    assert.ok(merged.workCertTrace[normKey('Poème existant')]);
    assert.ok(merged.workCertTrace[normKey('Ancien')]);
    assert.strictEqual(merged.workYears[normKey('Poème existant')], 1950, 'l’année d’une certification protégée doit être conservée');
    assert.strictEqual(merged.workYears[normKey('Ancien')], 1940);
  } finally {
    fs.rmSync(integrationDir, { recursive: true, force: true });
  }

  const agentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-agent-'));
  try {
    const baseFile = path.join(agentDir, 'base.json');
    const outputFile = path.join(agentDir, 'base-out.json');
    const queueFile = path.join(agentDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ baseVersion: 4, authors: [
      { id: 'bad', fullName: 'Mauvais Auteur', status: 'library', works: ['Roman'], workCert: {} },
      { id: 'keep', fullName: 'Sans Preuve', status: 'library', works: ['Inconnu'], workCert: {} }
    ] }));
    saveQueue(queueFile, [{ id: 'certified', fullName: 'Certifié Automatique', wikidataId: 'Qauto', status: 'library', works: ['Poèmes'], workCert: { poemes: 'wd' }, authorCert: { status: 'certifie', src: 'test' }, state: 'certifie', researchEvidence: [{ title: 'Poèmes', verdict: 'poetic', src: 'Wikidata' }] }]);
    const events = [];
    let published = 0;
    const stats = await runSecondAgent({
      in: baseFile,
      out: outputFile,
      attenteFile: queueFile,
      push: true,
      token: 'fixture',
      repo: 'fixture/repo',
      removals: { ecartes: [], invalidations: [
        { id: 'bad', nom: 'Mauvais Auteur', raison: 'homonymie', erreur: 'mauvais QID', analyse: 'identité corrigée', statut: 'analyse' },
        { nom: 'Sans Preuve', raison: 'doute', erreur: 'analyse incomplète', analyse: 'Analyse à compléter', statut: 'a-analyser' }
      ] },
      pushBase: async (repo, token, base) => {
        events.push('publish');
        published++;
        assert.strictEqual(repo, 'fixture/repo');
        assert.strictEqual(token, 'fixture');
        assert.ok(base.authors.some(author => author.fullName === 'Certifié Automatique'));
      },
      enrichProfiles: async ({ authors }) => {
        events.push('profiles');
        for (const author of authors) author.imageUrl = 'https://commons.wikimedia.org/wiki/Special:FilePath/Test.jpg';
        return { photos: authors.length };
      },
      enrichAuthorities: async authors => {
        events.push('authorities');
        for (const author of authors) { author.natQid = 'Q142'; author.bio = 'poète français'; }
        return { natFlags: authors.length, nBio: authors.length };
      },
      certifyAgent: async author => {
        events.push('certify:' + author.fullName);
        return { works: author.works, cert: author.workCert || {}, authorDecision: { status: 'inconnu', src: 'aucune preuve poetry' } };
      }
    });
    const output = JSON.parse(fs.readFileSync(outputFile, 'utf8'));
    assert.strictEqual(stats.invalidated, 1);
    assert.strictEqual(stats.integrated, 1);
    assert.strictEqual(published, 2, 'l’intégration et le changement de certification doivent être publiés séparément');
    assert.strictEqual(output.baseVersion, 6);
    assert.ok(!output.authors.some(author => author.fullName === 'Mauvais Auteur'));
    assert.ok(output.authors.some(author => author.fullName === 'Certifié Automatique'));
    const preserved = output.authors.find(author => author.fullName === 'Sans Preuve');
    assert.ok(preserved, 'une invalidation non analysée ne doit pas supprimer la fiche');
    assert.deepStrictEqual(preserved.works, ['Inconnu'], 'une œuvre sans preuve doit être conservée');
    assert.strictEqual(queueStats(queueFile).certifiesAttente, 0);
    assert.ok(events.indexOf('publish') < events.indexOf('profiles'), 'l’intégration doit être publiée avant les enrichissements longs');
    assert.ok(events.indexOf('profiles') < events.findIndex(event => event.startsWith('certify:')), 'au lancement, l’enrichissement précède la certification');
  } finally {
    fs.rmSync(agentDir, { recursive: true, force: true });
  }

  const agentDeweyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-agent-dewey-'));
  try {
    const baseFile = path.join(agentDeweyDir, 'base.json');
    const outputFile = path.join(agentDeweyDir, 'base-out.json');
    const queueFile = path.join(agentDeweyDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [{
      id: 'dewey-agent', fullName: 'Poète Dewey Agent', wikidataId: 'Qdeweyagent', status: 'library', poetProfile: true,
      works: ['Recueil', 'Roman'], workCert: {},
      researchEvidence: [{ title: 'Roman', verdict: 'prose', src: 'Wikidata' }]
    }] }));
    await runSecondAgent({
      in: baseFile,
      out: outputFile,
      attenteFile: queueFile,
      removals: { ecartes: [], invalidations: [] },
      agentEnrich: false,
      workers: 1,
      sources: {
        bnfCatalog: async author => [{ title: 'Recueil', types: ['txt'], subjects: [], authors: [author], deweys: ['841.91'] }]
      }
    });
    const output = JSON.parse(fs.readFileSync(outputFile, 'utf8'));
    const author = output.authors[0];
    assert.strictEqual(author.workCert.recueil, undefined, 'Dewey 841.91 seul ne doit pas certifier l’œuvre par le second agent');
    assert.ok(!author.works.includes('Roman'), 'le roman doit être invalidé par le second agent');
    assert.notStrictEqual(author.authorCert.status, 'certifie');
  } finally {
    fs.rmSync(agentDeweyDir, { recursive: true, force: true });
  }

  const agentExclusionDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-agent-exclusion-'));
  try {
    const baseFile = path.join(agentExclusionDir, 'base.json');
    const outputFile = path.join(agentExclusionDir, 'base-out.json');
    const queueFile = path.join(agentExclusionDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [
      { id: 'music', fullName: 'Musicien À Écarter', description: 'compositeur', status: 'library', works: ['Sonate'], workCert: {} },
      { id: 'protected', fullName: 'Musicien Protégé', description: 'compositeur', status: 'library', works: ['Sonate'], owned: ['Sonate'], workCert: {} }
    ] }));
    let journal;
    const stats = await runSecondAgent({
      in: baseFile,
      out: outputFile,
      attenteFile: queueFile,
      push: true,
      token: 'fixture',
      repo: 'fixture/repo',
      removals: { ecartes: [], invalidations: [] },
      agentEnrich: false,
      workers: 1,
      pushBase: async (repo, token, base, message, removals) => { journal = removals; },
      sources: { bnfCatalog: async () => [] }
    });
    const output = JSON.parse(fs.readFileSync(outputFile, 'utf8'));
    assert.strictEqual(stats.pruned, 1);
    assert.ok(!output.authors.some(author => author.fullName === 'Musicien À Écarter'));
    assert.ok(output.authors.some(author => author.fullName === 'Musicien Protégé'), 'une œuvre possédée doit protéger la fiche');
    assert.ok(journal.ecartes.some(entry => entry.nom === 'Musicien À Écarter' && entry.analyse), 'l’écartement doit conserver son analyse');
  } finally {
    fs.rmSync(agentExclusionDir, { recursive: true, force: true });
  }

  const agentInvalidatedDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-agent-invalidated-'));
  try {
    const baseFile = path.join(agentInvalidatedDir, 'base.json');
    const queueFile = path.join(agentInvalidatedDir, 'attente.json');
    const invalidated = {
      id: 'invalidated', fullName: 'Auteur Invalidé', wikidataId: 'Qinvalidated', status: 'library',
      works: ['Poèmes'], workCert: {}, authorCert: { status: 'ecarte', src: 'invalidation manuelle' }
    };
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [invalidated] }));
    saveQueue(queueFile, [Object.assign({}, invalidated, { state: 'ecarte' })]);
    const base = JSON.parse(fs.readFileSync(baseFile, 'utf8'));
    const entries = JSON.parse(fs.readFileSync(queueFile, 'utf8')).authors;
    let certificationCalls = 0;
    await runAgentCycle({
      attenteFile: queueFile,
      removals: { ecartes: [], invalidations: [] },
      agentEnrich: false,
      certifyAgent: async author => {
        certificationCalls++;
        return { works: author.works, cert: author.workCert || {}, authorDecision: { status: 'certifie' } };
      }
    }, base, { ecartes: [], invalidations: [] }, { entries });
    assert.strictEqual(certificationCalls, 0, 'une entrée invalidée ne doit pas être recertifiée par un lot');
    assert.strictEqual(base.authors.length, 1);
  } finally {
    fs.rmSync(agentInvalidatedDir, { recursive: true, force: true });
  }

  const agentContinuousDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-agent-continuous-'));
  try {
    const baseFile = path.join(agentContinuousDir, 'base.json');
    const outputFile = path.join(agentContinuousDir, 'base-out.json');
    const queueFile = path.join(agentContinuousDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [{ id: 'continuous', fullName: 'Passe Continue', status: 'library', works: ['Inconnu'], workCert: {} }] }));
    const controller = new AbortController();
    let calls = 0;
    await runSecondAgent({
      in: baseFile,
      out: outputFile,
      attenteFile: queueFile,
      removals: { ecartes: [], invalidations: [] },
      agentEnrich: false,
      agentContinuous: true,
      agentInterval: 10000,
      signal: controller.signal,
      workers: 1,
      certifyAgent: async author => {
        calls++;
        controller.abort();
        return { works: author.works, cert: author.workCert || {}, authorDecision: { status: 'inconnu', src: 'test continu' } };
      }
    });
    assert.strictEqual(calls, 1, 'l’arrêt doit interrompre la boucle du second agent après la passe en cours');
    assert.ok(fs.existsSync(outputFile));
  } finally {
    fs.rmSync(agentContinuousDir, { recursive: true, force: true });
  }

  const streamAgentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-agent-stream-'));
  try {
    const baseFile = path.join(streamAgentDir, 'base.json');
    const outputFile = path.join(streamAgentDir, 'base-out.json');
    const queueFile = path.join(streamAgentDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [] }));
    const controller = new AbortController();
    let releaseDiscovery;
    const discoveryGate = new Promise(resolve => { releaseDiscovery = resolve; });
    const candidate = { id: 'stream-agent', fullName: 'Candidat En Flux', wikidataId: 'Qstreamagent', status: 'library', works: ['Poèmes'], researchEvidence: [{ title: 'Poèmes', verdict: 'poetic', src: 'Wikidata' }] };
    const certify = async author => {
      author.authorCert = { status: 'certifie', src: 'test' };
      author.workCert = { [normKey(author.works[0])]: 'wd' };
      return { works: author.works, cert: author.workCert, authorDecision: author.authorCert, certified: 1, removed: 0, flagged: 0 };
    };
    const running = runRecherche({
      in: baseFile,
      out: outputFile,
      attenteFile: queueFile,
      removals: { ecartes: [], invalidations: [] },
      signal: controller.signal,
      decouvrir: true,
      workers: 1,
      agentEnrich: false,
      discoverAuthors: async (base, opts) => {
        await opts.onCandidate(candidate);
        await discoveryGate;
      },
      certifyResearch: certify,
      certifyAgent: certify
    });
    const waitFor = async predicate => {
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        if (predicate()) return;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      throw new Error('délai de test du second agent dépassé');
    };
    try {
      await waitFor(() => fs.existsSync(outputFile) && JSON.parse(fs.readFileSync(outputFile, 'utf8')).authors.length === 1);
      assert.strictEqual(JSON.parse(fs.readFileSync(queueFile, 'utf8')).authors[0].state, 'integre', 'l’intégration doit avancer pendant que la découverte est suspendue');
    } finally {
      releaseDiscovery();
      controller.abort();
    }
    await running;
    assert.strictEqual(JSON.parse(fs.readFileSync(outputFile, 'utf8')).authors.length, 1, 'la passe finale ne doit pas dupliquer le candidat');
  } finally {
    fs.rmSync(streamAgentDir, { recursive: true, force: true });
  }

  const secondPassDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-second-pass-'));
  try {
    const baseFile = path.join(secondPassDir, 'base.json');
    const outputFile = path.join(secondPassDir, 'base-out.json');
    const queueFile = path.join(secondPassDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [] }));
    const controller = new AbortController();
    let releaseDiscovery;
    const discoveryGate = new Promise(resolve => { releaseDiscovery = resolve; });
    const candidate = {
      id: 'second-pass', fullName: 'Candidat Second Passage', wikidataId: 'Qsecondpass',
      status: 'library', works: ['Poèmes'], researchEvidence: []
    };
    let agentCalls = 0;
    const running = runRecherche({
      in: baseFile,
      out: outputFile,
      attenteFile: queueFile,
      removals: { ecartes: [], invalidations: [] },
      signal: controller.signal,
      decouvrir: true,
      workers: 1,
      agentEnrich: false,
      discoverAuthors: async (base, opts) => {
        await opts.onCandidate(candidate);
        await discoveryGate;
      },
      certifyResearch: async author => ({
        works: author.works,
        cert: {},
        certTrace: {},
        authorDecision: { status: 'poete', src: 'première passe' }
      }),
      certifyAgent: async author => {
        agentCalls++;
        const cert = { [normKey(author.works[0])]: 'wd' };
        return {
          works: author.works,
          cert,
          certTrace: {},
          authorDecision: { status: 'certifie', src: 'second passe' },
          certified: 1,
          removed: 0,
          flagged: 0
        };
      }
    });
    const waitFor = async predicate => {
      const deadline = Date.now() + 3000;
      while (Date.now() < deadline) {
        if (predicate()) return;
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      throw new Error('délai de test du second passage dépassé');
    };
    try {
      await waitFor(() => fs.existsSync(outputFile) && JSON.parse(fs.readFileSync(outputFile, 'utf8')).authors.length === 1);
      assert.strictEqual(agentCalls, 1, 'le second agent doit recevoir le candidat resté en attente');
      assert.strictEqual(JSON.parse(fs.readFileSync(queueFile, 'utf8')).authors[0].state, 'integre');
    } finally {
      releaseDiscovery();
      controller.abort();
    }
    const result = await running;
    assert.strictEqual(result.certified, 1, 'le candidat certifié par le second agent doit être compté');
    assert.strictEqual(result.agent.certified, 1);
    assert.strictEqual(JSON.parse(fs.readFileSync(outputFile, 'utf8')).authors.length, 1);
  } finally {
    fs.rmSync(secondPassDir, { recursive: true, force: true });
  }

  const delegatedAgentDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-delegated-agent-'));
  try {
    const baseFile = path.join(delegatedAgentDir, 'base.json');
    const outputFile = path.join(delegatedAgentDir, 'base-out.json');
    const queueFile = path.join(delegatedAgentDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [] }));
    let discoveryCertifications = 0;
    let researchCalls = 0;
    const agentModes = [];
    const result = await runRecherche({
      in: baseFile,
      out: outputFile,
      attenteFile: queueFile,
      removals: { ecartes: [], invalidations: [] },
      recherche: true,
      decouvrir: true,
      workers: 1,
      agentEnrich: false,
      enrichWorkDates: true,
      discoverAuthors: async (base, options) => decouvrirAuteurs(base, Object.assign({}, options, {
        decouvrirAnnees: 1,
        decouvrirAnnee: 1840,
        pointerFile: path.join(delegatedAgentDir, 'pointeur.json'),
        discoveryPistes: [{
          key: 'delegatedAgent', unique: true,
          sources: [{ fn: async () => [{ qid: 'Qdelegated', label: 'Candidat Délégué', birth: '1840', death: '1950' }], source: () => 'Test délègue' }]
        }],
        wikidataAuthorsWorksBulk: async () => new Map([['QDELEGATED', [{ title: 'Recueil neutre', verdict: 'neutral', year: 2001 }]]]),
        certifyDiscovery: async entry => {
          discoveryCertifications++;
          return { works: entry.works, cert: {}, certTrace: {}, authorDecision: { status: 'inconnu' } };
        }
      })),
      certifyResearch: async author => {
        researchCalls++;
        return { works: author.works, cert: {}, certTrace: {}, authorDecision: { status: 'poete', src: 'passe rapide' } };
      },
      certifyAgent: async (author, options) => {
        agentModes.push(options.quickOnly);
        if (options.quickOnly) return { works: author.works, cert: {}, certTrace: {}, authorDecision: { status: 'poete', src: 'passe rapide agent' } };
        const key = normKey(author.works[0]);
        return {
          works: author.works,
          cert: { [key]: 'ol' },
          certTrace: { [key]: { sourceCode: 'ol', verdict: 'poetic', proofType: 'source' } },
          authorDecision: { status: 'certifie', src: 'certification complète agent' },
          certified: 1,
          removed: 0,
          flagged: 0
        };
      }
    });
    assert.strictEqual(discoveryCertifications, 0, 'la découverte ne doit pas certifier à la place du second agent');
    assert.strictEqual(researchCalls, 0, 'les nouvelles découvertes doivent être certifiées par le second agent');
    assert.deepStrictEqual(agentModes, [true, false], 'le second agent doit faire sa passe rapide puis sa certification complète');
    assert.strictEqual(result.agent.certified, 1, 'le second agent doit compter sa certification');
    const output = JSON.parse(fs.readFileSync(outputFile, 'utf8'));
    assert.strictEqual(output.authors.length, 1);
    assert.strictEqual(output.authors[0].workCert[normKey('Recueil neutre')], 'ol');
    assert.ok(Object.values(output.authors[0].workYears || {}).includes(2001), 'les dates doivent être conservées après certification par le second agent');
    assert.strictEqual(JSON.parse(fs.readFileSync(queueFile, 'utf8')).authors[0].state, 'integre');
  } finally {
    fs.rmSync(delegatedAgentDir, { recursive: true, force: true });
  }

  assert.strictEqual(isTwentiethCentury({ birth: '1880', death: '1950' }), true);
  assert.strictEqual(isTwentiethCentury({ birth: '1880', death: '1900' }), false);
  assert.strictEqual(isTwentiethCentury({ birth: '2001' }), false);
  assert.strictEqual(isTwentiethCentury({}), true);
  assert.strictEqual(quickAuthorDecision({ wikidataId: 'Q1', researchEvidence: [{ title: 'Poèmes', verdict: 'poetic', src: 'Wikidata' }] }).status, 'certifie');
  assert.strictEqual(quickAuthorDecision({ wikidataId: 'Q1', poetProfile: true }).status, 'poete');
  assert.strictEqual(quickAuthorDecision({ poetProfile: true }), null);
  assert.strictEqual(quickAuthorDecision({ wikidataId: 'Q1', description: 'compositeur', poetProfile: true }), null);

  const fastAuthor = {
    id: 'fast', fullName: 'Rapide', wikidataId: 'Qfast', status: 'library', works: ['Poèmes', 'Roman'],
    researchEvidence: [
      { title: 'Poèmes', verdict: 'poetic', src: 'Wikidata' },
      { title: 'Roman', verdict: 'prose', src: 'Wikidata' }
    ]
  };
  const fastResult = await certifyAuthor(fastAuthor, {});
  assert.strictEqual(fastResult.cert[normKey('Poèmes')], 'wd');
  assert.strictEqual(fastResult.cert[normKey('Roman')], undefined);

  let quickFallbackCalls = 0;
  const quickWithoutEvidence = await certifyAuthor({ fullName: 'Sans Indice', works: ['Inconnu'], workCert: {} }, {
    quickOnly: true,
    sources: {
      bnfCatalog: async () => [],
      bnf: async () => { quickFallbackCalls++; return []; },
      ol: async () => { quickFallbackCalls++; return []; },
      gb: async () => { quickFallbackCalls++; return []; }
    }
  });
  assert.strictEqual(quickFallbackCalls, 0, 'une passe rapide sans indice ne doit pas lancer les recherches web complètes');
  assert.deepStrictEqual(quickWithoutEvidence.works, ['Inconnu']);

  const statsAuthors = [
    { works: ['Poèmes', 'Roman'], workCert: { poèmes: 'wd', roman: 'llm' } },
    { works: ['Autre'], workCert: { autre: 'fiable' } }
  ];
  const previousCerts = new Map([
    [statsAuthors[0], { poèmes: 'wd' }],
    [statsAuthors[1], {}]
  ]);
  const stats = certificationStats(statsAuthors, previousCerts);
  assert.strictEqual(stats.totalWorks, 3);
  assert.strictEqual(stats.certifiedWorks, 2);
  assert.strictEqual(stats.previousCertifiedWorks, 1);
  assert.strictEqual(stats.certificationRate, '66.7');
  assert.strictEqual(stats.previousRate, '33.3');
  assert.strictEqual(stats.rateEvolution, '33.3');
  assert.strictEqual(statsAuthors[0].workCertBeforePassage, undefined);
  const llmOnlyStats = certificationStats([{ works: ['Poème'], workCert: { poème: 'llm' } }], new Map());
  assert.strictEqual(llmOnlyStats.certifiedWorks, 0);
  assert.strictEqual(llmOnlyStats.certificationRate, '0.0');

  const globalAuthor = { works: ['Global'], workCert: { global: 'wd' } };
  const globalAuthors = statsAuthors.concat(globalAuthor);
  const globalPreviousCerts = new Map(previousCerts);
  globalPreviousCerts.set(globalAuthor, {});
  const globalStats = certificationStats(statsAuthors, previousCerts, globalAuthors, globalPreviousCerts);
  assert.strictEqual(globalStats.totalWorks, 3);
  assert.strictEqual(globalStats.globalRate, '75.0');
  assert.strictEqual(globalStats.globalRateEvolution, '50.0');
  const certificateurSource = fs.readFileSync(__dirname + '/certificateur.js', 'utf8');
  assert.ok(!certificateurSource.includes(String.fromCharCode(92) + 'u0019'));
  assert.ok(!certificateurSource.includes(String.fromCharCode(92) + 'u001e'));

  const parallelId = Date.now().toString(36);
  const parallelTitle1 = 'Poème un ' + parallelId;
  const parallelTitle2 = 'Poème deux ' + parallelId;
  let activeSources = 0, maxActiveSources = 0, googleCalls = 0;
  const pause = () => new Promise(resolve => setTimeout(resolve, 20));
  const parallelResult = await certifyAuthor({
    id: 'parallel', fullName: 'Parallèle Test', status: 'library', works: [parallelTitle1, parallelTitle2], researchEvidence: []
  }, {
    sourceWorkers: 2,
    sources: {
      bnfCatalog: async () => null,
      bnf: async () => {
        activeSources++;
        maxActiveSources = Math.max(maxActiveSources, activeSources);
        await pause();
        activeSources--;
        return [];
      },
      ol: async title => {
        await pause();
        return [{ title, subjects: ['Poetry'] }];
      },
      gb: async () => { googleCalls++; return []; }
    }
  });
  assert.ok(maxActiveSources >= 2, 'deux œuvres doivent interroger les sources en parallèle');
  assert.strictEqual(googleCalls, 0, 'OpenLibrary concluant évite Google Books');
  assert.strictEqual(parallelResult.cert[normKey(parallelTitle1)], 'ol');
  assert.strictEqual(parallelResult.cert[normKey(parallelTitle2)], 'ol');
  assert.strictEqual(parseArgs(['node', 'x', '--source-workers', '2']).sourceWorkers, 2);
  assert.strictEqual(parseArgs(['node', 'x', '--bulk-size', '5']).bulkSize, 5);
  assert.strictEqual(parseArgs(['node', 'x', '--recherche']).decouvrir, true);
  assert.strictEqual(parseArgs(['node', 'x', '--integrer-attente']).integrerAttente, true);
  assert.strictEqual(parseArgs(['node', 'x', '--agent']).agent, true);
  assert.strictEqual(parseArgs(['node', 'x', '--auto-integrate']).autoIntegrate, true);
  assert.strictEqual(parseArgs(['node', 'x', '--agent-continuous']).agentContinuous, true);
  assert.strictEqual(parseArgs(['node', 'x', '--agent-interval', '1000']).agentInterval, 1000);
  assert.strictEqual(parseArgs(['node', 'x']).enrichWorkDates, true, 'les dates des œuvres sont enrichies par défaut dans le CLI');
  assert.strictEqual(parseArgs(['node', 'x', '--sans-dates-oeuvres']).enrichWorkDates, false);
  assert.strictEqual(parseArgs(['node', 'x', '--work-date-cap', '0']).workDateCap, 0);
  assert.strictEqual(parseArgs(['node', 'x', '--local-base', 'local.json']).localBase, 'local.json');
  let quickAfterConflict = false;
  await certifyAuthor({
    fullName: 'Lilach Lachman', wikidataId: 'Q1', works: [], researchAuthorLabel: 'John Keats',
    researchEvidence: [{ title: 'Poèmes', verdict: 'poetic', src: 'Wikidata' }]
  }, { onQuickDecision: () => { quickAfterConflict = true; } });
  assert.strictEqual(quickAfterConflict, false);

  await assert.rejects(responseText({
    text: () => new Promise(() => {}),
    body: { cancel: () => Promise.resolve() }
  }, 20), /délai de lecture dépassé/);

  const fallbackDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-fallback-'));
  try {
    const localBase = path.join(fallbackDir, 'base.json');
    fs.writeFileSync(localBase, JSON.stringify({ authors: [{ fullName: 'Base locale' }] }));
    const offline = async () => { throw new Error('hors ligne'); };
    const fallback = await loadRunBase({ recherche: true, localBase, downloadBase: offline });
    assert.strictEqual(fallback.authors[0].fullName, 'Base locale');
    const emptyRemote = await loadRunBase({ recherche: true, localBase, downloadBase: async () => ({ authors: [], baseVersion: 99 }) });
    assert.strictEqual(emptyRemote.authors[0].fullName, 'Base locale', 'une base distante vide ne doit pas effacer la copie locale');
    await assert.rejects(loadRunBase({ localBase, downloadBase: offline }), /hors ligne/);
  } finally {
    fs.rmSync(fallbackDir, { recursive: true, force: true });
  }

  const sparqlRows = [
    { author: { value: 'http://www.wikidata.org/entity/Q1' }, work: { value: 'http://www.wikidata.org/entity/W1' }, workLabel: { value: 'Recueil test' }, desc: { value: 'recueil de poèmes' }, autLabel: { value: 'Auteur Un' } },
    { author: { value: 'http://www.wikidata.org/entity/Q2' }, work: { value: 'http://www.wikidata.org/entity/W2' }, workLabel: { value: 'Roman test' }, desc: { value: 'roman' }, autLabel: { value: 'Auteur Deux' } }
  ];
  const parsedRows = parseWikidataWorksRows(sparqlRows, ['Q1', 'Q2']);
  assert.strictEqual(parsedRows.get('Q1')[0].verdict, 'poetic');
  assert.strictEqual(parsedRows.get('Q2')[0].verdict, 'prose');
  assert.strictEqual(parsedRows.get('Q1').autLabel, 'Auteur Un');
  const ambiguousRows = parseWikidataWorksRows([
    { author: { value: 'http://www.wikidata.org/entity/Q9999' }, work: { value: 'http://www.wikidata.org/entity/W1' }, workLabel: { value: 'Anthologie ambiguous' }, gLabel: { value: 'Poésie' }, cLabel: { value: 'Anthologie' }, desc: { value: 'recueil de poèmes' } },
    { author: { value: 'http://www.wikidata.org/entity/Q9999' }, work: { value: 'http://www.wikidata.org/entity/W2' }, workLabel: { value: 'Texte ambigu' }, desc: { value: 'recueil de poèmes et roman' } }
  ], ['Q9999']);
  assert.deepStrictEqual(ambiguousRows.get('Q9999').map(work => work.verdict), ['neutral', 'neutral'], 'les genres contradictoires ne doivent pas certifier automatiquement');
  let bulkRequests = 0;
  const bulkWorks = await wikidataAuthorsWorksBulk(['Q1', 'Q2'], {
    apiJSON: async () => { bulkRequests++; return { results: { bindings: sparqlRows } }; }
  });
  assert.strictEqual(bulkRequests, 1, 'deux QID doivent être lus dans un même lot');
  assert.strictEqual(bulkWorks.get('Q1')[0].title, 'Recueil test');
  assert.strictEqual(bulkWorks.get('Q2')[0].verdict, 'prose');
  let chunkRequests = 0;
  await wikidataAuthorsWorksBulk(Array.from({ length: 23 }, (_, index) => 'Q' + (index + 1)), {
    bulkSize: 10,
    apiJSON: async () => { chunkRequests++; return { results: { bindings: [] } }; }
  });
  assert.strictEqual(chunkRequests, 3, '23 QID avec des lots de 10 doivent produire 3 requêtes');

  const fallbackRows = (qid, title) => [{
    author: { value: 'http://www.wikidata.org/entity/' + qid },
    work: { value: 'http://www.wikidata.org/entity/W' + qid.slice(1) },
    workLabel: { value: title },
    desc: { value: 'recueil de poèmes' },
    autLabel: { value: 'Auteur ' + qid }
  }];
  let fallbackCalls = 0;
  const fallbackWorks = await wikidataAuthorsWorksBulk(['Q9001', 'Q9002'], {
    bulkSize: 2,
    sourceWorkers: 1,
    apiJSON: async url => {
      fallbackCalls++;
      if (fallbackCalls === 1) throw new Error('HTTP 502 — test');
      const qid = decodeURIComponent(url).includes('wd:Q9001') ? 'Q9001' : 'Q9002';
      return { results: { bindings: fallbackRows(qid, 'Poème ' + qid) } };
    }
  });
  assert.strictEqual(fallbackCalls, 3, 'le lot en échec doit être repris par QID');
  assert.strictEqual(fallbackWorks.get('Q9001')[0].title, 'Poème Q9001');
  assert.strictEqual(fallbackWorks.get('Q9002')[0].title, 'Poème Q9002');

  let unavailableCalls = 0;
  const unavailableWorks = await wikidataAuthorsWorksBulk(['Q9101', 'Q9102', 'Q9103', 'Q9104'], {
    bulkSize: 2,
    workers: 1,
    sourceWorkers: 1,
    apiJSON: async () => { unavailableCalls++; throw new Error('HTTP 502 — test'); }
  });
  assert.strictEqual(unavailableCalls, 2, 'la panne serveur doit suspendre le repli après une erreur');
  assert.strictEqual(unavailableWorks.size, 4);
  for (const qid of ['Q9101', 'Q9102', 'Q9103', 'Q9104']) assert.deepStrictEqual(unavailableWorks.get(qid), []);
  const researchBacklogDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-research-backlog-'));
  try {
    const queueFile = path.join(researchBacklogDir, 'attente.json');
    saveQueue(queueFile, Array.from({ length: 3 }, (_, index) => ({
      id: 'old' + index, fullName: 'Ancien ' + index, status: 'library', works: ['Poemes'], state: 'attente'
    })));
    const events = [];
    const backlogModes = [];
    const result = await runParallelResearch({ authors: [] }, {
      attenteFile: queueFile, researchQueueLimit: 1, workers: 1, workTriedVersion: '97'
    }, {
      discover: async (base, opts) => {
        await opts.onCandidate({ id: 'fresh', fullName: 'Fresh', status: 'library', works: ['Poemes'] });
      },
      certify: async (author, progress, meta) => {
        events.push(author.id);
        backlogModes.push(!!(meta && meta.backlog));
        author.authorCert = { status: 'certifie' };
        author.workCert = { poemes: 'wd' };
        return author;
      }
    });
    assert.deepStrictEqual(events, ['fresh', 'old0'], 'les nouveautés doivent passer avant l’arrière-file bornée');
    assert.deepStrictEqual(backlogModes, [false, true], 'seuls les anciens candidats de la file doivent utiliser le repli complet');
    assert.strictEqual(result.certified.length, 2);
    assert.strictEqual(result.pending, 2);
  } finally {
    fs.rmSync(researchBacklogDir, { recursive: true, force: true });
  }

  const backlogOptionsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-backlog-options-'));
  try {
    const baseFile = path.join(backlogOptionsDir, 'base.json');
    const queueFile = path.join(backlogOptionsDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [] }));
    saveQueue(queueFile, [{ id: 'old', fullName: 'Ancien Candidat', status: 'library', works: ['Poemes'], state: 'attente' }]);
    let receivedOptions;
    await runRecherche({
      in: baseFile,
      decouvrir: false,
      attenteFile: queueFile,
      workers: 1,
      certifyResearch: async (author, opts) => {
        receivedOptions = opts;
        const key = normKey(author.works[0]);
        return {
          works: author.works,
          cert: { [key]: 'wd' },
          certTrace: { [key]: { sourceCode: 'wd', verdict: 'poetic', proofType: 'source' } },
          authorDecision: { status: 'certifie', src: 'test' }
        };
      }
    });
    assert.strictEqual(receivedOptions.quickOnly, false, 'un ancien candidat de la file doit recevoir la certification complète');
    assert.strictEqual(receivedOptions.webCap, 8, 'le repli de l’arrière-file doit rester borné');
  } finally {
    fs.rmSync(backlogOptionsDir, { recursive: true, force: true });
  }

  const agentQueueDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-agent-queue-'));
  try {
    const baseFile = path.join(agentQueueDir, 'base.json');
    const outputFile = path.join(agentQueueDir, 'out.json');
    const queueFile = path.join(agentQueueDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [] }));
    saveQueue(queueFile, [{ id: 'pending', fullName: 'Poète En Attente', wikidataId: 'Q910001', status: 'library', works: ['Recueil'], researchEvidence: [{ title: 'Recueil', verdict: 'poetic', src: 'Wikidata', year: 2018 }], state: 'attente' }]);
    let calls = 0;
    const stats = await runSecondAgent({
      in: baseFile, out: outputFile, attenteFile: queueFile,
      removals: { ecartes: [], invalidations: [] }, agentEnrich: false, workers: 1,
      certifyAgent: async author => {
        calls++;
        return { works: author.works, cert: { recueil: 'wd' }, certTrace: { recueil: { sourceCode: 'wd', verdict: 'poetic' } }, authorDecision: { status: 'certifie' } };
      }
    });
    const output = JSON.parse(fs.readFileSync(outputFile, 'utf8'));
    const queue = JSON.parse(fs.readFileSync(queueFile, 'utf8'));
    assert.strictEqual(calls, 1, 'le second agent autonome doit certifier le candidat de la file');
    assert.strictEqual(stats.integrated, 1);
    assert.strictEqual(output.authors.length, 1);
    assert.strictEqual(queue.authors[0].state, 'integre');
  } finally {
    fs.rmSync(agentQueueDir, { recursive: true, force: true });
  }

  const agentStateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-agent-state-'));
  try {
    const baseFile = path.join(agentStateDir, 'base.json');
    const outputFile = path.join(agentStateDir, 'out.json');
    const queueFile = path.join(agentStateDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [] }));
    saveQueue(queueFile, [{
      id: 'ready', fullName: 'Déjà Certifié', wikidataId: 'Q910004', status: 'library', works: ['Recueil'],
      workCert: { recueil: 'wd' }, authorCert: { status: 'certifie' }, workTried: '97', state: 'attente'
    }]);
    let calls = 0;
    const stats = await runSecondAgent({
      in: baseFile, out: outputFile, attenteFile: queueFile,
      removals: { ecartes: [], invalidations: [] }, agentEnrich: false, workers: 1,
      certifyAgent: async author => { calls++; return { works: author.works, cert: {}, authorDecision: { status: 'inconnu' } }; }
    });
    assert.strictEqual(calls, 0, 'une certification fiable existante ne doit pas être refaite');
    assert.strictEqual(stats.integrated, 1);
    assert.strictEqual(JSON.parse(fs.readFileSync(queueFile, 'utf8')).authors[0].state, 'integre');
  } finally {
    fs.rmSync(agentStateDir, { recursive: true, force: true });
  }

  const agentBatchDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-agent-batch-'));
  try {
    const baseFile = path.join(agentBatchDir, 'base.json');
    const outputFile = path.join(agentBatchDir, 'out.json');
    const queueFile = path.join(agentBatchDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [] }));
    saveQueue(queueFile, Array.from({ length: 25 }, (_, index) => ({
      id: 'pending' + index, fullName: 'Candidat ' + index, wikidataId: 'Q91' + String(index).padStart(4, '0'),
      status: 'library', works: ['Recueil'], state: 'attente'
    })));
    let calls = 0;
    const stats = await runSecondAgent({
      in: baseFile, out: outputFile, attenteFile: queueFile,
      removals: { ecartes: [], invalidations: [] }, agentEnrich: false, workers: 1,
      certifyAgent: async author => {
        calls++;
        return { works: author.works, cert: { recueil: 'wd' }, certTrace: { recueil: { sourceCode: 'wd', verdict: 'poetic' } }, authorDecision: { status: 'certifie' } };
      }
    });
    const queue = JSON.parse(fs.readFileSync(queueFile, 'utf8'));
    assert.strictEqual(calls, 20, 'une passe avec repli complet doit rester bornée à 20 candidats');
    assert.strictEqual(stats.integrated, 20);
    assert.strictEqual(queue.authors.filter(author => author.state === 'integre').length, 20);
    assert.strictEqual(queue.authors.filter(author => author.state === 'attente').length, 5);
  } finally {
    fs.rmSync(agentBatchDir, { recursive: true, force: true });
  }

  const agentFallbackDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-agent-fallback-'));
  try {
    const baseFile = path.join(agentFallbackDir, 'base.json');
    const outputFile = path.join(agentFallbackDir, 'out.json');
    const queueFile = path.join(agentFallbackDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [] }));
    saveQueue(queueFile, [{ id: 'pending', fullName: 'Poète Repli', wikidataId: 'Q910002', status: 'library', poetProfile: true, works: ['Recueil'], researchEvidence: [{ title: 'Recueil', verdict: 'neutral', src: 'Wikidata', year: 2018 }], state: 'attente' }]);
    const modes = [];
    const stats = await runSecondAgent({
      in: baseFile, out: outputFile, attenteFile: queueFile,
      removals: { ecartes: [], invalidations: [] }, agentEnrich: false, workers: 1,
      certifyAgent: async (author, opts) => {
        modes.push({ quickOnly: opts.quickOnly, webCap: opts.webCap });
        return certifyAuthor(author, opts);
      },
      sources: {
        bnfCatalog: async () => [],
        ol: async () => [{ title: 'Recueil', subjects: ['Poetry'] }]
      }
    });
    const output = JSON.parse(fs.readFileSync(outputFile, 'utf8'));
    assert.deepStrictEqual(modes.map(mode => mode.quickOnly), [true, false]);
    assert.strictEqual(modes[1].webCap, 8, 'le repli complet doit rester borné');
    assert.strictEqual(stats.integrated, 1);
    assert.strictEqual(output.authors[0].workCert.recueil, 'ol');
  } finally {
    fs.rmSync(agentFallbackDir, { recursive: true, force: true });
  }

  {
    const author = { fullName: 'Dates Wikidata', wikidataId: 'Qdates', status: 'library', works: ['Poemes'] };
    const queries = [];
    const stats = await enrichAuthorProfiles({ authors: [author] }, {
      sparqlRows: async query => {
        queries.push(query);
        return [{
          qid: { value: 'Qdates' },
          image: { value: 'https://commons.wikimedia.org/wiki/Special:FilePath/Test.jpg' },
          birth: { value: '+1943-07-24T00:00:00Z' },
          death: { value: '+2020-01-01T00:00:00Z' },
          desc: { value: 'poète français' }
        }];
      }
    });
    assert.strictEqual(author.birth, '1943');
    assert.strictEqual(author.death, '2020');
    assert.strictEqual(stats.dates, 2);
    assert.ok(queries[0].includes('wdt:P569 ?birth'));
    assert.ok(queries[0].includes('wdt:P570 ?death'));
    assert.ok(!queries[0].includes('wdt:P569 ?b.'));
  }

  {
    const base = { authors: [] };
    const entry = {
      id: 'raw-candidate', fullName: 'Candidat Brut', wikidataId: 'Qrawcandidate',
      status: 'library', works: ['Poemes'], workCert: {}, state: 'attente'
    };
    const events = [];
    await runAgentCycle({
      includeBase: false,
      agentFallback: false,
      workers: 1,
      enrichWorkDates: false,
      enrichProfiles: async ({ authors }) => {
        events.push('profiles');
        for (const author of authors) {
          author.imageUrl = 'https://example.test/portrait.jpg';
          author.birth = '1900';
          author.death = '1980';
          author.description = 'poète français';
        }
        return { photos: authors.length, dates: authors.length * 2, descs: authors.length };
      },
      enrichAuthorities: async authors => {
        events.push('authorities');
        for (const author of authors) { author.natQid = 'Q142'; author.bio = 'Biographie du candidat'; }
        return { natFlags: authors.length, nBio: authors.length };
      },
      certifyAgent: async author => {
        events.push('certify');
        return {
          works: author.works,
          cert: { poemes: 'wd' },
          certTrace: { poemes: { sourceCode: 'wd', verdict: 'poetic', proofType: 'source' } },
          authorDecision: { status: 'certifie', src: 'fixture' }
        };
      }
    }, base, { ecartes: [], invalidations: [] }, { entries: [entry], persist: () => {} });
    assert.deepStrictEqual(events, ['profiles', 'authorities', 'certify'], 'la candidate brute doit être enrichie avant sa certification');
    assert.strictEqual(base.authors.length, 1, 'la candidate certifiée doit être intégrée');
    assert.strictEqual(base.authors[0].bio, 'Biographie du candidat');
    assert.strictEqual(base.authors[0].natQid, 'Q142');
    assert.strictEqual(base.authors[0].imageUrl, 'https://example.test/portrait.jpg');
  }

  {
    const author = { fullName: 'Reprise Source', wikidataId: 'Qretry', status: 'library', works: ['Poemes'] };
    let fail = true;
    const options = {
      enrichWorkDates: false,
      enrichProfiles: async () => {
        if (fail) throw new Error('panne fixture');
        author.imageUrl = 'https://example.test/retry.jpg';
        return { photos: 1 };
      },
      enrichAuthorities: async () => ({})
    };
    const first = await enrichAgentAuthors([author], options);
    assert.strictEqual(first.failed, true);
    assert.strictEqual(author.enrichTried, undefined, 'une panne ne doit pas marquer la fiche comme enrichie');
    fail = false;
    const second = await enrichAgentAuthors([author], options);
    assert.strictEqual(second.failed, false);
    assert.ok(author.enrichTried, 'la reprise réussie doit pouvoir marquer la fiche');
  }

  {
    const currentVersion = fs.readFileSync(path.join(__dirname, 'VERSION'), 'utf8').trim();
    const author = { id: 'repeat', fullName: 'Fiche Répétée', wikidataId: 'Qrepeat', status: 'library', works: ['Poemes'] };
    const base = { authors: [author] };
    const entries = [{ id: 'repeat-entry', fullName: 'Fiche Répétée', wikidataId: 'Qrepeat', state: 'attente', workTried: currentVersion }];
    let enrichCalls = 0;
    let certifyCalls = 0;
    const options = {
      includeBase: true,
      agentFallback: false,
      workers: 1,
      enrichProfiles: async () => { enrichCalls++; return {}; },
      enrichAuthorities: async () => { enrichCalls++; return {}; },
      certifyAgent: async author => {
        certifyCalls++;
        return { works: author.works, cert: {}, certTrace: {}, authorDecision: { status: 'inconnu', src: 'fixture' } };
      }
    };
    const context = { entries };
    const removals = { ecartes: [], invalidations: [] };
    await runAgentCycle(options, base, removals, context);
    await runAgentCycle(options, base, removals, context);
    assert.strictEqual(enrichCalls, 2, 'une fiche déjà enrichie ne doit pas être retraitées à la passe suivante');
    assert.strictEqual(certifyCalls, 1, 'une certification sans progrès ne doit pas être relancée à la passe suivante');
  }

  const queueOnlyDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-agent-queue-only-'));
  try {
    const baseFile = path.join(queueOnlyDir, 'base.json');
    const outputFile = path.join(queueOnlyDir, 'out.json');
    const queueFile = path.join(queueOnlyDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [{ id: 'base-only', fullName: 'Fiche Base', status: 'library', works: ['Poemes'] }] }));
    saveQueue(queueFile, []);
    let enrichCalls = 0;
    let certifyCalls = 0;
    await runSecondAgent({
      in: baseFile,
      out: outputFile,
      attenteFile: queueFile,
      removals: { ecartes: [], invalidations: [] },
      agentQueueOnly: true,
      workers: 1,
      enrichProfiles: async () => { enrichCalls++; return {}; },
      enrichAuthorities: async () => { enrichCalls++; return {}; },
      certifyAgent: async author => {
        certifyCalls++;
        return { works: author.works, cert: {}, certTrace: {}, authorDecision: { status: 'inconnu' } };
      }
    });
    assert.strictEqual(enrichCalls, 0, 'le mode file uniquement ne doit pas enrichir toute la base');
    assert.strictEqual(certifyCalls, 0, 'le mode file uniquement ne doit pas certifier toute la base');
    assert.strictEqual(parseArgs(['node', 'x', '--agent-queue-only']).agentQueueOnly, true);
  } finally {
    fs.rmSync(queueOnlyDir, { recursive: true, force: true });
  }

  const backfillDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-agent-backfill-'));
  try {
    const baseFile = path.join(backfillDir, 'base.json');
    const outputFile = path.join(backfillDir, 'out.json');
    const queueFile = path.join(backfillDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [{ id: 'backfill', fullName: 'Fiche À Compléter', wikidataId: 'Qbackfill', status: 'library', works: ['Poemes'], workCert: {} }] }));
    saveQueue(queueFile, []);
    let profileCalls = 0;
    let certificationCalls = 0;
    await runSecondAgent({
      in: baseFile, out: outputFile, attenteFile: queueFile,
      removals: { ecartes: [], invalidations: [] },
      agentQueueOnly: true, agentEnrichBase: true, agentCertifyBase: false,
      workers: 1, enrichWorkDates: false,
      enrichProfiles: async ({ authors }) => {
        profileCalls++;
        for (const author of authors) author.birth = '1943';
        return { dates: authors.length };
      },
      enrichAuthorities: async () => ({}),
      certifyAgent: async author => {
        certificationCalls++;
        return { works: author.works, cert: {}, authorDecision: { status: 'inconnu' } };
      }
    });
    const output = JSON.parse(fs.readFileSync(outputFile, 'utf8'));
    assert.strictEqual(output.authors[0].birth, '1943');
    assert.strictEqual(profileCalls, 1);
    assert.strictEqual(certificationCalls, 0, 'le backfill ne doit pas recertifier toute la base');
    assert.strictEqual(parseArgs(['node', 'x', '--agent-enrich-base', '--agent-no-base-certify']).agentEnrichBase, true);
    assert.strictEqual(parseArgs(['node', 'x', '--agent-no-base-certify']).agentCertifyBase, false);
  } finally {
    fs.rmSync(backfillDir, { recursive: true, force: true });
  }

  const agentRetryDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-agent-retry-'));
  try {
    const baseFile = path.join(agentRetryDir, 'base.json');
    const outputFile = path.join(agentRetryDir, 'out.json');
    const queueFile = path.join(agentRetryDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [] }));
    saveQueue(queueFile, [{ id: 'pending', fullName: 'Sans Preuve', wikidataId: 'Q910003', status: 'library', works: ['Inconnu'], state: 'attente' }]);
    let calls = 0;
    const certifyAgent = async author => {
      calls++;
      return { works: author.works, cert: {}, certTrace: {}, authorDecision: { status: 'poete', src: 'fixture' } };
    };
    const options = {
      in: baseFile, out: outputFile, attenteFile: queueFile,
      removals: { ecartes: [], invalidations: [] }, agentEnrich: false, workers: 1, certifyAgent
    };
    await runSecondAgent(options);
    const firstCalls = calls;
    await runSecondAgent(options);
    assert.strictEqual(calls, firstCalls, 'un candidat sans progrès ne doit pas être retenté à chaque passe');
  } finally {
    fs.rmSync(agentRetryDir, { recursive: true, force: true });
  }

  const certificationDateAuthor = { fullName: 'Date Test', works: ['Recueil'], workCert: {}, authorCert: { status: 'poete' } };
  await certifyAuthor(certificationDateAuthor, {
    quickOnly: false, secondControl: false, webCap: 1,
    sources: {
      bnfCatalog: async () => [{ title: 'Recueil', types: ['txt'], subjects: ['Poésie'], authors: ['Date Test'], year: 2001 }],
      ol: async () => [], gb: async () => []
    }
  });
  assert.strictEqual(getWorkYear(certificationDateAuthor, 'Recueil'), 2001, 'la certification doit aussi enregistrer la date de l’œuvre');

  const dateAuthor = {
    fullName: 'Date Test', wikidataId: 'Qdate', status: 'library',
    works: ['Recueil Wikidata', 'Recueil BnF', 'Recueil OpenLibrary', 'Recueil Google', 'Recueil Inconnu'],
    workCert: {}, authorCert: { status: 'certifie' }
  };
  const dateCalls = { wd: 0, bnf: 0, ol: 0, gb: 0 };
  const dateOptions = {
    enrichWorkDates: true, enrichProfiles: false, enrichAuthorities: false, workDateCap: 10,
    sources: {
      wikidataAuthorWorks: async () => { dateCalls.wd++; return [{ title: 'Recueil Wikidata', year: 2001 }]; },
      bnfCatalog: async () => { dateCalls.bnf++; return [{ title: 'Recueil BnF', year: 1999 }]; },
      ol: async title => {
        dateCalls.ol++;
        return title === 'Recueil OpenLibrary' ? [{ title, year: 2020 }] : [];
      },
      gb: async title => {
        dateCalls.gb++;
        return title === 'Recueil Google' ? [{ volumeInfo: { title, authors: ['Date Test'], publishedDate: '1950-05-01' } }] : [];
      }
    }
  };
  const firstDateStats = await enrichAgentAuthors([dateAuthor], dateOptions);
  assert.strictEqual(firstDateStats.workDates.changed, 4, 'les quatre sources de dates doivent être utilisées');
  assert.strictEqual(getWorkYear(dateAuthor, 'Recueil Wikidata'), 2001);
  assert.strictEqual(getWorkYear(dateAuthor, 'Recueil BnF'), 1999);
  assert.strictEqual(getWorkYear(dateAuthor, 'Recueil OpenLibrary'), 2020);
  assert.strictEqual(getWorkYear(dateAuthor, 'Recueil Google'), 1950);
  assert.strictEqual(getWorkYear(dateAuthor, 'Recueil Inconnu'), null);
  assert.strictEqual(dateCalls.ol, 3, 'OpenLibrary ne doit être appelée que pour les dates encore manquantes');
  assert.strictEqual(dateCalls.gb, 2, 'Google Books ne doit servir qu’en repli');
  assert.ok(dateAuthor.workDatesTried, 'la passe de dates doit être mémorisée');
  const callsAfterFirstDatePass = JSON.stringify(dateCalls);
  await enrichAgentAuthors([dateAuthor], dateOptions);
  assert.strictEqual(JSON.stringify(dateCalls), callsAfterFirstDatePass, 'une œuvre sans date ne doit pas relancer les sources à chaque passe');
  const previousDateMarker = dateAuthor.workDatesTried;
  dateAuthor.works.push('Nouvelle œuvre');
  await enrichAgentAuthors([dateAuthor], dateOptions);
  assert.notStrictEqual(dateAuthor.workDatesTried, previousDateMarker, 'une nouvelle œuvre doit invalider le marqueur des dates');
  assert.strictEqual(dateCalls.wd, 2, 'la nouvelle œuvre doit déclencher une nouvelle recherche de dates');

  const researchDateDir = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-research-dates-'));
  try {
    const baseFile = path.join(researchDateDir, 'base.json');
    const queueFile = path.join(researchDateDir, 'attente.json');
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [{
      id: 'research-date', fullName: 'Chercheur Dates', wikidataId: 'Qresearchdate', status: 'library',
      works: ['Recueil'], researchEvidence: []
    }] }));
    let wikidataDateCalls = 0;
    await runRecherche({
      in: baseFile,
      decouvrir: false,
      attenteFile: queueFile,
      workers: 1,
      enrichWorkDates: true,
      workDateCap: 5,
      certifyResearch: async author => {
        const key = normKey(author.works[0]);
        return {
          works: author.works,
          cert: { [key]: 'wd' },
          certTrace: { [key]: { sourceCode: 'wd', verdict: 'poetic', proofType: 'source' } },
          authorDecision: { status: 'certifie', src: 'fixture' }
        };
      },
      sources: {
        wikidataAuthorWorks: async () => {
          wikidataDateCalls++;
          return [{ title: 'Recueil', year: 2001 }];
        },
        bnfCatalog: async () => [],
        ol: async () => [],
        gb: async () => []
      }
    });
    const queued = JSON.parse(fs.readFileSync(queueFile, 'utf8')).authors[0];
    assert.strictEqual(getWorkYear(queued, 'Recueil'), 2001, 'le chercheur doit enregistrer la date après sa certification');
    assert.strictEqual(wikidataDateCalls, 1, 'la date déjà trouvée ne doit pas déclencher une seconde requête');
    assert.ok(queued.workDatesTried, 'le marqueur doit éviter une nouvelle passe de dates du second agent');
  } finally {
    fs.rmSync(researchDateDir, { recursive: true, force: true });
  }

  {
    const base = { authors: [
      { id: 'base-only', fullName: 'Fiche Hors Lot', status: 'library', works: ['Poemes'], workCert: {} },
      { id: 'associated', fullName: 'Fiche Associée', wikidataId: 'Qassociated', status: 'library', works: ['Recueil'], workCert: {} }
    ] };
    const entries = [{ id: 'candidate', fullName: 'Fiche Associée', wikidataId: 'Qassociated', status: 'library', works: ['Recueil'], state: 'attente' }];
    const certified = [];
    await runAgentCycle({
      includeBase: false,
      agentEnrich: false,
      agentFallback: false,
      workers: 1,
      certifyAgent: async author => {
        certified.push(author.id || author.fullName);
        return {
          works: author.works,
          cert: { [normKey(author.works[0])]: 'wd' },
          certTrace: {},
          authorDecision: { status: 'certifie', src: 'fixture' }
        };
      }
    }, base, { ecartes: [], invalidations: [] }, { entries });
    assert.deepStrictEqual(certified, ['candidate'], 'le second agent ne doit pas certifier une fiche hors du lot pendant la recherche');
    assert.strictEqual(base.authors[0].workCert.poemes, undefined);
  }

  console.log('Tests du pipeline et de la certification rapide : OK');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
