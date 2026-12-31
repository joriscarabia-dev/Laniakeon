'use strict';

const LOCAL_HOSTS = new Set(['localhost:8477', '127.0.0.1:8477']);
const LOCAL_ORIGINS = new Set(['http://localhost:8477', 'http://127.0.0.1:8477']);

function requestIsTrusted(req, mutating) {
  const headers = req && req.headers || {};
  const host = String(headers.host || '').trim().toLowerCase();
  if (!LOCAL_HOSTS.has(host)) return false;
  const origin = String(headers.origin || '').trim().toLowerCase();
  if (origin && !LOCAL_ORIGINS.has(origin)) return false;
  if (!mutating) return true;
  if (String(headers['x-laniakeon-local'] || '') === '1') return true;
  return Boolean(origin);
}

function requestIsMutating(req) {
  const method = String(req && req.method || 'GET').toUpperCase();
  const pathname = String(req && req.url || '').split('?')[0];
  return method !== 'GET' || pathname === '/__fermer';
}

module.exports = { LOCAL_HOSTS, LOCAL_ORIGINS, requestIsTrusted, requestIsMutating };
