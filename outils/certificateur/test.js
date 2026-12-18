/* Tests du certificateur — node outils/certificateur/test.js */
'use strict';
const assert = require('assert');
const { isPoetryWork, normWorkKey, editionKey, workVerdict, applyCertification, auditAuthors, authorVerdict } = require('./certificateur.js');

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

console.log(ok + ' tests OK');
