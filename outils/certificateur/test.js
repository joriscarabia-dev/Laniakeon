/* Tests du certificateur — node outils/certificateur/test.js */
'use strict';
const assert = require('assert');
const { isPoetryWork, normWorkKey, editionKey, workVerdict, applyCertification, auditAuthors, parseArgs, authorVerdict, authorCertStatus, poetProof, parseBnfTypes, bnfWorkVerdict, parseOlDocs, olWorkVerdict, titleMatches, parseBnfCountry, MARC_CODE_TO_QID, gndCountryQids, ISO_TO_QID, suspectAuthor, nonPoetReason, idrefCountryQids, bnfIdrefArk } = require('./certificateur.js');

let ok = 0;
function T(c, m) { if (!c) { console.error('FAIL: ' + m); process.exitCode = 1; } else { ok++; console.log('ok: ' + m); } }

/* isPoetryWork */
T(isPoetryWork('Les Fleurs du mal') === true, 'Fleurs du mal gardée');
T(isPoetryWork('Le Cœur de la forêt') === true, 'Cœur de la forêt gardé');
T(isPoetryWork('Sonate pour piano') === false, 'sonate retirée');
T(isPoetryWork('Poème symphonique') === false, 'poème symphonique (musique) retiré');
T(isPoetryWork('Revue des Deux Mondes') === false, 'revue retirée');
T(isPoetryWork('Manuel de mathématiques Terminale') === false, 'manuel scolaire retiré');
T(isPoetryWork('Le Cid : lire en ligne sur Gallica') === false, 'lien Gallica retiré');

/* normWorkKey */
T(normWorkKey('Le Cœur de la forêt') === 'coeur de la foret', 'normalisation (œ→oe, article retiré)');
T(editionKey('Le Cœur de la forêt (2e édition)') === editionKey('le coeur de la foret'), 'éditions rapprochées (editionKey)');

/* workVerdict (types/genres Wikidata) */
T(workVerdict(['recueil de poèmes']) === 'poetic', 'verdict poetic');
T(workVerdict(['roman', 'écrivain']) === 'prose', 'verdict prose');
T(workVerdict(['personne']) === 'neutral', 'verdict neutral');
T(workVerdict(['recueil de poèmes', 'anthologie']) === 'neutral', 'poésie et anthologie contradictoires → à vérifier');
T(workVerdict(['roman', 'poésie']) === 'neutral', 'roman et poésie contradictoires → à vérifier');

/* parseBnfCountry : pays associé à la personne dans le RDF data.bnf.fr (codes MARC) */
T(parseBnfCountry('<rdagroup2elements:countryAssociatedWithThePerson rdf:resource="http://id.loc.gov/vocabulary/countries/fr"/>') === 'fr', 'code pays MARC extrait (fr)');
T(parseBnfCountry('<rdaa:P50097 rdf:resource="http://id.loc.gov/vocabulary/countries/xxk"/>') === 'xxk', 'code pays MARC extrait (P50097, xxk)');
T(parseBnfCountry('aucun pays ici') === null, 'sans pays → null');
T(MARC_CODE_TO_QID.fr === 'Q142' && MARC_CODE_TO_QID.xxk === 'Q145' && MARC_CODE_TO_QID.ua === 'Q79', 'codes MARC → QID vérifiés (fr, xxk, ua)');
T(MARC_CODE_TO_QID.inexistant === undefined, 'code inconnu → pas de drapeau (jamais deviné)');

/* authorCertStatus : statuts d'auteurs */
T(authorCertStatus({ works: ['X'], workCert: { x: 'wd' } }, { x: 'wd' }).status === 'certifie', 'œuvre poésie certifiée → auteur certifié');
T(authorCertStatus({ bio: 'Poète et écrivain français' }, {}).status === 'poete', 'bio poète → poète confirmé, œuvre encore à certifier');
T(authorCertStatus({ description: 'Journaliste au Figaro' }, {}).status === 'ecarte', 'journaliste sans œuvre poétique → écarté');
T(authorCertStatus({ description: 'Journaliste', bio: 'Journaliste, puis poète' }, {}).status === 'poete', 'journaliste devenu poète (bio) → poète confirmé, sans certification d’œuvre');
T(authorCertStatus({ description: 'Journaliste', works: ['Y'], workCert: { y: 'wd' } }, { y: 'wd' }).status === 'certifie', 'journaliste avec œuvre de poésie certifiée → certifié');
T(authorCertStatus({}, {}).status === 'inconnu', 'aucune information en ligne → inconnu (conservé)');
T(authorCertStatus({ bnfArk: 'cb123', description: 'Homme de lettres' }, {}).status === 'inconnu', 'sources sans preuve poétique → inconnu (conservé)');
T(authorCertStatus({ addedBy: 'u003', description: 'Membre du comité Foire aux vins' }, {}).status === 'a-verifier', 'ajout user sans preuve → à vérifier (jamais écarté)');
T(authorCertStatus({ addedBy: 'u003', bio: 'Fermier' }, {}).status === 'a-verifier', 'ajout user non poétique → à vérifier (pas écarté)');
T(authorCertStatus({ addedBy: 'admin', description: 'Journaliste' }, {}).status === 'ecarte', 'ajout admin non poétique → écarté possible');

/* gndCountryQids : pays du GND (champ 043, codes XA-FR…) → QID, binationaux compris */
T(gndCountryQids('<subfield code="c">XA-FR</subfield>').join(',') === 'Q142', 'GND 043 XA-FR → France');
T(gndCountryQids('<subfield code="c">XA-FR</subfield><subfield code="c">XB-IN</subfield>').join(',') === 'Q142,Q668', 'GND 043 multiple → France + Inde (binational)');
T(gndCountryQids('<subfield code="c">XX-XX</subfield>').length === 0, 'code inconnu → pas de drapeau (jamais deviné)');
T(ISO_TO_QID.FR === 'Q142' && ISO_TO_QID.IN === 'Q668' && ISO_TO_QID.GB === 'Q145', 'table ISO → QID cohérente');

/* applyCertification : double signal, protections, LLM signal */
const base = {
  works: ['Le Cœur de la forêt', 'Sonate pour piano', 'Les Fleurs du mal', 'Titre mystérieux'],
  owned: ['Les Fleurs du mal'],
  manualWorks: [],
  workCert: {}
};
const wd = [
  { title: 'Le Cœur de la forêt', verdict: 'poetic' },
  { title: 'Sonate pour piano', verdict: 'prose' }
];
let r = applyCertification(base, wd, null, {});
T(r.works.join('|') === 'Le Cœur de la forêt|Les Fleurs du mal|Titre mystérieux', 'prose confirmée retirée, possédée protégée');
T(r.cert['coeur de la foret'] === 'wd', 'certification Wikidata posée');
T(r.certified === 1 && r.removed === 1, 'compteurs');

/* LLM : certification uniquement, suppression interdite */
r = applyCertification({ works: ['Recueil oublié', 'Pamphlet oublié'], owned: [], manualWorks: [], workCert: {} }, [], { 'Recueil oublié': 'poesie', 'Pamphlet oublié': 'prose' }, {});
T(r.cert[normWorkKey('Recueil oublié')] === 'llm', 'LLM certifie (signal)');
T(r.removed === 0, 'LLM seul ne supprime jamais');
r = applyCertification({ works: ['Titre que personne ne connaît'], owned: [], manualWorks: [], workCert: {} }, [], { 'Titre que personne ne connaît': 'prose' }, {});
T(r.removed === 0 && r.works.length === 1, 'LLM ne supprime JAMAIS — œuvre incertifiable conservée');
r = applyCertification({ works: ['Titre absent du réseau'], owned: [], manualWorks: [], workCert: {} }, [], null, {});
T(r.removed === 0 && r.flagged === 1, 'œuvre sans verdict nulle part : conservée, signalée à vérifier');

/* Types absents : conservé, signalé */
r = applyCertification({ works: ['Titre inconnu de tous'], owned: [], manualWorks: [], workCert: {} }, [], null, {});
T(r.works.length === 1 && r.flagged === 1, 'sans verdict : conservé et compté comme à vérifier');

/* Audit auteurs par sources officielles */
const au = auditAuthors([
  { id: 'x1', first: 'Max', last: 'Jacob', status: 'library', bnfArk: 'cb11887223f', description: 'poète français', works: ['x'] },
  { id: 'x2', first: 'Jean', last: 'Musicien', status: 'library', isniId: '0000000123', description: 'compositeur et organiste', works: ['x'] },
  { id: 'x3', first: 'Mystère', last: 'SansSource', status: 'library', works: ['x'] },
  { id: 'x4', first: 'Paul', last: 'Politique', status: 'library', viafId: 'v1', description: 'homme politique français', works: ['x'] }
]);
T(au.valide.length === 1 && au.valide[0].id === 'x1' && au.valide[0].sources.indexOf('BnF') >= 0, 'auteur validé par notice BnF');
T(au.suspect.length === 2, 'musicien et homme politique signalés suspects');
T(au['sans-source'].length === 1 && au['sans-source'][0].id === 'x3', 'sans source officielle : listé, pas supprimé');
T(authorVerdict({ id: 'y1', first: 'A', last: 'B', status: 'library', wikidataId: 'Q1', description: 'poétesse' }).verdict === 'valide', 'Wikidata suffit comme source');

/* Rapport détaillé par œuvre */
const det = [];
r = applyCertification(
  { works: ['Fleurs du mal', 'Sonate au clair de lune', 'Titre mystérieux'], owned: [], manualWorks: [], workCert: {} },
  [{ title: 'Fleurs du mal', verdict: 'poetic' }],
  { 'Titre mystérieux': 'prose' },
  { detail: det }
);
T(det.length === 3, 'rapport détaillé : une ligne par œuvre traitée');
T(det.some(d => d.action.indexOf('certifiée') >= 0 && d.source === 'Wikidata'), 'détail : œuvre certifiée avec sa source');
T(det.some(d => d.action.indexOf('retirée') >= 0), 'détail : œuvre retirée avec le motif');
T(det.some(d => d.action.indexOf('à vérifier') >= 0), 'détail : œuvre incertifiable conservée, signalée à vérifier');


/* Catalogue BnF et OpenLibrary */
T(titleMatches("Au jardin de l’infante", 'Au Jardin de l’Infante') === true, 'correspondance de titres (apostrophes, casse)');
T(titleMatches('Germinal', 'Poèmes saturniens') === false, 'titres différents non appariés');
const xmlBnf = '<srw:records><srw:record><srw:recordData><mxc:record><mxc:datafield tag="245"><mxc:subfield code="a">Clair de lune</mxc:subfield></mxc:datafield><mxc:datafield tag="051"><mxc:subfield code="a">prm</mxc:subfield></mxc:datafield></mxc:record></srw:recordData></srw:record></srw:records>';
const recsBnf = parseBnfTypes(xmlBnf);
const xmlDatedBnf = '<srw:records><srw:record><srw:recordData><mxc:record><mxc:datafield tag="245"><mxc:subfield code="a">Clair de lune</mxc:subfield></mxc:datafield><mxc:datafield tag="051"><mxc:subfield code="a">prm</mxc:subfield></mxc:datafield><mxc:datafield tag="260"><mxc:subfield code="c">1956</mxc:subfield></mxc:datafield></mxc:record></srw:recordData></srw:record></srw:records>';
const recsDatedBnf = parseBnfTypes(xmlDatedBnf);
T(recsDatedBnf[0] && Number(recsDatedBnf[0].year) === 1956, 'BnF : année de publication extraite');
T(Number(bnfWorkVerdict(recsDatedBnf, 'Clair de lune').year) === 1956, 'BnF : année propagée au verdict');
T(recsBnf.length === 1 && recsBnf[0].types[0] === 'prm', 'parseBnfTypes : type 051 extrait');
T(bnfWorkVerdict(recsBnf, 'Clair de lune').verdict === 'prose' && bnfWorkVerdict(recsBnf, 'Clair de lune').src.indexOf('musique') >= 0, 'BnF : partition/musique → hors poésie');
T(bnfWorkVerdict([{ title: 'Au jardin de l’infante', types: ['txt'] }], 'Au jardin de l’infante').verdict === 'texte', 'BnF : imprimé connu, genre non précisé');
T(bnfWorkVerdict(recsBnf, 'Autre chose') === null, 'BnF : titre non apparié → aucun verdict');
const olDocs = parseOlDocs(JSON.stringify({ docs: [{ title: 'Poèmes saturniens', subject: ['French Poets', 'Poetry'] }, { title: 'Germinal', subject: ['Novels'] }] }));
const olDated = parseOlDocs(JSON.stringify({ docs: [{ title: 'Poèmes datés', subject: ['Poetry'], first_publish_year: 2001 }] }));
T(olDated[0].year === 2001, 'OpenLibrary : première année de publication extraite');
T(olWorkVerdict(olDated, 'Poèmes datés').year === 2001, 'OpenLibrary : année propagée au verdict');
T(olWorkVerdict(olDocs, 'Poèmes saturniens').verdict === 'poetic', 'OpenLibrary : sujet Poetry → poésie');
T(olWorkVerdict(olDocs, 'Germinal').verdict === 'prose', 'OpenLibrary : sujet Novels → prose');
T(olWorkVerdict(olDocs, 'Titre inconnu') === null, 'OpenLibrary : sans sujet ni correspondance → aucun verdict');
r = applyCertification({ works: ['Recueil mystère', 'Marche militaire'], owned: [], manualWorks: [], workCert: {} }, [
  { title: 'Recueil mystère', verdict: 'poetic', src: 'OpenLibrary' },
  { title: 'Marche militaire', verdict: 'prose', src: 'BnF : partition' }
], null, {});
T(r.cert['recueil mystere'] === 'ol', 'certification OpenLibrary : tampon ol');
T(r.removed === 1, 'BnF partition + titre : retrait appliqué');

/* Règles renforcées : « écrivain » seul n'est plus une preuve de poésie */
T(suspectAuthor({ description: 'écrivain français' }) === true, 'écrivain seul → suspect (règle renforcée)');
T(suspectAuthor({ description: 'journaliste et écrivain politique' }) === true, 'journaliste + écrivain → suspect');
T(suspectAuthor({ description: 'peintre et graveur français' }) === true, 'peintre → suspect');
T(suspectAuthor({ description: 'poète et romancier' }) === false, 'poète et romancier → gardé');
T(suspectAuthor({ description: 'acteur de cinéma' }) === true, 'acteur → suspect');
T(nonPoetReason({ description: 'journaliste et photographe' }) === 'journaliste, photographe', 'motif détaillé pour le journal');
T(poetProof({ works: [], description: 'écrivain français' }, {}) === null, 'bio « écrivain » seul : plus de certification');
T(poetProof({ works: [], description: 'poétesse et romancière' }, {}).status === 'poete', 'bio « poétesse » : poète confirmé, certification d’œuvre requise');
T(authorCertStatus({ works: ['Recueil'], addedBy: 'admin', description: 'journaliste et écrivain français' }, {}).status === 'ecarte', 'statut persisté : écarté avec motif');
T(authorCertStatus({ works: ['Recueil'], addedBy: 'admin', description: 'poète et romancier' }, {}).status === 'poete', 'statut persisté : poète confirmé sans œuvre certifiée');

/* Modes de recherche */
T(parseArgs(['node', 'x', '--continu']).continu === undefined, 'ancien mode continu supprimé');
T(parseArgs(['node', 'x', '--recherche']).recherche === true, '--recherche reconnu');

/* BnF : plusieurs notices (recueil + mise en musique) — lecture de toutes, sujets 606 */
const xmlSoirs = '<srw:records>' +
  '<srw:record><srw:recordData><mxc:record><mxc:datafield tag="245"><mxc:subfield code="a">Soirs</mxc:subfield></mxc:datafield><mxc:datafield tag="051"><mxc:subfield code="a">ntm</mxc:subfield></mxc:datafield></mxc:record></srw:recordData></srw:record>' +
  '<srw:record><srw:recordData><mxc:record><mxc:datafield tag="245"><mxc:subfield code="a">Soirs</mxc:subfield></mxc:datafield><mxc:datafield tag="051"><mxc:subfield code="a">txt</mxc:subfield></mxc:datafield></mxc:record></srw:recordData></srw:record>' +
  '</srw:records>';
T(bnfWorkVerdict(parseBnfTypes(xmlSoirs), 'Soirs').verdict === 'texte', 'Samain « Soirs » : partition + imprimé → conservée (plus de retrait à tort)');
const xmlSoirsPoemes = '<srw:records>' +
  '<srw:record><srw:recordData><mxc:record><mxc:datafield tag="245"><mxc:subfield code="a">Soirs</mxc:subfield></mxc:datafield><mxc:datafield tag="051"><mxc:subfield code="a">ntm</mxc:subfield></mxc:datafield></mxc:record></srw:recordData></srw:record>' +
  '<srw:record><srw:recordData><mxc:record><mxc:datafield tag="245"><mxc:subfield code="a">Soirs</mxc:subfield></mxc:datafield><mxc:datafield tag="606"><mxc:subfield code="a">Poésies</mxc:subfield></mxc:datafield></mxc:record></srw:recordData></srw:record>' +
  '</srw:records>';
T(bnfWorkVerdict(parseBnfTypes(xmlSoirsPoemes), 'Soirs').verdict === 'poetic', 'sujet 606 « Poésies » → certifiée même si une partition existe');
T(bnfWorkVerdict(parseBnfTypes(xmlSoirsPoemes), 'Soirs').src.indexOf('BnF') === 0, 'source BnF explicite');
const xmlVagabondia = '<srw:records><srw:record><srw:recordData><mxc:record><mxc:datafield tag="245"><mxc:subfield code="a">Songs from Vagabondia</mxc:subfield></mxc:datafield><mxc:datafield tag="606"><mxc:subfield code="a">American poetry</mxc:subfield></mxc:datafield></mxc:record></srw:recordData></srw:record></srw:records>';
T(bnfWorkVerdict(parseBnfTypes(xmlVagabondia), 'Songs from Vagabondia').verdict === 'poetic', 'sujet anglais « poetry » → certifiée');
T(bnfWorkVerdict(parseBnfTypes(xmlSoirs), 'Autre titre') === null, 'titre non apparié → aucun verdict');

/* Cas réels : partitions seules — le titre 245 complet ($a+$e+$g) tranche */
const xmlSoirsReel = '<srw:records>' +
  '<srw:record><srw:recordData><mxc:record>' +
  '<mxc:datafield tag="245"><mxc:subfield code="a">Il est d\u2019\u00e9tranges soirs. </mxc:subfield><mxc:subfield code="e">[m\u00e9lodie pour voix et piano]</mxc:subfield><mxc:subfield code="g">po\u00e9sie de Albert Samain</mxc:subfield></mxc:datafield>' +
  '<mxc:datafield tag="051"><mxc:subfield code="a">ntm</mxc:subfield></mxc:datafield>' +
  '<mxc:datafield tag="608"><mxc:subfield code="a">M\u00e9lodies acc. de piano</mxc:subfield></mxc:datafield>' +
  '</mxc:record></srw:recordData></srw:record>' +
  '<srw:record><srw:recordData><mxc:record><mxc:datafield tag="245"><mxc:subfield code="a">Soirs (I et II). </mxc:subfield><mxc:subfield code="g">Po\u00e9sie d\u2019 Albert Samain</mxc:subfield></mxc:datafield><mxc:datafield tag="051"><mxc:subfield code="a">ntm</mxc:subfield></mxc:datafield></mxc:record></srw:recordData></srw:record>' +
  '</srw:records>';
const recsSoirsReel = parseBnfTypes(xmlSoirsReel);
T(recsSoirsReel.length === 2 && /po\u00e9sie/.test(recsSoirsReel[0].title), 'titre 245 complet : $e et $g inclus dans le titre');
T(bnfWorkVerdict(recsSoirsReel, 'Soirs').verdict === 'texte', '« Soirs » réel : le titre « poésie » seul ne certifie pas la partition');
T(bnfWorkVerdict(recsSoirsReel, 'Soirs').src.indexOf('indice seulement') > 0, 'source : indice de titre conservé pour vérification');
const xmlGuillaumeTell = '<srw:records>' +
  '<srw:record><srw:recordData><mxc:record><mxc:datafield tag="245"><mxc:subfield code="a">Guillaume Tell</mxc:subfield></mxc:datafield><mxc:datafield tag="051"><mxc:subfield code="a">ntm</mxc:subfield></mxc:datafield></mxc:record></srw:recordData></srw:record>' +
  '<srw:record><srw:recordData><mxc:record><mxc:datafield tag="245"><mxc:subfield code="a">Th\u00e9\u00e2tre de la monnaie</mxc:subfield></mxc:datafield><mxc:datafield tag="051"><mxc:subfield code="a">prm</mxc:subfield></mxc:datafield></mxc:record></srw:recordData></srw:record>' +
  '</srw:records>';
T(bnfWorkVerdict(parseBnfTypes(xmlGuillaumeTell), 'Guillaume Tell').verdict === 'prose', '« Guillaume Tell » : partitions sans mention de poésie → retirée');
/* Titres-traités : marqueurs évidents seulement ; « musique » seul ne suffit plus */
T(isPoetryWork("La Musique dans les établissements d'enseignement") === false, "traité (enseignement) → retiré");
T(isPoetryWork("Traité de droit commercial") === false, "traité de → retiré");
T(isPoetryWork("Cours d'agriculture moderne") === false, "cours → retiré");
T(isPoetryWork("Grammaire française") === false, "grammaire → retirée");
T(isPoetryWork("Musique d'intérieur") === true, "« musique » seul → conservé (pas de suppression sur un mot)");
T(isPoetryWork("Poèmes sur la musique") === true, "mot de poésie présent → protégé");
r = applyCertification({ works: ["La Musique à l'école"], owned: [], manualWorks: [], workCert: {} }, [
  { title: "La Musique à l'école", verdict: 'prose', src: 'BnF : imprimé hors poésie (sujet non littéraire)' }
], null, {});
T(r.removed === 1, "double signal BnF + sujet → retirée");

/* IdRef : champ UNIMARC 102 (nationalité) */
const xmlIdref = '<datafield tag="102" ind1=" " ind2=" "><subfield code="a">FR</subfield></datafield>';
T(idrefCountryQids(xmlIdref).join(',') === 'Q142', 'IdRef 102 FR → France');
T(idrefCountryQids('<datafield tag="102"><subfield code="a">FR</subfield><subfield code="a">GB</subfield></datafield>').join(',') === 'Q142,Q145', 'IdRef 102 multiple → France + Royaume-Uni');
T(idrefCountryQids('<datafield tag="103"><subfield code="a">FR</subfield></datafield>').length === 0, 'autre champ ignoré (jamais deviné)');
T(idrefCountryQids('').length === 0, 'notice sans champ 102 → aucun drapeau');
T(bnfIdrefArk('… <owl:sameAs rdf:resource="http://www.idref.fr/027178773/id"/> …') === '027178773', 'PPN IdRef 9 chiffres extrait du RDF BnF');
T(bnfIdrefArk('rien ici') === null, 'RDF sans IdRef → null');

/* Mode reprise : réintégration des écartés à tort et des œuvres retirées à tort */
const { planReprise, reintegrableWork, normNameKey } = require('./certificateur.js');
T(reintegrableWork('BnF : partition') === true, 'reprise : source BnF partition → réintégrable');
T(reintegrableWork('filtre de titre') === false, 'reprise : filtre de titre → définitif, pas réintégrée');
const oldBase = [
  { first: 'Albert', last: 'Samain', status: 'library', works: ['Soirs', 'Enciclopedia italiana'], bio: 'poète', wikidataId: 'Q123' },
  { first: 'Louis', last: 'de Courmont', status: 'library', works: ['Lucioles'], authorCert: { status: 'ecarte', src: 'x', at: 'y' } },
  { fullName: 'Auteur Perdu', status: 'library', works: [] }
];
const curBase = [{ first: 'Autre', last: 'Auteur', status: 'library', works: ['X'] }];
const removals = {
  ecartes: [
    { nom: 'Albert Samain', raison: 'suspect' },
    { nom: 'Louis de Courmont', raison: 'suspect' },
    { nom: 'Autre Auteur', raison: 'suspect' },
    { nom: 'Auteur Perdu', raison: 'sans info' }
  ],
  oeuvres: [
    { auteur: 'Albert Samain', oeuvre: 'Soirs', source: 'BnF : partition' },
    { auteur: 'Albert Samain', oeuvre: 'Enciclopedia italiana', source: 'filtre de titre' },
    { auteur: 'Inconnu Total', oeuvre: 'Truc', source: 'BnF : partition' }
  ]
};
const plan = planReprise(oldBase, curBase, removals);
T(plan.toAdd.length === 3, 'reprise : 3 auteurs réintégrés (le présent exclu)');
T(normNameKey(authorNameOf(plan.toAdd[0])) === normNameKey('Albert Samain') && plan.toAdd[0].wikidataId === 'Q123', 'reprise : fiche complète restaurée depuis l\u2019avant-passage');
T(!plan.toAdd[0].authorCert, 'reprise : statut écarté effacé pour rejuger');
T(plan.toAdd.some(a => a.fullName === 'Auteur Perdu'), 'reprise : écarté absent de l\u2019avant-passage recréé minimal');
T(plan.toAdd[0].works.length === 2, 'reprise : les œuvres d\u2019avant-passage reviennent avec la fiche');
T(plan.reintegreesOeuvres === 1, 'reprise : œuvre BnF réintégrée, comptée une fois (déjà dans la fiche restaurée)');
T(plan.oeuvres.length === 2, 'reprise : filtre de titre et auteur absent restent au journal');
T(plan.ecartes.length === 0, 'reprise : journal des écartés vidé des réintégrés');
function authorNameOf(a) { return [a.first, a.last].filter(Boolean).join(' ') || a.fullName || '—'; }

console.log(ok + ' tests OK');
/* Reset : repartir sur une base saine — tous les verdicts effacés, rien d'autre touché */
const { resetBase } = require('./certificateur.js');
const baseReset = {
  authors: [
    { first: 'Poète', last: 'Certifié', status: 'library', works: ['Fleurs'], authorCert: { status: 'certifie', src: 'BnF', date: '2025' }, workCert: { fleurs: 'bnf' } },
    { first: 'Jean', last: 'Journaliste', status: 'library', works: ['Article X'], authorCert: { status: 'ecarte', src: 'journaliste', date: '2025' } },
    { first: 'Inconnu', last: 'Total', status: 'library', works: [] },
    { first: 'User', last: 'Ajout', status: 'user', works: ['Recueil user'], addedBy: 'u001', authorCert: { status: 'certifie', src: 'Wikidata', date: '2025' }, workCert: { 'recueil user': 'wd' } }
  ]
};
const nReset = resetBase(baseReset);
T(nReset === 3, 'reset : 3 fiches avec verdicts effacées (la fiche sans verdict ignorée)');
T(!baseReset.authors[0].authorCert && !Object.keys(baseReset.authors[0].workCert).length, 'reset : statut et certifications d\u2019œuvres effacés');
T(baseReset.authors[0].works.length === 1 && baseReset.authors[0].works[0] === 'Fleurs', 'reset : les œuvres restent en place (seront rejugées)');
T(baseReset.authors[1].authorCert === undefined, 'reset : fiche écartée redevient sans verdict');
T(!baseReset.authors[2].authorCert && baseReset.authors[2].works.length === 0, 'reset : fiche sans œuvre inchangée');
T(baseReset.authors[3].addedBy === 'u001' && baseReset.authors[3].status === 'user', 'reset : ajouts utilisateurs jamais touchés');
T(resetBase({ authors: [{ first: 'Neuf', last: 'Fiche', status: 'library', works: [] }] }) === 0, 'reset : base déjà saine — 0 fiche effacée');

/* Correction : les certifications d'œuvres retirées ne comptent plus (clés orphelines supprimées) */
const aStale = { first: 'Camille', last: 'Compositeur', status: 'library', works: ['Sonate n°1'], workCert: { 'sonate n 1': 'bnf', 'recueil effacé': 'bnf' }, addedBy: 'admin', description: 'compositeur' };
const rStale = applyCertification(aStale, [{ title: 'Sonate n°1', verdict: 'prose', src: 'BnF : partition' }], null, {});
T(rStale.works.length === 0, 'orphelines : œuvre prose retirée');
T(Object.keys(rStale.cert).length === 0, 'orphelines : certifications d\u2019œuvres absentes/retirées effacées');
T(authorCertStatus(aStale, rStale.cert).status !== 'certifie', 'orphelines : auteur sans œuvre certifiée réelle n\u2019est plus « certifié »');
const aGarde = { first: 'Poète', last: 'Fragile', status: 'library', works: ['Fleurs'], workCert: { fleurs: 'bnf', 'sonate perdue': 'bnf' }, workCertTrace: { fleurs: { proofType: 'subject', sourceCode: 'bnf', verdict: 'poetic' } } };
const rGarde = applyCertification(aGarde, [{ title: 'Fleurs', verdict: 'neutral' }], null, {});
T(rGarde.cert['fleurs'] === 'bnf', 'orphelines : le verdict d\u2019une œuvre toujours présente est conservé');
T(rGarde.cert['sonate perdue'] === undefined, 'orphelines : seul le verdict orphelin est effacé');


console.log(ok + ' tests OK');

/* V68 : Google Books (3e source de genre) + garde d'identité Wikidata */
const { googleBooksVerdict, wikidataIdentityConflict } = require('./certificateur.js');
const gbPoem = googleBooksVerdict([{ volumeInfo: { title: 'Poèmes juifs', authors: ['Edmond Fleg'], categories: ['Poetry'], publishedDate: '1956-04-01' } }], 'Poèmes juifs', 'Edmond Fleg');
T(gbPoem && gbPoem.verdict === 'poetic' && gbPoem.src.indexOf('Google Books') === 0, 'Google Books : catégorie Poetry → certifiée');
T(gbPoem && Number(gbPoem.year) === 1956, 'Google Books : date de publication propagée');
const gbProse = googleBooksVerdict([{ volumeInfo: { title: 'Le matérialisme et la science', authors: ['Maurice Fournier'], categories: ['Science'] } }], 'Le matérialisme et la science', 'Maurice Fournier');
T(gbProse && gbProse.verdict === 'prose', 'Google Books : catégorie Science → prose');
const gbTitre = googleBooksVerdict([{ volumeInfo: { title: 'Autre chose entirely', categories: ['Poetry'] } }], 'Poèmes juifs', 'Edmond Fleg');
T(gbTitre === null, 'Google Books : titre sans correspondance → aucun verdict');
const gbSans = googleBooksVerdict([{ volumeInfo: { title: 'Poèmes juifs' } }], 'Poèmes juifs', 'Edmond Fleg');
T(gbSans === null, 'Google Books : sans catégories → aucun verdict');
T(googleBooksVerdict([{ volumeInfo: { title: 'Recueil divers', categories: ['Literary Collections'] } }], 'Recueil divers', 'X Y') === null, 'Google Books : catégorie ambiguë (Literary Collections seule) → aucun verdict');
T(wikidataIdentityConflict('John Keats', 'Lilach Lachman') === true, 'identité : fiche Lachman vs élément « John Keats » → conflit détecté');
T(wikidataIdentityConflict('Lilach Lachman', 'LACHMAN Lilach') === false, 'identité : mêmes tokens (ordre/casse différents) → pas de conflit');
T(wikidataIdentityConflict('', 'Nimporte Qui') === false, 'identité : sans label lisible → conservateur, pas de conflit');
const aGb = { first: 'A', last: 'B', status: 'library', works: ['Poemes'] };
const rGb = applyCertification(aGb, [{ title: 'Poemes', verdict: 'poetic', src: 'Google Books : Poetry' }], null, {});
T(rGb.cert['poemes'] === 'gb', 'Google Books : tampon gb dans workCert');
const aGb2 = { first: 'A', last: 'B', status: 'library', works: ['Dissertation sur le traitement'] };
const rGb2 = applyCertification(aGb2, [{ title: 'Dissertation sur le traitement', verdict: 'prose', src: 'Google Books : Literary Criticism' }], null, {});
T(rGb2.works.length === 0, 'Google Books : prose + titre hors poésie → retirée (comme OpenLibrary)');

console.log(ok + ' tests OK');
