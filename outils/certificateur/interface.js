#!/usr/bin/env node
/*
 * Interface graphique locale du certificateur.
 *   node interface.js
 * puis le navigateur s'ouvre sur http://localhost:8477
 * Serveur local uniquement (127.0.0.1) — rien n'est exposé sur le réseau.
 */
'use strict';
const http = require('http');
const https = require('https');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { URL } = require('url');
const { sendReport, ghReq, REPO, updateReportStats, maskSecrets } = require('./journal');
const { analyzeInvalidation, authorName, hasReliableWorkCert } = require('./controleur');
const { queueStats, DEFAULT_QUEUE_FILE, mergeRemovalsData } = require('./pipeline');
const { getWorkYear, getWorkPeriod, findWorkCert, countCertifiedByPeriod, certifiedWorkYearRange, authorPeriod, authorHasPeriod, authorCentury: authorCenturyFromWorks, authorCenturies, authorHasCentury } = require('./periods');
const { createLogStreamDecoder } = require('./log-channel');
const { updateRepository } = require('./git-update');
const { requestIsTrusted, requestIsMutating } = require('./securite');
const { filterRevues, fetchWikidataRevues, fetchRevueBio } = require('./revues');
const { readPersonal, writePersonal, applyPersonal, addAuthor, addWork, setOwned, addRevueIssue, setRevueIssueOwned } = require('./personnel');

const PORT = 8477;
const DIR = __dirname;

const TOKEN_FILE = path.join(os.homedir(), '.laniakeon', 'jeton.txt');
function loadStoredToken() {
  try { return fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch (e) { return ''; }
}
function storeToken(t) {
  try {
    fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
    fs.writeFileSync(TOKEN_FILE, t + '\n', { mode: 0o600 });
    fs.chmodSync(TOKEN_FILE, 0o600);
    return true;
  } catch (e) { return false; }
}
function forgetToken() {
  try { fs.unlinkSync(TOKEN_FILE); } catch (e) {}
}
let runToken = loadStoredToken();
function ghToken() { return runToken || process.env.GH_TOKEN || ''; }
function childEnv() {
  const e = Object.assign({}, process.env);
  if (runToken) e.GH_TOKEN = runToken;
  e.LANIAKEON_LOG_PROTOCOL = '1';
  return e;
}

/* ============ Recherche dans la base partagée ============ */

const NAT_MAP = {
  Q142: ['FR', 'France'], Q31: ['BE', 'Belgique'], Q39: ['CH', 'Suisse'], Q16: ['CA', 'Canada'],
  Q32: ['LU', 'Luxembourg'], Q235: ['MC', 'Monaco'], Q262: ['DZ', 'Alg\u00e9rie'], Q1028: ['MA', 'Maroc'],
  Q948: ['TN', 'Tunisie'], Q79: ['EG', '\u00c9gypte'], Q822: ['LB', 'Liban'], Q858: ['SY', 'Syrie'],
  Q796: ['IQ', 'Irak'], Q851: ['SA', 'Arabie saoudite'], Q810: ['JO', 'Jordanie'], Q817: ['KW', 'Kowe\u00eft'],
  Q846: ['QA', 'Qatar'], Q878: ['AE', '\u00c9mirats arabes unis'], Q884: ['BH', 'Bahre\u00efn'], Q842: ['OM', 'Oman'],
  Q805: ['YE', 'Y\u00e9men'], Q219060: ['PS', 'Palestine'], Q43: ['TR', 'Turquie'], Q794: ['IR', 'Iran'],
  Q159: ['RU', 'Russie'], Q218: ['RO', 'Roumanie'], Q219: ['BG', 'Bulgarie'], Q38: ['IT', 'Italie'],
  Q29: ['ES', 'Espagne'], Q145: ['GB', 'Royaume-Uni'], Q183: ['DE', 'Allemagne'], Q30: ['US', '\u00c9tats-Unis'],
  Q55: ['NL', 'Pays-Bas'], Q40: ['AT', 'Autriche'], Q28: ['HU', 'Hongrie'], Q36: ['PL', 'Pologne'],
  Q45: ['PT', 'Portugal'], Q41: ['GR', 'Gr\u00e8ce'], Q212: ['UA', 'Ukraine'], Q230: ['GE', 'G\u00e9orgie'],
  Q399: ['AM', 'Arm\u00e9nie'], Q227: ['AZ', 'Azerba\u00efdjan'], Q265: ['UZ', 'Ouzb\u00e9kistan'], Q232: ['KZ', 'Kazakhstan'],
  Q668: ['IN', 'Inde'], Q843: ['PK', 'Pakistan'], Q881: ['VN', 'Vi\u00eat Nam'], Q148: ['CN', 'Chine'],
  Q17: ['JP', 'Japon'], Q155: ['BR', 'Br\u00e9sil'], Q96: ['MX', 'Mexique'], Q414: ['AR', 'Argentine'],
  Q298: ['CL', 'Chili'], Q739: ['CO', 'Colombie'], Q790: ['HT', 'Ha\u00efti'], Q1041: ['SN', 'S\u00e9n\u00e9gal'],
  Q912: ['ML', 'Mali'], Q1008: ['CI', 'C\u00f4te d\u2019Ivoire'], Q1006: ['GN', 'Guin\u00e9e'], Q1009: ['CM', 'Cameroun'],
  Q1019: ['MG', 'Madagascar'], Q27: ['IE', 'Irlande']
};

const LOCAL_BASE = path.join(DIR, '..', '..', 'poesie-xxe', 'data', 'base.json');
const AGENT_LOCAL_BASE = path.join(os.homedir(), '.laniakeon', 'base-agent.json');
const LOCAL_REMOVALS = path.join(DIR, '..', '..', 'poesie-xxe', 'data', 'removals.json');
const LOCAL_REVUES = path.join(DIR, '..', '..', 'poesie-xxe', 'data', 'revues.json');
const PERSONAL_FILE = process.env.LANIAKEON_PERSONAL_FILE || path.join(os.homedir(), '.laniakeon', 'certificateur-personnel.json');
function activeLocalBasePath() {
  return !ghToken() && fs.existsSync(AGENT_LOCAL_BASE) ? AGENT_LOCAL_BASE : LOCAL_BASE;
}
function emptyRemovals() {
  return { ecartes: [], oeuvres: [], reprisesAuteurs: [], reprisesOeuvres: [], invalidations: [] };
}
function normalizeRemovals(value) {
  const d = value || {};
  return {
    maj: d.maj || null,
    ecartes: Array.isArray(d.ecartes) ? d.ecartes : [],
    oeuvres: Array.isArray(d.oeuvres) ? d.oeuvres : [],
    reprisesAuteurs: Array.isArray(d.reprisesAuteurs) ? d.reprisesAuteurs : [],
    reprisesOeuvres: Array.isArray(d.reprisesOeuvres) ? d.reprisesOeuvres : [],
    invalidations: Array.isArray(d.invalidations) ? d.invalidations : []
  };
}
async function remoteJson(filePath) {
  const headers = { Accept: 'application/vnd.github.raw' };
  if (ghToken()) headers.Authorization = 'Bearer ' + ghToken();
  const res = await fetch('https://api.github.com/repos/' + REPO + '/contents/' + filePath + '?ref=main', { headers });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return JSON.parse(await res.text());
}
async function loadRemovals() {
  try {
    return normalizeRemovals(JSON.parse(fs.readFileSync(LOCAL_REMOVALS, 'utf8')));
  } catch (e) {
    if (e.code !== 'ENOENT') throw new Error('lecture du journal local : ' + e.message);
    try { return normalizeRemovals(await remoteJson('poesie-xxe/data/removals.json')); }
    catch (remoteError) {
      if (/HTTP 404/.test(remoteError.message)) return emptyRemovals();
      throw remoteError;
    }
  }
}
function invalidationsForReport(removals) {
  const entries = Array.isArray(removals.invalidations) ? removals.invalidations.slice() : [];
  const names = new Set(entries.map(entry => normTxt(entry && (entry.auteur || entry.nom))));
  for (const entry of (removals.ecartes || [])) {
    if (!entry || !entry.invalidation) continue;
    const name = normTxt(entry.auteur || entry.nom);
    if (names.has(name)) continue;
    names.add(name);
    entries.push(entry);
  }
  return entries.slice(0, 8);
}
function writeJson(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value, null, 1) + '\n');
}
async function putRemoteJson(filePath, value, message) {
  const token = ghToken();
  if (!token) return false;
  const meta = await ghReq('GET', '/repos/' + REPO + '/contents/' + filePath + '?ref=main', token);
  if (meta.status !== 200 && meta.status !== 404) throw new Error('lecture GitHub de ' + filePath + ' : HTTP ' + meta.status);
  const payload = { message, content: Buffer.from(JSON.stringify(value, null, 1) + '\n', 'utf8').toString('base64'), branch: 'main' };
  if (meta.status === 200 && meta.data && meta.data.sha) payload.sha = meta.data.sha;
  const result = await ghReq('PUT', '/repos/' + REPO + '/contents/' + filePath, token, payload);
  if (result.status !== 200 && result.status !== 201) throw new Error('publication de ' + filePath + ' : HTTP ' + result.status);
  return true;
}
async function fetchRemoteBase() {
  const headers = { Accept: 'application/vnd.github.raw' };
  if (ghToken()) headers.Authorization = 'Bearer ' + ghToken();
  const res = await fetch('https://api.github.com/repos/' + REPO + '/contents/poesie-xxe/data/base.json?ref=main', { headers });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return JSON.parse(await res.text());
}

async function readLocalBase() {
  try { return JSON.parse(fs.readFileSync(activeLocalBasePath(), 'utf8')); }
  catch (e) {
    if (e.code === 'ENOENT') return null;
    throw new Error('lecture de la base locale : ' + e.message);
  }
}

async function loadBase(fresh) {
  const local = await readLocalBase();
  if (fresh && ghToken()) {
    try {
      const remote = await fetchRemoteBase();
      const localCount = local ? (local.authors || []).length : 0;
      const remoteCount = (remote.authors || []).length;
      const keepLocal = localCount > 0 && (!remoteCount || (localCount > remoteCount && (local.baseVersion || 0) >= (remote.baseVersion || 0)));
      if (keepLocal) return local;
      return remote;
    } catch (error) {
      if (local) return local;
      throw error;
    }
  }
  if (local) return local;
  return fetchRemoteBase();
}

function withPersonal(base) {
  return applyPersonal(base, readPersonal(PERSONAL_FILE));
}

function normTxt(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normWorkKey(s) {
  return String(s || '').toLowerCase().replace(/\u0153/g, 'oe').replace(/\u0152/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(le|la|les|l|un|une|du|de la|des|d) /, '');
}

function reliableCertifiedWorkValue(author, key, value) {
  return value === 'fiable' || value === 'admin' || hasReliableWorkCert(author, { [key]: value });
}

function certifiedWorkCount(a, period) {
  return countCertifiedByPeriod(a, a && a.workCert || {}, period, reliableCertifiedWorkValue);
}

function certifiedWorkYears(a) {
  return certifiedWorkYearRange(a, a && a.workCert || {}, reliableCertifiedWorkValue);
}

function certifiedWorkYearFields(a) {
  const range = certifiedWorkYears(a);
  return { workYearMin: range.min, workYearMax: range.max };
}

function isBadWikiPage(urlOrTitle) {
  let t = String(urlOrTitle || '');
  try { t = decodeURIComponent(t); } catch (e) { /* décodage impossible */ }
  t = t.replace(/^https?:\/\/[a-z-]+\.wikipedia\.org\/wiki\//i, '').replace(/_/g, ' ').trim();
  return /^(liste|list[ :]|list of|portail|portal|projet|project|cat[ée]gorie|category|mod[èe]le|template|wikip[ée]dia|wikipedia[ :]|sp[ée]cial|special|aide|help|discussion|talk)[ _:]|^(liste|list of|portail|portal|cat[ée]gorie|category|wikip[ée]dia|sp[ée]cial)\b/i.test(t);
}

function authorCountries(a) {
  const qids = [];
  for (const value of [a.natQids, a.natQid]) {
    for (const item of (Array.isArray(value) ? value : value ? [value] : [])) {
      const q = String((item && item.id) || item || '');
      if (NAT_MAP[q] && !qids.includes(q)) qids.push(q);
    }
  }
  const out = [];
  for (const q of qids) out.push({ q, code: NAT_MAP[q][0], name: NAT_MAP[q][1] });
  return out.sort((x, y) => {
    if (x.q === 'Q142' && y.q !== 'Q142') return -1;
    if (y.q === 'Q142' && x.q !== 'Q142') return 1;
    return x.name.localeCompare(y.name, 'fr');
  });
}

function authorCentury(a) {
  return authorCenturyFromWorks(a);
}

function searchBase(base, params) {
  const q = normTxt(params.get('q') || '');
  const pays = params.getAll('pays').flatMap(value => String(value || '').split(','))
    .map(value => value.trim()).filter(Boolean);
  const statut = params.get('statut') || '';
  const periode = params.get('periode') || '';
  const siecle = parseInt(params.get('siecle') || '0', 10);
  const offset = Math.max(0, parseInt(params.get('offset') || '0', 10) || 0);
  const PAGE = 50;
  const hits = [];
  const countries = new Map();
  for (const a of (base.authors || [])) {
    if (a.status !== 'library') continue;
    const cs = authorCountries(a);
    for (const c of cs) countries.set(c.q, c);
    if (pays.length && !cs.some(c => pays.includes(c.q) || pays.includes(c.code))) continue;
    const ast = (a.authorCert && a.authorCert.status) || 'sans-info';
    if (statut && ast !== statut) continue;
    if (siecle && !authorHasCentury(a, siecle, siecle === 20)) continue;
    if (periode === 'mixte' || periode === 'inconnu') {
      if (authorPeriod(a) !== periode) continue;
    } else if (periode && !authorHasPeriod(a, periode)) continue;
    if (q) {
      const hay = normTxt([a.fullName, a.first, a.last, a.description].filter(Boolean).join(' '));
      if (hay.indexOf(q) < 0) continue;
    }
    hits.push(a);
  }
  hits.sort((x, y) => String(x.last || x.fullName || '').localeCompare(String(y.last || y.fullName || ''), 'fr'));
  const toRoman = (n) => ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII', 'XIV', 'XV', 'XVI', 'XVII', 'XVIII', 'XIX', 'XX', 'XXI'][n - 1] || String(n);
  const all = params.get('all') === '1';
  return {
    total: hits.length,
    offset,
    page: (all ? hits : hits.slice(offset, offset + PAGE)).map(a => ({
      id: a.id,
      nom: [a.first, a.last].filter(Boolean).join(' ') || a.fullName,
      naissance: a.birth || null, deces: a.death || null,
      siecle: toRoman(authorCentury(a) || 0),
      siecles: authorCenturies(a),
      pays: authorCountries(a),
      description: (a.description || '').slice(0, 140),
      oeuvres: (a.works || []).length,
      owned: (a.owned || []).length,
      certifiees: certifiedWorkCount(a),
      certifieesXXe: certifiedWorkCount(a, 'xxe'),
      certifieesXXI: certifiedWorkCount(a, 'xxi'),
      certifieesInconnues: certifiedWorkCount(a, 'inconnu'),
      ...certifiedWorkYearFields(a),
      periode: authorPeriod(a),
      bio: Boolean(a.bio),
      photo: a.imageUrl || null,
      sources: (['bnfArk', 'isniId', 'viafId', 'wikidataId']).filter(k => a[k]).length,
      statut: (a.authorCert && a.authorCert.status) || 'sans-info',
      statutSrc: (a.authorCert && a.authorCert.src) || ''
    })),
    pays: Array.from(countries.values()).sort((x, y) => x.name.localeCompare(y.name, 'fr')),
    siecles: Array.from(new Set((base.authors || []).reduce((all, a) => all.concat(authorCenturies(a)), []).filter(Boolean))).sort((x, y) => x - y)
      .map(n => ({ n, label: toRoman(n) }))
  };
}

function readRevueCatalog() {
  const data = JSON.parse(fs.readFileSync(LOCAL_REVUES, 'utf8'));
  return {
    data,
    rows: Array.isArray(data) ? data : (data.revues || [])
  };
}

function revueRowsWithPersonal(rows, personal) {
  const catalogIssues = {};
  for (const row of rows || []) {
    const qid = String(row && row.qid || '').toUpperCase();
    if (qid) catalogIssues[qid] = Array.isArray(row.issues) ? row.issues : [];
  }
  const merged = applyPersonal({ authors: [], revueIssues: catalogIssues }, personal || {});
  return (rows || []).map(row => {
    const qid = String(row.qid || '').toUpperCase();
    const owned = new Set((merged.revueOwned || {})[qid] || []);
    const issues = ((merged.revueIssues || {})[qid] || []).map(issue => ({
      key: issue.key, title: issue.title, year: issue.year, owned: owned.has(issue.key)
    }));
    return Object.assign({}, row, {
      issues,
      issueCount: issues.length,
      ownedCount: issues.filter(issue => issue.owned).length,
      bio: (merged.revueBios || {})[qid] || row.bio || row.description || ''
    });
  });
}

async function revueDetailResponse(params) {
  const local = readRevueCatalog();
  let rows = filterRevues(local.rows, { limit: 1000 });
  if (params.get('fresh') === '1') {
    try {
      const remote = await fetchWikidataRevues({ timeout: 30000 });
      rows = filterRevues(local.rows.concat(remote), { limit: 1000 });
    } catch (error) {}
  }
  const qid = String(params.get('id') || '').toUpperCase();
  const row = rows.find(item => String(item.qid || '').toUpperCase() === qid);
  if (!row) {
    const error = new Error('Revue introuvable.');
    error.status = 404;
    throw error;
  }
  const revue = revueRowsWithPersonal([row], readPersonal(PERSONAL_FILE))[0];
  const bio = await fetchRevueBio(revue);
  return Object.assign({}, revue, { bio: bio || revue.description || '' });
}

async function ownedLibraryResponse() {
  const personal = readPersonal(PERSONAL_FILE);
  const base = applyPersonal(await loadBase(true), personal);
  const authors = (base.authors || []).filter(author => (author.owned || []).length).map(author => ({
    id: author.id,
    nom: [author.first, author.last].filter(Boolean).join(' ') || author.fullName,
    oeuvres: (author.owned || []).map(title => ({ title, year: getWorkYear(author, title) || null }))
  }));
  const local = readRevueCatalog();
  const rows = revueRowsWithPersonal(filterRevues(local.rows, { limit: 1000 }), personal);
  const revues = rows.flatMap(revue => revue.issues.filter(issue => issue.owned).map(issue => ({
    qid: revue.qid, titre: revue.titre, key: issue.key, title: issue.title, year: issue.year
  })));
  return { authors, revues, total: authors.reduce((sum, author) => sum + author.oeuvres.length, 0) + revues.length };
}

async function revueCatalogResponse(params) {
  const local = readRevueCatalog();
  const personal = readPersonal(PERSONAL_FILE);
  const q = params.get('q') || '';
  if (params.get('fresh') === '1') {
    try {
      const rows = await fetchWikidataRevues({ timeout: 30000 });
      const page = revueRowsWithPersonal(filterRevues(local.rows.concat(rows), { q, limit: 1000 }), personal);
      return { total: page.length, page, source: 'Wikidata', catalogue: 'requete-en-ligne', partial: true, note: 'Catalogue local et résultats Wikidata fusionnés, bornés à 1 000 notices ; les notices sans date ou sans indice poétique explicite sont écartées.' };
    } catch (error) {
      const page = revueRowsWithPersonal(filterRevues(local.rows, { q, limit: 1000 }), personal);
      return { total: page.length, page, source: 'catalogue-local', catalogue: local.data.catalogue || 'partiel', partial: true, warning: 'Wikidata indisponible : catalogue de secours affiché. ' + error.message };
    }
  }
  const page = revueRowsWithPersonal(filterRevues(local.rows, { q, limit: 1000 }), personal);
  return { total: page.length, page, source: 'catalogue-local', catalogue: local.data.catalogue || 'partiel', partial: true, note: local.data.note || '' };
}

const state = {
  running: false,
  done: 0,  total: 0,
  certified: 0,
  integrated: 0,
  agentCertified: 0,
  agentRemoved: 0,
  removed: 0,
  unverified: 0,
  authors: null,
  suspects: null,
  ecartes: null,
  noSource: null,
  exitCode: null,
  log: [],
  researchLog: [],
  agentLog: [],
  token: Boolean(process.env.GH_TOKEN),
};

let APP_VERSION = '1';
try { APP_VERSION = (fs.readFileSync(path.join(DIR, 'VERSION'), 'utf8') || '').trim() || '1'; } catch (e) {}
state.version = APP_VERSION;

const MAJ_FILE = path.join(DIR, '.maj.json');
try { const u = JSON.parse(fs.readFileSync(MAJ_FILE, 'utf8')); if (u && u.at && u.version) state.majInfo = u; } catch (e) {}
if (!state.majInfo || state.majInfo.version !== APP_VERSION) {
  state.majInfo = { at: new Date().toISOString(), version: APP_VERSION };
  try { fs.writeFileSync(MAJ_FILE, JSON.stringify(state.majInfo)); } catch (e) {}
}
function saveMaj() {
  if (!state.majInfo) return;
  try { fs.writeFileSync(MAJ_FILE, JSON.stringify(state.majInfo)); } catch (e) {}
}

function readLocalBaseVersion() {
  try {
    const fd = fs.openSync(LOCAL_BASE, 'r');
    const st = fs.fstatSync(fd);
    const len = Math.min(st.size, 16384);
    const buf = Buffer.alloc(len);
    fs.readSync(fd, buf, 0, len, st.size - len);
    fs.closeSync(fd);
    const txt = buf.toString('utf8');
    const v = txt.match(/"baseVersion":\s*(\d+)/);
    if (v) {
      state.baseVersion = +v[1];
      const p = txt.match(/"publishedAt":"([^"]+)"/);
      if (p) state.basePublishedAt = p[1];
    }
  } catch (e) { /* base locale absente ou illisible */ }
}
readLocalBaseVersion();

const GIT_ROOT = path.join(DIR, '..', '..');
try { state.codeVersion = null; } catch (e) {}
(function readCodeVersion() {
  try {
    if (!fs.existsSync(path.join(GIT_ROOT, '.git'))) return;
  } catch (e) { return; }
  const g = spawn('git', ['-C', GIT_ROOT, 'rev-parse', '--short', 'HEAD'], { windowsHide: true });
  let v = '';
  g.stdout.on('data', d => { v += d.toString(); });
  g.on('exit', (code) => {
    if (code !== 0) return;
    state.codeVersion = v.trim();
    broadcast({ type: 'state', state: publicState() });
  });
})();

let child = null;
let queuedJob = null;
const clients = new Set();
let shutTimer = null;
let manualStop = false;
let jobMeta = null;
let jobSequence = 0;

function maybeShutdown() {
  if (clients.size > 0 || shutTimer) return;
  shutTimer = setTimeout(() => {
    shutTimer = null;
    if (clients.size > 0) return;
    if (state.running && child) { try { child.kill(); } catch (e) {} }
    setTimeout(() => process.exit(0), 800);
  }, 30000);
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function pushLog(line, channel) {
  if (!line || !String(line).trim()) return;
  line = maskSecrets(line);
  const target = channel === 'agent' || channel === 'research' ? channel : (state.job === 'integration' ? 'agent' : 'research');
  state.log.push(line);
  const targetLog = target === 'agent' ? state.agentLog : state.researchLog;
  targetLog.push(line);
  if (state.log.length > 20000) state.log.splice(0, state.log.length - 20000);
  if (targetLog.length > 20000) targetLog.splice(0, targetLog.length - 20000);
  updateReportStats(state, line);
  const m = line.match(/(\d+)\s*\/\s*(\d+)\s+auteurs/);
  if (m) { state.done = +m[1]; state.total = +m[2]; }
  const p = line.match(/^\[(\d+)\/(\d+)\]/);
  if (p) { state.done = +p[1]; state.total = +p[2]; }
  const c = line.match(/certifiées\s*:\s*\+?(\d+)/);
  if (c) state.certified = +c[1];
  const r = line.match(/retirées\s*:\s*-?(\d+)/);
  if (r) state.removed = +r[1];
  const u = line.match(/sans verdict[^:]*:\s*(\d+)/);
  if (u) state.unverified = +u[1];
  const v = line.match(/validés[^:]*:\s*(\d+)/);
  if (v) state.authors = +v[1];
  const s = line.match(/suspects[^:]*:\s*(\d+)/);
  if (s) state.suspects = +s[1];
  const n = line.match(/sans source officielle[^:]*:\s*(\d+)/);
  if (n) state.noSource = +n[1];
  const q = line.match(/re-qualification : (\d+)/);
  if (q) state.requalif = +q[1];
  const bv = line.match(/Version de la base : v?(\d+)/);
  if (bv) { state.baseVersion = +bv[1]; state.basePublishedAt = new Date().toISOString(); }
  const ec = line.match(/(\d+)\s*\u00e9cart\u00e9/);
  if (ec) state.ecartes = +ec[1];
  broadcast({ type: 'state', state: publicState() });
}

function publicState() {
  return Object.assign({}, state, {
    queued: Boolean(queuedJob),
    queuedJob: queuedJob ? (queuedJob.recherche ? 'recherche' : 'integration') : null,
    log: state.log.slice(-400),
    researchLog: state.researchLog.slice(-400),
    agentLog: state.agentLog.slice(-400),
    progress: state.total ? Math.round((state.done / state.total) * 100) : 0,
    token: Boolean(ghToken()),
    tokenSource: runToken ? 'fichier' : (process.env.GH_TOKEN ? 'env' : '')
  });
}

function broadcast(obj) {
  const data = 'data: ' + JSON.stringify(obj) + '\n\n';
  for (const res of clients) { try { res.write(data); } catch (e) { clients.delete(res); } }
}

function gitUpdate(cb) {
  if (process.env.LANIAKEON_GIT_UPDATED === '1') {
    state.majInfo = { at: new Date().toISOString(), version: APP_VERSION };
    saveMaj();
    pushLog('✅ Dépôt à jour — lancement du traitement.');
    broadcast({ type: 'state', state: publicState() });
    return cb();
  }
  const root = path.join(DIR, '..', '..');
  let isRepo = false;
  try { isRepo = fs.existsSync(path.join(root, '.git')); } catch (e) {}
  if (!isRepo) {
    state.majInfo = { at: new Date().toISOString(), version: APP_VERSION };
    saveMaj();
    pushLog('ℹ️ Copie autonome (hors dépôt git) : mise à jour ignorée, lancement direct.');
    broadcast({ type: 'state', state: publicState() });
    return cb();
  }
  pushLog('🔄 Mise à jour du dépôt (git pull --ff-only)…');
  broadcast({ type: 'state', state: publicState() });
  let finished = false;
  const finish = () => {
    if (finished) return;
    finished = true;
    cb();
  };
  updateRepository(root).then(result => {
    const lines = String(result.output || '').split(/\r?\n/).filter(Boolean).slice(0, 12);
    for (const line of lines) pushLog('   ' + line);
    if (result.warning) {
      pushLog('⚠️ Dépôt mis à jour, mais certaines modifications locales sont conservées dans ' + result.warning.stashRef + ' : ' + result.warning.files.join(', ') + '.');
    }
    state.majInfo = { at: new Date().toISOString(), version: APP_VERSION };
    saveMaj();
    pushLog(result.warning ? '✅ Dépôt à jour — modifications locales conservées, lancement du traitement.' : '✅ Dépôt à jour — lancement du traitement.');
    broadcast({ type: 'state', state: publicState() });
    finish();
  }).catch(error => {
    const lines = String(error.output || error.message || '').split(/\r?\n/).filter(Boolean).slice(0, 12);
    for (const line of lines) pushLog('   ' + line);
    pushLog('⚠️ Mise à jour impossible : la version locale et vos modifications sont conservées, sans les écraser. Le traitement continue.');
    broadcast({ type: 'state', state: publicState() });
    finish();
  });
}

/* ================= Mise à jour automatique : télécharge la nouvelle version et se relance ================= */

let updating = false;
let updateCheckTimer = null;
function localCertVersion() {
  try { return fs.readFileSync(path.join(DIR, 'VERSION'), 'utf8').trim(); } catch (e) { return ''; }
}
function checkRemoteCertVersion(cb) {
  const req = https.get('https://raw.githubusercontent.com/joriscarabia-dev/Laniakeon/main/outils/certificateur/VERSION', (res) => {
    let s = '';
    res.on('data', d => { s += d; });
    res.on('end', () => cb(null, s.trim()));
  });
  req.on('error', (e) => cb(e));
  req.setTimeout(10000, () => req.destroy(new Error('d\u00e9lai d\u00e9pass\u00e9')));
}
function certifiedQueueCount() {
  try { return queueStats().certifiesAttente; } catch (e) { return 0; }
}
function selfUpdateAndRestart() {
  if (updating || state.running) return;
  if (certifiedQueueCount() > 0) {
    pushLog('⏸ Mise à jour différée — des candidats certifiés attendent encore leur intégration.');
    scheduleUpdateCheck(300000);
    return;
  }
  updating = true;
  if (updateCheckTimer) { clearTimeout(updateCheckTimer); updateCheckTimer = null; }
  pushLog('\ud83d\udd04 Nouvelle version du certificateur disponible \u2014 mise \u00e0 jour et relancement\u2026');
  broadcast({ type: 'state', state: publicState() });
  const basePath = activeLocalBasePath();
  const backup = path.join(os.homedir(), '.laniakeon', 'base.json.sauvegarde-maj');
  try { fs.mkdirSync(path.dirname(backup), { recursive: true }); fs.copyFileSync(basePath, backup); } catch (e) { /* pas encore de base */ }
  updateRepository(GIT_ROOT).then(result => {
    if (result.warning) pushLog('⚠️ Modifications locales conservées dans ' + result.warning.stashRef + ' : ' + result.warning.files.join(', '));
    try {
      const localBase = JSON.parse(fs.readFileSync(backup, 'utf8'));
      const newBase = JSON.parse(fs.readFileSync(basePath, 'utf8'));
      if ((localBase.baseVersion || 0) > (newBase.baseVersion || 0)) {
        fs.copyFileSync(backup, basePath);
        pushLog('   Progrès locaux conservés (base v' + localBase.baseVersion + ', plus récente que la v' + newBase.baseVersion + ' publiée) — ils seront publiés au prochain passage.');
      } else {
        try { fs.unlinkSync(backup); } catch (e) {}
      }
    } catch (e) { /* base absente ou illisible : rien à restaurer */ }
    state.majInfo = { at: new Date().toISOString(), version: APP_VERSION };
    saveMaj();
    pushLog('✅ Mise à jour installée (V' + localCertVersion() + ') — le certificateur s\'arrête. Relancez Lancer-Certificateur.bat pour repartir sur la nouvelle version.');
    broadcast({ type: 'state', state: publicState() });
    try { server.close(() => {}); } catch (e) {}
    setTimeout(() => process.exit(0), 800);
  }).catch(error => {
    pushLog('⚠️ Mise à jour annulée : ' + (error.output || error.message));
    updating = false;
    scheduleUpdateCheck(300000);
  });
}
function scheduleUpdateCheck(delay) {
  if (updateCheckTimer) clearTimeout(updateCheckTimer);
  updateCheckTimer = setTimeout(() => {
    updateCheckTimer = null;
    if (updating || state.running) { scheduleUpdateCheck(120000); return; }
    if (certifiedQueueCount() > 0) { scheduleUpdateCheck(300000); return; }
    checkRemoteCertVersion((err, remote) => {
      const local = localCertVersion();
      if (!err && remote && local && parseInt(remote, 10) > parseInt(local, 10)) {
        selfUpdateAndRestart();
      } else {
        scheduleUpdateCheck(300000);
      }
    });
  }, delay);
}
scheduleUpdateCheck(60000);
function startJob(opts) {
  opts = Object.assign({}, opts);
  if (opts.recherche) {
    opts.push = Boolean(ghToken());
    opts.out = opts.push ? null : AGENT_LOCAL_BASE;
    opts.autoIntegrate = true;
  }
  if (opts.agent && opts.integrerAttente && !opts.push && !opts.out) opts.out = AGENT_LOCAL_BASE;
  if (state.running) {
    if (!opts.integrerAttente && !opts.recherche) return { error: 'Un traitement est déjà en cours.' };
    if (opts.recherche && queuedJob && queuedJob.recherche) return { ok: true, queued: true };
    if (opts.recherche && state.job === 'integration') automaticAgentPaused = true;
    queuedJob = opts;
    manualStop = true;
    pushLog(opts.recherche ? '⏳ Recherche demandée — arrêt de la passe en cours, puis la recherche démarre…' : '⏳ Intégration demandée — arrêt du traitement puis intégration automatique…');
    if (child) child.kill('SIGINT');
    broadcast({ type: 'state', state: publicState() });
    return { ok: true, queued: true };
  }
  queuedJob = null;
  let args;
  if (opts.reprise) {
    if (!ghToken()) return { error: 'Publication impossible : jeton absent. Collez votre jeton dans Paramètres, puis relancez.' };
    args = ['certificateur.js', '--reprise', '--push'];
  } else if (opts.recherche) {
    args = ['certificateur.js', '--download', '--recherche'];
  } else if (opts.integrerAttente) {
    args = ['certificateur.js', '--download', '--integrer-attente'];
  } else {
    args = ['certificateur.js', '--download'];
  }
  if (opts.agent) args.push('--agent');
  if (opts.agentQueueOnly) args.push('--agent-queue-only');
  if (opts.agentEnrichBase) args.push('--agent-enrich-base');
  if (opts.agentCertifyBase === false) args.push('--agent-no-base-certify');
  if (opts.agentContinuous) args.push('--agent-continuous');
  if (opts.agentInterval) args.push('--agent-interval', String(+opts.agentInterval || 60000));
  if (opts.autoIntegrate) args.push('--auto-integrate');
  if (opts.out) args.push('--out', opts.out);
  if (opts.out === AGENT_LOCAL_BASE) args.push('--local-base', AGENT_LOCAL_BASE);
  if (opts.limit) args.push('--limit', String(+opts.limit || 200));
  if (opts.workers) args.push('--workers', String(+opts.workers || 3));
  if (opts.sourceWorkers) args.push('--source-workers', String(+opts.sourceWorkers || 3));
  if (opts.bulkSize) args.push('--bulk-size', String(+opts.bulkSize || 10));
  if (opts.bioCap) args.push('--bio-cap', String(+opts.bioCap || 300));
  if (opts.agentLimit) args.push('--agent-limit', String(+opts.agentLimit || 200));
  if (opts.enrichLimit) args.push('--enrich-limit', String(+opts.enrichLimit || 300));
  if (opts.pruneAuthors) args.push('--prune-authors');
  if (opts.reset) args.push('--reset');
  if (opts.decouvrir && !opts.recherche) args.push('--decouvrir');
  if (opts.revues) args.push('--revues');
  if (opts.enrichir) args.push('--enrichir');
  if (opts.push) {
    if (!ghToken()) return { error: 'Publication impossible : jeton absent. Collez votre jeton dans Paramètres, puis relancez.' };
    args.push('--push');
  }
  Object.assign(state, {
    running: true, done: 0, total: 0, certified: 0, integrated: 0, agentCertified: 0, agentRemoved: 0, removed: 0, unverified: 0,
    authors: null, suspects: null, ecartes: null, requalif: null, noSource: null, exitCode: null,
    log: [], researchLog: [], agentLog: [], job: opts.reprise ? 'reprise' : opts.recherche ? 'recherche' : opts.integrerAttente ? 'integration' : 'passage'
  });
  manualStop = false;
  const optBits = [];
  if (opts.reprise) optBits.push('reprise');
  if (opts.recherche) optBits.push('recherche + certification parallèle');
  if (opts.integrerAttente) optBits.push('intégration de la file certifiée');
  if (opts.limit) optBits.push('limite ' + opts.limit);
  if (opts.workers) optBits.push('parallèle ' + opts.workers);
  if (opts.sourceWorkers) optBits.push('sources/' + opts.sourceWorkers);
  if (opts.bulkSize) optBits.push('lots Wikidata ' + opts.bulkSize);
  if (opts.pruneAuthors) optBits.push('auteurs suspects');
  if (opts.reset) optBits.push('re-audit complet');
  if (opts.decouvrir) optBits.push('découverte');
  if (opts.revues) optBits.push('revues poétiques');
  if (opts.enrichir) optBits.push('enrichissement');
  if (opts.push) optBits.push('publication');
  jobMeta = { id: ++jobSequence, startedAt: Date.now(), opts: optBits.join(', ') };
  const currentJobId = jobMeta.id;
  broadcast({ type: 'state', state: publicState() });
  gitUpdate((err) => {
    if (err || !jobMeta || jobMeta.id !== currentJobId) return;
    const processChild = spawn(process.execPath, args, { cwd: DIR, env: childEnv(), windowsHide: true });
    child = processChild;
    const defaultLogChannel = !opts.recherche && (opts.agent || opts.integrerAttente || opts.reprise) ? 'agent' : 'research';
    const logDecoder = createLogStreamDecoder(defaultLogChannel);
    const onData = stream => d => {
      if (child !== processChild || !jobMeta || jobMeta.id !== currentJobId) return;
      for (const entry of logDecoder.push(stream, d.toString('utf8'))) pushLog(entry.line, entry.channel);
    };
    processChild.stdout.on('data', onData('stdout'));
    processChild.stderr.on('data', onData('stderr'));
    processChild.on('exit', (code, signal) => {
      if (child !== processChild || !jobMeta || jobMeta.id !== currentJobId) return;
      const nextIntegration = queuedJob;
      queuedJob = null;
      for (const entry of logDecoder.flush()) pushLog(entry.line, entry.channel);
      const successMessage = state.job === 'reprise'
        ? '\u2705  REPRISE TERMIN\u00c9E \u2014 les r\u00e9int\u00e9gr\u00e9s sont publi\u00e9s.'
        : state.job === 'recherche'
          ? nextIntegration
            ? '\u23f3  RECHERCHE ARR\u00c9T\u00c9E — le second agent reprend sa priorité automatique.'
            : manualStop
              ? '\u2705  RECHERCHE ARR\u00c9T\u00c9E \u2014 le second agent a intégré et publié les candidats certifi\u00e9s.'
              : '\u2705  RECHERCHE ET SECOND AGENT TERMIN\u00c9S \u2014 intégration et publication automatiques.'
          : state.job === 'integration'
            ? '\u2705  SECOND AGENT TERMIN\u00c9 — invalidations, intégration, enrichissement et certification traités.'
            : '\u2705  PASSAGE TERMIN\u00c9 \u2014 la base est \u00e0 jour.';
      const stopReason = manualStop || nextIntegration ? 'arrêt demandé' : (signal ? 'signal ' + signal : 'code ' + code);
      pushLog(code === 0 ? successMessage : '\u26a0  Traitement arr\u00eat\u00e9 (' + stopReason + ') \u2014 les d\u00e9cisions d\u00e9j\u00e0 faites sont conserv\u00e9es ; relancez pour continuer.');
      state.running = false;
      state.exitCode = code;
      child = null;
      broadcast({ type: 'state', state: publicState() });
      const resumeAutomatic = !nextIntegration && automaticAgentPaused && !shutTimer;
      if ((nextIntegration || resumeAutomatic) && updateCheckTimer) {
        clearTimeout(updateCheckTimer);
        updateCheckTimer = null;
      }
      if (!nextIntegration && !resumeAutomatic) scheduleUpdateCheck(20000);
      const snap = state.log.slice();
      const meta = jobMeta || { startedAt: Date.now(), opts: '' };
      const reportJobId = meta.id;
      const reportIsVisible = () => !state.running && jobMeta && jobMeta.id === reportJobId;
      const shouldReport = !nextIntegration;
      if (shouldReport) pushLog('\ud83d\udce4 Envoi du journal à l\'agent…');
      const report = {
        token: ghToken(),
        version: APP_VERSION,
        job: state.job,
        reason: manualStop ? 'manuel' : 'auto',
        code, signal,
        startedAt: meta.startedAt,
        durationMs: Date.now() - meta.startedAt,
        endedAt: Date.now(),
        opts: meta.opts,
        stats: {
          done: state.done, total: state.total, certified: state.certified, integrated: state.integrated,
          agentCertified: state.agentCertified, agentRemoved: state.agentRemoved, removed: state.removed,
          unverified: state.unverified, authors: state.authors, suspects: state.suspects,
          noSource: state.noSource, ecartes: state.ecartes, requalif: state.requalif,
        },
        logLines: snap,
      };
      if (shouldReport) {
        const pendingInvalidations = ghToken()
          ? loadRemovals().then(invalidationsForReport).catch(() => [])
          : Promise.resolve([]);
        pendingInvalidations
          .then((invalidations) => sendReport(Object.assign(report, { invalidations })))
          .then((r) => {
            if (!reportIsVisible()) return;
            pushLog('\u2705 Journal envoy\u00e9 \u00e0 l\'agent (issue #' + r.issue + ', ' + r.comments + ' message(s)).');
            broadcast({ type: 'state', state: publicState() });
          }).catch((e) => {
            if (!reportIsVisible()) return;
            pushLog('\u26a0\ufe0f Journal non envoy\u00e9 : ' + (e && e.message ? e.message : e));
            broadcast({ type: 'state', state: publicState() });
          });
      }
      if (nextIntegration) {
        const started = startJob(nextIntegration);
        if (started.error) pushLog('⛔ ' + started.error);
      } else if (resumeAutomatic) {
        automaticAgentPaused = false;
        automaticAgentStarted = false;
        startAutomaticAgent(automaticAgentOptions);
      }
    });
    if (manualStop || queuedJob) processChild.kill('SIGINT');
    broadcast({ type: 'state', state: publicState() });
  });
  return { ok: true };
}

let automaticAgentStarted = false;
let automaticAgentPaused = false;
let automaticAgentOptions = {};
let automaticAgentTimer = null;
function normalizeAutomaticAgentOptions(opts) {
  return { ollama: false, ollamaUrl: '', model: '' };
}
function automaticAgentJobOptions(opts) {
  const push = Boolean(ghToken());
  return Object.assign({
    integrerAttente: true, agent: true, agentContinuous: true, agentInterval: 60000, autoIntegrate: true, bioCap: 50, agentQueueOnly: true, agentEnrichBase: true, agentCertifyBase: false
  }, normalizeAutomaticAgentOptions(opts), { push, out: push ? null : AGENT_LOCAL_BASE });
}
function startAutomaticAgent(opts) {
  if (automaticAgentStarted) return;
  if (automaticAgentTimer) {
    clearTimeout(automaticAgentTimer);
    automaticAgentTimer = null;
  }
  automaticAgentOptions = normalizeAutomaticAgentOptions(Object.assign({}, automaticAgentOptions, opts || {}));
  automaticAgentStarted = true;
  automaticAgentPaused = false;
  const started = startJob(automaticAgentJobOptions(automaticAgentOptions));
  if (started.error) pushLog('⛔ Second agent : ' + started.error);
}
function scheduleAutomaticAgent() {
  if (automaticAgentStarted || automaticAgentTimer) return;
  automaticAgentTimer = setTimeout(() => {
    automaticAgentTimer = null;
    startAutomaticAgent(automaticAgentOptions);
  }, 3000);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try { resolve(JSON.parse(body || '{}')); }
      catch (error) { reject(new Error('Corps JSON invalide.')); }
    });
    req.on('error', reject);
  });
}
function sendJson(res, status, payload) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(payload));
}

const PAGE = require('./interface-page');

const server = http.createServer((req, res) => {
  let u;
  try { u = new URL(req.url, 'http://127.0.0.1'); }
  catch (e) {
    res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'URL locale invalide.' }));
    return;
  }
  if (!requestIsTrusted(req, requestIsMutating(req))) {
    res.writeHead(403, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: 'Requête locale non autorisée.' }));
    return;
  }
  if (u.pathname === '/' || u.pathname === '/index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(PAGE);
  } else if (u.pathname === '/state') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(publicState()));
  } else if (u.pathname === '/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write('data: ' + JSON.stringify({ type: 'state', state: publicState() }) + '\n\n');
    clients.add(res);
    if (shutTimer) { clearTimeout(shutTimer); shutTimer = null; }
    req.on('close', () => { clients.delete(res); maybeShutdown(); });
  } else if (u.pathname === '/options' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 1e4) req.destroy(); });
    req.on('end', () => {
      let opts = {};
      try { opts = JSON.parse(body || '{}'); } catch (e) {}
      const nextOptions = normalizeAutomaticAgentOptions(opts);
      const changed = JSON.stringify(nextOptions) !== JSON.stringify(normalizeAutomaticAgentOptions(automaticAgentOptions));
      automaticAgentOptions = nextOptions;
      if (automaticAgentTimer) {
        clearTimeout(automaticAgentTimer);
        automaticAgentTimer = null;
      }
      if (!automaticAgentStarted) startAutomaticAgent(automaticAgentOptions);
      else if (changed && state.running && state.job === 'integration' && !queuedJob) {
        const started = startJob(automaticAgentJobOptions(automaticAgentOptions));
        if (started.error) pushLog('⛔ Second agent : ' + started.error);
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, options: automaticAgentOptions }));
    });
  } else if (u.pathname === '/start' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 1e5) req.destroy(); });
    req.on('end', () => {
      let opts = {};
      try { opts = JSON.parse(body || '{}'); } catch (e) {}
      const r = startJob(opts);
      res.writeHead(r.error ? 400 : 200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(r));
    });
  } else if (u.pathname === '/stop' && req.method === 'POST') {
    manualStop = true;
    if (child) child.kill('SIGINT');
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  } else if (u.pathname === '/__fermer') {
    pushLog('\ud83d\udd12 Fermeture demand\u00e9e par une nouvelle ouverture du certificateur \u2014 arr\u00eat.');
    broadcast({ type: 'state', state: publicState() });
    if (child) { try { child.kill(); } catch (e) {} }
    try { server.close(() => {}); } catch (e) {}
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
    setTimeout(() => process.exit(0), 300);
  } else if (u.pathname === '/test-token' && req.method === 'POST') {
    const t = ghToken();
    if (!t) {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, msg: 'Aucun jeton enregistré : collez-en un puis testez.' }));
      return;
    }
    ghReq('GET', '/repos/' + REPO, t).then((r) => {
      let msg;
      if (r.status === 200) msg = '\u2705 Jeton valide \u2014 acc\u00e8s au d\u00e9p\u00f4t confirm\u00e9. Vous pouvez lancer un passage avec publication.';
      else if (r.status === 401) msg = '\u274c Refus\u00e9 par GitHub (401) : jeton invalide, expir\u00e9 ou r\u00e9voqu\u00e9 \u2014 g\u00e9n\u00e9rez-en un nouveau et collez-le ici.';
      else if (r.status === 403) msg = '\u26a0\ufe0f Jeton re\u00e7u mais droits insuffisants (403) : v\u00e9rifiez la permission \u00ab Contents : lecture et \u00e9criture \u00bb du jeton.';
      else if (r.status === 404) msg = '\u26a0\ufe0f D\u00e9p\u00f4t inaccessible avec ce jeton (404) : v\u00e9rifiez que joriscarabia-dev/Laniakeon est bien coch\u00e9 dans \u00ab Repository access \u00bb.';
      else msg = '\u26a0\ufe0f GitHub a r\u00e9pondu ' + r.status + ' \u2014 r\u00e9essayez plus tard.';
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: r.status === 200, msg }));
    }).catch((e) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, msg: '\u26a0\ufe0f R\u00e9seau indisponible : ' + (e && e.message ? e.message : e) }));
    });
  } else if (u.pathname === '/set-token' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 1e4) req.destroy(); });
    req.on('end', () => {
      let opts = {};
      try { opts = JSON.parse(body || '{}'); } catch (e) {}
      const t = String(opts.token || '').trim();
      if (!t) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Jeton vide.' }));
        return;
      }
      if (!/^[A-Za-z0-9_]{20,}$/.test(t)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Format de jeton non reconnu (attendu : ghp_… ou github_pat_…, sans espaces).' }));
        return;
      }
      runToken = t;
      const stored = storeToken(t);
      broadcast({ type: 'state', state: publicState() });
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, stored }));
    });
  } else if (u.pathname === '/forget-token' && req.method === 'POST') {
    runToken = '';
    forgetToken();
    broadcast({ type: 'state', state: publicState() });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  } else if (u.pathname === '/api/countries') {
    sendJson(res, 200, { pays: Object.entries(NAT_MAP).map(([q, value]) => ({ q, code: value[0], name: value[1] })).sort((x, y) => x.name.localeCompare(y.name, 'fr')) });
  } else if (u.pathname === '/api/authors' && req.method === 'POST') {
    readJsonBody(req).then(async (input) => {
      const natQid = String(input.natQid || '').trim();
      if (natQid && !NAT_MAP[natQid]) throw new Error('Nationalité inconnue.');
      const base = await loadBase(true);
      const result = addAuthor(readPersonal(PERSONAL_FILE), Object.assign({}, input, { natQid: natQid || null }), base);
      writePersonal(PERSONAL_FILE, result.personal);
      sendJson(res, 200, { ok: true, id: result.author.id });
    }).catch((error) => sendJson(res, 400, { error: error.message }));
  } else if (u.pathname === '/api/works' && req.method === 'POST') {
    readJsonBody(req).then(async (input) => {
      const base = await loadBase(true);
      const result = addWork(readPersonal(PERSONAL_FILE), base, String(input.id || ''), input);
      writePersonal(PERSONAL_FILE, result.personal);
      sendJson(res, 200, { ok: true, work: result.work });
    }).catch((error) => sendJson(res, 400, { error: error.message }));
  } else if (u.pathname === '/api/owned' && req.method === 'POST') {
    readJsonBody(req).then(async (input) => {
      const base = await loadBase(true);
      const result = setOwned(readPersonal(PERSONAL_FILE), base, String(input.id || ''), String(input.title || ''), input.owned);
      writePersonal(PERSONAL_FILE, result.personal);
      sendJson(res, 200, { ok: true, owned: result.owned, title: result.title });
    }).catch((error) => sendJson(res, 400, { error: error.message }));
  } else if (u.pathname === '/api/revue') {
    revueDetailResponse(u.searchParams).then((payload) => sendJson(res, 200, payload)).catch((error) => {
      sendJson(res, error.status || 503, { error: error.message });
    });
  } else if (u.pathname === '/api/revue-issues' && req.method === 'POST') {
    readJsonBody(req).then((input) => {
      const qid = String(input.qid || '').trim();
      const result = input.key || Object.prototype.hasOwnProperty.call(input, 'owned')
        ? setRevueIssueOwned(readPersonal(PERSONAL_FILE), qid, input)
        : addRevueIssue(readPersonal(PERSONAL_FILE), qid, input);
      writePersonal(PERSONAL_FILE, result.personal);
      sendJson(res, 200, { ok: true, key: result.key || (result.issue && result.issue.key), owned: result.owned });
    }).catch((error) => sendJson(res, 400, { error: error.message }));
  } else if (u.pathname === '/api/owned-list') {
    ownedLibraryResponse().then((payload) => sendJson(res, 200, payload)).catch((error) => sendJson(res, 503, { error: error.message }));
  } else if (u.pathname === '/api/revues') {
    revueCatalogResponse(u.searchParams).then((payload) => {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(payload));
    }).catch((e) => {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Catalogue des revues injoignable : ' + e.message }));
    });
  } else if (u.pathname === '/api/search') {
    loadBase(u.searchParams.get('fresh') === '1').then((base) => {
      let payload;
      try { payload = JSON.stringify(searchBase(withPersonal(base), u.searchParams)); }
      catch (se) { console.error('Erreur searchBase:', se.stack || se.message); payload = JSON.stringify({ error: 'Erreur interne : ' + se.message }); }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(payload);
    }).catch((e) => {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Base injoignable : ' + e.message }));
    });
  } else if (u.pathname === '/api/author') {
    loadBase(true).then((base) => {
      const personal = readPersonal(PERSONAL_FILE);
      const merged = applyPersonal(base, personal);
      const id = u.searchParams.get('id') || '';
      const a = (merged.authors || []).find(x => x.id === id);
      const localOnly = personal.authors.some(author => author.id === id);
      if (!a) {
        res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Auteur introuvable' }));
        return;
      }
      const cert = a.workCert || {};
      const fiche = {
        id: a.id,
        nom: [a.first, a.last].filter(Boolean).join(' ') || a.fullName,
        naissance: a.birth || null, deces: a.deces || a.death || null,
        siecle: (() => { const n = authorCentury(a); return n ? (['I','II','III','IV','V','VI','VII','VIII','IX','X','XI','XII','XIII','XIV','XV','XVI','XVII','XVIII','XIX','XX','XXI'][n - 1] || String(n)) : null; })(),
        siecles: authorCenturies(a),
        pays: authorCountries(a),
        photo: a.imageUrl || null,
        description: a.description || '',
        bio: a.bio || '',
        occupations: a.occupations || [],
        wikiUrl: (a.wikiUrl && !isBadWikiPage(a.wikiUrl)) ? a.wikiUrl : null,
        statut: (a.authorCert && a.authorCert.status) || 'sans-info',
        statutSrc: (a.authorCert && a.authorCert.src) || '',
        sources: (['bnfArk', 'isniId', 'viafId', 'wikidataId']).filter(k => a[k]),
        oeuvres: (a.works || []).length,
        owned: (a.owned || []).length,
        localOnly,
        certifiees: certifiedWorkCount(a),
        certifieesXXe: certifiedWorkCount(a, 'xxe'),
        certifieesXXI: certifiedWorkCount(a, 'xxi'),
        certifieesInconnues: certifiedWorkCount(a, 'inconnu'),
        ...certifiedWorkYearFields(a),
        periode: authorPeriod(a),
        oeuvresListe: (a.works || []).map(t => {
          const certEntry = findWorkCert(cert, t);
          const value = certEntry.value;
          const valid = value && (value === 'fiable' || value === 'admin' || hasReliableWorkCert(a, { [certEntry.key]: value }));
          const trace = valid && a.workCertTrace ? a.workCertTrace[certEntry.key] : null;
          return { t, c: valid ? value : null, trace: trace || null, year: getWorkYear(a, t), periode: getWorkPeriod(a, t), owned: (a.owned || []).some(work => normWorkKey(work) === normWorkKey(t)) };
        })
      };
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(fiche));
    }).catch((e) => {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Base injoignable : ' + e.message }));
    });
  } else if (u.pathname === '/api/invalidations') {
    loadRemovals().then((removals) => {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ invalidations: removals.invalidations }));
    }).catch((e) => {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Journal injoignable : ' + e.message }));
    });
  } else if (u.pathname === '/api/invalidate' && req.method === 'POST') {
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 1e6) req.destroy(); });
    req.on('end', async () => {
      try {
        const input = JSON.parse(body || '{}');
        const id = String(input.id || '');
        const raison = String(input.raison || '').trim();
        const erreur = String(input.erreur || '').trim();
        const analyse = String(input.analyse || '').trim();
        if (!id || !raison || !erreur || !analyse) {
          res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Le motif, l’erreur commise et la correction sont obligatoires.' }));
          return;
        }
        const base = await loadBase(true);
        const index = (base.authors || []).findIndex(x => x.id === id);
        if (index < 0) {
          res.writeHead(404, { 'Content-Type': 'application/json; charset=utf-8' });
          res.end(JSON.stringify({ error: 'Auteur introuvable.' }));
          return;
        }
        const author = base.authors[index];
        const removals = await loadRemovals();
        const analyzed = analyzeInvalidation({ nom: authorName(author), raison, erreur, analyse });
        const entry = Object.assign(analyzed, {
          id: author.id || null,
          auteur: authorName(author),
          source: 'retrait demandé par l’utilisateur',
          wikidataId: author.wikidataId || null,
          qid: author.wikidataId || null
        });
        const nameKey = (value) => normTxt(value).replace(/[^a-z0-9]+/g, '');
        const authorKey = nameKey(authorName(author));
        const sameAuthor = (x) => x && ((author.id && x.id === author.id) || (authorKey && nameKey(x.nom || x.auteur) === authorKey));
        removals.invalidations = [entry].concat(removals.invalidations.filter(x => !sameAuthor(x))).slice(0, 500);
        const publicEntry = Object.assign({}, entry);
        const ecartEntry = {
          nom: authorName(author), raison: raison + ' Erreur commise : ' + erreur,
          date: entry.date, invalidation: true, analyse, categorie: entry.categorie, correction: entry.correction
        };
        removals.ecartes = [ecartEntry].concat(removals.ecartes.filter(x => !sameAuthor(x))).slice(0, 2000);
        base.authors.splice(index, 1);
        writeJson(activeLocalBasePath(), base);
        writeJson(LOCAL_REMOVALS, removals);
        let published = false;
        if (ghToken()) {
          let latestRemovals = emptyRemovals();
          try { latestRemovals = normalizeRemovals(await remoteJson('poesie-xxe/data/removals.json')); }
          catch (error) { if (!/HTTP 404/.test(error.message)) throw error; }
          const publishedRemovals = mergeRemovalsData(latestRemovals, removals);
          writeJson(LOCAL_REMOVALS, publishedRemovals);
          await putRemoteJson('poesie-xxe/data/removals.json', publishedRemovals, 'Certificateur — invalidation analysée de ' + authorName(author));
          await putRemoteJson('poesie-xxe/data/base.json', base, 'Certificateur — retrait de l’auteur invalidé ' + authorName(author));
          published = true;
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true, published, invalidation: publicEntry }));
      } catch (e) {
        res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ error: 'Invalidation impossible : ' + e.message }));
      }
    });
  } else if (u.pathname === '/api/notes') {
    let t = '';
    try { t = fs.readFileSync(path.join(DIR, 'notes-patch.md'), 'utf8'); } catch (e) {}
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(t);
  } else if (u.pathname === '/api/etat') {
    loadBase(true).then((base) => withPersonal(base)).then((base) => {
      const authors = base.authors || [];
      const attente = queueStats();
      let aTraiter = 0, certifies = 0, poetes = 0, ecartes = 0, inconnus = 0, aVerif = 0, sansVerdict = 0, oeuvresPoetiques = 0, oeuvresXXe = 0, oeuvresXXI = 0, oeuvresInconnues = 0;
      for (const a of authors) {
        const cert = a.workCert || {};
        let certifiedWorks = 0;
        for (const work of (a.works || [])) {
          const certEntry = findWorkCert(cert, work);
          const value = certEntry.value;
          if (value && (value === 'fiable' || value === 'admin' || hasReliableWorkCert(a, { [certEntry.key]: value }))) {
            oeuvresPoetiques++;
            const period = getWorkPeriod(a, certEntry.key);
            if (period === 'xxe') oeuvresXXe++;
            else if (period === 'xxi') oeuvresXXI++;
            else oeuvresInconnues++;
            certifiedWorks++;
          }
        }
        if (a.status !== 'library' || !(a.works || []).length) continue;
        const st = a.authorCert && a.authorCert.status;
        if (!st) aTraiter++;
        else if (st === 'certifie') certifies++;
        else if (st === 'poete') poetes++;
        else if (st === 'ecarte') ecartes++;
        else if (st === 'inconnu') inconnus++;
        else if (st === 'a-verifier') aVerif++;
        const nW = (a.works || []).length - (a.manualWorks || []).length - (a.owned || []).length;
        sansVerdict += Math.max(0, nW - certifiedWorks);
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ auteurs: authors.length, oeuvresPoetiques, oeuvresXXe, oeuvresXXI, oeuvresInconnues, enAttente: attente.enAttente, certifiesAttente: attente.certifiesAttente, queueFile: DEFAULT_QUEUE_FILE, aTraiter, certifies, poetes, ecartes, inconnus, aVerif, sansVerdict }));
    }).catch((e) => {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Base injoignable : ' + e.message }));
    });
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Page introuvable');
  }
});

function openAppWindow(url) {
  const pf = process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
  const pf64 = process.env['ProgramFiles'] || 'C:\\Program Files';
  const lf = process.env['LOCALAPPDATA'] || '';
  const candidates = [
    path.join(pf, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(pf64, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    path.join(pf, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(pf64, 'Microsoft', 'Edge', 'Application', 'msedge.exe'),
    path.join(lf, 'Google', 'Chrome', 'Application', 'chrome.exe')
  ];
  for (const exe of candidates) {
    if (exe && fs.existsSync(exe)) {
      const c = spawn(exe, ['--app=' + url, '--window-size=1020,900'], { detached: true, stdio: 'ignore' });
      c.on('error', () => {});
      c.unref();
      return true;
    }
  }
  const open = os.platform() === 'win32' ? spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' })
    : os.platform() === 'darwin' ? spawn('open', [url], { detached: true, stdio: 'ignore' })
    : spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
  open.on('error', () => {});
  open.unref();
  return false;
}

let listenTries = 0;
server.on('error', (e) => {
  if (e && e.code === 'EADDRINUSE') {
    if (++listenTries <= 15) {
      setTimeout(() => { try { server.listen(PORT, '127.0.0.1'); } catch (err) {} }, 1000);
      return;
    }
    process.exit(0);
  }
  throw e;
});

function sonderInstance(chemin, delai) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: chemin, timeout: delai, headers: { 'X-Laniakeon-Local': '1' } }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}
(async () => {
  try {
    if (await sonderInstance('/state', 1500)) {
      await sonderInstance('/__fermer', 2000);
      for (let i = 0; i < 15; i++) {
        if (!(await sonderInstance('/state', 1500))) break;
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
  } catch (e) { /* on tente d'écouter quand même */ }
  server.listen(PORT, '127.0.0.1', () => {
    const url = 'http://localhost:' + PORT;
    const appMode = openAppWindow(url);
    console.log('Interface du certificateur : ' + url + (appMode ? '  (fenetre autonome ouverte — laissez ce CMD ouvert, minimisez-le)' : '  (Ctrl+C pour quitter)'));
    scheduleAutomaticAgent();
  });
})();

process.on('SIGINT', () => { if (child) child.kill(); process.exit(0); });
