'use strict';
const assert = require('assert');
const { header, formatInvalidations, publicInvalidation, updateReportStats, maskSecrets, findOrCreateIssue, ISSUE_TITLE } = require('./journal');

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
assert.strictEqual(maskSecrets('Authorization: Bearer ' + secret), 'Authorization: Bearer [jeton masqué]');
const secretHeader = header({ version: 117, code: 0, stats: {}, opts: 'publication ' + secret });
assert.ok(!secretHeader.includes(secret));
assert.ok(secretHeader.includes('[jeton masqué]'));

const bounded = formatInvalidations(Array.from({ length: 20 }, (_, index) => Object.assign({}, cheng, {
  auteur: 'Auteur ' + index,
  analyse: 'x'.repeat(5000)
})));
assert.ok(bounded.length <= 18000, 'la section doit rester bornée');

const runStats = { certified: 0, integrated: 0, agentCertified: 0, agentRemoved: 0 };
updateReportStats(runStats, '  ✅ Louis Parrot : 1 œuvre(s) certifiée(s) — candidat certifié');
updateReportStats(runStats, 'Second agent : 1 auteur(s) intégré(s), base publiée.');
updateReportStats(runStats, 'Second agent : lot — 2 auteur(s) intégré(s), 3 œuvre(s) certifiée(s), 1 œuvre(s) retirée(s), 0 enrichment(s).');
assert.strictEqual(runStats.certified, 1);
assert.strictEqual(runStats.integrated, 3);
assert.strictEqual(runStats.agentCertified, 3);
assert.strictEqual(runStats.agentRemoved, 1);
updateReportStats(runStats, 'Second agent : bilan — 4 auteur(s) intégré(s), 5 œuvre(s) certifiée(s), 2 œuvre(s) retirée(s), 1 enrichment(s).');
assert.strictEqual(runStats.integrated, 4);
assert.strictEqual(runStats.agentCertified, 5);
assert.strictEqual(runStats.agentRemoved, 2);
const agentReport = header({ version: 95, code: 0, stats: runStats });
assert.ok(agentReport.includes('œuvres certifiées (chercheur) 1'));
assert.ok(agentReport.includes('œuvres certifiées (second agent) 5'));
assert.ok(agentReport.includes('auteurs intégrés 4'));
assert.ok(agentReport.includes('retirées par le second agent 2'));

const cycleStats = { certified: 0, integrated: 0, agentCertified: 0, agentRemoved: 0 };
updateReportStats(cycleStats, 'Second agent : 0 invalidation(s) manuelle(s), 0 auteur(s) écarté(s), 2 auteur(s) intégré(s), 1 enrichment(s), 3 œuvre(s) certifiée(s), 1 œuvre(s) retirée(s).');
assert.strictEqual(cycleStats.integrated, 2);
assert.strictEqual(cycleStats.agentCertified, 3);
assert.strictEqual(cycleStats.agentRemoved, 1);

async function testIssueRouting() {
  const calls = [];
  const number = await findOrCreateIssue('fixture', async (method, url) => {
    calls.push({ method, url });
    return { status: 200, data: [
      { number: 110, title: ISSUE_TITLE, state: 'closed' },
      { number: 211, title: ISSUE_TITLE, state: 'open' }
    ] };
  });
  assert.strictEqual(number, 211);
  assert.ok(calls[0].url.includes('state=open'));

  let created = 0;
  const createdNumber = await findOrCreateIssue('fixture', async method => {
    if (method === 'GET') return { status: 200, data: [] };
    created++;
    return { status: 201, data: { number: 212 } };
  });
  assert.strictEqual(createdNumber, 212);
  assert.strictEqual(created, 1);
}

testIssueRouting().then(() => {
  console.log('Tests du rapport et des invalidations : OK');
}).catch(error => {
  console.error(error);
  process.exitCode = 1;
});
