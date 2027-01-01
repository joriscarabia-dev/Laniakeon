'use strict';

const fs = require('fs');

const WIKIDATA_QUERY = `SELECT DISTINCT ?item ?label ?inception ?end ?desc ?wiki WHERE {
  ?item wdt:P31/wdt:P279* wd:Q1368848 ; wdt:P571 ?inception .
  OPTIONAL { ?item wdt:P576 ?end . }
  OPTIONAL { ?item schema:description ?descFr . FILTER(LANG(?descFr) = "fr") }
  OPTIONAL { ?item schema:description ?descEn . FILTER(LANG(?descEn) = "en") }
  OPTIONAL { ?item rdfs:label ?labelFr . FILTER(LANG(?labelFr) = "fr") }
  OPTIONAL { ?item rdfs:label ?labelEn . FILTER(LANG(?labelEn) = "en") }
  BIND(COALESCE(?labelFr, ?labelEn, ?item) AS ?label)
  BIND(COALESCE(?descFr, ?descEn, "") AS ?desc)
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://fr.wikipedia.org/> . BIND(STR(?article) AS ?wiki) }
  FILTER(YEAR(?inception) <= 2000 && (!BOUND(?end) || YEAR(?end) >= 1901))
  FILTER(
    CONTAINS(LCASE(STR(?label)), "poé") || CONTAINS(LCASE(STR(?label)), "poetry") ||
    CONTAINS(LCASE(STR(?label)), "poème") || CONTAINS(LCASE(STR(?label)), "poeme") ||
    CONTAINS(LCASE(STR(?desc)), "poé") || CONTAINS(LCASE(STR(?desc)), "poetry") ||
    CONTAINS(LCASE(STR(?desc)), "poème") || CONTAINS(LCASE(STR(?desc)), "poeme") ||
    CONTAINS(LCASE(STR(?wiki)), "poesi") || CONTAINS(LCASE(STR(?wiki)), "poeme")
  )
} LIMIT 1000`;

function valueOf(value) {
  return value && typeof value === 'object' && Object.prototype.hasOwnProperty.call(value, 'value') ? value.value : value;
}

function yearOf(value) {
  const text = String(valueOf(value) || '').trim();
  const match = text.match(/^(?:\+)?(\d{1,4})(?:-|$)/);
  return match ? parseInt(match[1], 10) : null;
}

function normText(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function normalizeRevue(row) {
  const source = row || {};
  const qid = String(valueOf(source.item || source.qid || '') || '').split('/').pop();
  const title = String(valueOf(source.label || source.itemLabel || source.titre || source.nom || source.title || '') || '').trim();
  if (!qid || !title || /^[Qq]\d+$/.test(title) || /^https?:\/\//i.test(title)) return null;
  const description = String(valueOf(source.desc || source.description || '') || '').trim();
  const wiki = String(valueOf(source.wiki || source.wikiUrl || '') || '').trim();
  const revue = {
    qid,
    titre: title,
    nom: title,
    inception: yearOf(source.inception || source.annee || source.year),
    fin: yearOf(source.fin || source.end || source.death),
    description,
    source: source.source || 'Wikidata',
    url: String(valueOf(source.url || '') || `https://www.wikidata.org/wiki/${qid}`),
    wikiUrl: /^https?:\/\//i.test(wiki) ? wiki : null
  };
  if (source.bio) revue.bio = String(valueOf(source.bio) || '').trim();
  if (Array.isArray(source.issues)) revue.issues = source.issues;
  return revue;
}

function isTwentiethRevue(row) {
  const revue = normalizeRevue(row);
  if (!revue || !revue.inception) return false;
  if (revue.inception > 2000) return false;
  if (revue.fin && revue.fin < 1901) return false;
  return true;
}

function filterRevues(rows, params) {
  const options = params || {};
  const query = normText(options.q || options.query || '');
  const seen = new Set();
  const result = [];
  for (const raw of Array.isArray(rows) ? rows : []) {
    const revue = normalizeRevue(raw);
    if (!revue || !isTwentiethRevue(revue)) continue;
    const key = revue.qid.toUpperCase() || normText(revue.titre);
    if (seen.has(key)) continue;
    const searchable = normText([revue.titre, revue.description, revue.qid].join(' '))
      .replace(/\bpoetique\b/g, 'poesie')
      .replace(/\bpoetry\b/g, 'poesie')
      .replace(/\bpoeme\b/g, 'poesie');
    if (query && !searchable.includes(query)) continue;
    seen.add(key);
    result.push(revue);
  }
  result.sort((a, b) => a.titre.localeCompare(b.titre, 'fr'));
  const limit = Math.max(1, Math.min(1000, parseInt(options.limit || '1000', 10) || 1000));
  return result.slice(0, limit);
}

async function defaultApiJSON(url, opts) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), (opts && opts.timeout) || 45000);
  try {
    const response = await fetch(url, {
      headers: {
        'Accept': 'application/sparql-results+json, application/json',
        'User-Agent': 'LaniakeonRevues/1.0 (https://github.com/joriscarabia-dev/Laniakeon)'
      },
      signal: controller.signal
    });
    const text = await response.text();
    if (!response.ok) throw new Error('Wikidata HTTP ' + response.status);
    return JSON.parse(text);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWikidataRevues(opts) {
  const options = opts || {};
  const request = options.apiJSON || defaultApiJSON;
  const data = await request('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(WIKIDATA_QUERY), options);
  const rows = (data && data.results && data.results.bindings) || [];
  return filterRevues(rows, { limit: options.limit || 1000 });
}

async function searchRevues(opts) {
  const options = opts || {};
  const rows = options.rows || await fetchWikidataRevues(options);
  return filterRevues(rows, options);
}

function loadFallbackRevues(filePath) {
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  return Array.isArray(data) ? data : (data.revues || []);
}

function wikipediaApiUrl(wikiUrl) {
  try {
    const url = new URL(String(wikiUrl || ''));
    if (!/^[a-z]{2}\.wikipedia\.org$/i.test(url.hostname)) return '';
    const marker = '/wiki/';
    const index = url.pathname.indexOf(marker);
    if (index < 0) return '';
    const title = decodeURIComponent(url.pathname.slice(index + marker.length)).replace(/_/g, ' ').trim();
    if (!title) return '';
    return 'https://' + url.hostname + '/w/api.php?format=json&action=query&redirects=1&prop=extracts&exintro=1&explaintext=1&titles=' + encodeURIComponent(title);
  } catch (error) {
    return '';
  }
}

async function fetchRevueBio(revue, opts) {
  const options = opts || {};
  const fallback = String(revue && (revue.bio || revue.description) || '').trim();
  const apiUrl = wikipediaApiUrl(revue && revue.wikiUrl);
  if (!apiUrl) return fallback;
  try {
    const request = options.apiJSON || defaultApiJSON;
    const data = await request(apiUrl, Object.assign({}, options, { timeout: options.timeout || 10000 }));
    const pages = data && data.query && data.query.pages || {};
    const page = Object.values(pages).find(item => item && item.extract);
    const text = String(page && page.extract || '').replace(/\s+/g, ' ').trim();
    if (!text) return fallback;
    if (text.length <= 420) return text;
    const cut = text.slice(0, 420);
    const dot = cut.lastIndexOf('. ');
    return (dot > 120 ? cut.slice(0, dot + 1) : cut) + ' […]';
  } catch (error) {
    return fallback;
  }
}

module.exports = { WIKIDATA_QUERY, normalizeRevue, isTwentiethRevue, filterRevues, fetchWikidataRevues, searchRevues, loadFallbackRevues, fetchRevueBio, wikipediaApiUrl, normText };
