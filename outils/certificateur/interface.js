#!/usr/bin/env node
/*
 * Interface graphique locale du certificateur.
 *   node interface.js
 * puis le navigateur s'ouvre sur http://localhost:8477
 * Serveur local uniquement (127.0.0.1) — rien n'est exposé sur le réseau.
 */
'use strict';
const http = require('http');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const { URL } = require('url');

const PORT = 8477;
const DIR = __dirname;
const REPORT_FILE = path.join(DIR, 'rapport-auteurs.json');

const state = {
  running: false,
  done: 0,
  total: 0,
  certified: 0,
  removed: 0,
  unverified: 0,
  authors: null,
  suspects: null,
  noSource: null,
  exitCode: null,
  log: [],
  token: Boolean(process.env.GH_TOKEN),
  reportReady: false
};

let child = null;
const clients = new Set();

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function pushLog(line) {
  if (!line.trim()) return;
  state.log.push(line);
  if (state.log.length > 20000) state.log.splice(0, state.log.length - 20000);
  const m = line.match(/(\d+)\s*\/\s*(\d+)\s+auteurs/);
  if (m) { state.done = +m[1]; state.total = +m[2]; }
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
  broadcast({ type: 'state', state: publicState() });
}

function publicState() {
  return Object.assign({}, state, {
    log: state.log.slice(-400),
    progress: state.total ? Math.round((state.done / state.total) * 100) : 0
  });
}

function broadcast(obj) {
  const data = 'data: ' + JSON.stringify(obj) + '\n\n';
  for (const res of clients) { try { res.write(data); } catch (e) { clients.delete(res); } }
}

function startJob(opts) {
  if (state.running) return { error: 'Un passage est déjà en cours.' };
  const args = ['certificateur.js', '--download', '--report', REPORT_FILE];
  if (opts.limit) args.push('--limit', String(+opts.limit || 200));
  if (opts.workers) args.push('--workers', String(+opts.workers || 3));
  if (opts.ollama) {
    args.push('--ollama', opts.ollamaUrl || 'http://localhost:11434');
    if (opts.model) args.push('--model', String(opts.model));
  }
  if (opts.pruneAuthors) args.push('--prune-authors');
  if (opts.push) {
    if (!process.env.GH_TOKEN) return { error: 'Publication impossible : jeton GH_TOKEN absent. Lancez « set GH_TOKEN=ghp_... » dans le CMD avant de démarrer l\'interface.' };
    args.push('--push');
  }
  Object.assign(state, {
    running: true, done: 0, total: 0, certified: 0, removed: 0, unverified: 0,
    authors: null, suspects: null, noSource: null, exitCode: null,
    log: [], reportReady: false
  });
  child = spawn(process.execPath, args, { cwd: DIR, env: process.env, windowsHide: true });
  let buf = '';
  const onData = (d) => {
    buf += d.toString('utf8');
    const parts = buf.split(/\r\n|\n|\r/);
    buf = parts.pop();
    for (const line of parts) pushLog(line);
  };
  child.stdout.on('data', onData);
  child.stderr.on('data', onData);
  child.on('exit', (code) => {
    if (buf.trim()) pushLog(buf);
    state.running = false;
    state.exitCode = code;
    state.reportReady = fs.existsSync(REPORT_FILE);
    child = null;
    broadcast({ type: 'state', state: publicState() });
  });
  broadcast({ type: 'state', state: publicState() });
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
  input[type=text], input[type=number] { width:100%; padding:8px 10px; border:1px solid #d8d1c2; border-radius:6px; font:inherit; font-size:15px; background:#fffdf8; }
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
  .badge { display:inline-block; padding:2px 10px; border-radius:99px; font-size:13px; }
  .ok { background:#e3f2e8; color:var(--ok); } .warn { background:#faeeda; color:var(--warn); }
  a { color:var(--acc); }
</style></head><body><div class="wrap">
  <h1>Certificateur de la base poétique</h1>
  <div class="sub">Poètes du XXe siècle — certification BnF &amp; Wikidata, tri des œuvres, audit des auteurs. Serveur local, rien n'est exposé sur le réseau.</div>

  <div class="card">
    <h2>Jetons &amp; état</h2>
    <div>Jeton GitHub (GH_TOKEN) : <span id="token" class="badge"></span></div>
    <div style="margin-top:6px">État : <span id="etat" class="badge"></span></div>
  </div>

  <div class="card">
    <h2>Lancer un passage</h2>
    <div class="row">
      <div><label>Nombre d'auteurs (vide = tous)</label><input type="number" id="limit" placeholder="200 pour un essai"></div>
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
    </div>
    <div style="margin-top:14px">
      <button id="go">Démarrer</button>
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
    </div>
  </div>

  <div class="card">
    <h2>Journal</h2>
    <pre id="log"></pre>
    <p id="reports" style="display:none;margin:12px 0 0">
      <a href="/rapport">⬇ Rapport des auteurs (JSON)</a> &nbsp;·&nbsp;
      <a href="/rapport-oeuvres">⬇ Détail de chaque œuvre traitée (CSV — ouvre dans Excel)</a>
    </p>
    <p style="margin:10px 0 0;font-size:14px;color:var(--mut)">À chaque passage : <code>rapport-auteurs.json</code> (auteurs validés / suspects / sans source) et <code>rapport-auteurs-oeuvres.csv</code> (décision œuvre par œuvre, avec la source du verdict).</p>
  </div>
</div>
<script>
const $ = (id) => document.getElementById(id);
let cur = null;
function render(s) {
  cur = s;
  $('token').textContent = s.token ? 'détecté' : 'absent';
  $('token').className = 'badge ' + (s.token ? 'ok' : 'warn');
  $('etat').textContent = s.running ? 'passage en cours…' : (s.exitCode === 0 ? 'terminé' : (s.exitCode == null ? 'au repos' : 'arrêté (code ' + s.exitCode + ')'));
  $('etat').className = 'badge ' + (s.running ? 'warn' : 'ok');
  $('go').disabled = s.running; $('stop').style.display = s.running ? '' : 'none';
  $('barfill').style.width = s.progress + '%';
  $('pct').textContent = s.total ? s.done + ' / ' + s.total + ' auteurs (' + s.progress + ' %)' : '';
  $('s-cert').textContent = s.certified || '—';
  $('s-rem').textContent = s.removed || '—';
  $('s-unc').textContent = s.unverified || '—';
  $('s-aut').textContent = s.authors == null ? '—' : s.authors;
  $('s-sus').textContent = s.suspects == null ? '—' : s.suspects;
  $('s-nos').textContent = s.noSource == null ? '—' : s.noSource;
  $('log').textContent = s.log.join('\\n');
  $('log').scrollTop = $('log').scrollHeight;
  $('reports').style.display = (!s.running && s.exitCode != null) ? '' : 'none';
}
$('ollama').addEventListener('change', () => { $('ollamaRow').style.display = $('ollama').checked ? 'flex' : 'none'; });
const OPTKEY = 'certificateur_options';
function saveOpts() {
  try { localStorage.setItem(OPTKEY, JSON.stringify({
    limit: $('limit').value, workers: $('workers').value, push: $('push').checked,
    ollama: $('ollama').checked, model: $('model').value, pruneAuthors: $('pruneAuthors').checked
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
    $('ollamaRow').style.display = $('ollama').checked ? 'flex' : 'none';
  } catch (e) {}
}
loadOpts();
['limit', 'workers', 'push', 'ollama', 'model', 'pruneAuthors'].forEach((id) => $(id).addEventListener('change', saveOpts));
$('go').addEventListener('click', () => {
  fetch('/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
    limit: $('limit').value, workers: $('workers').value, push: $('push').checked,
    ollama: $('ollama').checked, ollamaUrl: 'http://localhost:11434', model: $('model').value,
    pruneAuthors: $('pruneAuthors').checked
  })}).then(r => r.json()).then(d => { if (d.error) alert(d.error); render(cur); });
});
$('stop').addEventListener('click', () => { fetch('/stop', { method: 'POST' }); });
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
    req.on('close', () => clients.delete(res));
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
    if (child) child.kill();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true }));
  } else if (u.pathname === '/rapport-oeuvres') {
    const csvPath = REPORT_FILE.replace(/\.json$/, '') + '-oeuvres.csv';
    if (!fs.existsSync(csvPath)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Aucun rapport d\u00e9taill\u00e9 encore g\u00e9n\u00e9r\u00e9.');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="rapport-oeuvres.csv"' });
    fs.createReadStream(csvPath).pipe(res);
  } else if (u.pathname === '/rapport') {
    if (!fs.existsSync(REPORT_FILE)) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Aucun rapport encore généré.');
      return;
    }
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Disposition': 'attachment; filename="rapport-auteurs.json"' });
    fs.createReadStream(REPORT_FILE).pipe(res);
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

server.listen(PORT, '127.0.0.1', () => {
  const url = 'http://localhost:' + PORT;
  const appMode = openAppWindow(url);
  console.log('Interface du certificateur : ' + url + (appMode ? '  (fenetre autonome ouverte — laissez ce CMD ouvert, minimisez-le)' : '  (Ctrl+C pour quitter)'));
});

process.on('SIGINT', () => { if (child) child.kill(); process.exit(0); });
