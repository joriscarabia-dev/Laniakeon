'use strict';
const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const {
  integrationDecision, quickAuthorDecision, secondWork, secondControl, secondAuthor, analyzeInvalidation, normKey
} = require('./controleur');
const { parseArgs, planReprise, authorCertStatus } = require('./certificateur');
const page = require('./interface-page');

assert.strictEqual(integrationDecision({ fullName: 'Poète Test' }, [{ title: 'Recueil', verdict: 'poetic' }]).integrate, true);
assert.strictEqual(integrationDecision({ fullName: 'Sans Œuvre' }, [{ title: 'Roman', verdict: 'prose' }]).integrate, false);
assert.strictEqual(integrationDecision({ fullName: 'Musicien', description: 'compositeur' }, []).integrate, false);
assert.strictEqual(integrationDecision({ fullName: 'Poète Wikidata', poetProfile: true }, []).integrate, false);
assert.strictEqual(integrationDecision({ fullName: 'Musicien', description: 'compositeur', poetProfile: true }, []).integrate, false);
assert.strictEqual(quickAuthorDecision({ wikidataId: 'Q1', researchEvidence: [{ title: 'Poème', verdict: 'poetic', src: 'Wikidata' }] }).status, 'certifie');
assert.strictEqual(quickAuthorDecision({ poetProfile: true }), null);

assert.strictEqual(secondWork('Recueil', 'llm', []).cert, null);
assert.strictEqual(secondWork('Recueil', 'llm', [{ title: 'Recueil', verdict: 'poetic', src: 'BnF : Dewey 841.91', proofType: 'dewey' }]).cert, null);
assert.strictEqual(secondWork('Recueil', 'llm', [{ title: 'Recueil', verdict: 'poetic', src: 'BnF : sujet poésie', proofType: 'subject' }]).cert, 'bnf');
assert.strictEqual(secondWork('Recueil', 'wd', []).cert, 'wd');
assert.strictEqual(secondWork('Recueil', 'wd', [{ title: 'Recueil', verdict: 'prose', src: 'Wikidata' }]).cert, null);
assert.strictEqual(secondWork('Recueil', 'fiable', []).cert, 'fiable');

const author = { id: 'a1', first: 'Auteur', last: 'Test', authorCert: { status: 'certifie' }, works: ['Recueil'], workCert: { [normKey('Recueil')]: 'llm' } };
const result = { works: ['Recueil'], cert: { [normKey('Recueil')]: 'llm' } };
const controlled = secondControl(author, result, []);
assert.strictEqual(controlled.cert[normKey('Recueil')], undefined);
assert.strictEqual(controlled.withdrawn, 1);
assert.strictEqual(controlled.authorDecision.status, 'inconnu');
assert.strictEqual(secondAuthor({ description: 'compositeur', authorCert: { status: 'certifie' } }, {}).status, 'ecarte');
assert.strictEqual(secondAuthor({ description: 'compositeur', poetProfile: true, authorCert: { status: 'certifie' } }, {}).status, 'ecarte');
assert.strictEqual(secondAuthor({ description: 'poète', wikidataId: 'Q1', authorCert: { status: 'certifie' } }, {}).status, 'poete');
assert.strictEqual(secondAuthor({ poetProfile: true, wikidataId: 'Q1', authorCert: { status: 'certifie' } }, {}).status, 'poete');
const manualAdminAuthor = {
  addedBy: 'admin',
  description: 'Journaliste',
  authorCert: { status: 'certifie', src: 'ajout admin', proof: { type: 'user', source: 'admin' } }
};
assert.strictEqual(authorCertStatus(manualAdminAuthor, {}).status, 'certifie');
assert.strictEqual(secondAuthor(manualAdminAuthor, {}).status, 'certifie');
assert.strictEqual(quickAuthorDecision(manualAdminAuthor).status, 'certifie');

const invalidation = analyzeInvalidation({ nom: 'Exemple', raison: 'Homonymie avec un autre poète', erreur: 'Mauvaise identité Wikidata', analyse: 'Le QID était incorrect.' });
assert.strictEqual(invalidation.categorie, 'homonymie');
assert.strictEqual(invalidation.statut, 'analyse');
assert.ok(invalidation.correction.length > 0);
assert.strictEqual(analyzeInvalidation({ raison: 'filtre de titre', erreur: 'trop large' }).statut, 'a-analyser');
assert.strictEqual(parseArgs(['node', 'x', '--sans-controle']).secondControl, false);
const reprise = planReprise([{ fullName: 'Exemple', works: [] }], [], { ecartes: [{ nom: 'Exemple' }], invalidations: [{ nom: 'Exemple' }] });
assert.strictEqual(reprise.toAdd.length, 0);
assert.strictEqual(reprise.ecartes.length, 1);

assert.ok(!page.includes('id="continu"'));
assert.ok(page.includes('id="go"'));
assert.ok(!page.includes('id="updateBase"'));
assert.ok(!page.includes('Mettre à jour arrête la recherche en cours'));
assert.ok(page.includes('second agent démarre avec le logiciel'));
assert.ok(page.includes('autoIntegrate: true'));
assert.ok(page.includes("$('go').disabled = (s.running && s.job === 'recherche') || s.queued"));
assert.ok(page.includes('id="e-auteurs"'));
assert.ok(page.includes('id="e-oeuvres"'));
assert.ok(!page.includes('id="ollama"'));
assert.ok(!page.includes('id="ollamaUrl"'));
assert.ok(!page.includes('id="pruneAuthors"'));
assert.ok(!page.includes('id="reset"'));
assert.ok(!page.includes('id="limit"'));
const interfaceSource = fs.readFileSync(__dirname + '/interface.js', 'utf8');
assert.ok(interfaceSource.includes('scheduleAutomaticAgent();'));
assert.ok(interfaceSource.includes("u.pathname === '/options'"));
assert.ok(interfaceSource.includes('automaticAgentPaused'));
assert.ok(interfaceSource.includes('agentQueueOnly'));
assert.ok(interfaceSource.includes('const defaultLogChannel'));
assert.ok(!interfaceSource.includes('createLogStreamDecoder(() => state.job'));
assert.ok(interfaceSource.includes('const currentJobId = jobMeta.id'));
assert.ok(interfaceSource.includes('if (child !== processChild'));
assert.ok(interfaceSource.includes('const reportIsVisible'));
assert.ok(interfaceSource.includes('const shouldReport = !nextIntegration'));
assert.ok(interfaceSource.includes('if (shouldReport) {'));
assert.ok(interfaceSource.includes('if (!reportIsVisible()) return;'));
assert.ok(!page.includes("fetch('/options'"));
assert.ok(interfaceSource.includes('opts.autoIntegrate = true'));
assert.ok(!interfaceSource.includes('updateBase'));
assert.ok(page.includes('id="research-log"'));
assert.ok(page.includes('id="agent-log"'));
assert.ok(!page.includes('id="log"'));
assert.ok(page.includes("if (fresh) u.searchParams.set('fresh', '1')"));
assert.ok(interfaceSource.includes('LANIAKEON_LOG_PROTOCOL'));
assert.ok(interfaceSource.includes('createLogStreamDecoder'));
assert.ok(!interfaceSource.includes('fiche: JSON.parse(JSON.stringify(author))'));
assert.ok(interfaceSource.includes('wikidataId: author.wikidataId'));

const flagDeclaration = page.match(/const FLAG =[^\n]+/)[0];
const countryDeclaration = page.match(/const countryHtml =[\s\S]*?\n};/)[0];
const flagContext = { escHtml: value => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;') };
vm.createContext(flagContext);
vm.runInContext(flagDeclaration + '\n' + countryDeclaration + '\nthis.flagHtml = countryHtml({ code: "fr", name: "France" });', flagContext);
assert.strictEqual(flagContext.flagHtml.replace(/<[^>]*>/g, ''), '🇫🇷');
const apk = fs.readFileSync(__dirname + '/../../poesie-xxe/index.html', 'utf8');
assert.ok(apk.includes('id="msb-sort"'));
assert.ok(apk.includes('class="msel-option"'));
assert.ok(apk.includes('id="in-sort" class="hidden"'));
assert.ok(apk.includes('data-revue-open'));
assert.ok(!apk.includes("n.flag + ' ' + esc(n.name)"));
assert.ok(apk.includes("const APP_VERSION = 'v101';"));
assert.ok(fs.readFileSync(__dirname + '/../../poesie-xxe/sw.js', 'utf8').includes("poetes-xxe-v101"));
assert.strictEqual(fs.readFileSync(__dirname + '/../../poesie-xxe/app-version.json', 'utf8').trim(), '{"version": "v101"}');
assert.ok(fs.existsSync(__dirname + '/../../poesie-xxe/maj/v101.json'));
assert.ok(!page.includes('id="e-oeuvres-xxe"'));
assert.ok(!page.includes('id="e-oeuvres-xxi"'));
assert.ok(page.includes('id="bperiode"'));

const adminFunctionSource = ['isAdminUser', 'certifyAdminAuthor', 'prepareManualAuthor', 'certifyAdminWork']
  .map(name => {
    const start = apk.indexOf('function ' + name + '(');
    const end = apk.indexOf('\n}', start);
    assert.ok(start >= 0 && end > start, name + ' doit être presente dans la PWA');
    return apk.slice(start, end + 2);
  }).join('\n');
const adminContext = {
  ghPinMem: 'pin',
  user: null,
  currentUser: () => adminContext.user,
  normWorkKey: value => String(value).toLowerCase()
};
vm.createContext(adminContext);
vm.runInContext(adminFunctionSource + '\n' +
  'this.adminAuthor = { first: "Admin", last: "Test" };' +
  'this.adminAdded = prepareManualAuthor(this.adminAuthor);' +
  'this.adminWork = {}; certifyAdminWork(this.adminWork, "Recueil admin");' +
  'ghPinMem = null; this.user = { id: "u001" };' +
  'this.userAuthor = { first: "User" }; this.userAdded = prepareManualAuthor(this.userAuthor);', adminContext);
assert.strictEqual(adminContext.adminAdded, true);
assert.strictEqual(adminContext.adminAuthor.addedBy, 'admin');
assert.strictEqual(adminContext.adminAuthor.authorCert.status, 'certifie');
assert.strictEqual(adminContext.adminAuthor.authorCert.proof.source, 'admin');
assert.strictEqual(Object.values(adminContext.adminWork.workCert)[0], 'admin');
assert.strictEqual(adminContext.adminWork.authorCert.status, 'certifie');
assert.strictEqual(Object.values(adminContext.adminWork.workCertTrace)[0].proofType, 'user');
assert.strictEqual(adminContext.userAdded, false);
assert.strictEqual(adminContext.userAuthor.addedBy, 'u001');
assert.strictEqual(adminContext.userAuthor.authorCert, undefined);

const apkWorkVerdict = apk.match(/function workVerdict\(labels\) \{[\s\S]*?\n\}/)[0];
const apkWorkRes = apk.match(/const WORK_(?:PROSE|POETRY)_RE =[^\n]+/g).join('\n');
const apkVerdictContext = {};
vm.createContext(apkVerdictContext);
vm.runInContext(apkWorkRes + '\n' + apkWorkVerdict + '\nthis.conflict = workVerdict(["recueil de poèmes", "anthologie"]); this.poem = workVerdict(["recueil de poèmes"]);', apkVerdictContext);
assert.strictEqual(apkVerdictContext.conflict, 'neutral');
assert.strictEqual(apkVerdictContext.poem, 'poetic');

const apkNorm = apk.match(/function normWorkKey\(s\) \{[\s\S]*?\n\}/)[0];
const apkWorkCert = apk.match(/function workCertOf\(a, w\) \{[\s\S]*?\n\}/)[0];
const apkLabels = apk.match(/const CERT_SRC_LABEL =[^\n]+/)[0];
const apkContext = { author: { works: ['L’Écriture poétique chinoise', 'Les Ronces'], workCert: { 'ecriture poetique chinoise': 'bnf', ronces: 'gb' } } };
vm.createContext(apkContext);
vm.runInContext(apkNorm + '\n' + apkWorkCert + '\n' + apkLabels + '\nthis.first = workCertOf(author, "L’Écriture poétique chinoise"); this.second = workCertOf(author, "Les Ronces"); this.gbLabel = CERT_SRC_LABEL.gb;', apkContext);
assert.strictEqual(apkContext.first, 'bnf');
assert.strictEqual(apkContext.second, 'gb');
assert.strictEqual(apkContext.gbLabel, 'Google Books');

const launchBatch = fs.readFileSync(__dirname + '/../../Lancer-Certificateur.bat', 'utf8');
assert.ok(!launchBatch.includes('taskkill /IM node.exe'));
assert.ok(!launchBatch.includes('git reset --hard'));
assert.ok(!/git\s+(?:pull|fetch|reset)/.test(launchBatch));
assert.ok(launchBatch.includes('interface.js'));
assert.ok(launchBatch.includes('git-update.js'));
assert.ok(launchBatch.includes('LANIAKEON_GIT_UPDATED=1'));
assert.ok(interfaceSource.includes("process.env.LANIAKEON_GIT_UPDATED === '1'"));
assert.ok(interfaceSource.includes('updateRepository(root)'));
assert.ok(interfaceSource.includes('updateRepository(GIT_ROOT)'));
assert.ok(interfaceSource.includes('writeJson(activeLocalBasePath(), base);'));
assert.ok(interfaceSource.includes('const basePath = activeLocalBasePath();'));
assert.ok(!interfaceSource.includes("path.join(DIR, 'base.json')"));
assert.ok(!interfaceSource.includes('reset --hard'));
assert.ok(!interfaceSource.includes('lsof -ti'));
const apkWorkflow = fs.readFileSync(__dirname + '/../../.github/workflows/build-apk.yml', 'utf8');
assert.ok(!apkWorkflow.includes('ADMIN_GH_TOKEN'));
assert.ok(!apk.includes('__ADMIN_CFG__'));
assert.ok(!interfaceSource.includes('update-failed'));

console.log('Tests du contrôleur et de l’interface : OK');
