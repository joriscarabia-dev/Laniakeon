'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  extractDeweyCodes, isFrenchLiteratureDewey, parseViafAuthor, parseBnfAuthor, parseLocAuthor, authorityProof
} = require('./authorites');
const { parseBnfTypes, bnfWorkVerdict, authorCertStatus, bnfAuthorCatalog } = require('./certificateur');
const { quickAuthorDecision, secondAuthor } = require('./controleur');
const { runParallelResearch, integrateCertified, finalizeIntegration } = require('./pipeline');

function bnfRecord(tag, code, type) {
  return '<srw:record><srw:recordData><mxc:record>'
    + '<mxc:datafield tag="245"><mxc:subfield code="a">Recueil</mxc:subfield></mxc:datafield>'
    + '<mxc:datafield tag="' + tag + '"><mxc:subfield code="a">' + code + '</mxc:subfield></mxc:datafield>'
    + '<mxc:datafield tag="051"><mxc:subfield code="a">' + (type || 'txt') + '</mxc:subfield></mxc:datafield>'
    + '</mxc:record></srw:recordData></srw:record>';
}

const rec916 = parseBnfTypes(bnfRecord('080', '841.91'));
assert.deepStrictEqual(rec916[0].deweys, ['841.91']);
assert.strictEqual(bnfWorkVerdict(rec916, 'Recueil').verdict, 'texte');
assert.ok(bnfWorkVerdict(rec916, 'Recueil').src.includes('indice seulement'));
const rec841 = parseBnfTypes(bnfRecord('082', '841'));
assert.strictEqual(bnfWorkVerdict(rec841, 'Recueil').verdict, 'texte');
assert.ok(bnfWorkVerdict(rec841, 'Recueil').src.includes('indice seulement'));
const recSubject = parseBnfTypes(bnfRecord('606', 'Poésie'));
assert.strictEqual(bnfWorkVerdict(recSubject, 'Recueil').verdict, 'poetic');
assert.strictEqual(bnfWorkVerdict(recSubject, 'Recueil').proofType, 'subject');
assert.strictEqual(bnfWorkVerdict(parseBnfTypes(bnfRecord('080', '842')), 'Recueil').verdict, 'texte');
assert.strictEqual(bnfWorkVerdict(parseBnfTypes(bnfRecord('080', '8410')), 'Recueil').verdict, 'texte');
assert.strictEqual(bnfWorkVerdict(parseBnfTypes(bnfRecord('080', '841.91', 'ntm')), 'Recueil').verdict, 'prose');
assert.deepStrictEqual(extractDeweyCodes('841.91'), ['841.91']);
assert.strictEqual(isFrenchLiteratureDewey('841.91'), true);
assert.strictEqual(isFrenchLiteratureDewey('842'), false);

const viafHtml = '<html><div>Plus d\'info Occupation : poet</div></html>';
const viafMarc = '<marc:datafield tag="300"><marc:subfield code="a">‡a Historien de l\'art abstrait. - Dessinateur, romancier, poe\u0300te, essayiste.</marc:subfield></marc:datafield>';
assert.strictEqual(parseViafAuthor(viafHtml).poet, true);
assert.strictEqual(parseViafAuthor(viafMarc).poet, true);
assert.strictEqual(parseViafAuthor('Occupation : poe\u0300te').poet, true);
assert.strictEqual(parseViafAuthor('Occupation : journaliste').nonPoet, true);
assert.strictEqual(quickAuthorDecision({ viafRecord: viafHtml }).status, 'certifie');
assert.strictEqual(quickAuthorDecision({ viafRecord: viafMarc }).proof.source, 'viaf');
assert.strictEqual(quickAuthorDecision({ viafRecord: 'Occupation : journaliste' }).status, 'ecarte');
assert.strictEqual(secondAuthor({ viafRecord: viafHtml, authorCert: { status: 'certifie' } }, {}).status, 'certifie');
assert.strictEqual(authorityProof({ viafRecord: viafMarc }).proof.source, 'viaf');
const viafEssay = authorityProof({ viafRecord: 'Occupation : La Poétique de l’espace — essai' });
assert.notStrictEqual(viafEssay && viafEssay.status, 'certifie');
assert.strictEqual(parseViafAuthor({ occupations: ['poète'] }).poet, true);
const locPoet = [{ '@type': ['http://www.loc.gov/mads/rdf/v1#Occupation'], 'http://www.w3.org/2000/01/rdf-schema#label': [{ '@value': 'Poet' }] }];
assert.strictEqual(parseLocAuthor(locPoet).poet, true);
assert.strictEqual(quickAuthorDecision({ locRecord: JSON.stringify(locPoet) }).status, 'certifie');
assert.strictEqual(authorityProof({ locRecord: locPoet }).proof.source, 'loc');
assert.strictEqual(authorityProof(null), null);
assert.strictEqual(parseLocAuthor(['Journalist']).nonPoet, true);
assert.strictEqual(quickAuthorDecision({ locOccupations: ['Journalist'] }).status, 'ecarte');

const bnfAuthor = { bnfAuthorRecord: bnfRecord('080', '841') };
assert.notStrictEqual(authorCertStatus(bnfAuthor, {}).status, 'certifie');
assert.strictEqual(authorityProof(bnfAuthor).status, 'poete');
assert.strictEqual(authorityProof(bnfAuthor).proof.proofType, 'dewey');
assert.strictEqual(authorityProof({ bnfEvidence: { deweys: ['841.91'] } }).status, 'poete');
const bnfPoetAuthor = { bnfAuthorRecord: bnfRecord('300', 'poète') };
assert.strictEqual(authorityProof(bnfPoetAuthor).status, 'certifie');
assert.strictEqual(authorityProof(bnfPoetAuthor).proof.proofType, 'occupation');
const bnfEssayAuthor = { bnfAuthorRecord: bnfRecord('300', 'La Poétique de l’espace — essai') };
const essayAuthorProof = authorityProof(bnfEssayAuthor);
assert.notStrictEqual(essayAuthorProof && essayAuthorProof.status, 'certifie');
assert.strictEqual(parseBnfAuthor('<rdf:RDF><rdf:Description rdf:about="http://www.idref.fr/841.91"/></rdf:RDF>').deweyPoet, true);

async function main() {
  const originalFetch = global.fetch;
  const catalogAuthor = 'Auteur Test ' + Date.now();
  const bnfUrls = [];
  global.fetch = async url => {
    bnfUrls.push(String(url));
    return {
      ok: true,
      status: 200,
      text: async () => '<srw:numberOfRecords>0</srw:numberOfRecords>'
    };
  };
  try {
    await bnfAuthorCatalog(catalogAuthor);
    assert.strictEqual(bnfUrls.length, 1);
    const query = decodeURIComponent(bnfUrls[0]);
    assert.ok(query.includes('bib.author all "' + catalogAuthor + '"'));
    assert.ok(!query.includes('bib.subject'), 'le catalogue auteur doit rester complet');
  } finally {
    global.fetch = originalFetch;
  }

  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-authorites-'));
  const file = path.join(directory, 'attente.json');
  try {
    const author = {
      id: 'viaf-author', fullName: 'VIAF Poet', status: 'library', works: [], viafRecord: viafHtml,
      authorCert: { status: 'certifie', src: 'VIAF' }, state: 'certifie'
    };
    const result = await runParallelResearch({ authors: [] }, { workers: 1, attenteFile: file }, {
      initial: [author], certify: async current => current
    });
    assert.strictEqual(result.certified.length, 1);
    const base = { authors: [] };
    assert.strictEqual(integrateCertified(base, file, false), 1);
    assert.strictEqual(base.authors.length, 1);
    assert.strictEqual(base.authors[0].authorProof.source, 'viaf');
    assert.strictEqual(base.authors[0].viafRecord, undefined);
    finalizeIntegration(file);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
  console.log('Tests des autorités BnF/VIAF/LoC : OK');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
