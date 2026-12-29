'use strict';

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const {
  bnfWorkVerdict,
  parseBnfTypes,
  parseBnfNoticeHtml,
  bnfWorkVerdictWithNotice,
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

const fidelXml = '<srw:records><srw:record><srw:recordData><mxc:record>' +
  '<mxc:datafield tag="245"><mxc:subfield code="a">La fiction Fidel</mxc:subfield><mxc:subfield code="d">Multimédia multisupport</mxc:subfield><mxc:subfield code="e">essai romancé</mxc:subfield><mxc:subfield code="f">Zoé Valdés</mxc:subfield></mxc:datafield>' +
  '<mxc:datafield tag="051"><mxc:subfield code="a">txt</mxc:subfield></mxc:datafield>' +
  '<mxc:datafield tag="676"><mxc:subfield code="a">Histoire - Cuba - Biographie</mxc:subfield></mxc:datafield>' +
  '<mxc:datafield tag="020"><mxc:subfield code="a">ark:/12148/cb41440807r</mxc:subfield></mxc:datafield>' +
  '</mxc:record></srw:recordData></srw:record></srw:records>';
const fidelRecords = parseBnfTypes(fidelXml);
const fidelVerdict = bnfWorkVerdict(fidelRecords, 'La fiction Fidel', 'Zoé Valdès');
assert.strictEqual(fidelVerdict.verdict, 'prose');
assert.strictEqual(fidelVerdict.proofType, 'genre');
assert.ok(fidelVerdict.genres.includes('essai romancé'));

const fidelHtml = '<p class="notice"><span class="notice-label">Titre(s)&nbsp;:&nbsp;</span><span>La fiction Fidel [Multimédia multisupport] : essai romancé / Zoé Valdés</span></p>' +
  '<p class="notice"><span class="notice-label">Genre&nbsp;:&nbsp;</span><span>non fiction</span></p>' +
  '<p class="notice"><span class="notice-label">Circuit de distribution&nbsp;:&nbsp;</span><span>édition commerciale</span></p>' +
  '<p class="notice"><span class="notice-label">Titre(s)&nbsp;:&nbsp;</span><span>Notice liée sans rapport</span></p>';
const fidelNotice = parseBnfNoticeHtml(fidelHtml);
assert.strictEqual(fidelNotice.genres[0], 'non fiction');
assert.ok(fidelNotice.title.startsWith('La fiction Fidel'));
assert.strictEqual(fidelNotice.title.includes('Notice liée'), false);

const conflictingGenre = bnfWorkVerdict([{
  title: 'Recueil', types: ['txt'], subjects: [], authors: [], deweys: [], genres: ['Poésie', 'Essai']
}], 'Recueil', 'Auteur Test');
assert.strictEqual(conflictingGenre.verdict, 'texte');
assert.strictEqual(conflictingGenre.proofType, 'genre-conflict');

const genreEvidence = {
  title: 'Recueil', verdict: 'poetic', src: 'BnF : genre poésie — poésie', proofType: 'genre',
  reason: 'Genre BnF explicitement poétique', subjects: [], types: ['txt'], deweys: [], arks: ['ark:/12148/test'], genres: ['Poésie']
};
const genreAuthor = { fullName: 'Auteur Genre', works: ['Recueil'], workCert: {} };
const genreResult = applyCertification(genreAuthor, [genreEvidence], null, {});
assert.strictEqual(genreResult.cert.recueil, 'bnf');
assert.strictEqual(genreResult.certTrace.recueil.proofType, 'genre');
assert.deepStrictEqual(genreResult.certTrace.recueil.genres, ['Poésie']);
const genreControlled = secondControl(genreAuthor, genreResult, [genreEvidence]);
assert.strictEqual(genreControlled.cert.recueil, 'bnf');
assert.strictEqual(genreControlled.certTrace.recueil.proofType, 'genre');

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

  const genreQueue = path.join(directory, 'genre.json');
  saveQueue(genreQueue, [{
    id: 'genre-bnf', fullName: 'Genre BnF', works: ['Recueil'],
    workCert: { recueil: 'bnf' },
    workCertTrace: { recueil: { proofType: 'genre', sourceCode: 'bnf', verdict: 'poetic', genres: ['Poésie'] } },
    authorCert: { status: 'certifie' }, state: 'certifie'
  }]);
  const genreBase = { authors: [] };
  assert.strictEqual(integrateCertified(genreBase, genreQueue, false), 1);
  assert.strictEqual(genreBase.authors[0].workCertTrace.recueil.proofType, 'genre');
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

async function verifyBnfNotice() {
  const record = {
    title: 'La fiction Fidel', types: ['txt'], subjects: [], authors: [], deweys: [], genres: [],
    ark: 'ark:/12148/cb41440807r'
  };
  let calls = 0;
  const cache = new Map();
  const options = {
    bnfNoticeCache: cache,
    bnfNoticeLoader: async ark => {
      calls++;
      assert.strictEqual(ark, 'ark:/12148/cb41440807r');
      return fidelHtml;
    }
  };
  assert.strictEqual(bnfWorkVerdict([record], 'La fiction Fidel', 'Zoé Valdès').verdict, 'texte');
  const enriched = await bnfWorkVerdictWithNotice([record], 'La fiction Fidel', 'Zoé Valdès', options);
  assert.strictEqual(enriched.verdict, 'prose');
  assert.strictEqual(enriched.proofType, 'genre');
  assert.ok(enriched.genres.includes('non fiction'));
  await bnfWorkVerdictWithNotice([record], 'La fiction Fidel', 'Zoé Valdès', options);
  assert.strictEqual(calls, 1);

  let fakeCalls = 0;
  const fake = Object.assign({}, record, { ark: 'ark:/12148/test' });
  await bnfWorkVerdictWithNotice([fake], 'La fiction Fidel', 'Zoé Valdès', {
    bnfNoticeLoader: async () => { fakeCalls++; return fidelHtml; }
  });
  assert.strictEqual(fakeCalls, 0);

  let otherSourceCalls = 0;
  const fidelAuthor = {
    fullName: 'Zoé Valdès', works: ['La fiction Fidel'], workCert: {}, researchEvidence: []
  };
  const fidelResult = await certifyAuthor(fidelAuthor, {
    sources: {
      bnfCatalog: async () => [record],
      bnfNotice: async () => fidelHtml,
      ol: async () => { otherSourceCalls++; return []; },
      gb: async () => { otherSourceCalls++; return []; }
    }
  });
  assert.strictEqual(fidelResult.works.includes('La fiction Fidel'), false);
  assert.strictEqual(fidelResult.removed, 1);
  assert.strictEqual(otherSourceCalls, 0);

  let ollamaCalls = 0;
  const server = http.createServer((req, res) => {
    ollamaCalls++;
    res.end('{}');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try {
    const address = server.address();
    const author = {
      fullName: 'Sans LLM', works: ['Recueil'], workCert: {},
      researchEvidence: [{ title: 'Recueil', verdict: 'neutral' }]
    };
    await certifyAuthor(author, {
      ollama: 'http://127.0.0.1:' + address.port,
      model: 'test',
      sources: {
        bnfCatalog: async () => [], bnf: async () => [], ol: async () => [], gb: async () => []
      }
    });
  } finally {
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  assert.strictEqual(ollamaCalls, 0);
}

verifyQuickControl().then(verifyBnfNotice).then(() => {
  console.log('Tests des preuves Bachelard/Cheng et des invalidations : OK');
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
