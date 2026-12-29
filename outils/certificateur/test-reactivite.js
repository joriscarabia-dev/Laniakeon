'use strict';
const assert = require('assert');
const http = require('http');
const { fetchTO, setActiveFetchSignal, responseText } = require('./certificateur');

async function main() {
  const server = http.createServer(() => {});
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  try {
    const controller = new AbortController();
    setActiveFetchSignal(controller.signal);
    const pending = fetchTO('http://127.0.0.1:' + port + '/', { timeout: 5000 });
    setTimeout(() => controller.abort(), 25);
    await assert.rejects(pending);
  } finally {
    setActiveFetchSignal(null);
    if (server.closeAllConnections) server.closeAllConnections();
    await new Promise(resolve => server.close(resolve));
  }

  const controller = new AbortController();
  setActiveFetchSignal(controller.signal);
  const pendingBody = responseText({ text: () => new Promise(() => {}), body: null }, 5000);
  controller.abort();
  await assert.rejects(pendingBody, /arrêt demandé/);
  setActiveFetchSignal(null);
  console.log('Tests de réactivité et d’annulation : OK');
}

main().catch(error => { console.error(error); process.exit(1); });
