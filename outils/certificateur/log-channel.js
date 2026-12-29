'use strict';

const { AsyncLocalStorage } = require('async_hooks');

const PREFIX = '__LANIAKEON_LOG__:';
const storage = new AsyncLocalStorage();
let installed = false;

function runWithLogChannel(channel, fn) {
  return storage.run(channel, fn);
}

function currentLogChannel() {
  return storage.getStore() || '';
}

function encodeLogChunk(chunk, channel) {
  const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
  const payload = Buffer.from(text, 'utf8').toString('base64');
  return PREFIX + JSON.stringify({ channel, text: payload }) + '\n';
}

function decodeLogLine(line) {
  const value = String(line || '');
  if (!value.startsWith(PREFIX)) return { channel: '', line: value };
  try {
    const message = JSON.parse(value.slice(PREFIX.length));
    return {
      channel: message.channel || '',
      line: Buffer.from(message.text || '', 'base64').toString('utf8')
    };
  } catch (error) {
    return { channel: '', line: value };
  }
}

function createLogStreamDecoder(defaultChannel) {
  const streamBuffers = new Map();
  const channelBuffers = new Map();
  const channelFor = channel => channel === 'agent' || channel === 'research'
    ? channel
    : (typeof defaultChannel === 'function' ? defaultChannel() : defaultChannel);
  const emitText = (channel, text) => {
    const target = channelFor(channel);
    const parts = ((channelBuffers.get(target) || '') + String(text || '')).split(/\r\n|\n|\r/);
    channelBuffers.set(target, parts.pop());
    return parts.filter(line => line.trim()).map(line => ({ channel: target, line }));
  };
  return {
    push(stream, chunk) {
      const key = String(stream);
      const parts = ((streamBuffers.get(key) || '') + String(chunk || '')).split(/\r\n|\n|\r/);
      streamBuffers.set(key, parts.pop());
      const output = [];
      for (const raw of parts) {
        const decoded = decodeLogLine(raw);
        output.push(...emitText(decoded.channel, decoded.channel ? decoded.line : decoded.line + '\n'));
      }
      return output;
    },
    flush() {
      const output = [];
      for (const [stream, buffer] of streamBuffers) {
        if (!buffer) continue;
        const decoded = decodeLogLine(buffer);
        output.push(...emitText(decoded.channel, decoded.line));
        streamBuffers.set(stream, '');
      }
      for (const [channel, buffer] of channelBuffers) {
        if (buffer.trim()) output.push({ channel, line: buffer });
        channelBuffers.set(channel, '');
      }
      return output;
    }
  };
}

function installLogProtocol() {
  if (installed || process.env.LANIAKEON_LOG_PROTOCOL !== '1') return;
  installed = true;
  for (const stream of [process.stdout, process.stderr]) {
    const original = stream.write.bind(stream);
    stream.write = function (chunk, encoding, callback) {
      const channel = currentLogChannel();
      if (!channel) return original(chunk, encoding, callback);
      const done = typeof encoding === 'function' ? encoding : (typeof callback === 'function' ? callback : null);
      const encoded = encodeLogChunk(chunk, channel);
      return done ? original(encoded, 'utf8', done) : original(encoded);
    };
  }
}

module.exports = { PREFIX, runWithLogChannel, currentLogChannel, encodeLogChunk, decodeLogLine, createLogStreamDecoder, installLogProtocol };
