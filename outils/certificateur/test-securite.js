'use strict';

const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const { webcrypto, createHash } = require('crypto');
const { requestIsTrusted, requestIsMutating } = require('./securite');

function request(method, url, headers) {
  return { method, url, headers: Object.assign({ host: '127.0.0.1:8477' }, headers || {}) };
}

assert.strictEqual(requestIsTrusted(request('GET', '/state'), false), true);
assert.strictEqual(requestIsTrusted(request('GET', '/state', { origin: 'https://evil.example' }), false), false);
assert.strictEqual(requestIsTrusted(request('POST', '/start', { origin: 'http://localhost:8477' }), true), true);
assert.strictEqual(requestIsTrusted(request('POST', '/start', { 'x-laniakeon-local': '1' }), true), true);
assert.strictEqual(requestIsTrusted(request('POST', '/start', { origin: 'https://evil.example' }), true), false);
assert.strictEqual(requestIsTrusted(request('POST', '/start'), true), false);
assert.strictEqual(requestIsTrusted(request('POST', '/start', { host: 'evil.example' }), true), false);
assert.strictEqual(requestIsMutating(request('GET', '/__fermer')), true);
assert.strictEqual(requestIsMutating(request('GET', '/state')), false);
assert.strictEqual(requestIsTrusted(request('GET', '/__fermer'), true), false);
assert.strictEqual(requestIsTrusted(request('GET', '/__fermer', { 'x-laniakeon-local': '1' }), true), true);

function functionSource(source, name, async) {
  const prefix = (async ? 'async ' : '') + 'function ' + name + '(';
  const start = source.indexOf(prefix);
  assert.ok(start >= 0, 'fonction introuvable : ' + name);
  const end = source.indexOf('\n}', start);
  assert.ok(end > start, 'fin de fonction introuvable : ' + name);
  return source.slice(start, end + 2);
}

function contextFor(sources) {
  const context = { console, URL, TextEncoder, TextDecoder, Uint8Array, Array, crypto: webcrypto };
  vm.createContext(context);
  for (const source of sources) vm.runInContext(source, context);
  return context;
}

function unlockContext(pwa, stored, answers) {
  const values = { 'poesie_xxe_gh_pin': stored || null };
  const elements = {};
  const toasts = [];
  const context = contextFor([
    functionSource(pwa, 'ghPinHash', true),
    functionSource(pwa, 'ghUnlock', true)
  ]);
  context.localStorage = {
    getItem: key => Object.prototype.hasOwnProperty.call(values, key) ? values[key] : null,
    setItem: (key, value) => { values[key] = String(value); },
    removeItem: key => { delete values[key]; }
  };
  context.prompt = () => answers.shift() || null;
  context.toast = message => toasts.push(String(message));
  context.ghStatus = () => {};
  context.ghInitInputs = () => {};
  context.$ = id => elements[id] || (elements[id] = { style: {}, classList: { add() {}, remove() {} }, placeholder: '', value: '' });
  context.ghPinMem = null;
  context.ghTokenMem = null;
  context.values = values;
  context.toasts = toasts;
  return context;
}

async function main() {
  const pwa = fs.readFileSync(__dirname + '/../../poesie-xxe/index.html', 'utf8');
  const page = fs.readFileSync(__dirname + '/interface-page.js', 'utf8');
  const pinContext = contextFor([functionSource(pwa, 'ghPinHash', true)]);
  const pinHash = await pinContext.ghPinHash('1234');
  assert.match(pinHash, /^[0-9a-f]{64}$/);
  assert.strictEqual(pinHash, createHash('sha256').update('poesie-xxe:pin:1234').digest('hex'));
  assert.notStrictEqual(pinHash, await pinContext.ghPinHash('1235'));
  assert.ok(!pwa.includes('new Uint8Array(h)'));

  const wrongPin = unlockContext(pwa, pinHash, ['wrong']);
  await wrongPin.ghUnlock();
  assert.strictEqual(wrongPin.ghPinMem, null);
  assert.ok(wrongPin.toasts.includes('Code incorrect.'));
  const rightPin = unlockContext(pwa, pinHash, ['1234']);
  await rightPin.ghUnlock();
  assert.strictEqual(rightPin.ghPinMem, '1234');
  const firstPin = unlockContext(pwa, null, ['abcd', 'abcd']);
  await firstPin.ghUnlock();
  assert.strictEqual(firstPin.ghPinMem, 'abcd');
  assert.strictEqual(firstPin.values.poesie_xxe_gh_pin, await firstPin.ghPinHash('abcd'));
  const mismatchPin = unlockContext(pwa, null, ['abcd', 'abce']);
  await mismatchPin.ghUnlock();
  assert.strictEqual(mismatchPin.ghPinMem, null);
  assert.strictEqual(mismatchPin.values.poesie_xxe_gh_pin, null);
  assert.ok(mismatchPin.toasts.some(message => message.includes('Codes différents')));

  const urlContext = contextFor([functionSource(pwa, 'safeUrl')]);
  assert.strictEqual(urlContext.safeUrl('https://example.com/poete'), 'https://example.com/poete');
  assert.strictEqual(urlContext.safeUrl('javascript:alert(1)'), '');
  assert.strictEqual(urlContext.safeUrl('data:text/html,test'), '');
  assert.strictEqual(urlContext.safeUrl('//evil.example/x'), '');

  const pageContext = contextFor([functionSource(page, 'escHtml'), functionSource(page, 'safeUrl')]);
  assert.strictEqual(pageContext.escHtml('"\'><img src=x onerror=alert(1)>'), '&quot;&#39;&gt;&lt;img src=x onerror=alert(1)&gt;');
  assert.strictEqual(pageContext.safeUrl('javascript:alert(1)'), '');
  assert.ok(page.includes('role="button" tabindex="0"'));
  assert.ok(page.includes('localFetch'));

  const interfaceSource = fs.readFileSync(__dirname + '/interface.js', 'utf8');
  assert.ok(interfaceSource.includes('requestIsTrusted(req, requestIsMutating(req))'));
  assert.ok(interfaceSource.includes("X-Laniakeon-Local': '1'"));
  assert.ok(!interfaceSource.includes('tuerViaOS'));
  assert.ok(!interfaceSource.includes('taskkill'));
  assert.ok(!interfaceSource.includes('lsof'));
  assert.ok(pwa.includes('aria-label="Ajouter cette œuvre"'));
  assert.ok(pwa.includes("$('author-list').addEventListener('keydown'"));

  console.log('Tests de sécurité, PIN, URL et accessibilité : OK');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
