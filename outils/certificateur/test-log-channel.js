'use strict';

const assert = require('assert');
const {
  runWithLogChannel,
  currentLogChannel,
  encodeLogChunk,
  decodeLogLine,
  createLogStreamDecoder
} = require('./log-channel');

async function main() {
  await runWithLogChannel('agent', async () => {
    await Promise.resolve();
    assert.strictEqual(currentLogChannel(), 'agent');
  });
  assert.strictEqual(currentLogChannel(), '');

  const wire = encodeLogChunk('agent ✅\ndeux lignes\n', 'agent');
  const decoded = decodeLogLine(wire.trim());
  assert.strictEqual(decoded.channel, 'agent');
  assert.strictEqual(decoded.line, 'agent ✅\ndeux lignes\n');

  const decoder = createLogStreamDecoder(() => 'research');
  const researchWire = encodeLogChunk('recherche\n', 'research');
  const output = [
    ...decoder.push('stdout', wire.slice(0, 19)),
    ...decoder.push('stdout', wire.slice(19) + 'brut\n' + researchWire)
  ];
  assert.deepStrictEqual(output.map(entry => entry.channel), ['agent', 'agent', 'research', 'research']);
  assert.deepStrictEqual(output.map(entry => entry.line), ['agent ✅', 'deux lignes', 'brut', 'recherche']);

  const partial = createLogStreamDecoder(() => 'research');
  partial.push('stderr', 'fin');
  assert.deepStrictEqual(partial.flush(), [{ channel: 'research', line: 'fin' }]);

  console.log('Tests des canaux de journal : OK');
}

main().catch(error => { console.error(error); process.exitCode = 1; });
