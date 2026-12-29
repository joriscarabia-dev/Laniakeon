'use strict';
const assert = require('assert');
const { header, formatInvalidations, publicInvalidation } = require('./journal');

const cheng = {
  nom: 'François Cheng',
  auteur: 'François Cheng',
  raison: 'certification fondée sur une œuvre qui est un essai',
  erreurCommise: 'Le titre contenant poétique a été pris comme une preuve',
  analyse: 'Ne pas considérer les titres comme des garants pour la certification.',
  categorie: 'source',
  correction: 'Exiger une source fiable et indépendante ; ne pas transformer un indice en certification.',
  statut: 'analyse',
  fiche: { fullName: 'François Cheng', bio: 'donnée privée de test' },
  token: 'ne-pas-publier'
};

const projected = publicInvalidation(cheng);
assert.strictEqual(projected.auteur, 'François Cheng');
assert.strictEqual(projected.categorie, 'source');
assert.ok(!Object.prototype.hasOwnProperty.call(projected, 'fiche'));
assert.ok(!Object.prototype.hasOwnProperty.call(projected, 'token'));
assert.ok(!JSON.stringify(projected).includes('donnée privée de test'));

const section = formatInvalidations([cheng]);
assert.ok(section.includes('## Invalidations manuelles à analyser'));
const match = /```json\n([\s\S]*?)\n```/.exec(section);
assert.ok(match, 'la section d’invalidation doit contenir du JSON lisible');
const payload = JSON.parse(match[1]);
assert.strictEqual(payload[0].auteur, 'François Cheng');
assert.strictEqual(payload[0].correction, cheng.correction);
assert.ok(!JSON.stringify(payload).includes('donnée privée de test'));

const report = header({ version: 89, code: 0, stats: {}, invalidations: [cheng] });
assert.ok(report.includes('François Cheng'));
assert.ok(report.includes('Exiger une source fiable et indépendante'));
const withoutInvalidations = header({ version: 89, code: 0, stats: {} });
assert.ok(!withoutInvalidations.includes('Invalidations manuelles à analyser'));

const secret = 'ghp_' + 'A'.repeat(24);
const redacted = publicInvalidation(Object.assign({}, cheng, { analyse: 'Jeton ' + secret }));
assert.ok(!JSON.stringify(redacted).includes(secret));
assert.ok(JSON.stringify(redacted).includes('[jeton masqué]'));

const bounded = formatInvalidations(Array.from({ length: 20 }, (_, index) => Object.assign({}, cheng, {
  auteur: 'Auteur ' + index,
  analyse: 'x'.repeat(5000)
})));
assert.ok(bounded.length <= 18000, 'la section doit rester bornée');

console.log('Tests du rapport et des invalidations : OK');
