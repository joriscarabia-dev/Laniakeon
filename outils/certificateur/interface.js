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
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { URL } = require('url');
const { sendReport, ghReq, REPO } = require('./journal');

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
async function loadBase() {
  try {
    return JSON.parse(fs.readFileSync(LOCAL_BASE, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw new Error('lecture de la base locale : ' + e.message);
    const headers = { Accept: 'application/vnd.github.raw' };
    if (ghToken()) headers.Authorization = 'Bearer ' + ghToken();
    const res = await fetch('https://api.github.com/repos/joriscarabia-dev/Laniakeon/contents/poesie-xxe/data/base.json?ref=main', { headers });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return JSON.parse(await res.text());
  }
}

function normTxt(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function normWorkKey(s) {
  return String(s || '').toLowerCase().replace(/\u0153/g, 'oe').replace(/\u0152/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(le|la|les|l|un|une|du|de la|des|d) /, '');
}

function isBadWikiPage(urlOrTitle) {
  let t = String(urlOrTitle || '');
  try { t = decodeURIComponent(t); } catch (e) { /* décodage impossible */ }
  t = t.replace(/^https?:\/\/[a-z-]+\.wikipedia\.org\/wiki\//i, '').replace(/_/g, ' ').trim();
  return /^(liste|list[ :]|list of|portail|portal|projet|project|cat[ée]gorie|category|mod[èe]le|template|wikip[ée]dia|wikipedia[ :]|sp[ée]cial|special|aide|help|discussion|talk)[ _:]|^(liste|list of|portail|portal|cat[ée]gorie|category|wikip[ée]dia|sp[ée]cial)\b/i.test(t);
}

function authorCountries(a) {
  const qids = ((a.natQids || []).concat(a.natQid ? [a.natQid] : []));
  const out = [];
  for (const q of qids) { if (NAT_MAP[q] && out.findIndex(x => x.q === q) < 0) out.push({ q, code: NAT_MAP[q][0], name: NAT_MAP[q][1] }); }
  return out.slice(0, 3);
}

function authorCentury(a) {
  const y = parseInt(a.birth, 10);
  if (!y || y < 1) return null;
  return Math.floor((y - 1) / 100) + 1;
}

function searchBase(base, params) {
  const q = normTxt(params.get('q') || '');
  const pays = params.get('pays') || '';
  const statut = params.get('statut') || '';
  const siecle = parseInt(params.get('siecle') || '0', 10);
  const offset = Math.max(0, parseInt(params.get('offset') || '0', 10) || 0);
  const PAGE = 50;
  const hits = [];
  const countries = new Map();
  for (const a of (base.authors || [])) {
    if (a.status !== 'library') continue;
    const cs = authorCountries(a);
    for (const c of cs) countries.set(c.q, c);
    if (pays && !cs.some(c => c.q === pays)) continue;
    const ast = (a.authorCert && a.authorCert.status) || 'sans-info';
    if (statut && ast !== statut) continue;
    if (siecle && authorCentury(a) !== siecle) continue;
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
      pays: authorCountries(a),
      description: (a.description || '').slice(0, 140),
      oeuvres: (a.works || []).length,
      certifiees: Object.keys(a.workCert || {}).length,
      bio: Boolean(a.bio),
      photo: a.imageUrl || null,
      sources: (['bnfArk', 'isniId', 'viafId', 'wikidataId']).filter(k => a[k]).length,
      statut: (a.authorCert && a.authorCert.status) || 'sans-info',
      statutSrc: (a.authorCert && a.authorCert.src) || ''
    })),
    pays: Array.from(countries.values()).sort((x, y) => x.name.localeCompare(y.name, 'fr')),
    siecles: Array.from(new Set((base.authors || []).map(authorCentury).filter(Boolean))).sort((x, y) => x - y)
      .map(n => ({ n, label: toRoman(n) }))
  };
}

const state = {
  running: false,
  done: 0,  total: 0,
  certified: 0,
  removed: 0,
  unverified: 0,
  authors: null,
  suspects: null,
  ecartes: null,
  noSource: null,
  exitCode: null,
  log: [],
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
const clients = new Set();
let shutTimer = null;
let manualStop = false;
let jobMeta = null;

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

function pushLog(line) {
  if (!line.trim()) return;
  state.log.push(line);
  if (state.log.length > 20000) state.log.splice(0, state.log.length - 20000);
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
    log: state.log.slice(-400),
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
  const g = spawn('git', ['-C', root, 'pull', '--ff-only'], { windowsHide: true });
  let out = '';
  g.stdout.on('data', d => { out += d.toString(); });
  g.stderr.on('data', d => { out += d.toString(); });
  g.on('error', () => {
    pushLog('⚠️ Git indisponible : mise à jour ignorée, lancement direct.');
    broadcast({ type: 'state', state: publicState() });
    cb();
  });
  g.on('exit', (code) => {
    const lines = out.trim().split(/\r?\n/).filter(Boolean).slice(0, 8);
    for (const l of lines) pushLog('   ' + l);
    if (code === 0) {
      state.majInfo = { at: new Date().toISOString(), version: APP_VERSION };
      saveMaj();
      pushLog('✅ Dépôt à jour — lancement du passage.');
      broadcast({ type: 'state', state: publicState() });
      cb();
    } else {
      pushLog('⛔ Mise à jour impossible (code ' + code + ') : conflit local ou réseau indisponible. Réglez le dépôt puis relancez.');
      broadcast({ type: 'state', state: publicState() });
      state.running = false;
      cb(new Error('update-failed'));
    }
  });
}

/* ================= Mise à jour automatique : télécharge la nouvelle version et se relance ================= */

const RESTART_MARKER = path.join(DIR, 'reprise-auto.json');
let lastRunOpts = null;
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
function selfUpdateAndRestart(resumeOpts) {
  if (updating || state.running) return;
  updating = true;
  if (updateCheckTimer) { clearTimeout(updateCheckTimer); updateCheckTimer = null; }
  pushLog('\ud83d\udd04 Nouvelle version du certificateur disponible \u2014 mise \u00e0 jour et relancement\u2026');
  broadcast({ type: 'state', state: publicState() });
  const basePath = path.join(DIR, 'base.json');
  const backup = path.join(DIR, 'base.json.sauvegarde-maj');
  try { fs.copyFileSync(basePath, backup); } catch (e) { /* pas encore de base */ }
  const step = (args, cb) => {
    const g = spawn('git', args, { windowsHide: true });
    g.on('error', () => cb(new Error('git indisponible')));
    g.on('exit', (code) => cb(code === 0 ? null : new Error('git ' + args.join(' ') + ' \u2192 code ' + code)));
  };
  step(['-C', GIT_ROOT, 'fetch', 'origin'], (e1) => {
    if (e1) { pushLog('\u26a0\ufe0f Mise \u00e0 jour annul\u00e9e : ' + e1.message); updating = false; scheduleUpdateCheck(300000); return; }
    step(['-C', GIT_ROOT, 'reset', '--hard', 'origin/main'], (e2) => {
      if (e2) { pushLog('\u26a0\ufe0f Mise \u00e0 jour annul\u00e9e : ' + e2.message); updating = false; scheduleUpdateCheck(300000); return; }
      try {
        const localBase = JSON.parse(fs.readFileSync(backup, 'utf8'));
        const newBase = JSON.parse(fs.readFileSync(basePath, 'utf8'));
        if ((localBase.baseVersion || 0) > (newBase.baseVersion || 0)) {
          fs.copyFileSync(backup, basePath);
          pushLog('   Progr\u00e8s locaux conserv\u00e9s (base v' + localBase.baseVersion + ', plus r\u00e9cente que la v' + newBase.baseVersion + ' publi\u00e9e) \u2014 ils seront publi\u00e9s au prochain passage.');
        } else {
          try { fs.unlinkSync(backup); } catch (e) {}
        }
      } catch (e) { /* base absente ou illisible : rien \u00e0 restaurer */ }
      const resume = !!(resumeOpts && resumeOpts.continu);
      if (resume) {
        try { fs.writeFileSync(RESTART_MARKER, JSON.stringify({ resume: true, opts: resumeOpts })); } catch (e) {}
      }
      state.majInfo = { at: new Date().toISOString(), version: APP_VERSION };
      saveMaj();
      pushLog(resume
        ? '\u2705 Mise \u00e0 jour install\u00e9e (V' + localCertVersion() + ') \u2014 relancement et reprise du mode continu\u2026'
        : '\u2705 Mise \u00e0 jour install\u00e9e (V' + localCertVersion() + ') \u2014 le certificateur s\'arr\u00eate. Relancez Lancer-Certificateur.bat pour repartir sur la nouvelle version.');
      broadcast({ type: 'state', state: publicState() });
      try { server.close(() => {}); } catch (e) {}
      setTimeout(() => {
        if (resume) {
          try {
            spawn(process.execPath, [path.join(DIR, 'interface.js')], { cwd: DIR, detached: true, stdio: 'ignore', windowsHide: true }).unref();
          } catch (e) {}
        }
        setTimeout(() => process.exit(0), 800);
      }, 500);
    });
  });
}
function scheduleUpdateCheck(delay) {
  if (updateCheckTimer) clearTimeout(updateCheckTimer);
  updateCheckTimer = setTimeout(() => {
    updateCheckTimer = null;
    if (updating || state.running) { scheduleUpdateCheck(120000); return; }
    checkRemoteCertVersion((err, remote) => {
      const local = localCertVersion();
      if (!err && remote && local && parseInt(remote, 10) > parseInt(local, 10)) {
        selfUpdateAndRestart(lastRunOpts);
      } else {
        scheduleUpdateCheck(300000);
      }
    });
  }, delay);
}
scheduleUpdateCheck(60000);
try {
  const m = JSON.parse(fs.readFileSync(RESTART_MARKER, 'utf8'));
  try { fs.unlinkSync(RESTART_MARKER); } catch (e) {}
  if (m && m.resume && m.opts) {
    lastRunOpts = m.opts;
    pushLog('\ud83d\udd01 Reprise automatique du passage apr\u00e8s mise \u00e0 jour\u2026');
    setTimeout(() => {
      const r = startJob(m.opts);
      if (r && r.error) pushLog('\u26a0\ufe0f Reprise automatique impossible : ' + r.error);
    }, 4000);
  }
} catch (e) { /* aucune reprise en attente */ }

function startJob(opts) {
  if (state.running) return { error: 'Un passage est déjà en cours.' };
  lastRunOpts = opts;
  let args;
  if (opts.reprise) {
    if (!ghToken()) return { error: 'Publication impossible : jeton absent. Collez votre jeton dans le champ « Jeton GitHub » en haut de la page, puis relancez.' };
    args = ['certificateur.js', '--reprise', '--push'];
  } else {
    args = ['certificateur.js', '--download'];
  }
  if (opts.limit) args.push('--limit', String(+opts.limit || 200));
  if (opts.workers) args.push('--workers', String(+opts.workers || 3));
  if (opts.ollama) {
    args.push('--ollama', opts.ollamaUrl || 'http://localhost:11434');
    if (opts.model) args.push('--model', String(opts.model));
  }
  if (opts.pruneAuthors) args.push('--prune-authors');
  if (opts.reset) args.push('--reset');
  if (opts.decouvrir) args.push('--decouvrir');
  if (opts.enrichir) args.push('--enrichir');
  if (opts.continu) {
    if (!opts.push) return { error: 'Le mode continu encha\u00eene les passages en publiant \u00e0 chaque fois : cochez aussi \u00ab Publier la base \u00bb.' };
    args.push('--continu');
  }
  if (opts.push) {
    if (!ghToken()) return { error: 'Publication impossible : jeton absent. Collez votre jeton dans le champ « Jeton GitHub » en haut de la page, puis relancez.' };
    args.push('--push');
  }
  Object.assign(state, {
    running: true, done: 0, total: 0, certified: 0, removed: 0, unverified: 0,
    authors: null, suspects: null, ecartes: null, requalif: null, noSource: null, exitCode: null,
    log: [], job: opts.reprise ? 'reprise' : 'passage'
  });
  manualStop = false;
  const optBits = [];
  if (opts.reprise) optBits.push('reprise');
  if (opts.limit) optBits.push('limite ' + opts.limit);
  if (opts.workers) optBits.push('parallèle ' + opts.workers);
  if (opts.ollama) optBits.push('LLM local ' + (opts.model || ''));
  if (opts.pruneAuthors) optBits.push('auteurs suspects');
  if (opts.reset) optBits.push('re-audit complet');
  if (opts.decouvrir) optBits.push('découverte');
  if (opts.enrichir) optBits.push('enrichissement');
  if (opts.continu) optBits.push('mode continu');
  if (opts.push) optBits.push('publication');
  jobMeta = { startedAt: Date.now(), opts: optBits.join(', ') };
  broadcast({ type: 'state', state: publicState() });
  gitUpdate((err) => {
    if (err) return;
    child = spawn(process.execPath, args, { cwd: DIR, env: childEnv(), windowsHide: true });
    let buf = '';
    const onData = (d) => {
      buf += d.toString('utf8');
      const parts = buf.split(/\r\n|\n|\r/);
      buf = parts.pop();
      for (const line of parts) pushLog(line);
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);
    child.on('exit', (code, signal) => {
      if (buf.trim()) pushLog(buf);
      pushLog(code === 0 ? (state.job === 'reprise' ? '\u2705  REPRISE TERMIN\u00c9E \u2014 les r\u00e9int\u00e9gr\u00e9s sont publi\u00e9s. Lancez maintenant un passage normal pour les rejuger avec les r\u00e8gles \u00e0 jour.' : '\u2705  PASSAGE TERMIN\u00c9 \u2014 la base est \u00e0 jour. Vous pouvez relancer ou fermer.')
                         : '\u26a0  Passage arr\u00eat\u00e9 (code ' + code + ') \u2014 les d\u00e9cisions d\u00e9j\u00e0 faites sont conserv\u00e9es ; relancez pour continuer.');
      state.running = false;
      state.exitCode = code;
      child = null;
      broadcast({ type: 'state', state: publicState() });
      scheduleUpdateCheck(20000);
      const snap = state.log.slice();
      const meta = jobMeta || { startedAt: Date.now(), opts: '' };
      pushLog('\ud83d\udce4 Envoi du journal à l\'agent…');
      sendReport({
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
          done: state.done, total: state.total, certified: state.certified, removed: state.removed,
          unverified: state.unverified, authors: state.authors, suspects: state.suspects,
          noSource: state.noSource, ecartes: state.ecartes, requalif: state.requalif,
        },
        logLines: snap,
      }).then((r) => {
        pushLog('\u2705 Journal envoy\u00e9 \u00e0 l\'agent (issue #' + r.issue + ', ' + r.comments + ' message(s)).');
        broadcast({ type: 'state', state: publicState() });
      }).catch((e) => {
        pushLog('\u26a0\ufe0f Journal non envoy\u00e9 : ' + (e && e.message ? e.message : e));
        broadcast({ type: 'state', state: publicState() });
      });
    });
    broadcast({ type: 'state', state: publicState() });
  });
  return { ok: true };
}

const PAGE = `<!doctype html>
<html lang="fr"><head><meta charset="utf-8">
<title>Certificateur — Poètes du XXe siècle</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<style>
  :root { --bg:#f6f4ef; --card:#fff; --ink:#2b2a26; --mut:#7a766c; --acc:#7a5c2e; --ok:#2e7d4f; --warn:#b3661f; }
  * { box-sizing:border-box; }
  body { margin:0; font:16px/1.5 Georgia, 'Times New Roman', serif; background:var(--bg); color:var(--ink); }
  .wrap { max-width:980px; margin:0 auto; padding:24px 16px 64px; }
  h1 { font-size:26px; margin:0 0 2px; }
  .sub { color:var(--mut); margin-bottom:24px; font-size:15px; }
  .card { background:var(--card); border:1px solid #e4ded2; border-radius:10px; padding:18px 20px; margin-bottom:18px; }
  h2 { font-size:17px; margin:0 0 12px; font-variant:small-caps; letter-spacing:.5px; }
  label { display:block; margin:10px 0 4px; font-size:14px; color:var(--mut); }
  input[type=text], input[type=number], input[type=password] { width:100%; padding:8px 10px; border:1px solid #d8d1c2; border-radius:6px; font:inherit; font-size:15px; background:#fffdf8; }
  .row { display:flex; gap:14px; flex-wrap:wrap; }
  .row > div { flex:1; min-width:140px; }
  .checks label { display:flex; align-items:center; gap:8px; color:var(--ink); font-size:15px; margin:8px 0; cursor:pointer; }
  button { font:inherit; font-size:16px; padding:10px 22px; border-radius:8px; border:1px solid var(--acc); background:var(--acc); color:#fff; cursor:pointer; }
  button:hover { filter:brightness(1.1); }
  button.stop { background:#fff; color:#a33; border-color:#a33; }
  button:disabled { opacity:.45; cursor:default; }
  .stats { display:flex; gap:12px; flex-wrap:wrap; margin-top:14px; }
  .stat { flex:1; min-width:130px; background:#faf7f0; border:1px solid #e4ded2; border-radius:8px; padding:10px 12px; text-align:center; }
  .stat b { display:block; font-size:22px; }
  .stat span { font-size:13px; color:var(--mut); }
  .bar { height:14px; background:#eae4d6; border-radius:7px; overflow:hidden; margin-top:14px; }
  .bar i { display:block; height:100%; background:var(--acc); width:0%; transition:width .5s; }
  .pct { font-size:13px; color:var(--mut); margin-top:4px; }
  pre { background:#26241f; color:#e8e2d4; padding:14px; border-radius:8px; height:320px; overflow:auto; font:13px/1.45 Consolas, monospace; white-space:pre-wrap; }
  .badge { display:inline-block; padding:2px 10px; border-radius:99px; font-size:13px; color:var(--ink); }
  .aut-card { display:flex; gap:12px; padding:10px 12px; margin:6px 0; border:1px solid #eee7d8; border-radius:10px; background:#fff; cursor:pointer; align-items:center; }
  .aut-card:hover { background:#faf7f0; box-shadow:0 1px 4px rgba(60,50,20,.08); }
  .aut-photo { width:54px; height:54px; border-radius:10px; object-fit:cover; background:#efe9db; flex:0 0 auto; }
  .fiche-photo { width:160px; max-width:40vw; border-radius:10px; object-fit:cover; background:#efe9db; flex:0 0 auto; }
  .works-box { max-height:340px; overflow-y:auto; border:1px solid #e4ded2; border-radius:8px; padding:6px 12px; background:#faf7f0; }
  .works-box li { margin:4px 0; }
  .tabs { display:flex; gap:8px; margin:14px 0 4px; }
  .tab { padding:8px 16px; border-radius:99px; border:1px solid #d8d2c2; background:#fff; cursor:pointer; font-size:14.5px; color:var(--ink); }
  .tab.active { background:var(--acc); color:#fff; border-color:var(--acc); }
  .ok { background:#e3f2e8; color:var(--ok); } .warn { background:#faeeda; color:var(--warn); }
  a { color:var(--acc); }
</style></head><body><div class="wrap">
  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap">
    <div>
      <h1>Certificateur de la base poétique</h1>
      <div class="sub">Poètes du XXe siècle — certification BnF &amp; Wikidata, tri des œuvres, audit des auteurs. Serveur local, rien n'est exposé sur le réseau.</div>
    </div>
    <div style="flex:0 0 auto;text-align:right;font-size:13px;color:var(--mut)">
      <span id="maj" class="badge" style="display:none"></span>
      <div id="basever" class="badge" style="display:none;margin-top:5px"></div>
    </div>
  </div>

  <div class="tabs">
    <button class="tab active" id="tabbtn-main">📋 Certificateur</button>
    <button class="tab" id="tabbtn-base">📚 Base des poètes</button>
    <button class="tab" id="tabbtn-params">⚙️ Paramètres</button>
  </div>

  <div id="tab-params" style="display:none">
    <div class="tabs" style="margin-top:4px">
      <button class="tab active" id="ptab-notes">📝 Notes de patch</button>
      <button class="tab" id="ptab-credits">ℹ️ Crédits</button>
    </div>
    <div id="ptab-notes-body" class="card">
      <h2>Notes de patch</h2>
      <p style="margin:0 0 10px;font-size:13.5px;color:var(--mut)">Historique des améliorations du certificateur — les dernières versions viennent du Jardinier automatique, qui analyse chaque rapport de passage.</p>
      <div id="notes-body" style="font-size:14px;line-height:1.55">Chargement…</div>
    </div>
    <div id="ptab-credits-body" class="card" style="display:none">
      <h2>Crédits</h2>
      <div id="credits-body" style="font-size:14px;line-height:1.7"></div>
    </div>
  </div>

  <div id="tab-main">

  <div class="card">
    <h2>Jetons &amp; état</h2>
    <div>Jeton GitHub (GH_TOKEN) : <span id="token" class="badge"></span></div>
    <div id="tokenRow" style="display:none;margin-top:10px">
      <label for="tokin">Collez votre jeton d'accès personnel (ghp_… ou github_pat_…)</label>
      <div class="row">
        <input type="password" id="tokin" placeholder="ghp_…" autocomplete="off" style="flex:1;min-width:0">
        <button id="toksave" style="flex:0 0 auto">Enregistrer</button>
        <button id="toktest" style="flex:0 0 auto">Tester</button>
        <button id="tokforget" class="stop" style="flex:0 0 auto;display:none">Oublier</button>
      </div>
      <div id="toktestres" style="display:none;margin-top:8px;font-size:14px"></div>
      <div style="font-size:13px;color:var(--mut);margin-top:6px">Enregistré une fois, le jeton est mémorisé sur cet ordinateur (dossier de votre profil, <b>hors du dépôt</b>) : plus besoin de le ressaisir. <b>Un jeton collé ici a la priorité sur une éventuelle variable d'environnement GH_TOKEN</b> — pour changer de jeton, collez simplement le nouveau et enregistrez. « Oublier » efface le jeton enregistré (l'interface retombe alors sur la variable GH_TOKEN si elle existe). Créez-le sur github.com/settings/tokens (permissions « Contents : lecture et écriture » et « Issues : lecture et écriture » — le journal de passage en a besoin).</div>
    </div>
    <div style="margin-top:6px">État : <span id="etat" class="badge"></span> · <a href="#" id="tokmanage">gérer le jeton</a></div>
  </div>

  <div class="card">
    <h2>État de la base partagée</h2>
    <div class="stats">
      <div class="stat"><b id="e-rest">—</b><span>auteurs à traiter</span></div>
      <div class="stat"><b id="e-cert">—</b><span>certifiés (œuvres)</span></div>
      <div class="stat"><b id="e-poe">—</b><span>poètes (biographie)</span></div>
      <div class="stat"><b id="e-eca">—</b><span>auteurs écartés</span></div>
      <div class="stat"><b id="e-inc">—</b><span>sans information</span></div>
      <div class="stat"><b id="e-oev">—</b><span>œuvres sans verdict</span></div>
    </div>
    <p style="margin:8px 0 0;font-size:13px;color:var(--mut)">Compteurs calculés sur la base du PC (fichier local) — actualisés toutes les 30 s.</p>
  </div>

  <div class="card">
    <h2>Lancer un passage</h2>
    <div class="row">
      <div><label>Nouveaux auteurs \u00e0 traiter (vide = tous)</label><input type="number" id="limit" placeholder="10 = les 10 prochains non trait\u00e9s"></div>
      <div><label>Requêtes en parallèle</label><input type="number" id="workers" value="3" min="1" max="5"></div>
    </div>
    <div class="checks">
      <label><input type="checkbox" id="push"> Publier la base sur le dépôt à la fin (l'application la récupérera)</label>
      <label><input type="checkbox" id="ollama"> Utiliser le LLM local (Ollama) pour lever les doutes sur les titres</label>
    </div>
    <div class="row" id="ollamaRow" style="display:none">
      <div><label>Modèle Ollama</label><input type="text" id="model" value="mistral-small"></div>
    </div>
    <div class="checks">
      <label><input type="checkbox" id="pruneAuthors"> Retirer aussi les auteurs suspects non poétiques (œuvres possédées ou manuelles toujours protégées)</label>
      <label><input type="checkbox" id="continu"> <b>Mode continu</b> : enchaîner les passages tout seul jusqu'à traiter toute la base (nécessite « Publier »)</label>
      <label><input type="checkbox" id="reset"> <b>Re-audit complet depuis zéro</b> : effacer tous les verdicts puis rejuger toute la base avec les règles actuelles (long ; œuvres possédées/manuelles et ajouts admin/utilisateurs protégés)</label>
      <label><input type="checkbox" id="decouvrir"> <b>Découvrir de nouveaux auteurs</b> avant le passage (Wikidata, 6 pistes comme l'application ; avance d'un à trois ans par passage, reprise automatique où elle s'est arrêtée)</label>
      <label><input type="checkbox" id="enrichir"> <b>Compléter les fiches</b> avant le passage : photos, dates, descriptions manquantes via Wikidata (première utilisation : quelques minutes, ensuite quasi instantané)</label>
    </div>
    <div style="margin-top:14px">
      <button id="go">Démarrer</button>
      <button id="reprise" style="background:#fff;color:var(--acc)">Reprise…</button>
      <button id="stop" class="stop" style="display:none">Arrêter</button>
    </div>
    <div class="bar"><i id="barfill"></i></div>
    <div class="pct" id="pct"></div>
    <div class="stats">
      <div class="stat"><b id="s-cert">—</b><span>œuvres certifiées</span></div>
      <div class="stat"><b id="s-rem">—</b><span>œuvres retirées</span></div>
      <div class="stat"><b id="s-unc">—</b><span>à vérifier (conservées)</span></div>
      <div class="stat"><b id="s-aut">—</b><span>auteurs validés</span></div>
      <div class="stat"><b id="s-sus">—</b><span>auteurs suspects</span></div>
      <div class="stat"><b id="s-nos">—</b><span>sans source (conservés)</span></div>
      <div class="stat"><b id="s-eca">—</b><span>auteurs écartés</span></div>
    </div>
  </div>

  <div class="card">
    <h2>Explorer la base (recherche sur PC)</h2>
    <div class="row">
      <div style="flex:2"><label>Nom, description…</label><input type="text" id="sq" placeholder="ex. Samain, poétesse, Madagascar…"></div>
      <div><label>Pays</label><select id="spays"><option value="">Tous</option></select></div>
      <div><label>Siècle</label><select id="ssiecle"><option value="">Tous</option></select></div>
    </div>
    <div style="margin-top:12px"><button id="sbtn">Rechercher</button></div>
    <div id="sres" style="margin-top:14px"></div>
  </div>

  <div class="card">
    <h2 style="display:flex;align-items:center;justify-content:space-between;gap:10px">Journal <button class="secondary" id="logcopy" style="flex:0 0 auto">📋 Copier tout le journal</button></h2>
    <pre id="log"></pre>
    <p style="margin:10px 0 0;font-size:14px;color:var(--mut)">Chaque décision est affichée en direct dans le journal ci-dessus, œuvre par œuvre, avec sa source.</p>
  </div>
  </div>

  <div id="tab-base" style="display:none">
    <div class="card">
      <h2>Base des poètes — base du PC en direct</h2>
      <p style="margin:0 0 12px;font-size:13.5px;color:var(--mut)">La base publiée sur GitHub, au format de l'application : fiches auteurs, statuts de certification, œuvres et leurs sources.</p>
      <div class="row">
        <div style="flex:2"><label>Nom, description…</label><input type="text" id="bq" placeholder="ex. Samain, poétesse, Madagascar…"></div>
        <div><label>Statut</label><select id="bstatut">
          <option value="">Tous</option>
          <option value="certifie">✅ Certifiés (œuvres)</option>
          <option value="poete">✒️ Poètes (biographie)</option>
          <option value="inconnu">❔ Inconnus</option>
          <option value="a-verifier">⚠️ À vérifier</option>
          <option value="sans-info">— Sans information</option>
          <option value="ecarte">🚫 Écartés</option>
        </select></div>
      </div>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">
        <button id="bbtn">Afficher</button>
        <button class="secondary" id="brefresh">🔄 Rafraîchir</button>
      </div>
      <div id="bres" style="margin-top:14px"></div>
    </div>
  </div>
</div>
<script>
const $ = (id) => document.getElementById(id);
const FLAG = (code) => String.fromCodePoint(...code.split('').map(c => 0x1F1E6 + c.charCodeAt(0) - 65));
let sFacetsLoaded = false, sOffset = 0;
function escHtml(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }
async function doSearch(off) {
  sOffset = off || 0;
  $('sres').innerHTML = '<p style="color:var(--mut)">Recherche…</p>';
  try {
    const u = new URL('/api/search', location);
    u.searchParams.set('q', $('sq').value); u.searchParams.set('pays', $('spays').value);
    u.searchParams.set('siecle', $('ssiecle').value); u.searchParams.set('offset', sOffset);
    const d = await (await fetch(u)).json();
    if (d.error) { $('sres').innerHTML = '<p style="color:#a33">' + escHtml(d.error) + '</p>'; return; }
    if (!sFacetsLoaded) {
      for (const c of (d.pays || [])) $('spays').insertAdjacentHTML('beforeend', '<option value="' + c.q + '">' + FLAG(c.code) + ' ' + escHtml(c.name) + '</option>');
      for (const sc of (d.siecles || [])) $('ssiecle').insertAdjacentHTML('beforeend', '<option value="' + sc.n + '">' + escHtml(sc.label) + 'e siècle</option>');
      sFacetsLoaded = true;
    }
    let html = '<p style="color:var(--mut);font-size:14px">' + d.total + ' auteur(s) trouvé(s)</p>';
    html += d.page.map(a =>
      '<div style="padding:8px 0;border-bottom:1px solid #eee7d8">' +
      '<b>' + escHtml(a.nom) + '</b>' +
      (a.pays || []).map(c => ' ' + FLAG(c.code)).join('') +
      ' <span style="color:var(--mut);font-size:13px">' + (a.naissance ? escHtml(a.naissance) + '–' + escHtml(a.deces || '?') : '') + (a.siecle ? ' · ' + escHtml(a.siecle) + 'e s.' : '') + '</span>' +
      (a.description ? '<div style="font-size:14px;color:var(--mut)">' + escHtml(a.description) + '</div>' : '') +
      '<div style="font-size:13px">' + a.oeuvres + ' œuvre(s), ' + a.certifiees + ' certifiée(s)' +
      (a.bio ? ' · bio ✓' : ' · bio ✗') + ' · ' + a.sources + ' source(s) officielle(s)</div>' +
      '</div>').join('');
    if (sOffset + d.page.length < d.total) {
      html += '<p><button class="secondary" id="smore">Suivant (déjà affichés : ' + (sOffset + d.page.length) + ')</button></p>';
    }
    $('sres').innerHTML = html;
    const more = $('smore');
    if (more) more.addEventListener('click', () => doSearch(sOffset + 50));
  } catch (e) {
    $('sres').innerHTML = '<p style="color:#a33">Erreur : ' + escHtml(e.message) + '</p>';
  }
}
$('sbtn').addEventListener('click', () => doSearch(0));
async function refreshEtat() {
  try {
    const d = await (await fetch('/api/etat')).json();
    if (d.error) return;
    $('e-rest').textContent = d.aTraiter;
    $('e-cert').textContent = d.certifies;
    $('e-poe').textContent = d.poetes;
    $('e-eca').textContent = d.ecartes;
    $('e-inc').textContent = d.inconnus;
    $('e-oev').textContent = d.sansVerdict;
  } catch (e) {}
}
refreshEtat(); setInterval(refreshEtat, 30000);
$('sq').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(0); });

/* ===== Onglet Base des poètes ===== */
let baseTabActive = false;
function showTab(which) {
  const main = which === 'main';
  baseTabActive = which === 'base';
  $('tab-main').style.display = main ? '' : 'none';
  $('tab-base').style.display = which === 'base' ? '' : 'none';
  $('tab-params').style.display = which === 'params' ? '' : 'none';
  $('tabbtn-main').className = 'tab' + (main ? ' active' : '');
  $('tabbtn-base').className = 'tab' + (which === 'base' ? ' active' : '');
  $('tabbtn-params').className = 'tab' + (which === 'params' ? ' active' : '');
  if (baseTabActive && !$('bres').innerHTML) doBase(0);
  if (which === 'params' && !paramsLoaded) loadParams();
}
$('tabbtn-main').addEventListener('click', () => showTab('main'));
$('tabbtn-base').addEventListener('click', () => showTab('base'));
$('tabbtn-params').addEventListener('click', () => showTab('params'));

/* ===== Onglet Paramètres : notes de patch + crédits ===== */
let paramsLoaded = false;
function showParamsTab(which) {
  const notes = which === 'notes';
  $('ptab-notes-body').style.display = notes ? '' : 'none';
  $('ptab-credits-body').style.display = notes ? 'none' : '';
  $('ptab-notes').className = 'tab' + (notes ? ' active' : '');
  $('ptab-credits').className = 'tab' + (notes ? '' : ' active');
}
$('ptab-notes').addEventListener('click', () => showParamsTab('notes'));
$('ptab-credits').addEventListener('click', () => showParamsTab('credits'));
function mdLite(t) {
  return escHtml(t).split('\\n').map(l => {
    if (/^## /.test(l)) return '<h3 style="margin:14px 0 4px">' + l.slice(3) + '</h3>';
    if (/^- /.test(l)) return '<div style="margin:2px 0 2px 14px">• ' + l.slice(2) + '</div>';
    if (!l.trim()) return '<div style="height:6px"></div>';
    return '<div>' + l + '</div>';
  }).join('');
}
async function loadParams() {
  paramsLoaded = true;
  showParamsTab('notes');
  try {
    const r = await fetch('/api/notes');
    const t = await r.text();
    $('notes-body').innerHTML = t.trim() ? mdLite(t) : '<p style="color:var(--mut)">Aucune note pour l\\'instant — les prochaines améliorations automatiques y apparaîtront.</p>';
  } catch (e) {
    $('notes-body').innerHTML = '<p style="color:var(--mut)">Notes indisponibles : ' + escHtml(String(e)) + '</p>';
  }
  const v = (cur && cur.version) ? cur.version : '?';
  $('credits-body').innerHTML =
    '<p><b>Certificateur de la base poétique — « Poètes du XXe siècle »</b></p>' +
    '<p>Version de l\\'application : <b>V' + escHtml(v) + '</b> — le badge en haut à droite donne aussi la date et l\\'heure de téléchargement.<br>' +
    'Version de la base : badge « Base v… » en haut à droite, numérotée à chaque publication sur GitHub.</p>' +
    '<p><b>Composants de l\\'écosystème</b></p>' +
    '<div style="margin-left:14px">• <b>Application mobile</b> (PWA « Poètes du XXe siècle ») — lecture, abonnements par liste, marqueurs de certification, mise à jour de la base depuis GitHub.</div>' +
    '<div style="margin-left:14px">• <b>Certificateur local</b> (ce logiciel) — certification des œuvres par BnF, Wikidata et OpenLibrary, aide du LLM local Ollama, audit des auteurs ; serveur local, rien n\\'est exposé sur le réseau.</div>' +
    '<div style="margin-left:14px">• <b>Gardien</b> (automatisation GitHub) — validation et fusion automatiques des PR, journal des publications de base (#86).</div>' +
    '<div style="margin-left:14px">• <b>Jardinier</b> (automatisation GitHub) — analyse chaque rapport de passage sur #110 et propose une amélioration du certificateur en PR automatique ; ses interventions apparaissent dans les notes de patch.</div>' +
    '<p style="margin-top:10px">Sources et données : dépôt GitHub joriscarabia-dev/Laniakeon. Le jeton GitHub est stocké uniquement sur ce PC. Aucune donnée personnelle n\\'est collectée.</p>';
}
const BSTAT = {
  'certifie': ['✅ Certifié (œuvres)', 'ok'],
  'poete': ['✒️ Poète (biographie)', 'ok'],
  'inconnu': ['❔ Inconnu', ''],
  'a-verifier': ['⚠️ À vérifier', 'warn'],
  'sans-info': ['— Sans information', ''],
  'ecarte': ['🚫 Écarté', 'warn']
};
const WCERT = { bnf: '✅ BnF', wd: '✅ Wikidata', ol: '✅ OpenLibrary', llm: '🤖 LLM', admin: '✅ Admin' };
let bOffset = 0;
let ficheId = null;
function bindCards() {
  document.querySelectorAll('.aut-card').forEach(el => el.addEventListener('click', () => doFiche(el.getAttribute('data-id'))));
}
function showListeCachee() {
  if (!doBase.lastHtml) return false;
  ficheId = null;
  $('bres').innerHTML = doBase.lastHtml;
  window.scrollTo(0, doBase.lastY || 0);
  bindCards();
  return true;
}
function photoHtml(src, cls) {
  if (src) return '<div class="' + cls + '" style="overflow:hidden;display:flex;align-items:center;justify-content:center">' +
    '<img src="' + escHtml(src) + '" loading="lazy" style="width:100%;height:100%;object-fit:cover" onerror="this.remove()"></div>';
  return '<div class="' + cls + '" style="display:flex;align-items:center;justify-content:center;color:var(--mut);font-size:26px">👤</div>';
}
async function doBase(off) {
  bOffset = off || 0;
  ficheId = null;
  if (!$('bres').innerHTML) $('bres').innerHTML = '<p style="color:var(--mut)">Lecture de la base locale…</p>';
  try {
    const u = new URL('/api/search', location);
    u.searchParams.set('q', $('bq').value);
    u.searchParams.set('statut', $('bstatut').value);
    u.searchParams.set('all', '1');
    const d = await (await fetch(u)).json();
    if (d.error) { $('bres').innerHTML = '<p style="color:#a33">' + escHtml(d.error) + '</p>'; return; }
    const sig = d.total + '|' + d.page.map(a => a.id + ':' + a.statut + ':' + a.certifiees).join(',');
    if (sig === doBase.lastSig) return;
    doBase.lastSig = sig;
    const y = window.scrollY;
    let html = '<p style="color:var(--mut);font-size:14px">' + d.total + ' auteur(s) — base du PC · cliquez sur un auteur pour sa fiche</p>';
    html += d.page.map(a => {
      const bl = BSTAT[a.statut] || BSTAT['sans-info'];
      let h = '<div class="aut-card" data-id="' + escHtml(a.id) + '">' +
        photoHtml(a.photo, 'aut-photo') +
        '<div style="flex:1;min-width:0">' +
        '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b style="color:var(--ink);font-size:16px">' + escHtml(a.nom) + '</b>' +
        (a.pays || []).map(c => ' ' + FLAG(c.code)).join('') +
        '<span class="badge ' + bl[1] + '" style="font-size:12px;margin-left:auto">' + bl[0] + '</span></div>' +
        '<div style="font-size:13px;color:var(--mut)">' +
        (a.naissance ? escHtml(a.naissance) + '–' + escHtml(a.deces || '?') : '') +
        (a.siecle ? ' · ' + escHtml(a.siecle) + 'e s.' : '') +
        ' · ' + a.oeuvres + ' œuvre(s), ' + a.certifiees + ' certifiée(s)</div>' +
        (a.description ? '<div style="font-size:14px;color:var(--mut)">' + escHtml(a.description) + '</div>' : '') +
        '</div></div>';
      return h;
    }).join('');
    $('bres').innerHTML = html;
    window.scrollTo(0, y);
    doBase.lastHtml = html;
    bindCards();
  } catch (e) {
    $('bres').innerHTML = '<p style="color:#a33">Erreur : ' + escHtml(e.message) + '</p>';
  }
}
async function doFiche(id) {
  ficheId = id;
  doBase.lastY = window.scrollY;
  $('bres').innerHTML = '<p style="color:var(--mut)">Fiche…</p>';
  try {
    const d = await (await fetch('/api/author?id=' + encodeURIComponent(id))).json();
    if (d.error) { $('bres').innerHTML = '<p style="color:#a33">' + escHtml(d.error) + '</p>'; ficheId = null; return; }
    const bl = BSTAT[d.statut] || BSTAT['sans-info'];
    let h = '<p><button class="secondary" id="bback">← Retour à la liste</button></p>';
    h += '<div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">';
    h += photoHtml(d.photo, 'fiche-photo');
    h += '<div style="flex:1;min-width:220px">';
    h += '<div style="font-size:22px"><b style="color:var(--ink)">' + escHtml(d.nom) + '</b>' + (d.pays || []).map(c => ' ' + FLAG(c.code)).join('') + '</div>';
    h += '<div style="margin-top:4px"><span class="badge ' + bl[1] + '">' + bl[0] + '</span>' +
      (d.statutSrc ? ' <span style="font-size:12.5px;color:var(--mut)">' + escHtml(d.statutSrc) + '</span>' : '') + '</div>';
    h += '<div style="font-size:14px;color:var(--mut);margin-top:4px">' +
      (d.naissance ? escHtml(d.naissance) + '–' + escHtml(d.deces || '?') : '') +
      (d.siecle ? ' · ' + escHtml(d.siecle) + 'e s.' : '') +
      ' · ' + d.oeuvres + ' œuvre(s), ' + d.certifiees + ' certifiée(s)</div>';
    if ((d.occupations || []).length) h += '<div style="font-size:13.5px;color:var(--mut);margin-top:4px">' + d.occupations.map(o => escHtml(o)).join(' · ') + '</div>';
    if (d.description) h += '<div style="font-size:14px;color:var(--mut);margin-top:6px">' + escHtml(d.description) + '</div>';
    if (d.wikiUrl) h += '<div style="margin-top:6px;font-size:13.5px"><a href="' + escHtml(d.wikiUrl) + '" target="_blank">Wikipédia ↗</a></div>';
    h += '</div></div>';
    if (d.bio) h += '<div style="margin-top:12px;font-size:14px;color:var(--ink)"><b>Biographie</b><div style="color:var(--mut);margin-top:4px;max-height:220px;overflow-y:auto">' + escHtml(d.bio) + '</div></div>';
    if ((d.oeuvresListe || []).length) {
      h += '<div style="margin-top:12px"><b style="font-size:14.5px">Œuvres (' + d.oeuvresListe.length + ')</b>' +
        '<div class="works-box" style="margin-top:6px"><ul style="margin:0;padding-left:18px;font-size:13.5px">' +
        d.oeuvresListe.map(w => '<li>' + escHtml(w.t) +
          (w.c ? ' <span style="color:var(--mut)">(' + (WCERT[w.c] || w.c) + ')</span>'
               : ' <span style="color:var(--mut)">(❓ non vérifiée)</span>') + '</li>').join('') +
        '</ul></div></div>';
    }
    $('bres').innerHTML = h;
    $('bback').addEventListener('click', () => { if (!showListeCachee()) { doBase.lastSig = null; doBase(bOffset); } });
  } catch (e) {
    $('bres').innerHTML = '<p style="color:#a33">Erreur : ' + escHtml(e.message) + '</p>';
    ficheId = null;
  }
}
$('bbtn').addEventListener('click', () => { doBase.lastSig = null; doBase(0); });
$('brefresh').addEventListener('click', () => { doBase.lastSig = null; doBase(bOffset); });
$('bq').addEventListener('keydown', (e) => { if (e.key === 'Enter') doBase(0); });
setInterval(() => { if (baseTabActive && !ficheId) doBase(bOffset); }, 30000);
let cur = null;
let tokManage = false;
function render(s) {
  cur = s;
  const m = $('maj');
  m.style.display = '';
  const mi = s.majInfo;
  if (mi && mi.version) {
    const d = new Date(mi.at);
    m.textContent = 'V' + mi.version + ' · ' + d.toLocaleDateString('fr-FR') + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    m.className = 'badge ok';
  } else {
    m.textContent = 'V' + (s.version || '?') + ' · —';
    m.className = 'badge';
  }
  const bv = $('basever');
  bv.style.display = '';
  if (s.baseVersion) {
    let t = 'Base v' + s.baseVersion;
    if (s.basePublishedAt) {
      const bd = new Date(s.basePublishedAt);
      t += ' · ' + bd.toLocaleDateString('fr-FR') + ' ' + bd.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }
    bv.textContent = t;
    bv.className = 'badge ok';
  } else {
    bv.textContent = 'Base v— (numérotée à la prochaine publication)';
    bv.className = 'badge';
  }
  $('token').textContent = s.token ? (s.tokenSource === "fichier" ? "détecté (enregistré ici)" : "détecté (variable GH_TOKEN)") : "absent";
  $('token').className = 'badge ' + (s.token ? 'ok' : 'warn');
  $('tokenRow').style.display = (s.token && !tokManage) ? 'none' : '';
  $('tokforget').style.display = s.token ? '' : 'none';
  $('etat').textContent = s.running ? 'passage en cours…' : (s.exitCode === 0 ? 'terminé' : (s.exitCode == null ? 'au repos' : 'arrêté (code ' + s.exitCode + ')'));
  $('etat').className = 'badge ' + (s.running ? 'warn' : 'ok');
  $('go').disabled = s.running; $('stop').style.display = s.running ? '' : 'none'; $('reprise').disabled = s.running;
  $('barfill').style.width = s.progress + '%';
  $('pct').textContent = s.total ? s.done + ' / ' + s.total + ' auteurs (' + s.progress + ' %)' : '';
  $('s-cert').textContent = s.certified || '—';
  $('s-rem').textContent = s.removed || '—';
  $('s-unc').textContent = s.unverified || '—';
  $('s-aut').textContent = s.authors == null ? '—' : s.authors;
  $('s-sus').textContent = s.suspects == null ? '—' : s.suspects;
  $('s-nos').textContent = s.noSource == null ? '—' : s.noSource;
  $('s-eca').textContent = s.ecartes == null ? '—' : s.ecartes;
  $('log').textContent = s.log.join('\\n');
  $('log').scrollTop = $('log').scrollHeight;
}
$('logcopy').addEventListener('click', () => {
  const b = $('logcopy');
  const done = () => { b.textContent = '✅ Copié'; setTimeout(() => { b.textContent = '📋 Copier tout le journal'; }, 1500); };
  const txt = $('log').textContent;
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(txt).then(done, () => { fallbackCopy(txt); done(); });
  } else { fallbackCopy(txt); done(); }
});
function fallbackCopy(txt) {
  const ta = document.createElement('textarea');
  ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); } catch (e) {}
  document.body.removeChild(ta);
}
$('ollama').addEventListener('change', () => { $('ollamaRow').style.display = $('ollama').checked ? 'flex' : 'none'; });
const OPTKEY = 'certificateur_options';
function saveOpts() {
  try { localStorage.setItem(OPTKEY, JSON.stringify({
    limit: $('limit').value, workers: $('workers').value, push: $('push').checked,
    ollama: $('ollama').checked, model: $('model').value, pruneAuthors: $('pruneAuthors').checked,
    continu: $('continu').checked, reset: $('reset').checked, decouvrir: $('decouvrir').checked, enrichir: $('enrichir').checked
  })); } catch (e) {}
}
function loadOpts() {
  try {
    const o = JSON.parse(localStorage.getItem(OPTKEY) || 'null');
    if (!o) return;
    $('limit').value = o.limit || '';
    $('workers').value = o.workers || '3';
    $('push').checked = !!o.push;
    $('ollama').checked = !!o.ollama;
    $('model').value = o.model || 'mistral-small';
    $('pruneAuthors').checked = !!o.pruneAuthors;
    $('continu').checked = !!o.continu;
    $('reset').checked = !!o.reset;
    $('decouvrir').checked = !!o.decouvrir;
    $('enrichir').checked = !!o.enrichir;
    $('ollamaRow').style.display = $('ollama').checked ? 'flex' : 'none';
  } catch (e) {}
}
loadOpts();
['limit', 'workers', 'push', 'ollama', 'model', 'pruneAuthors', 'continu', 'reset', 'decouvrir', 'enrichir'].forEach((id) => $(id).addEventListener('change', saveOpts));
$('go').addEventListener('click', () => {
  if ($('reset').checked && $('continu').checked) {
    alert('Options incompatibles : « Re-audit complet depuis zéro » effacerait les verdicts au début de CHAQUE passage, et la boucle continue rejugerait indéfiniment les mêmes premiers auteurs.\\n\\nPour un re-audit complet : cochez « Re-audit complet » sans « Mode continu », en un seul passage (videz aussi le nombre max).');
    return;
  }
  if ($('reset').checked && !confirm('Re-audit complet depuis z\u00e9ro : tous les verdicts actuels (certifi\u00e9s, \u00e9cart\u00e9s, \u00e0 v\u00e9rifier) seront effac\u00e9s et toute la base rejug\u00e9e. Continuer ?')) return;
  fetch('/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
    limit: $('limit').value, workers: $('workers').value, push: $('push').checked,
    ollama: $('ollama').checked, ollamaUrl: 'http://localhost:11434', model: $('model').value,
    pruneAuthors: $('pruneAuthors').checked, continu: $('continu').checked, reset: $('reset').checked, decouvrir: $('decouvrir').checked
  })}).then(r => r.json()).then(d => { if (d.error) alert(d.error); render(cur); });
});
$('reprise').addEventListener('click', () => {
  if (!confirm('Reprise : réintégrer les auteurs écartés et les œuvres retirées à tort, puis publier ?\\n\\nChaque nom n\\'est réintégré qu\\'une seule fois (immunité définitive). À utiliser uniquement après un changement de règles, jamais en routine.')) return;
  fetch('/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reprise: true }) }).then(r => r.json()).then(d => { if (d.error) alert(d.error); render(cur); });
});
$('stop').addEventListener('click', () => { fetch('/stop', { method: 'POST' }); });
$('toksave').addEventListener('click', async () => {
  const t = $('tokin').value.trim();
  if (!t) { alert("Collez d'abord votre jeton dans le champ."); return; }
  try {
    const d = await (await fetch('/set-token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: t }) })).json();
    if (d.error) { alert(d.error); return; }
    $('tokin').value = '';
    $('toktest').click();
  } catch (e) { alert('Erreur : ' + e.message); }
});
$('toktest').addEventListener('click', async () => {
  const el = $('toktestres');
  el.style.display = '';
  el.textContent = 'Test du jeton auprès de GitHub…';
  try {
    const d = await (await fetch('/test-token', { method: 'POST' })).json();
    el.textContent = d.msg || (d.ok ? '✅ Jeton valide.' : '❌ Jeton refusé.');
  } catch (e) {
    el.textContent = '⚠️ Test impossible : ' + e.message;
  }
});
$('tokin').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('toksave').click(); });
$('tokmanage').addEventListener('click', (e) => { e.preventDefault(); tokManage = !tokManage; if (cur) render(cur); });
$('tokforget').addEventListener('click', async () => {
  if (!confirm('Effacer le jeton enregistré sur cet ordinateur ?')) return;
  try { await fetch('/forget-token', { method: 'POST' }); } catch (err) {}
  tokManage = true;
  if (cur) render(cur);
});
const es = new EventSource('/events');
es.onmessage = (e) => { const d = JSON.parse(e.data); if (d.state) render(d.state); };
fetch('/state').then(r => r.json()).then(render);
</script></body></html>`;

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1');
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
    if (child) child.kill();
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
  } else if (u.pathname === '/api/search') {
    loadBase().then((base) => {
      let payload;
      try { payload = JSON.stringify(searchBase(base, u.searchParams)); }
      catch (se) { console.error('Erreur searchBase:', se.stack || se.message); payload = JSON.stringify({ error: 'Erreur interne : ' + se.message }); }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(payload);
    }).catch((e) => {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Base injoignable : ' + e.message }));
    });
  } else if (u.pathname === '/api/author') {
    loadBase().then((base) => {
      const id = u.searchParams.get('id') || '';
      const a = (base.authors || []).find(x => x.id === id);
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
        certifiees: Object.keys(cert).length,
        oeuvresListe: (a.works || []).map(t => ({ t, c: cert[normWorkKey(t)] || cert[normTxt(t)] || null }))
      };
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(fiche));
    }).catch((e) => {
      res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: 'Base injoignable : ' + e.message }));
    });
  } else if (u.pathname === '/api/notes') {
    let t = '';
    try { t = fs.readFileSync(path.join(DIR, 'notes-patch.md'), 'utf8'); } catch (e) {}
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(t);
  } else if (u.pathname === '/api/etat') {
    loadBase().then((base) => {
      let aTraiter = 0, certifies = 0, poetes = 0, ecartes = 0, inconnus = 0, aVerif = 0, sansVerdict = 0;
      for (const a of (base.authors || [])) {
        if (a.status !== 'library' || !(a.works || []).length) continue;
        const st = a.authorCert && a.authorCert.status;
        if (!st) aTraiter++;
        else if (st === 'certifie') certifies++;
        else if (st === 'poete') poetes++;
        else if (st === 'ecarte') ecartes++;
        else if (st === 'inconnu') inconnus++;
        else if (st === 'a-verifier') aVerif++;
        const nW = (a.works || []).length - (a.manualWorks || []).length - (a.owned || []).length;
        sansVerdict += Math.max(0, nW - Object.keys(a.workCert || {}).length);
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ aTraiter, certifies, poetes, ecartes, inconnus, aVerif, sansVerdict }));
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

/* Instance unique : une nouvelle ouverture ferme l'instance déjà en place.
 * 1) demande d'arrêt gracieux via /__fermer ; 2) sinon arrêt du processus node
 * qui écoute sur le port (vérifié via tasklist/lsof) ; 3) on attend le port libre. */
function sonderInstance(chemin, delai) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: PORT, path: chemin, timeout: delai }, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}
function tuerViaOS() {
  return new Promise((resolve) => {
    if (os.platform() === 'win32') {
      const n = spawn('netstat', ['-ano', '-p', 'tcp'], { windowsHide: true });
      let out = '';
      n.stdout.on('data', (d) => { out += d; });
      n.on('error', () => resolve(false));
      n.on('close', () => {
        const pids = new Set();
        for (const ligne of out.split(/\r?\n/)) {
          const m = /\sTCP\s+\S*:8477\s+\S+\s+LISTENING\s+(\d+)\s*$/.exec(ligne);
          if (m) pids.add(m[1]);
        }
        if (!pids.size) { resolve(false); return; }
        let restantes = pids.size;
        for (const pid of pids) {
          execFile('tasklist', ['/FI', 'PID eq ' + pid, '/FO', 'CSV', '/NH'], { windowsHide: true }, (err, stdout) => {
            const ok = !err && /node\.exe/i.test(String(stdout || ''));
            if (ok) {
              const k = spawn('taskkill', ['/PID', pid, '/F', '/T'], { windowsHide: true });
              k.on('error', () => {});
              k.on('close', () => { if (--restantes === 0) resolve(true); });
            } else if (--restantes === 0) resolve(true);
          });
        }
      });
      return;
    }
    const n = spawn('sh', ['-c', 'lsof -ti tcp:' + PORT + ' 2>/dev/null'], { windowsHide: true });
    let out = '';
    n.stdout.on('data', (d) => { out += d; });
    n.on('error', () => resolve(false));
    n.on('close', () => {
      const pids = out.split(/\s+/).filter(Boolean);
      if (!pids.length) { resolve(false); return; }
      const k = spawn('sh', ['-c', 'kill ' + pids.join(' ')], { windowsHide: true });
      k.on('error', () => resolve(false));
      k.on('close', () => resolve(true));
    });
  });
}
(async () => {
  try {
    if (await sonderInstance('/state', 1500)) {
      const ferme = await sonderInstance('/__fermer', 2000);
      if (!ferme) await tuerViaOS();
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
  });
})();

process.on('SIGINT', () => { if (child) child.kill(); process.exit(0); });
