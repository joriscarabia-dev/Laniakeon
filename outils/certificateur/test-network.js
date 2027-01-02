'use strict';

const assert = require('assert');
const http = require('http');
const { apiJSON, httpText, olWorkLookup } = require('./certificateur');

const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

async function main() {
  let active = 0;
  let maxActive = 0;
  let sameCalls = 0;
  const server = http.createServer(async (req, res) => {
    active++;
    maxActive = Math.max(maxActive, active);
    if (req.url === '/same') sameCalls++;
    await delay(35);
    active--;
    if (req.url.startsWith('/text/')) {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('texte ' + req.url);
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ url: req.url }));
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = 'http://127.0.0.1:' + server.address().port;
  try {
    const json = await Promise.all([
      apiJSON(base + '/json/1'),
      apiJSON(base + '/json/2'),
      apiJSON(base + '/json/3')
    ]);
    assert.deepStrictEqual(json.map(value => value.url), ['/json/1', '/json/2', '/json/3']);
    assert.strictEqual(maxActive, 1, 'un même site ne doit pas recevoir plusieurs requêtes simultanées');

    maxActive = 0;
    const texts = await Promise.all([
      httpText(base + '/text/1', 'bnf'),
      httpText(base + '/text/2', 'bnf')
    ]);
    assert.deepStrictEqual(texts, ['texte /text/1', 'texte /text/2']);
    assert.strictEqual(maxActive, 1, 'le transport texte doit utiliser la même file par site');

    const duplicated = await Promise.all([apiJSON(base + '/same'), apiJSON(base + '/same')]);
    assert.strictEqual(sameCalls, 1, 'deux appels identiques en vol doivent partager une seule requête');
    assert.deepStrictEqual(duplicated[0], duplicated[1]);

    const emptyTitle = 'Titre vide ' + Date.now();
    let emptyCalls = 0;
    const emptyOptions = {
      httpText: async () => {
        emptyCalls++;
        return JSON.stringify({ docs: [] });
      }
    };
    assert.deepStrictEqual(await olWorkLookup(emptyTitle, 'Auteur Test', emptyOptions), []);
    assert.deepStrictEqual(await olWorkLookup(emptyTitle, 'Auteur Test', emptyOptions), []);
    assert.strictEqual(emptyCalls, 1, 'un catalogue vide réussi doit être réutilisé');

    const errorTitle = 'Erreur réseau ' + Date.now();
    let errorCalls = 0;
    const errorOptions = {
      httpText: async () => {
        errorCalls++;
        throw new Error('panne fixture');
      }
    };
    await assert.rejects(olWorkLookup(errorTitle, 'Auteur Test', errorOptions), /panne fixture/);
    await assert.rejects(olWorkLookup(errorTitle, 'Auteur Test', errorOptions), /panne fixture/);
    assert.strictEqual(errorCalls, 2, 'une panne réseau ne doit pas être mise en cache comme une absence');
  } finally {
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }
  console.log('Tests du réseau, de la déduplication et des catalogues vides : OK');
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
