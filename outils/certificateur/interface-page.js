'use strict';

module.exports = `<!doctype html>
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
  input[type=text], input[type=number], input[type=password], textarea, select { width:100%; padding:8px 10px; border:1px solid #d8d1c2; border-radius:6px; font:inherit; font-size:15px; background:#fffdf8; }
  textarea { min-height:76px; resize:vertical; }
  .row { display:flex; gap:14px; flex-wrap:wrap; }
  .row > div { flex:1; min-width:140px; }
  .checks label, label.inline { display:flex; align-items:center; gap:8px; color:var(--ink); font-size:15px; margin:8px 0; cursor:pointer; }
  .country-checks { display:flex; gap:4px 14px; flex-wrap:wrap; max-height:180px; overflow-y:auto; }
  .country-option { margin:3px 0 !important; font-size:13px !important; }
  .country-filter summary { cursor:pointer; color:var(--mut); font-size:14px; margin:10px 0 4px; }
  .country-filter[open] summary { margin-bottom:8px; }
  .revue-issue { display:flex; align-items:flex-start; gap:8px; padding:5px 0; }
  button { font:inherit; font-size:16px; padding:10px 22px; border-radius:8px; border:1px solid var(--acc); background:var(--acc); color:#fff; cursor:pointer; }
  button:hover { filter:brightness(1.1); }
  button.stop { background:#fff; color:#a33; border-color:#a33; }
  button.secondary { background:#fff; color:var(--acc); }
  button.revue-title { display:inline; padding:0; border:0; border-radius:0; background:none; color:var(--ink); font:inherit; font-size:16px; font-weight:700; text-align:left; }
  button.revue-title:hover, button.revue-title:focus { filter:none; color:var(--acc); text-decoration:underline; }
  button:disabled { opacity:.45; cursor:default; }
  .stats { display:flex; gap:12px; flex-wrap:wrap; margin-top:14px; }
  .stat { flex:1; min-width:130px; background:#faf7f0; border:1px solid #e4ded2; border-radius:8px; padding:10px 12px; text-align:center; }
  .stat b { display:block; font-size:22px; }
  .stat span { font-size:13px; color:var(--mut); }
  .bar { height:14px; background:#eae4d6; border-radius:7px; overflow:hidden; margin-top:14px; }
  .bar i { display:block; height:100%; background:var(--acc); width:0%; transition:width .5s; }
  .pct { font-size:13px; color:var(--mut); margin-top:4px; }
  pre { background:#26241f; color:#e8e2d4; padding:14px; border-radius:8px; height:320px; overflow:auto; font:13px/1.45 Consolas, monospace; white-space:pre-wrap; }
  .logs-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:12px; }
  .logs-grid h3 { font-size:14px; margin:0 0 8px; color:var(--mut); }
  .logs-grid pre { height:360px; min-width:0; }
  @media (max-width:760px) { .logs-grid { grid-template-columns:1fr; } }
  .badge { display:inline-block; padding:2px 10px; border-radius:99px; font-size:13px; color:var(--ink); }
  .aut-card { display:flex; gap:12px; padding:10px 12px; margin:6px 0; border:1px solid #eee7d8; border-radius:10px; background:#fff; cursor:pointer; align-items:center; }
  .aut-card:hover { background:#faf7f0; box-shadow:0 1px 4px rgba(60,50,20,.08); }
  .aut-photo { width:54px; height:54px; border-radius:10px; object-fit:cover; background:#efe9db; flex:0 0 auto; }
  .fiche-photo { width:160px; max-width:40vw; border-radius:10px; object-fit:cover; background:#efe9db; flex:0 0 auto; }
  .works-box { max-height:340px; overflow-y:auto; border:1px solid #e4ded2; border-radius:8px; padding:6px 12px; background:#faf7f0; }
  .works-box li { margin:4px 0; padding:6px 4px; border-bottom:1px solid #eee7d8; cursor:pointer; }
  .works-box li.owned { color:var(--ok); }
  .works-box li:focus { outline:2px solid var(--acc); outline-offset:2px; }
  .tabs { display:flex; gap:8px; margin:14px 0 4px; flex-wrap:wrap; }
  .tab { padding:8px 16px; border-radius:99px; border:1px solid #d8d2c2; background:#fff; cursor:pointer; font-size:14.5px; color:var(--ink); }
  .tab.active { background:var(--acc); color:#fff; border-color:var(--acc); }
  .ok { background:#e3f2e8; color:var(--ok); } .warn { background:#faeeda; color:var(--warn); }
  a { color:var(--acc); }
  .muted { color:var(--mut); font-size:13.5px; }
  .nationalite { display:inline-flex; align-items:center; gap:3px; font-size:12px; color:var(--mut); font-family:'Noto Color Emoji','Apple Color Emoji','Segoe UI Emoji',sans-serif; }
  .nationalite img { width:20px; height:14px; object-fit:cover; border-radius:2px; vertical-align:middle; }
  .nationalite img + .flag-fallback { display:none; }
  .invalid-entry { border-top:1px solid #eee7d8; padding:12px 0; }
</style></head><body><div class="wrap">
  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:12px;flex-wrap:wrap">
    <div>
      <h1>Certificateur de la base poétique</h1>
      <div class="sub">Poésie française du XXe siècle — recherche, certification rapide et invalidation traçable. Serveur local uniquement.</div>
    </div>
    <div style="flex:0 0 auto;text-align:right;font-size:13px;color:var(--mut)">
      <span id="maj" class="badge" style="display:none"></span>
      <div id="basever" class="badge" style="display:none;margin-top:5px"></div>
    </div>
  </div>

  <div class="tabs">
    <button class="tab active" id="tabbtn-main">🔎 Certificateur</button>
    <button class="tab" id="tabbtn-base">📚 Base et invalidations</button>
    <button class="tab" id="tabbtn-revues">📰 Revues poétiques</button>
    <button class="tab" id="tabbtn-owned">📖 Possédés</button>
    <button class="tab" id="tabbtn-params">⚙️ Paramètres</button>
  </div>

  <div id="tab-main">
    <div class="card">
      <h2>Rechercher et certifier</h2>
      <p class="muted">Le second agent démarre avec le logiciel : il traite la file, intègre et invalide les auteurs, enrichit les fiches associées, puis certifie ou invalide les œuvres sans retraiter toute la base à chaque lancement. Rechercher explore en continu de nouveaux auteurs et leurs œuvres ; chaque candidat certifié est intégré et publié automatiquement, puis revérifié par le second agent, sans bouton supplémentaire. Arrêter conserve la file et termine la passe en cours.</p>
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;margin-top:14px">
        <button id="go">Rechercher</button>
        <button id="stop" class="stop" style="display:none">Arrêter</button>
      </div>
      <p class="muted" id="attente">File locale : chargement…</p>
      <p class="muted" style="margin-bottom:0">La publication automatique utilise le jeton GitHub enregistré dans Paramètres ; sans jeton, une copie locale hors dépôt est mise à jour.</p>
      <div class="bar"><i id="barfill"></i></div>
      <div class="pct" id="pct"></div>
      <div class="stats">
        <div class="stat"><b id="s-cert">—</b><span>œuvres certifiées</span></div>
        <div class="stat"><b id="s-rem">—</b><span>œuvres retirées</span></div>
        <div class="stat"><b id="s-unc">—</b><span>à vérifier</span></div>
      </div>
    </div>

    <div class="card">
      <h2>Base partagée</h2>
      <div class="stats">
        <div class="stat"><b id="e-auteurs">—</b><span>auteurs dans la base</span></div>
        <div class="stat"><b id="e-oeuvres">—</b><span>œuvres poétiques certifiées</span></div>
        <div class="stat"><b id="e-oeuvres-inconnues">—</b><span>date inconnue</span></div>
      </div>
      <p class="muted" style="margin-bottom:0">Compteurs et liste actualisés toutes les 30 secondes depuis la base publiée ; le bouton Rafraîchir force la lecture immédiate.</p>
    </div>

    <div class="card">
      <h2 style="display:flex;align-items:center;justify-content:space-between;gap:10px">Journaux des deux agents <button class="secondary" id="logcopy" style="flex:0 0 auto">📋 Copier les deux</button></h2>
      <div class="logs-grid">
        <section><h3>Chercheur</h3><pre id="research-log"></pre></section>
        <section><h3>Certificateur / enrichissement</h3><pre id="agent-log"></pre></section>
      </div>
      <p class="muted" style="margin-bottom:0">Les décisions et leurs sources restent consignées dans le journal de l’agent concerné.</p>
    </div>
  </div>

  <div id="tab-base" style="display:none">
    <div class="card">
      <h2>Ajouter un auteur</h2>
      <p class="muted">L’ajout reste dans le stockage personnel local du certificateur, sans modifier la base partagée.</p>
      <div class="row">
        <div><label for="add-first">Prénom</label><input type="text" id="add-first" autocomplete="off"></div>
        <div><label for="add-last">Nom</label><input type="text" id="add-last" autocomplete="off"></div>
        <div><label for="add-pays">Nationalité</label><select id="add-pays"><option value="">Non précisée</option></select></div>
      </div>
      <button id="add-author" style="margin-top:12px">＋ Ajouter l’auteur</button>
      <p class="muted" id="add-author-status" style="margin-bottom:0"></p>
    </div>
    <div class="card">
      <h2>Base des poètes</h2>
      <p class="muted">Consultez les fiches et invalidez un auteur si le contrôle est incorrect.</p>
      <div class="row">
        <div style="flex:2"><label>Nom, description…</label><input type="text" id="bq" placeholder="ex. Samain, poétesse, Madagascar…"></div>
        <div><label>Statut</label><select id="bstatut">
          <option value="">Tous</option>
          <option value="certifie">✅ Certifiés</option>
          <option value="poete">✒️ Poètes</option>
          <option value="inconnu">❔ Inconnus</option>
          <option value="a-verifier">⚠️ À vérifier</option>
          <option value="sans-info">— Sans information</option>
          <option value="ecarte">🚫 Écartés</option>
        </select></div>
        <div><label>Période des œuvres</label><select id="bperiode">
          <option value="">Toutes</option>
          <option value="xxe">XXe siècle</option>
          <option value="xxi">XXIe siècle</option>
          <option value="mixte">XXe + XXIe</option>
          <option value="inconnu">Date inconnue</option>
        </select></div>
        <div class="country-filter"><details><summary>Nationalité — cases à cocher</summary><div id="bpays" class="checks country-checks"></div></details></div>
      </div>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">
        <button id="bbtn">Afficher</button>
        <button class="secondary" id="brefresh">🔄 Rafraîchir</button>
      </div>
      <div id="bres" style="margin-top:14px"></div>
    </div>
    <div class="card">
      <h2>Invalidations et analyse</h2>
      <p class="muted">Chaque invalidation répond à trois questions : pourquoi, quelle erreur le certificateur a-t-il commise, et quelle correction éviter sa répétition ?</p>
      <button class="secondary" id="binvalidations">Analyser les invalidations</button>
      <div id="invalidres" style="margin-top:14px"></div>
    </div>
  </div>

  <div id="tab-revues" style="display:none">
    <div class="card">
      <h2>Revues de poésie du XXe siècle</h2>
      <p class="muted">Cette recherche porte sur les revues et magazines poétiques, pas sur les poètes ni sur les comptes rendus. Le catalogue local est un secours partiel ; « Actualiser Wikidata » lance une requête bornée et conserve les notices dont la période chevauche le XXe siècle.</p>
      <div class="row">
        <div style="flex:2"><label for="rquery">Titre, description ou identifiant Wikidata</label><input type="text" id="rquery" placeholder="ex. Vers et Prose, poésie…"></div>
      </div>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">
        <button id="rsearch">Rechercher dans le catalogue</button>
        <button class="secondary" id="rfresh">🔄 Actualiser Wikidata</button>
      </div>
      <p class="muted" id="rstatus" style="margin-top:12px">Catalogue local : chargement…</p>
      <div id="rresults" style="margin-top:14px"></div>
      <div id="revue-detail" class="card" style="display:none;margin-top:14px"></div>
    </div>
  </div>

  <div id="tab-owned" style="display:none">
    <div class="card">
      <h2>Mes livres et numéros possédés</h2>
      <p class="muted">Cette liste personnelle est conservée dans le stockage local du certificateur. Touchez une œuvre dans une fiche auteur ou cochez un numéro dans une fiche revue pour l’ajouter ici.</p>
      <div id="owned-results">Chargement…</div>
    </div>
  </div>

  <div id="tab-params" style="display:none">
    <div class="card">
      <h2>Jeton et état</h2>
      <div>Jeton GitHub (GH_TOKEN) : <span id="token" class="badge"></span></div>
      <div id="tokenRow" style="display:none;margin-top:10px">
        <label for="tokin">Collez votre jeton d’accès personnel (ghp_… ou github_pat_…)</label>
        <div class="row">
          <input type="password" id="tokin" placeholder="ghp_…" autocomplete="off" style="flex:1;min-width:0">
          <button id="toksave" style="flex:0 0 auto">Enregistrer</button>
          <button id="toktest" style="flex:0 0 auto">Tester</button>
          <button id="tokforget" class="stop" style="flex:0 0 auto;display:none">Oublier</button>
        </div>
        <div id="toktestres" style="display:none;margin-top:8px;font-size:14px"></div>
        <p class="muted">Le jeton est mémorisé hors du dépôt, sur cet ordinateur. Permissions nécessaires : Contents et Issues en lecture/écriture.</p>
      </div>
      <div style="margin-top:6px">État : <span id="etat" class="badge"></span> · <a href="#" id="tokmanage">gérer le jeton</a></div>
    </div>

    <div class="tabs" style="margin-top:4px">
      <button class="tab active" id="ptab-notes">📝 Notes de patch</button>
      <button class="tab" id="ptab-credits">ℹ️ Crédits</button>
    </div>
    <div id="ptab-notes-body" class="card">
      <h2>Notes de patch</h2>
      <div id="notes-body" style="font-size:14px;line-height:1.55">Chargement…</div>
    </div>
    <div id="ptab-credits-body" class="card" style="display:none">
      <h2>Crédits</h2>
      <div id="credits-body" style="font-size:14px;line-height:1.7"></div>
    </div>
  </div>
</div>
<script>
const $ = (id) => document.getElementById(id);
const FLAG = (code) => String.fromCodePoint(...code.split('').map(c => 0x1F1E6 + c.charCodeAt(0) - 65));
const PERIOD_LABEL = { xxe: 'XXe', xxi: 'XXIe', mixte: 'XXe + XXIe', inconnu: 'date inconnue' };
const periodLabel = value => PERIOD_LABEL[value] || 'date inconnue';
const periodHtml = value => '<span class="badge" style="font-size:11px">' + escHtml(periodLabel(value)) + '</span>';
const countryHtml = country => {
  const code = String(country.code || '').toUpperCase();
  const flag = /^[A-Z]{2}$/.test(code) ? FLAG(code) : '';
  if (!flag) return '';
  const label = 'Nationalité : ' + country.name;
  const image = 'https://flagcdn.com/w40/' + code.toLowerCase() + '.png';
  return '<span class="nationalite" role="img" aria-label="' + escHtml(label) + '" title="' + escHtml(label) + '">' +
    '<img src="' + escHtml(image) + '" alt="" width="20" height="14" loading="lazy" onerror="this.remove()">' +
    '<span class="flag-fallback">' + flag + '</span></span>';
};
const workDateRangeLabel = author => {
  const min = Number(author.workYearMin) || null;
  const max = Number(author.workYearMax) || null;
  if (!min && !max) return 'dates des œuvres poétiques non documentées';
  if (!max || min === max) return String(min || max);
  return min + ' – ' + max;
};
const workDateRangeHtml = author => '<div class="muted">Œuvres poétiques : ' + escHtml(workDateRangeLabel(author)) + '</div>';
const NEWLINE = String.fromCharCode(10);
let paramsLoaded = false;
let baseTabActive = false;
let revuesLoaded = false;
let currentRevue = null;
let bOffset = 0;
let ficheId = null;
let cur = null;
let tokManage = false;
function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
function safeUrl(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  try {
    const url = new URL(text);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : '';
  } catch (e) { return ''; }
}
function localFetch(url, options) {
  const opts = Object.assign({}, options || {});
  opts.headers = Object.assign({ 'X-Laniakeon-Local': '1' }, opts.headers || {});
  return fetch(url, opts);
}
function showTab(which) {
  const main = which === 'main';
  baseTabActive = which === 'base';
  $('tab-main').style.display = main ? '' : 'none';
  $('tab-base').style.display = which === 'base' ? '' : 'none';
  $('tab-revues').style.display = which === 'revues' ? '' : 'none';
  $('tab-owned').style.display = which === 'owned' ? '' : 'none';
  $('tab-params').style.display = which === 'params' ? '' : 'none';
  $('tabbtn-main').className = 'tab' + (main ? ' active' : '');
  $('tabbtn-base').className = 'tab' + (which === 'base' ? ' active' : '');
  $('tabbtn-revues').className = 'tab' + (which === 'revues' ? ' active' : '');
  $('tabbtn-owned').className = 'tab' + (which === 'owned' ? ' active' : '');
  $('tabbtn-params').className = 'tab' + (which === 'params' ? ' active' : '');
  if (baseTabActive && !$('bres').innerHTML) doBase(0);
  if (baseTabActive && !$('invalidres').innerHTML) doInvalidations();
  if (which === 'revues' && !revuesLoaded) doRevues(false);
  if (which === 'owned') doOwned();
  if (which === 'params' && !paramsLoaded) loadParams();
}
$('tabbtn-main').addEventListener('click', () => showTab('main'));
$('tabbtn-base').addEventListener('click', () => showTab('base'));
$('tabbtn-revues').addEventListener('click', () => showTab('revues'));
$('tabbtn-owned').addEventListener('click', () => showTab('owned'));
$('tabbtn-params').addEventListener('click', () => showTab('params'));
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
  return escHtml(t).split(NEWLINE).map(l => {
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
    $('notes-body').innerHTML = t.trim() ? mdLite(t) : '<p class="muted">Aucune note pour l’instant.</p>';
  } catch (e) {
    $('notes-body').innerHTML = '<p class="muted">Notes indisponibles : ' + escHtml(String(e)) + '</p>';
  }
  const v = (cur && cur.version) ? cur.version : '?';
  $('credits-body').innerHTML = '<p><b>Certificateur de la base poétique</b></p><p>Version V' + escHtml(v) + ' — recherche, second contrôle et invalidation analysée.</p><p>Sources : notices institutionnelles BnF, Wikidata, OpenLibrary et Google Books. Serveur local, rien n’est exposé sur le réseau.</p>';
}
function bindRevueListEvents() {
  const list = $('rresults');
  if (!list || !list.addEventListener || list.revueEventsBound) return;
  list.revueEventsBound = true;
  list.addEventListener('click', event => {
    const target = event.target;
    const openButton = target && target.closest ? target.closest('[data-revue-open]') : null;
    if (openButton && (!list.contains || list.contains(openButton))) {
      doRevue(openButton.getAttribute('data-revue-open'));
      return;
    }
    if (target && target.closest && target.closest('a,button,input,label')) return;
    const card = target && target.closest ? target.closest('[data-revue-qid]') : null;
    if (card && (!list.contains || list.contains(card))) doRevue(card.getAttribute('data-revue-qid'));
  });
}
async function doRevues(fresh, keepDetail) {
  revuesLoaded = true;
  if (!keepDetail) {
    currentRevue = null;
    $('revue-detail').style.display = 'none';
  }
  $('rstatus').textContent = fresh ? 'Interrogation de Wikidata…' : 'Lecture du catalogue local…';
  try {
    const u = new URL('/api/revues', location);
    u.searchParams.set('q', $('rquery').value.trim());
    if (fresh) u.searchParams.set('fresh', '1');
    const d = await (await localFetch(u)).json();
    if (d.error) {
      $('rstatus').textContent = d.error;
      $('rresults').innerHTML = '';
      return;
    }
    const source = d.source === 'Wikidata' ? 'Wikidata' : 'catalogue local de secours';
    $('rstatus').textContent = d.total + ' revue(s) — ' + source + (d.warning ? ' — ' + d.warning : '') + (d.note ? ' — ' + d.note : '');
    $('rresults').innerHTML = (d.page || []).map((r) => {
      const dates = r.inception ? String(r.inception) + (r.fin ? ' – ' + String(r.fin) : ' –') : 'date non documentée';
      const counts = ' · ' + (r.issueCount || 0) + ' numéro(s)' + (r.ownedCount ? ' · 📖 ' + r.ownedCount + ' possédé(s)' : '');
      return '<div class="aut-card" data-revue-qid="' + escHtml(r.qid) + '"><div style="flex:1;min-width:0">' +
        '<button type="button" class="revue-title" data-revue-open="' + escHtml(r.qid) + '">' + escHtml(r.titre) + '</button> ' +
        '<span class="badge">' + escHtml(dates) + '</span><div class="muted">' + escHtml(r.description || '') + ' · ' + escHtml(r.qid) + counts + '</div></div></div>';
    }).join('') || '<p class="muted">Aucune revue ne correspond à cette recherche.</p>';
  } catch (e) {
    $('rstatus').textContent = 'Recherche impossible : ' + e.message;
  }
}
async function doRevue(qid) {
  const detail = $('revue-detail');
  detail.style.display = 'block';
  detail.innerHTML = '<p class="muted">Lecture de la fiche…</p>';
  try {
    const d = await (await localFetch('/api/revue?id=' + encodeURIComponent(qid))).json();
    if (d.error) throw new Error(d.error);
    currentRevue = d;
    const dates = d.inception ? String(d.inception) + (d.fin ? ' – ' + String(d.fin) : ' –') : 'date non documentée';
    const wiki = safeUrl(d.wikiUrl);
    const issues = d.issues || [];
    let html = '<button class="secondary" id="revue-back">← Retour aux revues</button>' +
      '<h2 style="margin-top:12px">' + escHtml(d.titre) + '</h2>' +
      '<div class="muted">' + escHtml(dates) + ' · ' + escHtml(d.qid) + '</div>' +
      '<p>' + escHtml(d.bio || d.description || 'Aucune biographie disponible.') + '</p>' +
      (wiki ? '<div><a href="' + escHtml(wiki) + '" target="_blank" rel="noopener noreferrer">Source Wikipédia ↗</a></div>' : '') +
      '<h3 style="margin-top:16px">Numéros recensés (' + issues.length + ')</h3>' +
      '<p class="muted">Cochez les numéros que vous possédez.</p><div class="works-box">';
    html += issues.map(issue => '<label class="inline revue-issue"><input type="checkbox" data-revue-key="' + escHtml(issue.key) + '" data-revue-title="' + escHtml(issue.title) + '" data-revue-year="' + escHtml(issue.year || '') + '"' + (issue.owned ? ' checked' : '') + '> <span>' + escHtml(issue.title) + (issue.year ? ' <span class="muted">(' + escHtml(issue.year) + ')</span>' : '') + (issue.owned ? ' 📖' : '') + '</span></label>').join('');
    html += '</div><div class="row" style="margin-top:12px"><input type="text" id="in-revue-issue" placeholder="Nouveau numéro : titre, année" autocomplete="off"><button class="secondary" id="btn-add-revue-issue" style="flex:0 0 auto">＋ Ajouter</button></div><p class="muted" id="revue-issue-status"></p>';
    detail.innerHTML = html;
    $('revue-back').addEventListener('click', () => { currentRevue = null; detail.style.display = 'none'; });
    detail.querySelectorAll('[data-revue-key]').forEach(input => input.addEventListener('change', () => toggleRevueIssue(input)));
    $('btn-add-revue-issue').addEventListener('click', addRevueIssueManual);
    $('in-revue-issue').addEventListener('keydown', event => { if (event.key === 'Enter') addRevueIssueManual(); });
  } catch (error) {
    detail.innerHTML = '<p style="color:#a33">Fiche impossible : ' + escHtml(error.message) + '</p><button class="secondary" id="revue-back">← Retour</button>';
    $('revue-back').addEventListener('click', () => { detail.style.display = 'none'; });
  }
}
async function toggleRevueIssue(input) {
  if (!currentRevue) return;
  input.disabled = true;
  try {
    const response = await localFetch('/api/revue-issues', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qid: currentRevue.qid, key: input.getAttribute('data-revue-key'), title: input.getAttribute('data-revue-title'), year: input.getAttribute('data-revue-year'), owned: input.checked })
    });
    const data = await response.json();
    if (data.error) throw new Error(data.error);
    await doRevues(false, true);
    await doRevue(currentRevue.qid);
  } catch (error) {
    input.disabled = false;
    alert('Possession impossible : ' + error.message);
  }
}
async function addRevueIssueManual() {
  if (!currentRevue) return;
  const input = $('in-revue-issue');
  const title = input.value.trim();
  if (!title) { $('revue-issue-status').textContent = 'Indiquez un titre de numéro.'; return; }
  let year = '';
  const match = title.match(/[,;]\\s*((?:18|19|20)\\d{2})\\s*$/);
  if (match) { year = match[1]; input.value = title.slice(0, match.index).trim(); }
  const button = $('btn-add-revue-issue');
  button.disabled = true;
  try {
    const response = await localFetch('/api/revue-issues', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ qid: currentRevue.qid, title: input.value.trim(), year })
    });
    const data = await response.json();
    if (data.error) throw new Error(data.error);
    input.value = '';
    await doRevues(false, true);
    await doRevue(currentRevue.qid);
  } catch (error) {
    $('revue-issue-status').textContent = 'Ajout impossible : ' + error.message;
  } finally {
    button.disabled = false;
  }
}
async function doOwned() {
  try {
    const d = await (await localFetch('/api/owned-list')).json();
    if (d.error) throw new Error(d.error);
    const authors = d.authors || [], revues = d.revues || [];
    let html = '<p class="muted">' + (d.total || 0) + ' élément(s) possédé(s)</p>';
    html += '<h3>Livres d’auteurs (' + authors.reduce((sum, author) => sum + author.oeuvres.length, 0) + ')</h3>';
    html += authors.length ? authors.map(author => '<div class="invalid-entry"><b>' + escHtml(author.nom) + '</b><ul>' + author.oeuvres.map(work => '<li>📖 ' + escHtml(work.title) + (work.year ? ' <span class="muted">(' + escHtml(work.year) + ')</span>' : '') + '</li>').join('') + '</ul></div>').join('') : '<p class="muted">Aucun livre d’auteur marqué.</p>';
    html += '<h3 style="margin-top:18px">Numéros de revues (' + revues.length + ')</h3>';
    html += revues.length ? '<ul>' + revues.map(issue => '<li>📖 ' + escHtml(issue.titre) + ' — ' + escHtml(issue.title) + (issue.year ? ' <span class="muted">(' + escHtml(issue.year) + ')</span>' : '') + '</li>').join('') + '</ul>' : '<p class="muted">Aucun numéro marqué.</p>';
    $('owned-results').innerHTML = html;
  } catch (error) {
    $('owned-results').innerHTML = '<p style="color:#a33">Bibliothèque impossible : ' + escHtml(error.message) + '</p>';
  }
}
const BSTAT = {
  certifie: ['✅ Certifié', 'ok'], poete: ['✒️ Poète', 'ok'], inconnu: ['❔ Inconnu', ''],
  'a-verifier': ['⚠️ À vérifier', 'warn'], 'sans-info': ['— Sans information', ''], ecarte: ['🚫 Écarté', 'warn']
};
const WCERT = { bnf: '✅ BnF', wd: '✅ Wikidata', ol: '✅ OpenLibrary', gb: '✅ Google Books', llm: 'Indice historique', admin: '✅ Admin', fiable: '✅ Référence fiable' };
function workProofHtml(work) {
  if (!work.trace) return '';
  const trace = work.trace;
  const reason = trace.reason || trace.source || 'certification enregistrée';
  const notice = trace.arks && trace.arks.length ? ' — ' + trace.arks.join(', ') : '';
  return '<div class="muted" style="font-size:12px;margin-left:18px">Preuve : ' + escHtml(reason + notice) + (trace.date ? ' (' + escHtml(trace.date) + ')' : '') + '</div>';
}
function photoHtml(src, cls) {
  const url = safeUrl(src);
  if (url) return '<div class="' + cls + '" style="overflow:hidden;display:flex;align-items:center;justify-content:center"><img src="' + escHtml(url) + '" loading="lazy" style="width:100%;height:100%;object-fit:cover" onerror="this.remove()"></div>';
  return '<div class="' + cls + '" style="display:flex;align-items:center;justify-content:center;color:var(--mut);font-size:26px">👤</div>';
}
function bindCards() {
  document.querySelectorAll('.aut-card[data-id]').forEach(el => {
    const open = () => doFiche(el.getAttribute('data-id'));
    el.addEventListener('click', open);
    el.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); }
    });
  });
}
function showListeCachee() {
  if (!doBase.lastHtml) return false;
  ficheId = null;
  $('bres').innerHTML = doBase.lastHtml;
  window.scrollTo(0, doBase.lastY || 0);
  bindCards();
  return true;
}
function selectedBaseCountries() {
  const container = $('bpays');
  if (!container) return [];
  return Array.from(container.querySelectorAll('input[type="checkbox"]:checked')).map(input => input.value).filter(Boolean);
}
function fillBaseCountryOptions(countries) {
  const container = $('bpays');
  if (!container) return;
  const list = Array.isArray(countries) ? countries : [];
  const signature = list.map(country => [country.q, country.code, country.name].join(':')).join('|');
  if (container._signature === signature && container.querySelectorAll('input[type="checkbox"]').length) return;
  const selected = new Set(selectedBaseCountries());
  container._signature = signature;
  container.innerHTML = list.map(country => {
    const qid = country.q || '';
    return '<label class="inline country-option">' + countryHtml(country) + '<input type="checkbox" value="' + escHtml(qid) + '"' + (selected.has(qid) ? ' checked' : '') + '> <span>' + escHtml(country.name) + '</span></label>';
  }).join('') || '<span class="muted">Aucune nationalité documentée</span>';
}
async function doBase(off, fresh) {
  bOffset = off || 0;
  ficheId = null;
  if (!$('bres').innerHTML) $('bres').innerHTML = '<p class="muted">Lecture de la base…</p>';
  try {
    const u = new URL('/api/search', location);
    u.searchParams.set('q', $('bq').value);
    u.searchParams.set('statut', $('bstatut').value);
    u.searchParams.set('periode', $('bperiode').value);
    for (const qid of selectedBaseCountries()) u.searchParams.append('pays', qid);
    u.searchParams.set('all', '1');
    if (fresh) u.searchParams.set('fresh', '1');
    const d = await (await fetch(u)).json();
    if (d.error) { $('bres').innerHTML = '<p style="color:#a33">' + escHtml(d.error) + '</p>'; return; }
    fillBaseCountryOptions(d.pays);
    const sig = d.total + '|' + d.page.map(a => [a.id, a.statut, a.certifiees, a.certifieesXXe, a.certifieesXXI, a.certifieesInconnues, a.workYearMin, a.workYearMax, a.periode, a.siecle, (a.siecles || []).join('/'), (a.pays || []).map(p => p.q || p.code || p.name).join('/')].join(':')).join(',');
    if (sig === doBase.lastSig) return;
    doBase.lastSig = sig;
    const y = window.scrollY;
    let html = '<p class="muted">' + d.total + ' auteur(s) — cliquez sur un auteur pour sa fiche</p>';
    html += d.page.map(a => {
      const bl = BSTAT[a.statut] || BSTAT['sans-info'];
      return '<div class="aut-card" data-id="' + escHtml(a.id) + '" role="button" tabindex="0" aria-label="Ouvrir la fiche de ' + escHtml(a.nom) + '">' + photoHtml(a.photo, 'aut-photo') +
        '<div style="flex:1;min-width:0"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b style="font-size:16px">' + escHtml(a.nom) + '</b>' +
        (a.pays || []).map(countryHtml).join('') + '<span class="badge ' + bl[1] + '" style="font-size:12px;margin-left:auto">' + bl[0] + '</span></div>' +
        workDateRangeHtml(a) +
        (a.description ? '<div class="muted">' + escHtml(a.description) + '</div>' : '') + '</div></div>';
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
  $('bres').innerHTML = '<p class="muted">Fiche…</p>';
  try {
    const d = await (await fetch('/api/author?id=' + encodeURIComponent(id))).json();
    if (d.error) { $('bres').innerHTML = '<p style="color:#a33">' + escHtml(d.error) + '</p>'; ficheId = null; return; }
    const bl = BSTAT[d.statut] || BSTAT['sans-info'];
    let h = '<p><button class="secondary" id="bback">← Retour à la liste</button></p>';
    h += '<div style="display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap">' + photoHtml(d.photo, 'fiche-photo') + '<div style="flex:1;min-width:220px">';
    h += '<div style="font-size:22px"><b>' + escHtml(d.nom) + '</b> ' + (d.pays || []).map(countryHtml).join('') + '</div>';
    h += '<div style="margin-top:4px"><span class="badge ' + bl[1] + '">' + bl[0] + '</span> ' + (d.statutSrc ? '<span class="muted">' + escHtml(d.statutSrc) + '</span>' : '') + '</div>';
    h += '<div class="muted" style="margin-top:4px">' + (d.naissance ? escHtml(d.naissance) + '–' + escHtml(d.deces || '?') : '') + '</div>' + workDateRangeHtml(d);
    if ((d.occupations || []).length) h += '<div class="muted" style="margin-top:4px">' + d.occupations.map(o => escHtml(o)).join(' · ') + '</div>';
    if (d.description) h += '<div class="muted" style="margin-top:6px">' + escHtml(d.description) + '</div>';
    const wikiUrl = safeUrl(d.wikiUrl);
    if (wikiUrl) h += '<div style="margin-top:6px;font-size:13.5px"><a href="' + escHtml(wikiUrl) + '" target="_blank" rel="noopener noreferrer">Wikipédia ↗</a></div>';
    h += '</div></div>';
    if (d.bio) h += '<div style="margin-top:12px;font-size:14px"><b>Biographie</b><div class="muted" style="margin-top:4px;max-height:220px;overflow-y:auto">' + escHtml(d.bio) + '</div></div>';
    if ((d.oeuvresListe || []).length) {
      h += '<div style="margin-top:12px"><b style="font-size:14.5px">Œuvres (' + d.oeuvresListe.length + ')</b><div class="works-box" style="margin-top:6px"><ul style="margin:0;padding-left:18px;font-size:13.5px">' +
        d.oeuvresListe.map(w => '<li data-work-title="' + escHtml(w.t) + '" class="' + (w.owned ? 'owned' : '') + '" role="button" tabindex="0" title="Cliquer pour ' + (w.owned ? 'retirer la possession' : 'marquer comme possédée') + '">' +
          (w.owned ? '📖' : '🤍') + ' ' + escHtml(w.t) + (w.year ? ' <span class="muted">(' + escHtml(w.year) + ')</span>' : '') +
          (w.periode ? ' ' + periodHtml(w.periode) : '') + (w.c ? ' <span class="muted">(' + (WCERT[w.c] || w.c) + ')</span>' : ' <span class="muted">(❓ non vérifiée)</span>') +
          ' <span class="muted">' + (w.owned ? 'possédée' : 'posséder') + '</span>' + workProofHtml(w)).join('') + '</ul></div></div>';
    }
    h += '<div class="row" style="margin-top:12px"><input type="text" id="in-new-work" placeholder="Titre de l’œuvre, année" autocomplete="off"><button id="btn-add-work" style="flex:0 0 auto">＋ Ajouter l’œuvre</button></div><p class="muted" id="work-status" style="margin-bottom:0">Touchez une œuvre pour la marquer ou la dé-marquer comme possédée.</p>';
    if (!d.localOnly) {
      h += '<div class="card" style="margin-top:18px;background:#faf7f0"><h2>Invalider cet auteur</h2><p class="muted">L’invalidation retire la fiche de la base et conserve sa copie dans le journal d’analyse.</p>' +
        '<label>Pourquoi cet auteur doit-il être invalidé ?<textarea id="invalid-raison"></textarea></label>' +
        '<label>Quelle erreur le certificateur a-t-il commise ?<textarea id="invalid-erreur"></textarea></label>' +
        '<label>Quelle correction empêchera sa répétition ?<textarea id="invalid-analyse"></textarea></label>' +
        '<button class="stop" id="binvalidconfirm">Enregistrer l’invalidation et son analyse</button></div>';
    }
    $('bres').innerHTML = h;
    $('bback').addEventListener('click', () => { if (!showListeCachee()) { doBase.lastSig = null; doBase(bOffset); } });
    if ($('binvalidconfirm')) $('binvalidconfirm').addEventListener('click', invalidateAuthor);
    $('bres').querySelectorAll('[data-work-title]').forEach(li => {
      const toggle = () => toggleWorkOwned(li);
      li.addEventListener('click', toggle);
      li.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); toggle(); }
      });
    });
    $('btn-add-work').addEventListener('click', addWorkManual);
    $('in-new-work').addEventListener('keydown', event => { if (event.key === 'Enter') addWorkManual(); });
  } catch (e) {
    $('bres').innerHTML = '<p style="color:#a33">Erreur : ' + escHtml(e.message) + '</p>';
    ficheId = null;
  }
}
async function toggleWorkOwned(li) {
  if (!ficheId || li.style.pointerEvents === 'none') return;
  const title = li.getAttribute('data-work-title');
  const owned = li.classList.contains('owned');
  li.style.pointerEvents = 'none';
  try {
    const response = await localFetch('/api/owned', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: ficheId, title, owned: !owned })
    });
    const data = await response.json();
    if (data.error) throw new Error(data.error);
    await doFiche(ficheId);
  } catch (error) {
    alert('Possession impossible : ' + error.message);
    li.style.pointerEvents = '';
  }
}
async function addWorkManual() {
  const input = $('in-new-work');
  if (!input || !ficheId) return;
  let title = input.value.trim();
  if (!title) { $('work-status').textContent = 'Indiquez un titre d’œuvre.'; return; }
  let year = '';
  const match = title.match(/[,;]\\s*((?:18|19|20)\\d{2})\\s*$/);
  if (match) { year = match[1]; title = title.slice(0, match.index).trim(); }
  const button = $('btn-add-work');
  button.disabled = true;
  $('work-status').textContent = 'Ajout en cours…';
  try {
    const response = await localFetch('/api/works', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: ficheId, title, year })
    });
    const data = await response.json();
    if (data.error) throw new Error(data.error);
    input.value = '';
    await doFiche(ficheId);
  } catch (error) {
    $('work-status').textContent = 'Ajout impossible : ' + error.message;
  } finally {
    button.disabled = false;
  }
}
async function addAuthorManual() {
  const first = $('add-first').value.trim();
  const last = $('add-last').value.trim();
  const status = $('add-author-status');
  if (!first && !last) { status.textContent = 'Indiquez au moins un prénom ou un nom.'; return; }
  const button = $('add-author');
  button.disabled = true;
  status.textContent = 'Ajout en cours…';
  try {
    const response = await localFetch('/api/authors', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ first, last, natQid: $('add-pays').value })
    });
    const data = await response.json();
    if (data.error) throw new Error(data.error);
    $('add-first').value = '';
    $('add-last').value = '';
    $('add-pays').value = '';
    status.textContent = 'Auteur ajouté au stockage personnel local.';
    doBase.lastSig = null;
    doBase.lastHtml = null;
    await doBase(0, true);
  } catch (error) {
    status.textContent = 'Ajout impossible : ' + error.message;
  } finally {
    button.disabled = false;
  }
}
async function loadAddCountries() {
  try {
    const data = await (await fetch('/api/countries')).json();
    const select = $('add-pays');
    for (const country of data.pays || []) {
      const option = document.createElement('option');
      option.value = country.q;
      option.textContent = country.name;
      select.appendChild(option);
    }
  } catch (error) {
    $('add-author-status').textContent = 'Nationalités indisponibles : ' + error.message;
  }
}
async function invalidateAuthor() {
  const raison = $('invalid-raison').value.trim();
  const erreur = $('invalid-erreur').value.trim();
  const analyse = $('invalid-analyse').value.trim();
  if (!raison || !erreur || !analyse) { alert('Veuillez répondre aux trois questions : motif, erreur commise et correction.'); return; }
  if (!confirm('Invalider cet auteur et publier cette invalidation avec son analyse ?')) return;
  try {
    const d = await (await localFetch('/api/invalidate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: ficheId, raison, erreur, analyse }) })).json();
    if (d.error) { alert(d.error); return; }
    alert(d.published ? 'Invalidation enregistrée et publiée.' : 'Invalidation enregistrée localement. Ajoutez un jeton pour la publier.');
    doBase.lastSig = null;
    doBase.lastHtml = null;
    doBase(0, true);
    doInvalidations();
  } catch (e) { alert('Invalidation impossible : ' + e.message); }
}
async function doInvalidations() {
  try {
    const d = await (await fetch('/api/invalidations')).json();
    if (d.error) { $('invalidres').innerHTML = '<p style="color:#a33">' + escHtml(d.error) + '</p>'; return; }
    const list = d.invalidations || [];
    if (!list.length) { $('invalidres').innerHTML = '<p class="muted">Aucune invalidation enregistrée.</p>'; return; }
    $('invalidres').innerHTML = list.map(x => '<div class="invalid-entry"><b>' + escHtml(x.nom || x.auteur || 'Auteur') + '</b> <span class="badge">' + escHtml(x.statut || 'a-analyser') + '</span>' +
      '<div style="margin-top:6px"><b>Pourquoi ?</b> ' + escHtml(x.raison || x.pourquoi || '') + '</div>' +
      '<div style="margin-top:6px"><b>Erreur commise :</b> ' + escHtml(x.erreurCommise || x.erreur || '') + '</div>' +
      '<div style="margin-top:6px"><b>Analyse :</b> ' + escHtml(x.analyse || '') + '</div>' +
      '<div class="muted" style="margin-top:6px">Correction : ' + escHtml(x.correction || '') + ' · Catégorie : ' + escHtml(x.categorie || 'autre') + '</div></div>').join('');
  } catch (e) { $('invalidres').innerHTML = '<p style="color:#a33">Analyse impossible : ' + escHtml(e.message) + '</p>'; }
}
$('add-author').addEventListener('click', addAuthorManual);
for (const id of ['add-first', 'add-last']) $(id).addEventListener('keydown', event => { if (event.key === 'Enter') addAuthorManual(); });
loadAddCountries();
$('bbtn').addEventListener('click', () => { doBase.lastSig = null; doBase(0, true); });
$('brefresh').addEventListener('click', () => { doBase.lastSig = null; doBase(bOffset, true); });
$('bstatut').addEventListener('change', () => { doBase.lastSig = null; doBase(0, true); });
$('bperiode').addEventListener('change', () => { doBase.lastSig = null; doBase(0, true); });
$('bpays').addEventListener('change', () => { doBase.lastSig = null; doBase(0, true); });
$('bq').addEventListener('keydown', (e) => { if (e.key === 'Enter') doBase(0, true); });
$('binvalidations').addEventListener('click', doInvalidations);
bindRevueListEvents();
$('rsearch').addEventListener('click', () => doRevues(false));
$('rfresh').addEventListener('click', () => doRevues(true));
$('rquery').addEventListener('keydown', (e) => { if (e.key === 'Enter') doRevues(false); });
setInterval(() => { if (baseTabActive && !ficheId) doBase(bOffset, true); }, 30000);
async function refreshEtat() {
  try {
    const d = await (await fetch('/api/etat')).json();
    if (d.error) return;
    $('e-auteurs').textContent = d.auteurs == null ? '—' : d.auteurs;
    $('e-oeuvres').textContent = d.oeuvresPoetiques == null ? '—' : d.oeuvresPoetiques;
    $('e-oeuvres-inconnues').textContent = d.oeuvresInconnues == null ? '—' : d.oeuvresInconnues;
    $('attente').textContent = 'File locale (' + (d.queueFile || '~/.laniakeon/attente.json') + ') : ' + (d.enAttente || 0) + ' candidat(s) sauvegardé(s), ' + (d.certifiesAttente || 0) + ' certifié(s) à intégrer';
  } catch (e) {}
}
refreshEtat();
setInterval(refreshEtat, 30000);
function render(s) {
  cur = s;
  const m = $('maj');
  m.style.display = '';
  const mi = s.majInfo;
  if (mi && mi.version) {
    const d = new Date(mi.at);
    m.textContent = 'V' + mi.version + ' · ' + d.toLocaleDateString('fr-FR') + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    m.className = 'badge ok';
  } else { m.textContent = 'V' + (s.version || '?') + ' · —'; m.className = 'badge'; }
  const bv = $('basever');
  bv.style.display = '';
  if (s.baseVersion) {
    let t = 'Base v' + s.baseVersion;
    if (s.basePublishedAt) { const bd = new Date(s.basePublishedAt); t += ' · ' + bd.toLocaleDateString('fr-FR') + ' ' + bd.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }); }
    bv.textContent = t; bv.className = 'badge ok';
  } else { bv.textContent = 'Base v—'; bv.className = 'badge'; }
  $('token').textContent = s.token ? (s.tokenSource === 'fichier' ? 'détecté (enregistré ici)' : 'détecté (variable GH_TOKEN)') : 'absent';
  $('token').className = 'badge ' + (s.token ? 'ok' : 'warn');
  $('tokenRow').style.display = (s.token && !tokManage) ? 'none' : '';
  $('tokforget').style.display = s.token ? '' : 'none';
  $('etat').textContent = s.running ? 'traitement en cours…' : (s.exitCode === 0 ? 'terminé' : (s.exitCode == null ? 'au repos' : 'arrêté (code ' + s.exitCode + ')'));
  $('etat').className = 'badge ' + (s.running ? 'warn' : 'ok');
  $('go').disabled = (s.running && s.job === 'recherche') || s.queued;
  $('stop').style.display = s.running ? '' : 'none';
  $('barfill').style.width = s.progress + '%';
  $('pct').textContent = s.total ? s.done + ' / ' + s.total + ' auteurs (' + s.progress + ' %)' : '';
  $('s-cert').textContent = s.certified || '—';
  $('s-rem').textContent = s.removed || '—';
  $('s-unc').textContent = s.unverified || '—';
  $('research-log').textContent = (s.researchLog || []).join(NEWLINE);
  $('agent-log').textContent = (s.agentLog || []).join(NEWLINE);
  $('research-log').scrollTop = $('research-log').scrollHeight;
  $('agent-log').scrollTop = $('agent-log').scrollHeight;
}
$('logcopy').addEventListener('click', () => {
  const b = $('logcopy');
  const done = () => { b.textContent = '✅ Copié'; setTimeout(() => { b.textContent = '📋 Copier'; }, 1500); };
  const txt = '--- CHERCHEUR ---' + NEWLINE + $('research-log').textContent + NEWLINE + '--- CERTIFICATEUR / ENRICHISSEMENT ---' + NEWLINE + $('agent-log').textContent;
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(done, () => { fallbackCopy(txt); done(); });
  else { fallbackCopy(txt); done(); }
});
function fallbackCopy(txt) {
  const ta = document.createElement('textarea');
  ta.value = txt; ta.style.position = 'fixed'; ta.style.opacity = '0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); } catch (e) {}
  document.body.removeChild(ta);
}
$('go').addEventListener('click', () => {
  localFetch('/start', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
    recherche: true, decouvrir: true, push: true, autoIntegrate: true, revues: true
  })}).then(r => r.json()).then(d => { if (d.error) alert(d.error); if (cur) render(cur); });
});
$('stop').addEventListener('click', () => { localFetch('/stop', { method: 'POST' }); });
$('toksave').addEventListener('click', async () => {
  const t = $('tokin').value.trim();
  if (!t) { alert('Collez d’abord votre jeton.'); return; }
  try {
    const d = await (await localFetch('/set-token', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: t }) })).json();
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
    const d = await (await localFetch('/test-token', { method: 'POST' })).json();
    el.textContent = d.msg || (d.ok ? '✅ Jeton valide.' : '❌ Jeton refusé.');
  } catch (e) { el.textContent = '⚠️ Test impossible : ' + e.message; }
});
$('tokin').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('toksave').click(); });
$('tokmanage').addEventListener('click', (e) => { e.preventDefault(); tokManage = !tokManage; if (cur) render(cur); });
$('tokforget').addEventListener('click', async () => {
  if (!confirm('Effacer le jeton enregistré sur cet ordinateur ?')) return;
  try { await localFetch('/forget-token', { method: 'POST' }); } catch (err) {}
  tokManage = true;
  if (cur) render(cur);
});
const es = new EventSource('/events');
es.onmessage = (e) => { const d = JSON.parse(e.data); if (d.state) render(d.state); };
fetch('/state').then(r => r.json()).then(render);
</script></body></html>`;
