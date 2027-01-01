'use strict';

const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..', '..');
const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-desktop-bibliotheque-'));
const home = path.join(directory, 'home');
const personal = path.join(directory, 'personnel.json');
fs.mkdirSync(home, { recursive: true });
const child = spawn(process.execPath, ['outils/certificateur/interface.js'], {
  cwd: root,
  env: Object.assign({}, process.env, { HOME: home, LANIAKEON_PERSONAL_FILE: personal, GH_TOKEN: '' }),
  stdio: ['ignore', 'pipe', 'pipe']
});
let logs = '';
child.stdout.on('data', data => { logs += data; });
child.stderr.on('data', data => { logs += data; });
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
async function request(pathname, options) {
  const response = await fetch('http://127.0.0.1:8477' + pathname, Object.assign({
    headers: { 'X-Laniakeon-Local': '1', 'Content-Type': 'application/json' }
  }, options || {}));
  return { status: response.status, data: await response.json() };
}

(async () => {
  let ready = false;
  for (let i = 0; i < 40; i++) {
    try {
      const response = await request('/api/countries');
      if (response.status === 200) { ready = true; break; }
    } catch (error) {}
    await wait(100);
  }
  assert.ok(ready, 'le serveur local doit démarrer : ' + logs);

  const added = await request('/api/authors', { method: 'POST', body: JSON.stringify({ first: 'HTTP', last: 'Local', natQid: 'Q142' }) });
  assert.strictEqual(added.data.ok, true);
  const authorId = added.data.id;
  assert.strictEqual((await request('/api/works', { method: 'POST', body: JSON.stringify({ id: authorId, title: 'Oeuvre HTTP', year: '1950' }) })).data.ok, true);
  assert.strictEqual((await request('/api/owned', { method: 'POST', body: JSON.stringify({ id: authorId, title: 'Oeuvre HTTP', owned: true }) })).data.ok, true);

  const french = await request('/api/search?q=HTTP&all=1&pays=Q142');
  assert.strictEqual(french.data.page.length, 1);
  assert.strictEqual(french.data.page[0].pays[0].q, 'Q142');
  const belgian = await request('/api/search?q=HTTP&all=1&pays=Q31');
  assert.strictEqual(belgian.data.page.length, 0);
  const multiple = await request('/api/search?q=HTTP&all=1&pays=Q31&pays=Q142');
  assert.strictEqual(multiple.data.page.length, 1);
  const undatedAuthor = await request('/api/authors', { method: 'POST', body: JSON.stringify({ first: 'Undated', last: 'Local', natQid: 'Q142' }) });
  assert.strictEqual(undatedAuthor.data.ok, true);
  const undatedFilter = await request('/api/search?q=Undated&all=1&pays=Q142&siecle=20');
  assert.strictEqual(undatedFilter.data.page.length, 1, 'une fiche sans dates ne doit pas disparaître du filtre XXe');

  const catalog = await request('/api/revues?q=Anthropos');
  assert.strictEqual(catalog.data.page[0].qid, 'Q105300953');
  assert.strictEqual(catalog.data.page[0].issueCount, 0);
  const addedIssue = await request('/api/revue-issues', { method: 'POST', body: JSON.stringify({ qid: 'Q105300953', title: 'Numéro HTTP', year: '1950' }) });
  assert.strictEqual(addedIssue.data.ok, true);
  const issueKey = addedIssue.data.key;
  assert.ok(issueKey);
  const ownedIssue = await request('/api/revue-issues', { method: 'POST', body: JSON.stringify({ qid: 'Q105300953', key: issueKey, title: 'Numéro HTTP', year: '1950', owned: true }) });
  assert.strictEqual(ownedIssue.data.owned, true);

  const detail = await request('/api/revue?id=Q105300953');
  assert.strictEqual(detail.status, 200);
  assert.strictEqual(detail.data.issueCount, 1);
  assert.strictEqual(detail.data.issues[0].owned, true);
  assert.ok(detail.data.bio.includes('humanisme poétique'));
  const library = await request('/api/owned-list');
  assert.strictEqual(library.data.authors[0].oeuvres[0].title, 'Oeuvre HTTP');
  assert.ok(library.data.revues.some(issue => issue.title === 'Numéro HTTP'));
  assert.strictEqual(library.data.total, 2);

  const unowned = await request('/api/revue-issues', { method: 'POST', body: JSON.stringify({ qid: 'Q105300953', key: issueKey, title: 'Numéro HTTP', year: '1950', owned: false }) });
  assert.strictEqual(unowned.data.owned, false);
  const emptyLibrary = await request('/api/owned-list');
  assert.ok(!emptyLibrary.data.revues.some(issue => issue.title === 'Numéro HTTP'));
  assert.ok(fs.existsSync(personal));
  console.log('DESKTOP_BIBLIOTHEQUE_HTTP_OK');
})().catch(error => {
  console.error(error.stack || error);
  console.error(logs);
  process.exitCode = 1;
}).finally(() => {
  child.kill('SIGINT');
  setTimeout(() => fs.rmSync(directory, { recursive: true, force: true }), 300);
});
