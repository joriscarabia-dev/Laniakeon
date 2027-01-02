#!/usr/bin/env node
/*
 * Certificateur de bureau — « Poètes du XXe siècle »
 * Compagnon de l'APK : certification et tri massifs des œuvres, sur un vrai ordinateur.
 * Sans dépendance : Node.js 18+ uniquement. Les genres sont lus dans les notices institutionnelles.
 *
 * Usage :
 *   GH_TOKEN=ghp_xxxx node certificateur.js --push
 *   node certificateur.js --download --out base-certifie.json --limit 200
 * Voir README.md pour le détail.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const APP_VER = (() => { try { return (fs.readFileSync(path.join(__dirname, 'VERSION'), 'utf8') || '').trim() || '0'; } catch (e) { return '0'; } })();
const { integrationDecision, quickAuthorDecision, secondControl, secondAuthor, analyzeInvalidation, hasReliableWorkCert, manualAdminAuthorDecision, RELIABLE_CERTS, USER_CERTS } = require('./controleur');
const { runParallelResearch, integrateCertified, markIntegratedEntries, finalizeIntegration, keyOf, DEFAULT_QUEUE_FILE, queueStats, mergeRemovalsData, certificationState, isCertifiedQueueEntry, loadQueue, saveQueue } = require('./pipeline');
const { getWorkPeriod, getWorkYear, syncWorkYears, countCertifiedByPeriod } = require('./periods');
const { extractDeweyCodes, isFrenchLiteratureDewey, parseViafAuthor, parseBnfAuthor, parseLocAuthor, authorityProof, authorityText, authorityEvidence } = require('./authorites');
const { runWithLogChannel, installLogProtocol } = require('./log-channel');
const { fetchWikidataRevues, filterRevues } = require('./revues');
installLogProtocol();

/* ================= Règles de classification (portées de l'APK, identiques) ================= */

const JUNK_WORK_RE = /^(gallica|wikisource|wikimedia commons|commons|internet archive|archive\.org|google books|google livres|bnf|b\.n\.f\.|data\.bnf\.fr|catalogue\.bnf\.fr|ark:|notice|lire en ligne|en ligne|texte intégral|pdf|epub|télécharger|voir en ligne|document numérique)$/i;
const JUNK_WORK_HINT_RE = /lire en ligne|sur gallica|sur wikisource|ark:\/12148|https?:\/\/|\bwww\.|consulté le|\bISBN\b/i;
const REF_SOURCE_RE = /(b[ée]n[ée]zit|grove art|base l[ée]onore|l[ée]onore|kunstindeks|british museum|mus[ée]e d'orsay|mus[ée]e du louvre|mus[ée]e rodin|dictionnaire (critique|biographique|des peintres|des sculpteurs|des auteurs)|encyclop[eé]die|idref|worldcat|viaf|isni\b|biblioth[èe]que nationale|base de donn[ée]es|archives nationales|site officiel|dictionnaire amandel|deutsche biographie|dictionary of|slub|sudoc|worldcat|opus musicum|rilm|grove dictionary|treccani|universalis|enc[yi]clop[eéè]dia|enciklop|encyklop|brockhaus|\bleksikon\b|britannica)/i;
const SCULPT_MEDIUM_RE = /(\bstatue\b|\bstatues\b|\bbronze\b|\bmarbre\b|\bpl[âa]tre\b|\bbuste\b|\bbas-relief\b|\bm[ée]daillon\b|\bfresque\b|\baquarelle\b|\bdesin\b|\bdessin\b|\bgravure\b|\bpeinture\b|\bterracotta\b|\bpierre de\b|\bbois polychrome\b)/i;
const MUSIC_TITLE_RE = /(concerto|symphonie|sonate|sonatine|ouverture\s|overture|\bmesse\b|requiem|op[ée]ra\b|quatuor|quintette|trio pour|pr[ée]lude|fugue\b|toccata|passacaille|rhapsodie|s[ée]r[ée]nade|divertimento|concertino|oratorio|cantate|nocturne pour|impromptu|bagatelle|intermezzo|po[èe]me symphonique|suite pour|variations pour|chanson pour|concert pour)/i;
const PROSE_TITLE_RE = /(compte-rendu|compte rendu|\brevue\b|bulletin|discours de|rapport sur|notice sur|note sur|[ée]loge de|hommage [àa]|pendant le si[èe]ge|souvenirs de|[ée]tude sur|essai sur|tombeau de|[àa] la m[ée]moire de)/i;
const NONPOETRY_TITLE_RE = /(math[ée]matiques|\bmaths?\b|terminale|1re g[ée]n[ée]rale|2nde|grand oral|physique-chimie|\bsvt\b|livre scolaire|manuel scolaire|exercices? de|corrig[ée]s? de|concours de|dissertation|monographie de|m[ée]moire de|th[èe]se de|th[èe]se pour|cours de|m[ée]thodologie|annales du|nouveau bac|bac 20|baccalaur[ée]at|[ée]preuve de)/i;
const WORK_POETRY_RE = /(po[eè]me|po[eé]sie|po[eé]tique|poetic|poetry|lyrisme|lyric|recueil|sonnet|élégie|elegy|alexandrin|\bvers\b)/i;
/* Marqueurs [ée]vidents de traité, cours ou manuel (pas un recueil) — suppression directe.
   Les autres sujets (musique, droit, m[ée]decine…) ne comptent qu'en double signal avec la BnF. */
const TREATISE_TITLE_RE = /(\btrait[ée] de\b|\btrait[ée] pour\b|\bcours\b|\bmanuel de\b|\bpr[ée]cis de\b|\binitiation [àa]\b|\benseignement\b|grammaire|orthographe|conjugaison|p[ée]dagogie|comptabilit[ée]|st[ée]nographie|\bvocabulaire\b)/i;
/* Sujets non littéraires : ne servent qu'avec un verdict BnF (imprim[ée] hors genre po[ée]tique). */
const SUBJECT_HINT_RE = /(musique|musical|\bdroit\b|l[ée]gislation|jurisprudence|m[ée]decine|chirurgie|hygi[èe]ne|pathologie|agriculture|viticulture|\bcommerce\b|industrie|chimie|botanique|zoologie|g[ée]ologie|g[ée]ographie|statistique|[ée]conomie|\bfinances?\b|\bmilitaire\b|tactique|artillerie|[ée]ducation)/i;
const WORK_PROSE_RE = /(essai|essay|roman|novel|nouvelle|novella|short story|conte|tale|récit|thé[âa]tre|play|drame|com[ée]die|trag[ée]die|mystère|vaudeville|pi[èe]ce|lettre|letters|correspondance|épistolaire|article|discours|speech|conférence|journal\b|mémoires|memoir|autobiograph|diary|sc[ée]nario|screenplay|op[ée]ra|chanson|song|traduction|translation|chronique|pamphlet|entretien|interview|dictionnaire|encyclop[ée]die|anthologie)/i;
/* Théâtre : l'application inclut les œuvres de théâtre — une pièce n'est jamais retirée
   par le double signal BnF + LLM (elle reste « à vérifier », l'utilisateur garde la main). */
const THEATRE_RE = /(pi[èe]ce|\bactes?\b|drame|com[ée]die|trag[ée]die|th[ée][aâ]tre|dialogue|monologue|farce|op[ée]rette|vaudeville|\bsc[èe]ne\b)/i;

function isPoetryWork(w) {
  const t = String(w || '');
  if (!t) return false;
  if (JUNK_WORK_RE.test(t) || JUNK_WORK_HINT_RE.test(t) || REF_SOURCE_RE.test(t) || SCULPT_MEDIUM_RE.test(t)) return false;
  if (/symphonique/i.test(t)) return false;
  if (MUSIC_TITLE_RE.test(t) && !WORK_POETRY_RE.test(t)) return false;
  if (/\bromans?\b/i.test(t) && !WORK_POETRY_RE.test(t)) return false;
  if (PROSE_TITLE_RE.test(t) && !WORK_POETRY_RE.test(t)) return false;
  if (TREATISE_TITLE_RE.test(t) && !WORK_POETRY_RE.test(t)) return false;
  if (NONPOETRY_TITLE_RE.test(t) && !WORK_POETRY_RE.test(t)) return false;
  return true;
}

function workSignals(labels) {
  const parts = (labels || []).filter(Boolean).map(l => String(l).toLowerCase())
    .filter(l => l !== 'version, édition ou traduction' && l !== 'version, edition ou traduction');
  const t = parts.join(' ');
  return { poetic: WORK_POETRY_RE.test(t), prose: WORK_PROSE_RE.test(t) };
}

function workVerdict(labels) {
  const signals = workSignals(labels);
  if (signals.poetic && signals.prose) return 'neutral';
  if (signals.poetic) return 'poetic';
  if (signals.prose) return 'prose';
  return 'neutral';
}

function normWorkKey(s) {
  return String(s || '').toLowerCase().replace(/\u0153/g, 'oe').replace(/\u0152/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(le|la|les|l|un|une|du|de la|des|d) /, '');
}

function certificationStats(authors, previousCerts, globalAuthors, globalPreviousCerts) {
  const previous = previousCerts || new Map();
  const globalPrevious = globalPreviousCerts || previous;
  const countCertified = (cert, author) => Object.entries(cert || {}).filter(([key, value]) => hasReliableWorkCert(author, { [key]: value }) || USER_CERTS.has(value)).length;
  const summarize = (list, previousMap) => {
    const totalWorks = list.reduce((sum, a) => sum + (a.works || []).length, 0);
    const certifiedWorks = list.reduce((sum, a) => sum + countCertified(a.workCert, a), 0);
    const previousCertifiedWorks = list.reduce((sum, a) => sum + countCertified(previousMap.get(a), a), 0);
    const rate = count => totalWorks > 0 ? (count / totalWorks * 100).toFixed(1) : '0.0';
    return {
      totalWorks,
      certifiedWorks,
      previousCertifiedWorks,
      certificationRate: rate(certifiedWorks),
      previousRate: rate(previousCertifiedWorks),
      rateEvolution: totalWorks > 0 ? ((certifiedWorks - previousCertifiedWorks) / totalWorks * 100).toFixed(1) : '0.0',
      globalRate: rate(certifiedWorks),
      globalRateEvolution: totalWorks > 0 ? ((certifiedWorks - previousCertifiedWorks) / totalWorks * 100).toFixed(1) : '0.0'
    };
  };
  const current = summarize(authors || [], previous);
  const global = summarize(globalAuthors || authors || [], globalPrevious);
  return Object.assign(current, { globalRate: global.certificationRate, globalRateEvolution: global.rateEvolution });
}

function authorName(a) { return [a.first, a.last].filter(Boolean).join(' ') || a.fullName || '—'; }

function normNameKey(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, '');
}

/* ===== Réparation de la base : noms, dates, doublons (anti-incohérences) ===== */

function sanitizeName(s) {
  let t = String(s || '');
  if (!t) return t;
  t = t.trim().replace(/\s+/g, ' ');
  if (t.length > 2) {
    const q = /^['"\u00ab\u2039](.*)['"\u00bb\u203a]$/.exec(t);
    if (q && q[1].trim()) t = q[1].trim();
  }
  t = t.replace(/'\s+/g, "'");
  t = t.replace(/[\s.,;:]+$/, '');
  return t.trim();
}

/* Même mot unique différant de 1-2 lettres (typo) : « Gustage Fayet » ≡ « Gustave Fayet »,
 * « Jean Letellier » ≡ « Jean Latellier » — même nombre de mots, un seul mot changé, longueur ≥ 14. */
function nearDupKeys(k1, k2) {
  if (!k1 || !k2 || k1 === k2) return false;
  const w1 = k1.split(' '), w2 = k2.split(' ');
  if (w1.length !== w2.length || w1.length < 2) return false;
  let diffWords = 0, diff = 0;
  for (let i = 0; i < w1.length; i++) {
    if (w1[i] === w2[i]) continue;
    if (w1[i].length !== w2[i].length || w1[i].length < 3) return false;
    diffWords++;
    if (diffWords > 1) return false;
    for (let j = 0; j < w1[i].length; j++) if (w1[i][j] !== w2[i][j]) diff++;
    if (diff > 2) return false;
  }
  return diffWords === 1 && diff >= 1 && Math.min(k1.length, k2.length) >= 14;
}

function repairBase(base) {
  const authors = base.authors || [];
  const rep = { noms: 0, dates: 0, doublonsAuteurs: 0, doublonsOeuvres: 0 };
  for (const a of authors) {
    for (const f of ['fullName', 'first', 'last']) {
      if (a[f]) {
        const clean = sanitizeName(a[f]);
        if (clean && clean !== a[f]) { a[f] = clean; rep.noms++; }
      }
    }
    const b = parseInt(a.birth, 10), d = parseInt(a.death, 10);
    if (!isNaN(b) && !isNaN(d) && b > d) { delete a.death; rep.dates++; }
    const owned = [].concat(a.owned || []);
    const manual = new Set([].concat(a.manualWorks || []));
    const seenKeys = new Set();
    const kept = [];
    for (const w of (a.works || [])) {
      const k = normWorkKey(w) || String(w).toLowerCase().trim();
      if (!owned.some(o => normWorkKey(o) === k) && !manual.has(w) && seenKeys.has(k)) { rep.doublonsOeuvres++; continue; }
      seenKeys.add(k);
      kept.push(w);
    }
    if (kept.length !== (a.works || []).length) a.works = kept;
    /* Variants du même titre (« Païenne », « Païenne (édition imprimée) », « Païenne (première édition) ») :
     * regroupement par titre nettoyé (parenthèses retirées), le titre le plus court est gardé,
     * les verdicts et années des variantes retirées sont transférés ; œuvres possédées/manuelles protégées. */
    {
      const items = [];
      for (const w of (a.works || [])) {
        const wKey = normWorkKey(w) || String(w).toLowerCase().trim();
        const prot = owned.some(o => normWorkKey(o) === wKey) || manual.has(w);
        let vk = normWorkKey(String(w).replace(/\([^)]*\)/g, ' ')) || wKey;
        if (vk) {
          const ak = normWorkKey(authorName(a));
          if (ak && vk.indexOf(ak + ' ') === 0) vk = vk.slice(ak.length + 1).trim() || vk;
          if (ak && vk.endsWith(' de ' + ak)) vk = vk.slice(0, -(ak.length + 4)).trim() || vk;
          vk = vk.replace(/ (edition originale|edition imprimee|premiere edition|premiere)$/g, '')
                 .replace(/ (roman|romans|nouvelle|nouvelles|contes|poeme|poemes|poesie|poesies|chansons)$/g, '')
                 .replace(/ suivi .*$/, '').trim();
          const sec = /^(.{6,}?) i{1,3}v{0,2}( i{1,3}v{0,2})* .*$/.exec(vk);
          if (sec) vk = sec[1].trim();
          vk = vk || wKey;
        }
        /* Clés candidates « raccourcies » : « X, Éditeur, ANNÉE » → X, « X, Ville, Éditeur, ANNÉE » → X,
         * « X, 1894-1918 » → X. Une clé candidate ne vaut que si une autre œuvre l'utilise déjà. */
        const cands = [];
        if (!prot && vk) {
          const ws = vk.split(' ');
          const n = ws.length;
          if (n >= 3 && /^\d{4}$/.test(ws[n - 1])) {
            if (n >= 4 && /^[a-z]+$/.test(ws[n - 2]) && /^[a-z]+$/.test(ws[n - 3])) cands.push(ws.slice(0, n - 3).join(' '));
            if (/^[a-z]+$/.test(ws[n - 2]) || /^\d{4}$/.test(ws[n - 2])) cands.push(ws.slice(0, n - 2).join(' '));
            cands.push(ws.slice(0, n - 1).join(' '));
          }
        }
        items.push({ w, prot, vk, cands });
      }
      const groupRep = new Map(), groupSrc = new Map(), candIndex = new Map(), itemKey = new Map();
      const order = items.map((it, i) => i).filter(i => !items[i].prot && items[i].vk).sort((x, y) => items[x].vk.length - items[y].vk.length);
      for (const i of order) {
        const it = items[i];
        let k = it.vk;
        if (!groupRep.has(k)) {
          for (const c of it.cands) if (groupRep.has(c)) { k = c; break; }
          if (!groupRep.has(k)) for (const c of it.cands) if (candIndex.has(c)) { k = candIndex.get(c); break; }
        }
        itemKey.set(i, k);
        if (groupRep.has(k)) {
          rep.doublonsOeuvres++;
          groupSrc.get(k).push(it.w);
          if (it.w.length < groupRep.get(k).length) groupRep.set(k, it.w);
        } else {
          groupRep.set(k, it.w);
          groupSrc.set(k, [it.w]);
        }
        for (const c of it.cands) if (!candIndex.has(c)) candIndex.set(c, k);
      }
      const merged = [];
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        const k = itemKey.get(i);
        if (it.prot || !k) { merged.push(it.w); continue; }
        const r = groupRep.get(k);
        if (merged.indexOf(r) < 0) merged.push(r);
      }
      if (merged.length !== (a.works || []).length) {
        for (const [vk, c] of groupRep) {
          const ck = normWorkKey(c) || String(c).toLowerCase();
          for (const s of groupSrc.get(vk)) {
            if (s === c) continue;
            const sk = normWorkKey(s) || String(s).toLowerCase();
            if (a.workCert && a.workCert[sk] && !a.workCert[ck]) a.workCert[ck] = a.workCert[sk];
            if (a.workYears && a.workYears[s] && !a.workYears[c]) a.workYears[c] = a.workYears[s];
          }
        }
        a.works = merged;
      }
    }
    /* Regroupement flou des typos (nearDupKeys) : le titre le plus court est gardé,
     * les verdicts et années des variantes retirées sont transférés ; œuvres possédées/manuelles protégées. */
    {
      const protK = new Set([].concat(a.owned || []).map(o => normWorkKey(o) || String(o).toLowerCase().trim()));
      const groups = [];
      for (const w of (a.works || [])) {
        const k = normWorkKey(w) || String(w).toLowerCase().trim();
        const prot = protK.has(k) || manual.has(w);
        let g = null;
        if (!prot) {
          for (const gr of groups) {
            if (gr.prot) continue;
            let hit = false;
            for (const kk of gr.keys) { if (nearDupKeys(kk, k)) { hit = true; break; } }
            if (hit) { g = gr; break; }
          }
        }
        if (g) { g.reps.push(w); g.keys.add(k); rep.doublonsOeuvres++; }
        else groups.push({ reps: [w], keys: new Set([k]), prot });
      }
      if (groups.length !== (a.works || []).length) {
        const fuzz = [];
        for (const gr of groups) {
          let best = gr.reps[0];
          for (const r of gr.reps) if (r.length < best.length) best = r;
          if (gr.reps.length > 1) {
            const bk = normWorkKey(best) || String(best).toLowerCase();
            for (const s of gr.reps) {
              if (s === best) continue;
              const sk = normWorkKey(s) || String(s).toLowerCase();
              if (a.workCert && a.workCert[sk] && !a.workCert[bk]) a.workCert[bk] = a.workCert[sk];
              if (a.workYears && a.workYears[s] && !a.workYears[best]) a.workYears[best] = a.workYears[s];
            }
          }
          fuzz.push(best);
        }
        a.works = fuzz;
      }
    }
  }
  const byName = new Map();
  const merged = [];
  for (const a of authors) {
    const k = normNameKey(a.fullName || authorName(a));
    if (!k) { merged.push(a); continue; }
    const prev = byName.get(k);
    if (!prev) { byName.set(k, a); merged.push(a); continue; }
    rep.doublonsAuteurs++;
    const rich = ((a.works || []).length + Object.keys(a.workCert || {}).length + (a.bio ? 5 : 0)) >= ((prev.works || []).length + Object.keys(prev.workCert || {}).length + (prev.bio ? 5 : 0)) ? a : prev;
    const poor = rich === a ? prev : a;
    const ws = [].concat(poor.works || []);
    for (const w of ws) if ((rich.works || []).indexOf(w) < 0) (rich.works = rich.works || []).push(w);
    rich.workCert = Object.assign({}, poor.workCert || {}, rich.workCert || {});
    rich.workCertTrace = Object.assign({}, poor.workCertTrace || {}, rich.workCertTrace || {});
    rich.workYears = Object.assign({}, poor.workYears || {}, rich.workYears || {});
    rich.owned = [].concat(rich.owned || [], poor.owned || []);
    rich.manualWorks = [].concat(rich.manualWorks || [], poor.manualWorks || []);
    if (!rich.authorCert && poor.authorCert) rich.authorCert = poor.authorCert;
    if (!rich.wikidataId && poor.wikidataId) rich.wikidataId = poor.wikidataId;
    if (!rich.bnfArk && poor.bnfArk) rich.bnfArk = poor.bnfArk;
    if (!rich.imageUrl && poor.imageUrl) rich.imageUrl = poor.imageUrl;
    if (!rich.bio && poor.bio) rich.bio = poor.bio;
    if (!rich.wikiUrl && poor.wikiUrl) rich.wikiUrl = poor.wikiUrl;
    if (!rich.birth && poor.birth) rich.birth = poor.birth;
    if (!rich.death && poor.death) rich.death = poor.death;
    if (!rich.description && poor.description) rich.description = poor.description;
    if (rich !== prev) {
      const index = merged.indexOf(prev);
      if (index >= 0) merged[index] = rich;
      byName.set(k, rich);
    }
  }
  if (merged.length !== authors.length) base.authors = merged;
  return rep;
}

/* Pages Wikipédia interdites comme référence d'auteur : listes, portails, catégories,
 * pages de projet, homonymies… Un lien vers ces pages signifie que la recherche s'est trompée. */
function isBadWikiPage(urlOrTitle) {
  let t = String(urlOrTitle || '');
  try { t = decodeURIComponent(t); } catch (e) { /* décodage impossible */ }
  t = t.replace(/^https?:\/\/[a-z-]+\.wikipedia\.org\/wiki\//i, '').replace(/_/g, ' ').trim();
  return /^(liste|list[ :]|list of|portail|portal|projet|project|cat[ée]gorie|category|mod[èe]le|template|wikip[ée]dia|wikipedia[ :]|sp[ée]cial|special|aide|help|discussion|talk)[ _:]|^(liste|list of|portail|portal|cat[ée]gorie|category|wikip[ée]dia|sp[ée]cial)\b/i.test(t);
}

const BAD_WIKI_BIO_RE = /^(cette page|voici une liste|cet article (recense|dresse|présente)|ceci est une liste|liste de|list of)/i;

function sanitizeWikiLinks(base) {
  let fixed = 0;
  for (const a of (base.authors || [])) {
    const bad = (a.wikiTitle && isBadWikiPage(a.wikiTitle)) || (a.wikiUrl && isBadWikiPage(a.wikiUrl));
    if (!bad) continue;
    if (a.bio && BAD_WIKI_BIO_RE.test(a.bio)) delete a.bio;
    delete a.wikiTitle;
    delete a.wikiUrl;
    fixed++;
  }
  return fixed;
}

/* ================= Réseau : Wikidata SPARQL ================= */

let activeFetchSignal = null;
function setActiveFetchSignal(signal) { activeFetchSignal = signal || null; }
function fetchAborted() { return !!(activeFetchSignal && activeFetchSignal.aborted); }
const sleep = ms => new Promise(resolve => {
  const signal = activeFetchSignal;
  if (signal && signal.aborted) { resolve(); return; }
  let timer = null;
  const finish = () => {
    if (timer) clearTimeout(timer);
    if (signal) signal.removeEventListener('abort', finish);
    resolve();
  };
  timer = setTimeout(finish, ms);
  if (signal) signal.addEventListener('abort', finish, { once: true });
});

const FETCH_TIMEOUT = 20000;
const DOWNLOAD_TIMEOUT = 10000;
async function fetchTO(url, opts) {
  const c = new AbortController();
  const timeout = opts && opts.timeout || FETCH_TIMEOUT;
  const fetchOpts = Object.assign({}, opts || {});
  delete fetchOpts.timeout;
  delete fetchOpts.signal;
  const external = opts && opts.signal || activeFetchSignal;
  const abort = () => c.abort();
  if (external) {
    if (external.aborted) abort();
    else external.addEventListener('abort', abort, { once: true });
  }
  const t = setTimeout(() => c.abort(), timeout);
  try { return await fetch(url, Object.assign({}, fetchOpts, { signal: c.signal })); }
  finally {
    clearTimeout(t);
    if (external) external.removeEventListener('abort', abort);
  }
}

async function responseText(res, timeout) {
  let timer;
  let onAbort = null;
  const signal = activeFetchSignal;
  const delay = timeout || FETCH_TIMEOUT;
  const cancel = () => {
    try {
      if (res.body && typeof res.body.cancel === 'function') Promise.resolve(res.body.cancel()).catch(() => {});
    } catch (e) {}
  };
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      cancel();
      reject(new Error('délai de lecture dépassé (' + delay + ' ms)'));
    }, delay);
  });
  const abortPromise = signal ? new Promise((_, reject) => {
    onAbort = () => { cancel(); reject(new Error('arrêt demandé')); };
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  }) : null;
  try {
    const pending = [res.text(), timeoutPromise];
    if (abortPromise) pending.push(abortPromise);
    return await Promise.race(pending);
  } finally {
    clearTimeout(timer);
    if (signal && onAbort) signal.removeEventListener('abort', onAbort);
  }
}

async function responseJSON(res, timeout) {
  return JSON.parse(await responseText(res, timeout));
}
async function discardResponse(res) {
  try {
    if (res.body && typeof res.body.cancel === 'function') await res.body.cancel();
  } catch (e) {}
}

const sourcePace = new Map();
const inflightRequests = new Map();

function sourceKey(url, which) {
  try { return new URL(url).host; } catch (e) { return which || 'default'; }
}
function baseGap(which) {
  return which === 'ol' || which === 'gb' ? 800 : 250;
}
function paceFor(url, which) {
  const key = sourceKey(url, which);
  if (!sourcePace.has(key)) sourcePace.set(key, { last: 0, gap: baseGap(which), tail: Promise.resolve() });
  return sourcePace.get(key);
}
function scheduleSource(url, which, task) {
  const pace = paceFor(url, which);
  const run = pace.tail.then(async () => {
    const gap = Date.now() - pace.last;
    if (gap < pace.gap) await sleep(pace.gap - gap);
    pace.last = Date.now();
    return task();
  });
  pace.tail = run.then(() => undefined, () => undefined);
  return run;
}
function dedupeRequest(key, task) {
  if (inflightRequests.has(key)) return inflightRequests.get(key);
  const pending = Promise.resolve().then(task);
  inflightRequests.set(key, pending);
  const clear = () => {
    if (inflightRequests.get(key) === pending) inflightRequests.delete(key);
  };
  pending.then(clear, clear);
  return pending;
}
function retryAfter(res, fallback) {
  const value = res && res.headers && res.headers.get ? res.headers.get('retry-after') : null;
  const seconds = parseInt(value, 10);
  return isFinite(seconds) && seconds > 0 ? Math.min(seconds * 1000, 60000) : fallback;
}

async function apiJSON(url) {
  return dedupeRequest('json|' + url, () => apiJSONRequest(url));
}
async function apiJSONRequest(url) {
  const pace = paceFor(url);
  for (let attempt = 0; attempt < 5; attempt++) {
    let result;
    try {
      result = await scheduleSource(url, null, async () => {
        const res = await fetchTO(url, { headers: { 'User-Agent': 'Laniakeon-Certificateur/1.0 (poesie-xxe)' } });
        if (res.status === 429) pace.gap = Math.min(Math.max(pace.gap * 2, 1000), 4000);
        if (!res.ok) { await discardResponse(res); return { res }; }
        try { return { res, data: await responseJSON(res) }; } catch (e) { return { res, error: e }; }
      });
    } catch (e) {
      if (fetchAborted() || attempt === 4) throw e;
      await sleep(1500 * (attempt + 1));
      continue;
    }
    const res = result.res;
    if (result.error) throw result.error;
    if (res.status === 429) {
      const wait = retryAfter(res, 8000 * (attempt + 1));
      process.stderr.write(' Wikidata/serveur : trop de requ\u00eates, nouvelle tentative dans ' + Math.round(wait / 1000) + ' s\u2026');
      await sleep(wait);
      continue;
    }
    if (!res.ok) throw new Error('HTTP ' + res.status + ' — ' + url.slice(0, 90));
    pace.gap = Math.max(250, pace.gap - 125);
    return result.data;
  }
  throw new Error('API indisponible apr\u00e8s 5 essais (service surcharg\u00e9) — reprise au prochain passage');
}

function normalizeWikidataQid(value) {
  const qid = String(value || '').split('/').pop().toUpperCase();
  return /^Q\d+$/.test(qid) ? qid : '';
}

function parseWikidataWorksRows(rows, requestedQids) {
  const byAuthor = new Map();
  const labels = new Map();
  for (const b of rows || []) {
    const qid = normalizeWikidataQid(b.author && b.author.value);
    if (!qid) continue;
    if (!byAuthor.has(qid)) byAuthor.set(qid, new Map());
    if (!labels.has(qid) && b.autLabel && b.autLabel.value) labels.set(qid, b.autLabel.value);
    const uri = (b.work && b.work.value) || '';
    const title = (b.workLabel && b.workLabel.value) || '';
    if (!title || /^Q\d+$/i.test(title)) continue;
    const works = byAuthor.get(qid);
    const cur = works.get(uri) || {
      title,
      labels: [],
      descs: [],
      lang: (b.lLabel && b.lLabel.value) || null,
      year: b.date ? rawYear(b.date.value) : null
    };
    if (b.gLabel && b.gLabel.value) cur.labels.push(b.gLabel.value);
    if (b.cLabel && b.cLabel.value) cur.labels.push(b.cLabel.value);
    if (b.desc && b.desc.value) cur.descs.push(b.desc.value);
    works.set(uri, cur);
  }
  const ids = requestedQids && requestedQids.length ? requestedQids.map(normalizeWikidataQid).filter(Boolean) : Array.from(byAuthor.keys());
  const result = new Map();
  for (const qid of ids) {
    const works = [];
    for (const cur of (byAuthor.get(qid) || new Map()).values()) {
      const signals = workSignals(cur.labels);
      let verdict = workVerdict(cur.labels);
      if (verdict === 'neutral' && !(signals.poetic && signals.prose)) verdict = descVerdict(cur.descs) || 'neutral';
      works.push({ title: cur.title, verdict, lang: cur.lang, year: cur.year });
    }
    works.autLabel = labels.get(qid) || null;
    result.set(qid, works);
  }
  return result;
}

function wikidataWorksQuery(qids, limit) {
  return 'SELECT ?author ?work ?workLabel ?gLabel ?cLabel ?lLabel ?date ?desc ?autLabel WHERE {' +
    ' VALUES ?author { ' + qids.map(qid => 'wd:' + qid).join(' ') + ' }' +
    ' ?work wdt:P50 ?author .' +
    ' OPTIONAL { ?work wdt:P136 ?g } OPTIONAL { ?work wdt:P31 ?c } OPTIONAL { ?work wdt:P407 ?l } OPTIONAL { ?work wdt:P577 ?date }' +
    ' OPTIONAL { ?work schema:description ?desc . FILTER(LANG(?desc) = "fr" || LANG(?desc) = "en") }' +
    ' OPTIONAL { ?author rdfs:label ?autLabel . FILTER(LANG(?autLabel) = "fr" || LANG(?autLabel) = "en") }' +
    ' SERVICE wikibase:label { bd:serviceParam wikibase:language "fr,en". } } LIMIT ' + limit;
}

async function fetchWikidataWorks(qids, opts) {
  const request = opts && opts.apiJSON || apiJSON;
  const limit = opts && opts.workLimit || (qids.length === 1 ? 500 : 5000);
  const data = await request('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(wikidataWorksQuery(qids, limit)), opts);
  return parseWikidataWorksRows((data.results && data.results.bindings) || [], qids);
}

async function wikidataAuthorWorks(qid, opts) {
  const normalized = normalizeWikidataQid(qid);
  if (!normalized) { const out = []; out.autLabel = null; return out; }
  const ck = 'wd|' + normalized;
  const useCache = !(opts && opts.apiJSON);
  const hit = useCache && verdictsCache[ck];
  if (hit && typeof hit === 'object' && Array.isArray(hit.w) && (Date.now() - (hit.t || 0)) < VERDICTS_TTL) { hit.w.autLabel = hit.al || null; return hit.w; }
  const works = await fetchWikidataWorks([normalized], opts);
  const out = works.get(normalized) || [];
  out.autLabel = out.autLabel || null;
  if (useCache) {
    verdictsCache[ck] = { t: Date.now(), w: out, al: out.autLabel };
    verdictsNew++;
    if (verdictsNew % 20 === 0) saveVerdictsCache();
  }
  return out;
}

function wikidataServerError(error) {
  return /HTTP (?:429|500|502|503|504)\b/.test(String(error && error.message || error || ''));
}

async function wikidataAuthorsWorksBulk(qids, opts) {
  const unique = Array.from(new Set((qids || []).map(normalizeWikidataQid).filter(Boolean)));
  const size = Math.max(1, Math.min(20, opts && opts.bulkSize || 10));
  const chunks = [];
  for (let i = 0; i < unique.length; i += size) chunks.push(unique.slice(i, i + size));
  const out = new Map();
  let fallbackOpen = true;
  const markUnavailable = chunk => {
    for (const qid of chunk) if (!out.has(qid)) out.set(qid, []);
  };
  await pool(chunks, Math.max(1, Math.min(3, opts && opts.workers || 2)), async chunk => {
    if (!fallbackOpen) { markUnavailable(chunk); return; }
    try {
      const works = await fetchWikidataWorks(chunk, opts);
      for (const [qid, value] of works) out.set(qid, value);
    } catch (e) {
      process.stderr.write('  Wikidata : lot d’œuvres indisponible (' + e.message + ') — reprise individuelle bornée\n');
      await pool(chunk, Math.max(1, Math.min(4, opts && opts.sourceWorkers || 2)), async qid => {
        if (!fallbackOpen) { out.set(qid, []); return; }
        try {
          out.set(qid, await wikidataAuthorWorks(qid, opts));
        } catch (error) {
          out.set(qid, []);
          process.stderr.write('  Wikidata : ' + qid + ' indisponible (' + (error.message || error) + ')\n');
          if (wikidataServerError(error)) {
            fallbackOpen = false;
            process.stderr.write('  Wikidata : service indisponible — repli individuel suspendu pour ce passage\n');
          }
        }
      });
    }
  });
  for (const qid of unique) if (!out.has(qid)) out.set(qid, []);
  return out;
}

/* Verdict d'après les descriptions Wikidata des œuvres (« recueil de poèmes de… »,
 * « pièce de théâtre de… », « roman de… ») — déjà téléchargées, aucun coût réseau. */
const WD_POETRY_DESC_RE = /(recueil (de |d')?po|po[e\u00e8\u00e9]mes?\b|po[e\u00e9]sie|poetry|poems?\b|sonnets?\b)/i;
const WD_THEATRE_DESC_RE = /(pi[e\u00e8]ce de th|th[e\u00e9][\u00e2a]tre|\bplay\b|trag[e\u00e9]die|com[e\u00e9]die|drame|opera\b|op[e\u00e9]ra)/i;
const WD_PROSE_DESC_RE = /(\broman\b|\bnovels?\b|\bessai\b|\bessays?\b|biographie|biography|correspondance|correspondence|m[e\u00e9]moires|\bessai sur|r[e\u00e9]cit|chansons?\b|discours)/i;
function descVerdict(descs) {
  const t = (descs || []).join(' ').toLowerCase();
  if (!t) return null;
  const poetic = WD_POETRY_DESC_RE.test(t) && !/(symphonique|symphonic|choral)/i.test(t);
  const theatre = WD_THEATRE_DESC_RE.test(t);
  const prose = WD_PROSE_DESC_RE.test(t);
  if (poetic && (theatre || prose)) return null;
  if (poetic) return 'poetic';
  if (theatre) return 'theatre';
  if (prose) return 'prose';
  return null;
}

function rawYear(v) { const m = /(\d{4})/.exec(String(v || '')); return m ? m[1] : null; }

async function wikidataEntityByProp(prop, value) {
  const query = 'SELECT ?item WHERE { ?item wdt:' + prop + ' "' + value + '" } LIMIT 1';
  const data = await apiJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query));
  const b = ((data.results && data.results.bindings) || [])[0];
  return b ? (b.item.value.split('/').pop()) : null;
}
const wikidataEntityByArk = ark => wikidataEntityByProp('P268', String(ark || '').replace(/^cb/i, ''));
async function wikidataEntityByArkCached(ark) {
  const ck = 'qid|' + String(ark || '').replace(/[\s-]/g, '');
  const hit = verdictsCache[ck];
  if (hit && typeof hit === 'object' && (Date.now() - (hit.t || 0)) < VERDICTS_TTL) return hit.q || null;
  const q = await wikidataEntityByArk(ark);
  verdictsCache[ck] = { t: Date.now(), q: q || '' };
  verdictsNew++;
  saveVerdictsCache();
  return q;
}

/* ================= LLM local optionnel (Ollama) — signal, jamais juge unique ================= */

async function ollamaClassify(base, model, author, titles) {
  const sys = 'Tu es un bibliographe expert de la littérature francophone. Pour chaque titre d\'œuvre, réponds uniquement en JSON : {"titres":{"<titre>":"poesie"|"prose"|"theatre"|"inconnu"}}. "poesie" seulement si tu CONNAIS l\'œuvre et qu\'elle est un recueil ou un poème. "theatre" pour une pièce de théâtre (pièce, acte, drame, comédie, tragédie, dialogue, monologue, farce, scènes) — le théâtre n\'est jamais classé "prose". "prose" si le titre contient un genre non poétique non théâtral (roman, discours, histoire, souvenirs, mémoires, correspondance, lettres, biographie, essai, étude, critique, chanson, manuel, dictionnaire) — même si tu ne connais pas l\'œuvre précise. Si tu ne connais pas l\'œuvre, ou que tu hésites : "inconnu". Ne devine jamais à partir du seul style du titre.';
  const user = 'Auteur : ' + author + '\nTitres :\n' + titles.map((t, i) => (i + 1) + '. ' + t).join('\n');
  const res = await fetchTO(base.replace(/\/$/, '') + '/api/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, stream: false, format: 'json', messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] })
  });
  if (!res.ok) throw new Error('Ollama HTTP ' + res.status);
  const data = await responseJSON(res);
  const txt = (data.message && data.message.content) || '';
  const j = JSON.parse(txt);
  return j && j.titres ? j.titres : {};
}

/* ================= Enrichissement des fiches : photo (P18), dates (P569/P570), description (Wikidata) ================= */

function normalizeImageUrl(u) {
  let s = String(u || '').trim();
  if (!s) return null;
  s = s.replace(/^http:\/\//, 'https://');
  if (s.indexOf('commons.wikimedia.org/wiki/Special:FilePath/') < 0) return null;
  if (s.indexOf('?width=') < 0) s += '?width=500';
  return s;
}

function yearOf(v) { const m = /(\d{4})/.exec(String(v || '')); return m ? m[1] : null; }
function rowVal(b, k) { return b[k] ? b[k].value : null; }

async function sparqlRows(query) {
  const data = await apiJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query));
  return ((data.results || {}).bindings) || [];
}

function enrichApply(a, row) {
  const add = { q: 0, p: 0, d: 0, s: 0 };
  const qid = rowVal(row, 'qid');
  if (qid && !a.wikidataId) { a.wikidataId = qid; add.q++; }
  if (!a.imageUrl) {
    const img = normalizeImageUrl(rowVal(row, 'image'));
    if (img) { a.imageUrl = img; add.p++; }
  }
  if (!a.birth) { const y = yearOf(rowVal(row, 'birth')); if (y) { a.birth = y; add.d++; } }
  if (!a.death) { const y = yearOf(rowVal(row, 'death')); if (y) { a.death = y; add.d++; } }
  if (!a.description) { const d = rowVal(row, 'desc'); if (d) { a.description = String(d).slice(0, 300); add.s++; } }
  return add;
}

function needsEnrich(a) { return !a.imageUrl || !a.birth || !a.death || !a.description; }

async function enrichAuthorProfiles(base, opts) {
  const authors = base.authors || [];
  const loadRows = opts && opts.sparqlRows || sparqlRows;
  const BATCH = 150;
  const qidTargets = [], arkTargets = [];
  const byQid = new Map(), byArk = new Map();
  for (const a of authors) {
    if (!needsEnrich(a)) continue;
    if (a.wikidataId) {
      const q = String(a.wikidataId).replace(/^.*\b(Q\d+)$/, '$1');
      if (!byQid.has(q)) byQid.set(q, []);
      byQid.get(q).push(a);
      qidTargets.push(q);
    } else if (a.bnfArk) {
      const ark = String(a.bnfArk).replace(/[\s-]/g, '').replace(/^cb/i, '');
      if (!ark) continue;
      if (!byArk.has(ark)) byArk.set(ark, []);
      byArk.get(ark).push(a);
      arkTargets.push(ark);
    }
  }
  const stats = { photos: 0, dates: 0, qids: 0, descs: 0, attempted: false, failed: false };
  const total = qidTargets.length + arkTargets.length;
  if (!total) { process.stderr.write('Enrichissement : toutes les fiches sont d\u00e9j\u00e0 compl\u00e8tes.\n'); return stats; }
  stats.attempted = true;
  process.stderr.write('Enrichissement Wikidata : ' + total + ' fiche(s) \u00e0 compl\u00e9ter (' + qidTargets.length + ' par QID, ' + arkTargets.length + ' par notice BnF)\u2026\n');

  async function applyRows(rows, getAuthors) {
    for (const row of rows) {
      for (const a of getAuthors(row)) {
        const add = enrichApply(a, row);
        if (add.p) stats.photos++;
        if (add.d) stats.dates += add.d;
        if (add.q) stats.qids += add.q;
        if (add.s) stats.descs += add.s;
      }
    }
  }

  function chunks(arr, n) { const out = []; for (let i = 0; i < arr.length; i += n) out.push(arr.slice(i, i + n)); return out; }
  let done = 0;
  let anyProcessed = false;
  for (const ch of chunks(qidTargets, BATCH)) {
    const q = 'SELECT ?item ?qid ?image ?birth ?death ?desc WHERE { VALUES ?item { ' + ch.map(x => 'wd:' + x).join(' ') +
      ' } OPTIONAL { ?item wdt:P18 ?image. } OPTIONAL { ?item wdt:P569 ?birth. } OPTIONAL { ?item wdt:P570 ?death. }' +
      ' OPTIONAL { ?item schema:description ?desc. FILTER(LANG(?desc) = "fr") }' +
      ' BIND(REPLACE(STR(?item), "http://www.wikidata.org/entity/", "") AS ?qid) }';
    try {
      const rows = await loadRows(q);
      if (rows.length > 0) anyProcessed = true;
      await applyRows(rows, row => {
        const qq = rowVal(row, 'qid');
        return (byQid.get(qq) || []);
      });
    } catch (e) { stats.failed = true; process.stderr.write('  Enrichissement : lot QID ignor\u00e9 (' + e.message + ')\n'); }
    done += ch.length;
    if (done % (BATCH * 5) === 0) process.stderr.write('  Enrichissement : ' + done + '/' + total + '\u2026\n');
  }
  for (const ch of chunks(arkTargets, BATCH)) {
    const q = 'SELECT ?item ?ark ?qid ?image ?birth ?death ?desc WHERE { VALUES ?ark { ' + ch.map(x => JSON.stringify(x)).join(' ') +
      ' } ?item wdt:P268 ?ark. OPTIONAL { ?item wdt:P18 ?image. } OPTIONAL { ?item wdt:P569 ?birth. } OPTIONAL { ?item wdt:P570 ?death. }' +
      ' OPTIONAL { ?item schema:description ?desc. FILTER(LANG(?desc) = "fr") }' +
      ' BIND(REPLACE(STR(?item), "http://www.wikidata.org/entity/", "") AS ?qid) }';
    try {
      const rows = await loadRows(q);
      if (rows.length > 0) anyProcessed = true;
      await applyRows(rows, row => {
        const ark = String(rowVal(row, 'ark') || '').replace(/^.*\//, '');
        return (byArk.get(ark) || []);
      });
    } catch (e) { stats.failed = true; process.stderr.write('  Enrichissement : lot BnF ignor\u00e9 (' + e.message + ')\n'); }
    done += ch.length;
    if (done % (BATCH * 5) === 0) process.stderr.write('  Enrichissement : ' + done + '/' + total + '\u2026\n');
  }
  if (!anyProcessed) process.stderr.write('Enrichissement : aucune fiche enrichie (toutes d\u00e9j\u00e0 compl\u00e8tes ou sources indisponibles)\n');
  else process.stderr.write('Enrichissement termin\u00e9 : +' + stats.photos + ' photo(s), +' + stats.dates + ' date(s), +' + stats.qids + ' identifiant(s) Wikidata, +' + stats.descs + ' description(s)\n');
  return stats;
}

/* ================= Certification : pur (testable) ================= */

/*
 * a : { works, owned, manualWorks, workCert }
 * wdWorks : [{ title, verdict }] (verdict issue des types/genres Wikidata)
 * llmMap : { titre: 'poesie'|'prose'|'inconnu' } (signal facultatif)
 * opts : {} — le LLM certifie uniquement, il ne supprime jamais.
 * Retour : { works, cert, certified, removed, flagged } — n'affecte jamais owned/manual.
 */
/* ============ Réseau : BnF catalogue (SRU) & OpenLibrary ============ */

async function httpText(url, which) {
  return dedupeRequest('text|' + which + '|' + url, () => httpTextRequest(url, which));
}
async function httpTextRequest(url, which) {
  const pace = paceFor(url, which);
  for (let attempt = 0; attempt < 3; attempt++) {
    let result;
    try {
      result = await scheduleSource(url, which, async () => {
        const res = await fetchTO(url, { headers: { 'User-Agent': 'Laniakeon-Certificateur/1.0 (poesie-xxe)' } });
        if (res.status === 429 || res.status >= 500) pace.gap = Math.min(Math.max(pace.gap * 2, 1000), 4000);
        if (!res.ok) { await discardResponse(res); return { res }; }
        try { return { res, text: await responseText(res) }; } catch (e) { return { res, error: e }; }
      });
    } catch (e) {
      if (fetchAborted() || attempt === 2) throw e;
      await sleep(1500 * (attempt + 1));
      continue;
    }
    const res = result.res;
    if (result.error) throw result.error;
    if (res.status === 429 || res.status >= 500) {
      await sleep(retryAfter(res, 4000 * (attempt + 1)));
      continue;
    }
    if (!res.ok) throw new Error('HTTP ' + res.status);
    pace.gap = Math.max(baseGap(which), pace.gap - 125);
    return result.text;
  }
  throw new Error('Service indisponible après 3 essais');
}

/* ===== Cache local des verdicts BnF/OpenLibrary (évite de re-interroger les mêmes œuvres) ===== */

const VERDICTS_CACHE_FILE = path.join(__dirname, 'cache-verdicts.json');
const VERDICTS_TTL = 30 * 24 * 3600 * 1000;
const VERDICTS_CACHE_VERSION = 2;
let warnLlmOff = false;
const VERDICTS_MAX = 60000;
let verdictsCache = {};
let verdictsNew = 0;
try { const j = JSON.parse(fs.readFileSync(VERDICTS_CACHE_FILE, 'utf8')); if (j && typeof j === 'object') verdictsCache = j; } catch (e) { /* pas encore de cache */ }
function saveVerdictsCache() {
  try {
    const keys = Object.keys(verdictsCache);
    if (keys.length > VERDICTS_MAX) {
      keys.sort((x, y) => (verdictsCache[x].t || 0) - (verdictsCache[y].t || 0));
      for (const k of keys.slice(0, keys.length - VERDICTS_MAX)) delete verdictsCache[k];
    }
    fs.writeFileSync(VERDICTS_CACHE_FILE, JSON.stringify(verdictsCache));
    verdictsNew = 0;
  } catch (e) { /* disque plein ou lecture seule : le cache est simplement perdu */ }
}
process.on('exit', saveVerdictsCache);

const NEGATIVE_TTL = 6 * 3600 * 1000;
function negativeLookupKey(source, title, author, suffix) {
  return 'empty|v1|' + source + '|' + normNameKey(author) + '|' + normWorkKey(title) + '|' + String(suffix || '');
}
function negativeHit(key) {
  const hit = verdictsCache[key];
  return !!(hit && hit.empty === true && (Date.now() - (hit.t || 0)) < NEGATIVE_TTL);
}
function markNegative(key) {
  verdictsCache[key] = { t: Date.now(), empty: true };
  verdictsNew++;
  if (verdictsNew % 20 === 0) saveVerdictsCache();
}
function lookupHttp(opts) {
  return opts && opts.httpText || ((url, which) => httpText(url, which));
}

/* Types de documents BnF (champ 051) qui ne peuvent pas être des recueils de poésie */
const BNF_MEDIA = {
  ntm: 'partition', prm: 'musique enregistr\u00e9e', snd: 'document sonore',
  sti: 'image', cri: 'carte ou plan', mov: 'vid\u00e9o', tdf: 'fichier de donn\u00e9es'
};

function titleMatches(a, b) {
  const ka = normWorkKey(a), kb = normWorkKey(b);
  if (!ka || !kb) return false;
  return ka === kb || (kb.length >= 4 && ka.indexOf(kb) >= 0) || (ka.length >= 4 && kb.indexOf(ka) >= 0);
}

function parseBnfTypes(xml) {
  const out = [];
  const recRe = /<srw:recordData>([\s\S]*?)<\/srw:recordData>/g;
  let m;
  while ((m = recRe.exec(xml))) {
    const rec = m[1];
    const f245 = /tag="245"[^>]*>([\s\S]*?)<\/mxc:datafield>/.exec(rec);
    let title = '';
    const genres = [];
    if (f245) {
      const parts = [];
      const subRe = /code="([abeg])">([^<]*)</g;
      let s;
      while ((s = subRe.exec(f245[1]))) {
        parts.push(s[2]);
        if (s[1] === 'e' && s[2].trim()) genres.push(s[2].trim());
      }
      title = parts.join(' ').trim();
    }
    const types = [];
    const f051re = /tag="051"[^>]*>([\s\S]*?)<\/mxc:datafield>/g;
    let f;
    while ((f = f051re.exec(rec))) {
      const c = /code="a">([^<]*)</.exec(f[1]);
      if (c) types.push(c[1]);
    }
    const subjects = [];
    const subjRe = /tag="(?:606|608|676)"[^>]*>([\s\S]*?)<\/mxc:datafield>/g;
    while ((f = subjRe.exec(rec))) {
      const c = /code="a">([^<]*)</.exec(f[1]);
      if (c) subjects.push(c[1]);
    }
    const genreRe = /tag="655"[^>]*>([\s\S]*?)<\/mxc:datafield>/g;
    while ((f = genreRe.exec(rec))) {
      const values = /code="([a-z0-9])">([^<]*)</gi;
      let value;
      while ((value = values.exec(f[1]))) {
        const text = value[2].trim();
        if (text && !/^\d+$/.test(text) && !genres.includes(text)) genres.push(text);
      }
    }
    const authors = [];
    const autRe = /tag="(?:100|700)"[^>]*>([\s\S]*?)<\/mxc:datafield>/g;
    while ((f = autRe.exec(rec))) {
      const c = /code="a">([^<]*)</.exec(f[1]);
      if (c) authors.push(c[1]);
    }
    const publicationYears = [];
    const pubRe = /tag="(?:260|264)"[^>]*>([\s\S]*?)<\/mxc:datafield>/g;
    while ((f = pubRe.exec(rec))) {
      const c = /code="c"[^>]*>([^<]*)</.exec(f[1]);
      const year = c && yearOf(c[1]);
      if (year) publicationYears.push(year);
    }
    const ark = /ark:\/12148\/[A-Za-z0-9]+/.exec(rec);
    if (title) out.push({ title, types, subjects, authors, genres, deweys: extractDeweyCodes(rec), ark: ark ? ark[0] : '', year: publicationYears[0] || null });
  }
  return out;
}

/* Verdict d'une œuvre d'après les notices du catalogue BnF : null si aucune notice
 * ne correspond au titre ; 'texte' si BnF connaît un imprimé (genre non précisé) ;
 * 'prose' si le document est une partition, un son, une image, une carte… */
const BNF_POETRY_SUBJECT_RE = /(po[e\u00e9\u00e8]sie|po[e\u00e9\u00e8]mes?|poetry)/i;
const BNF_TITLE_POETRY_RE = /(po[e\u00e9\u00e8]sie|po[e\u00e9\u00e8]tique|po[e\u00e9\u00e8]mes?|poetry|sonnet|[ée]l[ée]gie|alexandrin)/i;
const BNF_PROSE_SUBJECT_RE = /(essai|philosophi|critique|th[ée]orie|psychanalyse|roman|nouvelle|biograph|m[ée]moire|correspondance|esth[ée]tique|linguistique|s[ée]miologie)/i;
const BNF_PROSE_GENRE_RE = /(non[ -]?fiction|essai|romanc[ée]|roman|nouvelle|biograph|histoire|m[ée]moires?|correspondance|lettres|discours|critique|th[ée]orie|philosophi|r[ée]cit)/i;
const BNF_POETRY_GENRE_RE = /(po[e\u00e9\u00e8]sie|po[e\u00e9\u00e8]mes?|poetry|recueil de po[eè]mes?|vers)/i;
const BNF_THEATRE_GENRE_RE = /(th[ée][âa]tre|drame|com[ée]die|trag[ée]die|pi[èe]ce)/i;
const BNF_TITLE_PROSE_RE = /(essai romanc[ée]|non[ -]?fiction|\bessai\b|\broman\b|\bnouvelle\b|\bbiographie\b|\bm[ée]moires?\b|\bcorrespondance\b|\bdiscours\b)/i;
/* Une notice ne compte que si l'un de ses auteurs (100/700) partage un token avec
 * l'auteur visé — évite de juger une œuvre d'après un homonyme. */
function nameTokens(s) {
  return String(s || '').split(/[^A-Za-z\u00c0-\u00ff]+/).map(t => normNameKey(t)).filter(t => t.length >= 3);
}
function authorCompatible(recAuthors, author) {
  if (!recAuthors || !recAuthors.length || !author) return true;
  const toks = nameTokens(author);
  if (!toks.length) return true;
  return (recAuthors || []).some(ra => nameTokens(ra).some(t => toks.indexOf(t) >= 0));
}

/* Conflit d'identité Wikidata : le label de l'élément ne partage aucun token
 * avec le nom de l'auteur visé (ex. fiche « Lilach Lachman » pointant vers
 * l'élément de John Keats). Conservateur : sans label lisible, aucun conflit. */
function wikidataIdentityConflict(autLabel, author) {
  const toksA = nameTokens(autLabel), toksB = nameTokens(author);
  if (!toksA.length || !toksB.length) return false;
  return !toksA.some(t => toksB.indexOf(t) >= 0);
}
function bnfVerdictResult(verdict, src, proofType, matched, reason) {
  const subjects = [];
  const types = [];
  const deweys = [];
  const arks = [];
  const genres = [];
  for (const record of matched || []) {
    for (const subject of record.subjects || []) if (!subjects.includes(subject)) subjects.push(subject);
    for (const type of record.types || []) if (!types.includes(type)) types.push(type);
    for (const dewey of record.deweys || []) if (!deweys.includes(dewey)) deweys.push(dewey);
    for (const genre of record.genres || []) if (!genres.includes(genre)) genres.push(genre);
    const ark = record.ark || record.recordIdentifier || record.id;
    if (ark && !arks.includes(ark)) arks.push(ark);
  }
  const year = (matched || []).map(record => record && record.year).find(Boolean) || null;
  return { verdict, src, proofType, reason: reason || src, subjects, types, deweys, arks, genres, year };
}

function bnfRecordTitles(record) {
  return [record && record.title, record && record.noticeTitle].filter(Boolean);
}

function bnfWorkVerdict(records, workTitle, authorName) {
  const matched = (records || []).filter(r => bnfRecordTitles(r).some(title => titleMatches(title, workTitle)) && authorCompatible(r.authors, authorName));
  if (!matched.length) return null;
  const allTypes = [];
  const allSubjects = [];
  const allGenres = [];
  for (const r of matched) {
    for (const t of (r.types || [])) if (allTypes.indexOf(t) < 0) allTypes.push(t);
    for (const s of (r.subjects || [])) if (allSubjects.indexOf(s) < 0) allSubjects.push(s);
    for (const genre of (r.genres || [])) if (!allGenres.includes(genre)) allGenres.push(genre);
  }
  const proseGenres = allGenres.filter(genre => BNF_PROSE_GENRE_RE.test(genre));
  const poeticGenres = allGenres.filter(genre => BNF_POETRY_GENRE_RE.test(genre));
  const theatreGenres = allGenres.filter(genre => BNF_THEATRE_GENRE_RE.test(genre));
  if (proseGenres.length && poeticGenres.length) return bnfVerdictResult('texte', 'BnF : genres contradictoires (' + proseGenres[0] + ' / ' + poeticGenres[0] + ') — à vérifier', 'genre-conflict', matched, 'Les mentions de genre BnF sont contradictoires');
  if (proseGenres.length) return bnfVerdictResult('prose', 'BnF : genre ' + proseGenres[0] + ' — hors poésie', 'genre', matched, 'Genre BnF explicite non poétique');
  if (theatreGenres.length) return bnfVerdictResult('theatre', 'BnF : genre ' + theatreGenres[0] + ' — théâtre', 'genre', matched, 'Genre BnF théâtral');
  if (poeticGenres.length) return bnfVerdictResult('poetic', 'BnF : genre ' + poeticGenres[0] + ' — poésie', 'genre', matched, 'Genre BnF explicitement poétique');
  const titleProse = matched.find(record => bnfRecordTitles(record).some(title => BNF_TITLE_PROSE_RE.test(title)));
  if (titleProse) return bnfVerdictResult('prose', 'BnF : mention de genre dans le titre — ' + titleProse.title, 'title', matched, 'Le titre BnF indique un genre non poétique');
  const poeticSubjects = allSubjects.filter(subject => BNF_POETRY_SUBJECT_RE.test(subject));
  const proseSubjects = allSubjects.filter(subject => BNF_PROSE_SUBJECT_RE.test(subject));
  if (proseSubjects.length) {
    return bnfVerdictResult('texte', 'BnF : sujet ' + proseSubjects[0] + ' — essai, philosophie ou critique, à vérifier', 'subject-review', matched, 'Le sujet BnF ne certifie pas une œuvre poétique originale');
  }
  if (poeticSubjects.length) return bnfVerdictResult('poetic', 'BnF : sujet (606/608) poésie — ' + poeticSubjects[0], 'subject', matched, 'Sujet BnF 606/608 explicitement poétique');
  if (matched.some(r => bnfRecordTitles(r).some(title => BNF_TITLE_POETRY_RE.test(title)))) return bnfVerdictResult('texte', 'BnF : titre poétique sans sujet 606/608 — indice seulement', 'title', matched, 'Le titre ne suffit pas à certifier une œuvre poétique');
  const media = allTypes.filter(t => BNF_MEDIA[t]);
  if (media.length && allTypes.indexOf('txt') < 0) return bnfVerdictResult('prose', 'BnF : ' + BNF_MEDIA[media[0]], 'media', matched, 'Type de document BnF non poétique');
  const dewey = matched.map(r => (r.deweys || []).find(isFrenchLiteratureDewey)).find(Boolean)
    || matched.map(r => (r.subjects || []).map(subject => extractDeweyCodes(subject).find(isFrenchLiteratureDewey)).find(Boolean)).find(Boolean);
  if (dewey) return bnfVerdictResult('texte', 'BnF : Dewey ' + dewey + ' — indice seulement, sujet poétique requis', 'dewey', matched, 'Le code Dewey 841/841.91 ne certifie pas à lui seul une œuvre poétique');
  if (allTypes.indexOf('txt') >= 0) {
    const hasS2 = matched.some(r => (r.subjects || []).some(su => /\bS2\b|texte/i.test(su)));
    const hasPoetrySubject = matched.some(r => (r.subjects || []).some(su => /po[e\u00e8\u00e9]sie/i.test(su)));
    if (hasPoetrySubject) return bnfVerdictResult('poetic', 'BnF : texte imprim\u00e9 avec sujet po\u00e9sie', 'subject', matched, 'Sujet BnF explicite : poésie');
    return bnfVerdictResult('texte', hasS2 ? 'BnF : texte imprim\u00e9 (sujet S2 d\u00e9tect\u00e9, \u00e0 v\u00e9rifier)' : 'BnF : texte imprim\u00e9 (sujet S2 \u00e0 v\u00e9rifier)', 'text', matched, hasS2 ? 'Sujet S2 détecté, genre poétique à confirmer' : 'Texte imprimé sans sujet poétique explicite');
  }
  if (matched.some(r => bnfRecordTitles(r).some(title => WORK_POETRY_RE.test(title)))) return bnfVerdictResult('texte', 'BnF : titre sans sujet 606/608 — indice seulement', 'title', matched, 'Le titre ne suffit pas à certifier une œuvre poétique');
  return null;
}

const BNF_REAL_ARK_RE = /^ark:\/12148\/cb\d+[a-z0-9]?$/;
const BNF_HTML_ENTITIES = {
  nbsp: ' ', amp: '&', quot: '"', apos: "'", lt: '<', gt: '>',
  eacute: 'é', egrave: 'è', ecirc: 'ê', agrave: 'à', ccedil: 'ç',
  ocirc: 'ô', ugrave: 'ù', ucirc: 'û', iuml: 'ï', oelig: 'œ', OElig: 'Œ'
};

function bnfHtmlText(value) {
  return String(value || '')
    .replace(/<span[^>]*class=["'][^"']*hors-viewport[^"']*["'][^>]*>[\s\S]*?<\/span>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, entity) => {
      if (entity[0] === '#') {
        const hex = entity[1].toLowerCase() === 'x';
        const code = parseInt(entity.slice(hex ? 2 : 1), hex ? 16 : 10);
        return Number.isFinite(code) && code >= 0 && code <= 0x10ffff ? String.fromCodePoint(code) : match;
      }
      const key = entity === 'OElig' ? entity : entity.toLowerCase();
      return Object.prototype.hasOwnProperty.call(BNF_HTML_ENTITIES, key) ? BNF_HTML_ENTITIES[key] : match;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

function parseBnfNoticeHtml(html) {
  const out = { title: '', genres: [], subjects: [], authors: [], deweys: [] };
  const blocks = String(html || '').match(/<p\b[^>]*class=["'][^"']*\bnotice\b[^"']*["'][^>]*>[\s\S]*?<\/p>/gi) || [];
  for (const block of blocks) {
    const labelMatch = /<span[^>]*class=["'][^"']*notice-label[^"']*["'][^>]*>([\s\S]*?)<\/span>/i.exec(block);
    if (!labelMatch) continue;
    const label = bnfHtmlText(labelMatch[1]).replace(/\s*:\s*$/, '').toLowerCase();
    if (/^identifiant de la notice/.test(label) || /^notice n/.test(label) || (/^titre/.test(label) && out.title)) break;
    const value = bnfHtmlText(block.slice(labelMatch.index + labelMatch[0].length));
    if (!value) continue;
    if (/^genre/.test(label)) out.genres.push(value);
    else if (/^titre/.test(label)) out.title = value;
    else if (/^sujet/.test(label)) out.subjects.push(value);
    else if (/^auteur/.test(label) || /^autre.*auteur/.test(label)) out.authors.push(value);
    else if (/dewey/.test(label)) out.deweys.push(...extractDeweyCodes(value));
  }
  out.genres = Array.from(new Set(out.genres));
  out.subjects = Array.from(new Set(out.subjects));
  out.authors = Array.from(new Set(out.authors));
  out.deweys = Array.from(new Set(out.deweys));
  return out.title || out.genres.length || out.subjects.length || out.authors.length || out.deweys.length ? out : null;
}

function bnfNoticeUrl(ark) {
  return 'https://catalogue.bnf.fr/' + String(ark || '');
}

async function bnfWorkVerdictWithNotice(records, workTitle, authorName, opts) {
  const initial = bnfWorkVerdict(records, workTitle, authorName);
  if (!initial || (initial.verdict !== 'texte' && initial.verdict !== 'poetic')) return initial;
  const ark = (initial.arks || []).find(value => BNF_REAL_ARK_RE.test(value));
  if (!ark) return initial;
  const options = opts || {};
  const cache = options.bnfNoticeCache;
  let html;
  if (cache && cache.has(ark)) {
    html = cache.get(ark);
  } else {
    const loader = options.bnfNoticeLoader || (options.sources && options.sources.bnfNotice) || (value => httpText(bnfNoticeUrl(value), 'bnf'));
    try { html = await loader(ark); } catch (e) { return initial; }
    if (cache) cache.set(ark, html || null);
  }
  if (!html) return initial;
  const notice = parseBnfNoticeHtml(html);
  if (!notice) return initial;
  const matched = (records || []).filter(r => bnfRecordTitles(r).some(title => titleMatches(title, workTitle)) && authorCompatible(r.authors, authorName));
  const targets = matched.filter(r => (r.ark || r.recordIdentifier || r.id) === ark);
  const merged = (targets.length ? targets : matched).map(record => Object.assign({}, record, {
    noticeTitle: notice.title || record.noticeTitle || '',
    genres: Array.from(new Set((record.genres || []).concat(notice.genres || []))),
    subjects: Array.from(new Set((record.subjects || []).concat(notice.subjects || []))),
    authors: Array.from(new Set((record.authors || []).concat(notice.authors || []))),
    deweys: Array.from(new Set((record.deweys || []).concat(notice.deweys || [])))
  }));
  const result = bnfWorkVerdict(merged.length ? merged : records, workTitle, authorName);
  if (result && result.verdict === 'poetic') result.noticeChecked = true;
  return result;
}

async function bnfQuickEvidenceAsync(records, works, author, opts) {
  const quick = bnfQuickEvidence(records, works, author);
  for (const item of quick.evidence) {
    if (item.verdict !== 'texte') continue;
    const matched = (records || []).filter(r => bnfRecordTitles(r).some(title => titleMatches(title, item.title)) && authorCompatible(r.authors, author));
    const verdict = await bnfWorkVerdictWithNotice(matched, item.title, author, opts);
    if (!verdict) continue;
    Object.assign(item, {
      verdict: verdict.verdict,
      src: verdict.src,
      proofType: verdict.proofType,
      reason: verdict.reason,
      subjects: verdict.subjects,
      types: verdict.types,
      deweys: verdict.deweys,
      arks: verdict.arks,
      genres: verdict.genres,
      year: verdict.year || item.year || null
    });
  }
  return quick;
}

function bnfQuickEvidence(records, works, author) {
  const evidence = [];
  const deweys = new Set();
  for (const record of records || []) {
    const codes = (record.deweys || []).concat(extractDeweyCodes(record.subjects || []));
    for (const code of codes) if (isFrenchLiteratureDewey(code)) deweys.add(code);
  }
  for (const title of works || []) {
    const verdict = bnfWorkVerdict(records, title, author);
    if (verdict) evidence.push({
      title,
      verdict: verdict.verdict,
      src: verdict.src,
      proofType: verdict.proofType,
      reason: verdict.reason,
      subjects: verdict.subjects,
      types: verdict.types,
      deweys: verdict.deweys,
      arks: verdict.arks,
      genres: verdict.genres,
      year: verdict.year || null
    });
  }
  return { evidence, deweys: Array.from(deweys) };
}

async function bnfWorkLookup(title, author, opts) {
  const key = negativeLookupKey('bnf-work', title, author);
  if (negativeHit(key)) return [];
  const q = 'bib.author all "' + String(author).replace(/"/g, ' ') + '" and bib.title all "' + String(title).replace(/"/g, ' ').slice(0, 80) + '"';
  const request = lookupHttp(opts);
  const xml = await request('https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&query=' + encodeURIComponent(q) + '&maximumRecords=5&recordSchema=intermarcxchange', 'bnf');
  const records = parseBnfTypes(xml);
  const count = /<srw:numberOfRecords>(\d+)/.exec(xml);
  if (count && parseInt(count[1], 10) === 0) markNegative(key);
  return records;
}

/* Catalogue complet d'un auteur en une requête (2 pages max) : titres + types + sujets.
 * Une œuvre interrogée contre ce catalogue évite autant de requêtes que d'œuvres. */
async function bnfAuthorCatalog(author, opts) {
  const key = negativeLookupKey('bnf-author', '', author, opts && opts.subject);
  if (negativeHit(key)) return [];
  const subjectFilter = (opts && opts.subject) ? ' and bib.subject all "' + String(opts.subject).replace(/"/g, ' ') + '"' : '';
  const base = 'https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&query=' + encodeURIComponent('bib.author all "' + String(author).replace(/"/g, ' ') + '"' + subjectFilter) + '&maximumRecords=100&recordSchema=intermarcxchange';
  const request = lookupHttp(opts);
  const xml1 = await request(base, 'bnf');
  const recs = parseBnfTypes(xml1);
  const nm = /<srw:numberOfRecords>(\d+)<\/srw:numberOfRecords>/.exec(xml1);
  if (nm && parseInt(nm[1], 10) > 100) {
    try {
      const xml2 = await request(base + '&startRecord=101', 'bnf');
      for (const r of parseBnfTypes(xml2)) recs.push(r);
    } catch (e) { /* une page suffit */ }
  }
  if (nm && parseInt(nm[1], 10) > 200) {
    try {
      const xml3 = await request(base + '&startRecord=201', 'bnf');
      for (const r of parseBnfTypes(xml3)) recs.push(r);
    } catch (e) { /* deux pages suffisent */ }
  }
  if (nm && parseInt(nm[1], 10) === 0) markNegative(key);
  return recs;
}
async function bnfAuthorPoetryCatalog(author, opts) {
  const key = negativeLookupKey('bnf-author-poetry', '', author);
  if (negativeHit(key)) return [];
  const base = 'https://catalogue.bnf.fr/api/SRU?version=1.2&operation=searchRetrieve&query=' + encodeURIComponent('bib.author all "' + String(author).replace(/"/g, ' ') + '" and (bib.subject all "po\u00e9sie" or bib.subject all "po\u00e8mes" or bib.subject all "poetry")') + '&maximumRecords=100&recordSchema=intermarcxchange';
  const request = lookupHttp(opts);
  const xml1 = await request(base, 'bnf');
  const recs = parseBnfTypes(xml1);
  const nm = /<srw:numberOfRecords>(\d+)<\/srw:numberOfRecords>/.exec(xml1);
  if (nm && parseInt(nm[1], 10) > 100) {
    try {
      const xml2 = await request(base + '&startRecord=101', 'bnf');
      for (const r of parseBnfTypes(xml2)) recs.push(r);
    } catch (e) { /* une page suffit */ }
  }
  if (nm && parseInt(nm[1], 10) > 200) {
    try {
      const xml3 = await request(base + '&startRecord=201', 'bnf');
      for (const r of parseBnfTypes(xml3)) recs.push(r);
    } catch (e) { /* deux pages suffisent */ }
  }
  if (nm && parseInt(nm[1], 10) === 0) markNegative(key);
  return recs;
}

function parseOlDocs(txt) {
  let data = txt;
  if (typeof txt === 'string') {
    try { data = JSON.parse(txt); } catch (e) { return []; }
  }
  return ((data && data.docs) || []).map(d => ({
    title: d.title || '',
    subjects: d.subject || [],
    year: d.first_publish_year || (Array.isArray(d.publish_year) ? d.publish_year[0] : null) || null
  }));
}

const OL_POETRY_RE = /^(poetry|poem|poems|po[eé]sie|po[eé]sies|french poetry|verse)/i;
const OL_PROSE_RE = /^(novel|novels|roman|romans|fiction|theater|drama|th[eé][âa]tre|essays?|essais?|letters|correspondence|short stories|speeches|discours)/i;

/* Verdict d'après les sujets OpenLibrary d'une édition au titre correspondant */
function olWorkVerdict(docs, workTitle) {
  const rec = (docs || []).find(d => titleMatches(d.title, workTitle) && (d.subjects || []).length);
  if (!rec) return null;
  if (rec.subjects.some(su => OL_POETRY_RE.test(su))) return { verdict: 'poetic', src: 'OpenLibrary', year: rec.year || null };
  if (rec.subjects.some(su => OL_PROSE_RE.test(su))) return { verdict: 'prose', src: 'OpenLibrary', year: rec.year || null };
  return null;
}

async function olWorkLookup(title, author, opts) {
  const key = negativeLookupKey('ol-work', title, author);
  if (negativeHit(key)) return [];
  const q = 'author=' + encodeURIComponent(author) + '&title=' + encodeURIComponent(String(title).slice(0, 80));
  const request = lookupHttp(opts);
  const txt = await request('https://openlibrary.org/search.json?' + q + '&fields=title,subject,first_publish_year,publish_year&limit=3', 'ol');
  let data;
  try { data = JSON.parse(txt); } catch (e) { return []; }
  const docs = parseOlDocs(data);
  if (data && Array.isArray(data.docs) && !docs.length) markNegative(key);
  return docs;
}

/* Troisième source de genre : Google Books (catégories éditoriales : Poetry,
 * Fiction, Literary Criticism…). Interrogée seulement si BnF et OpenLibrary
 * n'ont rien tranché — les catégories sont fiables quand elles existent. */
const GB_POETRY_RE = /(^|[\s\/,])(poetry|po[eé]ms?|poésie|verse)/i;
const GB_PROSE_RE = /fiction|novel|roman|literary criticism|criticism|biography|history|essays?|drama|theater|theatre|letters|correspondence|philosophy|religion|education|science|music|social science|self-help|fine arts/i;
function googleBooksVerdict(items, workTitle, authorName) {
  const rec = (items || []).find(it => {
    const vi = (it && it.volumeInfo) || {};
    return titleMatches(vi.title, workTitle) && (vi.categories || []).length && authorCompatible(vi.authors, authorName);
  });
  if (!rec) return null;
  const year = yearOf(rec.volumeInfo.publishedDate);
  const cats = rec.volumeInfo.categories || [];
  const pc = cats.find(c => GB_POETRY_RE.test(c));
  if (pc) return { verdict: 'poetic', src: 'Google Books : ' + pc, year };
  const pcx = cats.find(c => GB_PROSE_RE.test(c));
  if (pcx) return { verdict: 'prose', src: 'Google Books : ' + pcx, year };
  return null;
}
let gbRunCount = 0, gbCapWarned = false;
const GB_RUN_CAP = 150;
function resetSourceQuotas() { gbRunCount = 0; gbCapWarned = false; }
async function googleBooksLookup(title, author, opts) {
  const key = negativeLookupKey('gb-work', title, author);
  if (negativeHit(key)) return [];
  if (gbRunCount >= GB_RUN_CAP) {
    if (!gbCapWarned) { process.stderr.write('Google Books : quota du passage atteint (' + GB_RUN_CAP + ' requ\\u00eates) \\u2014 reprise au prochain passage\n'); gbCapWarned = true; }
    return [];
  }
  gbRunCount++;
  const q = 'intitle:"' + String(title).replace(/"/g, ' ').slice(0, 80) + '" inauthor:"' + String(author).replace(/"/g, ' ') + '"';
  const request = lookupHttp(opts);
  const txt = await request('https://www.googleapis.com/books/v1/volumes?q=' + encodeURIComponent(q) + '&maxResults=5&printType=books', 'gb');
  let data;
  try { data = JSON.parse(txt); } catch (e) { return []; }
  const items = (data && data.items) || [];
  if (data && Array.isArray(data.items) && !items.length) markNegative(key);
  return items;
}

function applyCertification(a, wdWorks, llmMap, opts) {
  const detail = (opts && opts.detail) || null;
  const note = (w, action, source) => { if (detail) detail.push({ id: a.id, auteur: authorName(a), oeuvre: w, action, source: source || '' }); };
  const byKey = {};
  for (const it of (wdWorks || [])) {
    const k = normWorkKey(it && it.title);
    if (!k || !it.verdict) continue;
    const prev = byKey[k];
    if (!prev || (prev.v === 'neutral' && it.verdict !== 'neutral')) byKey[k] = {
      v: it.verdict,
      src: it.src || 'Wikidata',
      proofType: it.proofType,
      reason: it.reason,
      subjects: it.subjects,
      types: it.types,
      deweys: it.deweys,
      arks: it.arks,
      genres: it.genres,
      year: it.year
    };
  }
  const manual = new Set(a.manualWorks || []);
  const owned = a.owned || [];
  const cert = Object.assign({}, a.workCert || {});
  const certTrace = Object.assign({}, a.workCertTrace || {});
  const llm = llmMap || {};
  const works = [];
  let certified = 0, removed = 0, flagged = 0;
  const validBnFTrace = key => {
    const trace = certTrace[key];
    return !!trace && (trace.proofType === 'subject' || trace.proofType === 'genre') && trace.sourceCode === 'bnf' && trace.verdict === 'poetic';
  };
  const makeTrace = (key, sourceCode, entry) => ({
    source: entry && entry.src || sourceCode,
    sourceCode,
    verdict: 'poetic',
    reason: entry && entry.reason || entry && entry.src || 'Source fiable de certification',
    proofType: entry && entry.proofType || (sourceCode === 'bnf' ? 'subject' : 'source'),
    date: new Date().toISOString(),
    rule: 'V' + APP_VER,
    subjects: entry && Array.isArray(entry.subjects) ? entry.subjects : [],
    types: entry && Array.isArray(entry.types) ? entry.types : [],
    deweys: entry && Array.isArray(entry.deweys) ? entry.deweys : [],
    arks: entry && Array.isArray(entry.arks) ? entry.arks : [],
    genres: entry && Array.isArray(entry.genres) ? entry.genres : [],
    year: entry && entry.year || null
  });
  for (const [key, source] of Object.entries(cert)) {
    if (source === 'bnf' && !validBnFTrace(key)) {
      delete cert[key];
      delete certTrace[key];
      if (a.workCert) delete a.workCert[key];
      flagged++;
      note(key, 'conservée — ancienne certification BnF sans preuve explicite, à revérifier', 'réconciliation V' + APP_VER);
    }
  }
  const workKey = w => normWorkKey(w) || String(w).toLowerCase();
  const existingWorks = new Set((a.works || []).map(workKey));
  const protectedWorks = new Set([...(a.manualWorks || []), ...(a.owned || [])].map(workKey));
  for (const key of Object.keys(cert)) {
    if (existingWorks.has(key) || protectedWorks.has(key)) continue;
    delete cert[key];
    delete certTrace[key];
    if (a.workCert) delete a.workCert[key];
    removed++;
    note(key, 'nettoy\u00e9e \u2014 certification orpheline (absente de la liste)', 'validation pr\u00e9alable');
  }
  for (const w of (a.works || [])) {
    if (manual.has(w) || owned.indexOf(w) >= 0) { note(w, 'poss\u00e9d\u00e9e ou manuelle \u2014 prot\u00e9g\u00e9e'); works.push(w); continue; }
    const wk = workKey(w);
    if (cert[wk] === 'fiable' || cert[wk] === 'admin') {
      if (!certTrace[wk]) certTrace[wk] = makeTrace(wk, cert[wk], { src: 'utilisateur', reason: 'certification manuelle de l\'utilisateur', proofType: 'user' });
      note(w, 'conserv\u00e9e \u2014 liste fiable de l\'utilisateur', cert[wk]);
      works.push(w);
      continue;
    }
    if (!isPoetryWork(w)) { note(w, 'retir\u00e9e \u2014 titre hors po\u00e9sie', 'filtre de titre'); removed++; continue; }
    const k = wk;
    const entry = byKey[k];
    const v = entry ? entry.v : null;
    const vsrc = entry ? entry.src : 'Wikidata';
    const lv = llm[w] || llm[normWorkKey(w)] || null;
    if (v === 'poetic') {
      const sourceCode = vsrc === 'Wikidata' ? 'wd' : (vsrc.indexOf('BnF') >= 0 ? 'bnf' : (vsrc.indexOf('Google Books') >= 0 ? 'gb' : 'ol'));
      if (sourceCode === 'bnf' && !entry.proofType) {
        note(w, 'conserv\u00e9e \u2014 certification BnF sans preuve de genre ou de sujet explicite, à revérifier', vsrc);
        flagged++;
        works.push(w);
        continue;
      }
      if (!cert[k]) certified++;
      cert[k] = sourceCode;
      certTrace[k] = makeTrace(k, sourceCode, entry);
      note(w, 'certifi\u00e9e', vsrc);
      works.push(w);
      continue;
    }
    if (v === 'theatre') { note(w, 'conserv\u00e9e \u2014 th\u00e9\u00e2tre', vsrc || 'Wikidata'); works.push(w); continue; }
    if (v === 'prose') {
      if (THEATRE_RE.test(w) && vsrc.indexOf('BnF : partition') !== 0 && vsrc.indexOf('musique enregistr') < 0) { note(w, 'conserv\u00e9e \u2014 th\u00e9\u00e2tre (r\u00e8gle du projet)', vsrc + ' (prose)'); works.push(w); continue; }
      if (vsrc.indexOf('BnF') === 0) { note(w, 'retir\u00e9e \u2014 type de document', vsrc); removed++; continue; }
      if (!isPoetryWork(w)) { note(w, 'retir\u00e9e \u2014 prose (double signal)', vsrc + ' + titre'); removed++; continue; }
      note(w, 'conserv\u00e9e \u2014 le titre po\u00e9tique l\'emporte', vsrc + ' (prose) vs titre');
      works.push(w);
      continue;
    }
    if ((v == null || v === 'neutral') && lv === 'poesie') {
      if (!cert[k]) certified++;
      cert[k] = 'llm';
      certTrace[k] = makeTrace(k, 'llm', { src: 'LLM local', reason: 'classification locale, à confirmer par une source fiable', proofType: 'llm' });
      note(w, 'certifi\u00e9e', v === 'neutral' ? 'LLM local (Wikidata neutre)' : 'LLM local');
      works.push(w);
      continue;
    }
    if (v === 'neutral' || v == null) { note(w, 'conserv\u00e9e \u2014 \u00e0 v\u00e9rifier', v === 'neutral' ? 'Wikidata (neutre)' : 'aucune source'); flagged++; }
    works.push(w);
  }
  const keptKeys = new Set();
  for (const w of works.concat([].concat(a.manualWorks || [], a.owned || []))) {
    const k = normWorkKey(w) || String(w).toLowerCase();
    if (k) keptKeys.add(k);
  }
  for (const k of Object.keys(cert)) if (!keptKeys.has(k)) { delete cert[k]; delete certTrace[k]; if (a.workCert) delete a.workCert[k]; }
  for (const k of Object.keys(certTrace)) if (!cert[k]) delete certTrace[k];
  a.workCertTrace = certTrace;
  syncWorkYears(a, (wdWorks || []).concat(a.researchEvidence || []));
  return { works, cert, certTrace, certified, removed, flagged };
}

async function certifyAuthor(a, opts) {
  let hasResearchEvidence = Array.isArray(a.researchEvidence);
  const sources = opts.sources || {};
  const bnfCatalog = sources.bnfCatalog || bnfAuthorCatalog;
  const bnfLookup = sources.bnf || bnfWorkLookup;
  const olLookup = sources.ol || olWorkLookup;
  const gbLookup = sources.gb || googleBooksLookup;
  const noticeCache = new Map();
  const suppliedNoticeLoader = opts.bnfNoticeLoader || sources.bnfNotice;
  let noticeRequests = 0;
  const noticeOpts = Object.assign({}, opts, {
    bnfNoticeCache: noticeCache,
    bnfNoticeLoader: async ark => {
      if (noticeRequests >= 2) return null;
      noticeRequests++;
      if (suppliedNoticeLoader) return suppliedNoticeLoader(ark);
      return httpText(bnfNoticeUrl(ark), 'bnf');
    }
  });
  /* Catalogue BnF lancé immédiatement, en parallèle de Wikidata ;
   * il n'est attendu (et réclamé) que si des œuvres restent indécises. */
  let catP = null;
  const ensureCat = () => (catP || (catP = bnfCatalog(authorName(a)).catch(() => null)));
  let qid = a.wikidataId;
  if (!hasResearchEvidence && !qid && a.bnfArk) {
    try { qid = await wikidataEntityByArkCached(String(a.bnfArk).replace(/[\s-]/g, '')); } catch (e) { qid = null; }
  }
  let wdWorks = hasResearchEvidence ? a.researchEvidence : (qid ? await wikidataAuthorWorks(qid) : []);
  if (hasResearchEvidence) wdWorks.autLabel = a.researchAuthorLabel || null;
  let identityConflict = false;
  if (wdWorks.length && wdWorks.autLabel && wikidataIdentityConflict(wdWorks.autLabel, authorName(a))) {
    identityConflict = true;
    process.stderr.write('  ' + authorName(a) + ' : \\u26a0 Wikidata : l\\u2019\\u00e9l\\u00e9ment ' + qid + ' correspond \\u00e0 \\u00ab ' + wdWorks.autLabel + ' \\u00bb \\u2014 \\u0153uvres ignor\\u00e9es (conflit d\\u2019identit\\u00e9 probable)\\n');
    wdWorks = [];
  }
  if (identityConflict && hasResearchEvidence) {
    const r = applyCertification(a, [], null, opts);
    r.authorDecision = { status: 'a-verifier', src: 'conflit d’identité Wikidata — certification suspendue' };
    return r;
  }
  let quickDecision = identityConflict ? null : quickAuthorDecision(a);
  if (quickDecision && opts.onQuickDecision) opts.onQuickDecision(a, quickDecision);
  if (opts.quickOnly && !identityConflict && (!quickDecision || (quickDecision.status !== 'certifie' && quickDecision.status !== 'ecarte'))) {
    const cat = await ensureCat();
    if (cat && cat.length) {
      const quickBnF = await bnfQuickEvidenceAsync(cat, a.works || [], authorName(a), noticeOpts);
      if (quickBnF.deweys.length) {
        const previousEvidence = a.bnfEvidence && typeof a.bnfEvidence === 'object' && !Array.isArray(a.bnfEvidence) ? a.bnfEvidence : {};
        const previousDeweys = Array.isArray(previousEvidence.deweys) ? previousEvidence.deweys : extractDeweyCodes(a.bnfEvidence);
        a.bnfEvidence = Object.assign({}, previousEvidence, { deweys: Array.from(new Set(previousDeweys.concat(quickBnF.deweys))) });
      }
      if (quickBnF.evidence.length) {
        const merge = (current, incoming) => {
          const seen = new Set();
          return incoming.concat(current || []).filter(item => {
            const key = normWorkKey(item && item.title) + '|' + (item && item.verdict) + '|' + (item && item.src);
            if (seen.has(key)) return false;
            seen.add(key);
            return true;
          });
        };
        const autLabel = wdWorks && wdWorks.autLabel;
        a.researchEvidence = merge(Array.isArray(a.researchEvidence) ? a.researchEvidence : [], quickBnF.evidence);
        wdWorks = merge(wdWorks || [], quickBnF.evidence);
        wdWorks.autLabel = autLabel || null;
        hasResearchEvidence = true;
      }
      if (quickBnF.evidence.length || quickBnF.deweys.length) {
        quickDecision = quickAuthorDecision(a);
        if (quickDecision && opts.onQuickDecision) opts.onQuickDecision(a, quickDecision);
      }
    }
  }
  if (opts.quickOnly && !identityConflict) {
    const r = applyCertification(a, wdWorks, null, opts);
    if (opts.secondControl !== false) {
      const control = secondControl(a, r, wdWorks);
      r.cert = control.cert;
      r.certTrace = control.certTrace || r.certTrace || {};
      a.workCertTrace = r.certTrace;
      r.flagged = (r.flagged || 0) + control.withdrawn;
      r.secondControl = { withdrawn: control.withdrawn };
      for (const item of control.notes) {
        if (opts.detail) opts.detail.push({ id: a.id, auteur: authorName(a), oeuvre: item.oeuvre, action: item.action, source: item.source });
      }
    }
    r.authorDecision = authorCertStatus(a, r.cert);
    return r;
  }
  const wdByKey = new Map();
  for (const work of wdWorks) {
    const key = normWorkKey(work && work.title);
    if (key && !wdByKey.has(key)) wdByKey.set(key, work);
  }
  let llmMap = null;
  if (opts.ollama && !warnLlmOff) {
    warnLlmOff = true;
    process.stderr.write('ℹ️ LLM local ignoré : les genres sont lus dans les notices institutionnelles.\n');
  }
  const webCap = opts.webCap || 30;
  const extraByIndex = [];
  const indecises = (a.works || []).filter(w => {
    if ((a.manualWorks || []).indexOf(w) >= 0 || (a.owned || []).indexOf(w) >= 0) return false;
    const k = normWorkKey(w);
    const wd = wdByKey.get(k);
    if (wd && (wd.verdict === 'poetic' || wd.verdict === 'prose' || wd.verdict === 'theatre')) return false;
    if (!isPoetryWork(w)) return false;
    return true;
  }).slice(0, webCap);
  let cat = null;
  if (indecises.length) {
    cat = await ensureCat();
    if (cat) process.stderr.write('  ' + authorName(a) + ' : catalogue BnF de l\'auteur — ' + cat.length + ' notice(s) (1 requ\u00eate pour toutes les \u0153uvres)\n');
  }
  await pool(indecises, Math.max(1, Math.min(4, opts.sourceWorkers || 3)), async (w, workIndex) => {
    if (agentAborted(opts)) return;
    const ckey = normNameKey(authorName(a)) + '|' + (normWorkKey(w) || String(w).toLowerCase());
    const theatre = THEATRE_RE.test(w);
    let bv = null, ov = null, gv = null, fromCache = false;
    const hit = verdictsCache[ckey];
    const retryNotice = hit && hit.bv && hit.bv.verdict === 'texte' && !hit.bv.noticeChecked && (Array.isArray(hit.bv.arks) ? hit.bv.arks : []).some(value => BNF_REAL_ARK_RE.test(value));
    if (hit && typeof hit === 'object' && hit.v === VERDICTS_CACHE_VERSION && !retryNotice && (Date.now() - (hit.t || 0)) < VERDICTS_TTL) {
      bv = hit.bv || null; ov = hit.ov || null; gv = hit.gv || null; fromCache = true;
    } else {
      try {
        if (cat) {
          bv = await bnfWorkVerdictWithNotice(cat, w, authorName(a), noticeOpts);
        } else {
          const recs = await bnfLookup(w, authorName(a));
          bv = await bnfWorkVerdictWithNotice(recs, w, authorName(a), noticeOpts);
        }
        if (!(bv && (bv.verdict === 'poetic' || bv.verdict === 'prose'))) {
          const docs = await olLookup(w, authorName(a));
          ov = olWorkVerdict(docs, w);
        }
        if (!(bv && (bv.verdict === 'poetic' || bv.verdict === 'prose')) && !(ov && (ov.verdict === 'poetic' || ov.verdict === 'prose'))) {
          const items = await gbLookup(w, authorName(a));
          gv = googleBooksVerdict(items, w, authorName(a));
        }
        verdictsCache[ckey] = { t: Date.now(), v: VERDICTS_CACHE_VERSION, bv, ov, gv };
        verdictsNew++;
        if (verdictsNew % 100 === 0) saveVerdictsCache();
      } catch (e) { /* réseau indisponible : l'œuvre reste conservée */ }
    }
    if (bv && bv.verdict === 'poetic') {
      extraByIndex[workIndex] = {
        title: w,
        verdict: 'poetic',
        src: bv.src,
        proofType: bv.proofType,
        reason: bv.reason,
        subjects: bv.subjects,
        types: bv.types,
        deweys: bv.deweys,
        arks: bv.arks,
        genres: bv.genres,
        year: bv.year || null
      };
      process.stderr.write('  ' + authorName(a) + ' : BnF \u2192 \u00ab ' + w + ' \u00bb = ' + bv.src.replace('BnF : ', '') + ' \u2014 certifi\u00e9e' + (fromCache ? ' [cache]' : '') + '\n');
      return;
    }
    if (bv && bv.verdict === 'prose') {
      extraByIndex[workIndex] = { title: w, verdict: 'prose', src: bv.src, proofType: bv.proofType, reason: bv.reason, subjects: bv.subjects, types: bv.types, deweys: bv.deweys, arks: bv.arks, genres: bv.genres, year: bv.year || null };
      process.stderr.write('  ' + authorName(a) + ' : BnF \u2192 \u00ab ' + w + ' \u00bb = ' + bv.src.replace('BnF : ', '') + (fromCache ? ' [cache]' : '') + '\n');
      return;
    }
    if (bv && bv.verdict === 'theatre') {
      extraByIndex[workIndex] = { title: w, verdict: 'theatre', src: bv.src, proofType: bv.proofType, reason: bv.reason, subjects: bv.subjects, types: bv.types, deweys: bv.deweys, arks: bv.arks, genres: bv.genres, year: bv.year || null };
      process.stderr.write('  ' + authorName(a) + ' : BnF \\u2192 \\u00ab ' + w + ' \\u00bb = th\\u00e9\\u00e2tre \\u2014 conserv\\u00e9e' + (fromCache ? ' [cache]' : '') + '\\n');
      return;
    }
    if (ov) {
      if (ov.verdict === 'prose' && theatre) {
        process.stderr.write('  ' + authorName(a) + ' : OpenLibrary \u2192 \u00ab ' + w + ' \u00bb = prose, pi\u00e8ce de th\u00e9\u00e2tre \u2014 conserv\u00e9e' + (fromCache ? ' [cache]' : '') + '\n');
      } else {
        extraByIndex[workIndex] = { title: w, verdict: ov.verdict, src: ov.src, year: ov.year || null };
        process.stderr.write('  ' + authorName(a) + ' : OpenLibrary \u2192 \u00ab ' + w + ' \u00bb = ' + (ov.verdict === 'poetic' ? 'po\u00e9sie' : 'prose') + (fromCache ? ' [cache]' : '') + '\n');
      }
    } else if (gv) {
      if (gv.verdict === 'poetic') {
        extraByIndex[workIndex] = { title: w, verdict: 'poetic', src: gv.src, year: gv.year || null };
        process.stderr.write('  ' + authorName(a) + ' : Google Books \\u2192 \\u00ab ' + w + ' \\u00bb = ' + gv.src.replace('Google Books : ', '') + ' \\u2014 certifi\\u00e9e' + (fromCache ? ' [cache]' : '') + '\\n');
      } else if (theatre) {
        process.stderr.write('  ' + authorName(a) + ' : \\u00ab ' + w + ' \\u00bb pi\\u00e8ce de th\\u00e9\\u00e2tre \\u2014 conserv\\u00e9e (r\\u00e8gle du projet)' + (fromCache ? ' [cache]' : '') + '\\n');
      } else {
        extraByIndex[workIndex] = { title: w, verdict: 'prose', src: gv.src, year: gv.year || null };
        process.stderr.write('  ' + authorName(a) + ' : Google Books \\u2192 \\u00ab ' + w + ' \\u00bb = ' + gv.src.replace('Google Books : ', '') + ' \\u2014 hors po\\u00e9sie' + (fromCache ? ' [cache]' : '') + '\\n');
      }
    } else if (bv && bv.verdict === 'texte') {
      if (SUBJECT_HINT_RE.test(w) && !WORK_POETRY_RE.test(w)) {
        if (theatre) {
          process.stderr.write('  ' + authorName(a) + ' : \u00ab ' + w + ' \u00bb pi\u00e8ce de th\u00e9\u00e2tre \u2014 conserv\u00e9e (r\u00e8gle du projet)' + (fromCache ? ' [cache]' : '') + '\n');
        } else {
          extraByIndex[workIndex] = { title: w, verdict: 'prose', src: 'BnF : imprim\u00e9 hors po\u00e9sie (sujet non litt\u00e9raire)' };
          process.stderr.write('  ' + authorName(a) + ' : BnF \u2192 \u00ab ' + w + ' \u00bb imprim\u00e9 + sujet non litt\u00e9raire \u2014 hors po\u00e9sie' + (fromCache ? ' [cache]' : '') + '\n');
        }
      } else {
        process.stderr.write('  ' + authorName(a) + ' : BnF conna\u00eet \u00ab ' + w + ' \u00bb (imprim\u00e9, genre non pr\u00e9cis\u00e9) \u2014 conserv\u00e9e' + (fromCache ? ' [cache]' : '') + '\n');
      }
    } else if (!bv && cat && !ov) {
      process.stderr.write('  ' + authorName(a) + ' : \u00ab ' + w + ' \u00bb absente du catalogue BnF de l\u2019auteur (' + cat.length + ' notice(s)) \u2014 conserv\u00e9e' + (fromCache ? ' [cache]' : '') + '\n');
    }
  });
  const previousCert = Object.assign({}, a.workCert || {});
  const r = applyCertification(a, wdWorks.concat(extraByIndex.filter(Boolean)), llmMap, opts);
  if (opts.secondControl !== false) {
    const control = secondControl(a, r, wdWorks.concat(extraByIndex.filter(Boolean)));
    r.cert = control.cert;
    r.certTrace = control.certTrace || r.certTrace || {};
    a.workCertTrace = r.certTrace;
    const previousKeys = new Set(Object.keys(previousCert));
    r.certified = Object.keys(r.cert).filter(key => !previousKeys.has(key)).length;
    r.flagged = (r.flagged || 0) + control.withdrawn;
    r.secondControl = { withdrawn: control.withdrawn };
    if (control.authorDecision) r.authorDecision = control.authorDecision;
    for (const item of control.notes) {
      if (opts.detail) opts.detail.push({ id: a.id, auteur: authorName(a), oeuvre: item.oeuvre, action: item.action, source: item.source });
    }
    if (control.withdrawn) process.stderr.write('  ' + authorName(a) + ' : second contrôle — ' + control.withdrawn + ' certification(s) non confirmée(s) par une source fiable\n');
  }
  return r;
}

/* ================= Nationalités (mêmes QID que l'APK) ================= */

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

/* ================= Enrichissement : drapeaux (P27) et biographies ================= */

/* Codes pays MARC (id.loc.gov/vocabulary/countries) utilisés par data.bnf.fr → QID.
   Seuls les codes vérifiés figurent ici : un code inconnu est ignoré (pas de drapeau), jamais deviné. */
const MARC_CODE_TO_QID = {
  fr: 'Q142', be: 'Q31', sz: 'Q39', xxc: 'Q16', xxk: 'Q145', gw: 'Q183', xxu: 'Q30', ne: 'Q55',
  au: 'Q40', hu: 'Q28', pl: 'Q36', po: 'Q45', gr: 'Q41', ru: 'Q159', xr: 'Q214', bu: 'Q219',
  ro: 'Q218', fi: 'Q33', dk: 'Q35', no: 'Q20', sw: 'Q34', ic: 'Q189', ie: 'Q27', it: 'Q38',
  sp: 'Q29', tu: 'Q43', ir: 'Q794', iq: 'Q796', is: 'Q801', sy: 'Q858', le: 'Q822', ua: 'Q79',
  ah: 'Q262', mr: 'Q1028', ti: 'Q948', ii: 'Q668', vm: 'Q881', cc: 'Q148', ja: 'Q17',
  bl: 'Q155', mx: 'Q96', ag: 'Q414', cl: 'Q298', pe: 'Q419', ec: 'Q736', ck: 'Q739',
  uy: 'Q77', ve: 'Q717', py: 'Q733', bo: 'Q750', ht: 'Q790', md: 'Q1019', sg: 'Q1041',
  ai: 'Q399', gs: 'Q230'
};

const ISO_TO_QID = {};
for (const q in NAT_MAP) ISO_TO_QID[NAT_MAP[q][0]] = q;

function gndCountryQids(xml) {
  const out = [];
  for (const m of String(xml || '').matchAll(/<subfield code="c">\s*([A-Z]{2})-([A-Z]{2})\s*<\/subfield>/g)) {
    const q = ISO_TO_QID[m[2]];
    if (q && out.indexOf(q) < 0) out.push(q);
  }
  return out;
}

async function gndAuthorCountry(gndId) {
  const xml = await httpText('https://d-nb.info/gnd/' + gndId + '/about/marcxml', 'gnd');
  return gndCountryQids(xml);
}

function parseBnfCountry(rdf) {
  const m = String(rdf || '').match(/(?:countryAssociatedWithThePerson|rdaa:P50097)[^>]*countries\/([a-z]{2,3})/i);
  return m ? m[1] : null;
}

function bnfIdrefArk(rdf) {
  const m = String(rdf || '').match(/idref\.fr\/(\d{8,9})/);
  return m ? m[1] : null;
}

async function bnfAuthorCountry(ark) {
  const rdf = await httpText('https://data.bnf.fr/ark:/12148/' + ark + '.rdf', 'bnf');
  const c = parseBnfCountry(rdf);
  return { qid: c && MARC_CODE_TO_QID[c] ? MARC_CODE_TO_QID[c] : null, idref: bnfIdrefArk(rdf), evidence: parseBnfAuthor(rdf) };
}

/* IdRef (SUDOC/ABES) : notice UNIMARC, champ 102 « nationalité », codes ISO (FR, GB…). */
function idrefCountryQids(xml) {
  const out = [];
  const block = String(xml || '').match(/<datafield tag="102"[^>]*>[\s\S]*?<\/datafield>/);
  if (!block) return out;
  for (const m of block[0].matchAll(/<subfield code="a">\s*([A-Z]{2})\s*<\/subfield>/g)) {
    const q = ISO_TO_QID[m[1]];
    if (q && out.indexOf(q) < 0) out.push(q);
  }
  return out;
}

async function idrefAuthorCountry(ppn) {
  const xml = await httpText('https://www.idref.fr/' + ppn + '.xml', 'idref');
  return idrefCountryQids(xml);
}

function bioTrim(txt) {
  const t = String(txt || '').replace(/\s+/g, ' ').trim();
  if (t.length <= 420) return t;
  const cut = t.slice(0, 420);
  const dot = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('.\u00a0'));
  return (dot > 120 ? cut.slice(0, dot + 1) : cut) + ' […]';
}

async function enrichAuthorAuthorities(authors, opts) {
  const cap = opts.bioCap || 300;
  let failed = false;
  const needNat = authors.filter(a => !a.natQid && !(a.natQids || []).length && a.wikidataId);
  const nNatChunks = [];
  for (let i = 0; i < needNat.length; i += 50) nNatChunks.push(needNat.slice(i, i + 50));
  let natAuthors = 0, natFlags = 0;
  if (nNatChunks.length) process.stderr.write('  drapeaux Wikidata : ' + needNat.length + ' fiche(s) en ' + nNatChunks.length + ' lot(s) de 50 (3 en parall\u00e8le)\u2026\n');
  let chunkDone = 0;
  await pool(nNatChunks, 3, async (chunk) => {
    if (agentAborted(opts)) return;
    chunkDone++;
    if (chunkDone % 10 === 0) process.stderr.write('  drapeaux Wikidata : lot ' + chunkDone + '/' + nNatChunks.length + ' (' + (chunkDone * 50) + ' fiches)\u2026\n');
    try {
      const ids = chunk.map(a => a.wikidataId).join('|');
      const data = await apiJSON('https://www.wikidata.org/w/api.php?action=wbgetentities&ids=' + encodeURIComponent(ids) + '&props=claims&format=json');
      for (const a of chunk) {
        const ent = data.entities && data.entities[a.wikidataId];
        const p27 = ent && ent.claims && ent.claims.P27;
        if (!p27 || !p27.length) continue;
        const qids = p27.map(c => c.mainsnak && c.mainsnak.datavalue && c.mainsnak.datavalue.value && c.mainsnak.datavalue.value.id).filter(Boolean);
        if (!qids.length) continue;
        a.natQid = qids[0];
        if (qids.length > 1) a.natQids = qids;
        natAuthors++; natFlags += qids.length;
      }
    } catch (e) { failed = true; process.stderr.write('  drapeaux : service Wikidata indisponible (' + e.message + ') \u2014 fiches conserv\u00e9es sans drapeau (reprise au prochain passage)\n'); }
  });
  const flagJob = async (label, host, list, run) => {
    let ok = 0, fails = 0, down = false, done = 0;
    if (list.length) process.stderr.write('  drapeaux ' + label + ' : ' + list.length + ' notice(s) \u00e0 lire sur ' + host + ' (3 en parall\u00e8le)\u2026\n');
    await pool(list, 3, async a => {
      if (down || agentAborted(opts)) return;
      done++;
      if (done % 25 === 0) process.stderr.write('  drapeaux ' + label + ' : ' + done + '/' + list.length + '\u2026\n');
      try {
        const r = await run(a);
        fails = 0;
        ok += r.ok; natFlags += r.flags;
      } catch (e) {
        if (/^HTTP 404\b/.test(e.message)) return;
        failed = true;
        fails++;
        if (fails >= 4) { down = true; process.stderr.write('  drapeaux ' + label + ' : ' + host + ' injoignable \u2014 abandon de ce sous-passage (reprise au prochain passage)\n'); }
      }
    });
    return ok;
  };
  const clean = s => String(s || '').replace(/[\s-]/g, '');
  const natBnf = await flagJob('BnF', 'data.bnf.fr',
    authors.filter(a => !a.natQid && !(a.natQids || []).length && a.bnfArk).slice(0, cap),
    async a => {
      const r = await bnfAuthorCountry(clean(a.bnfArk));
      if (r.idref && !a.idrefId) a.idrefId = r.idref;
      if (r.evidence && (r.evidence.poet || r.evidence.nonPoet || r.evidence.deweys.length)) {
        a.bnfEvidence = r.evidence;
        const proof = authorityProof(a);
        if (proof && proof.status === 'certifie') a.authorProof = proof.proof;
      }
      if (!r.qid) return { ok: 0, flags: 0 };
      a.natQid = r.qid; a.natSrc = 'bnf';
      return { ok: 1, flags: 1 };
    });
  const natGnd = await flagJob('GND', 'd-nb.info',
    authors.filter(a => !a.natQid && !(a.natQids || []).length && a.gndId).slice(0, cap),
    async a => {
      const qs = await gndAuthorCountry(clean(a.gndId));
      if (!qs.length) return { ok: 0, flags: 0 };
      a.natQid = qs[0]; if (qs.length > 1) a.natQids = qs; a.natSrc = 'gnd';
      return { ok: 1, flags: qs.length };
    });
  const natIdref = await flagJob('IdRef', 'idref.fr',
    authors.filter(a => !a.natQid && !(a.natQids || []).length && a.idrefId).slice(0, cap),
    async a => {
      const qs = await idrefAuthorCountry(a.idrefId);
      if (!qs.length) return { ok: 0, flags: 0 };
      a.natQid = qs[0]; if (qs.length > 1) a.natQids = qs; a.natSrc = 'idref';
      return { ok: 1, flags: qs.length };
    });
  const needBioAll = authors.filter(a => !a.bio && (a.wikiTitle || a.fullName));
  needBioAll.sort((x, y) => (y.wikiTitle ? 1 : 0) - (x.wikiTitle ? 1 : 0));
  const needBio = needBioAll.slice(0, cap);
  let nBio = 0, bioFails = 0, bioDown = false;
  if (needBio.length) process.stderr.write('  biographies Wikip\u00e9dia : ' + needBio.length + ' fiche(s) (lots de 20)\u2026\n');
  const wikiKey = s => String(s || '').toLowerCase().replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  for (const lang of ['fr', 'en']) {
    if (agentAborted(opts)) break;
    const todo = needBio.filter(a => !a.bio);
    if (!todo.length) break;
    for (let i = 0; i < todo.length && !bioDown && !agentAborted(opts); i += 20) {
      const group = todo.slice(i, i + 20);
      const titles = group.map(a => (a.wikiTitle || a.fullName || '').trim().replace(/\s+/g, '_')).filter(Boolean);
      let data = null;
      for (let attempt = 0; attempt < 3 && !data && !bioDown && !agentAborted(opts); attempt++) {
        try {
          const url = 'https://' + lang + '.wikipedia.org/w/api.php?format=json&action=query&redirects=1' +
            '&prop=extracts%7Cpageprops&exintro=1&explaintext=1&exlimit=max&ppprop=disambiguation' +
            '&titles=' + encodeURIComponent(titles.join('|'));
          data = await apiJSON(url);
        } catch (e) {
          failed = true;
          bioFails++;
          if (bioFails >= 3) {
            bioDown = true;
            process.stderr.write('  biographies : Wikip\u00e9dia injoignable \u2014 enrichissement abandonn\u00e9 pour ce passage (reprise au prochain passage, rien n\'est perdu)\n');
          } else await sleep(5000 * (attempt + 1));
        }
      }
      if (!data) continue;
      const q = (data.query || {});
      const steps = (q.normalized || []).concat(q.redirects || []);
      const resolve = t => {
        let cur = t, nxt, guard = 0;
        while (guard++ < 5 && (nxt = steps.find(s => s.from === cur))) cur = nxt.to;
        return cur;
      };
      const byTitle = {};
      for (const pid in (q.pages || {})) {
        const p = q.pages[pid];
        if (p.missing !== undefined) continue;
        if (p.pageprops && p.pageprops.disambiguation !== undefined) continue;
        if (isBadWikiPage(p.title)) continue;
        if (p.extract) byTitle[wikiKey(p.title)] = p;
      }
      for (const a of group) {
        if (a.bio) continue;
        let t = (a.wikiTitle || '').trim();
        if (t && isBadWikiPage(t)) { delete a.wikiTitle; t = ''; }
        if (!t) t = (a.fullName || '').trim();
        if (!t) continue;
        const p = byTitle[wikiKey(resolve(t))];
        if (!p || !p.extract) continue;
        a.bio = bioTrim(p.extract);
        if (!a.wikiTitle) a.wikiTitle = p.title;
        if (!a.wikiUrl) a.wikiUrl = 'https://' + lang + '.wikipedia.org/wiki/' + encodeURIComponent(p.title.replace(/ /g, '_'));
        nBio++;
      }
      process.stderr.write('  enrichissement : biographies ' + Math.min(i + 20, todo.length) + '/' + todo.length + ' (+' + nBio + ')\u2026\n');
      await sleep(1800);
    }
  }
  if (natAuthors || natBnf || natIdref || nBio) {
    process.stderr.write('  enrichissement : +' + natAuthors + ' drapeau(x) via Wikidata, +' + natBnf + ' via BnF, +' + natGnd + ' via GND, +' + natIdref + ' via IdRef (' + natFlags + ' nationalit\u00e9(s) au total), +' + nBio + ' biographie(s)\n');
  } else {
    process.stderr.write('  enrichissement : fiches d\u00e9j\u00e0 \u00e0 jour\n');
  }
  return { natAuthors, natFlags, nBio, failed };
}
/* ================= Validation des auteurs par sources officielles ================= */

const POET_STRONG_RE = /(po\u00e8te|poete|po\u00e9tesse|po\u00e9sie|po\u00e9tique|poet\b|poems|poetry)/i;
/* \u00c9crivain, romancier, essayiste seuls ne prouvent PAS la po\u00e9sie : un auteur ainsi d\u00e9crit,
   sans signal po\u00e9tique fort ni \u0153uvre certifi\u00e9e, suit le m\u00eame sort qu'un journaliste. */
const LITERARY_GENERIC_RE = /(\u00e9crivain|\u00e9crivaine|romancier|romanci\u00e8re|nouvelliste|essayiste|dramaturge|conteur|conteuse|writer|novelist|essayist|dramatist)/i;
const MUSIC_OCC_RE = /(organiste|compositeur|compositrice|pianiste|violoniste|celliste|chef d'orchestre|chanteur|chanteuse|musicien|musicienne|improvisateur|arrangeur|arrangeuse|fl\u00fbtiste|trompettiste|claveciniste|accord\u00e9oniste|guitariste|cantatrice|baryton|t\u00e9nor|soprano|alt0|mezzo)/i;
const CLERGY_RE = /(\u00e9v\u00eaque|\u00e9v\u00e8que|pr\u00eatre|pr\u00e9lat|cardinal|cur\u00e9\b|pasteur\b|rabbin|imam|moine|moniale|religieuse|s\u00e9minariste|bishop|priest|clergyman)/i;
const OTHER_NONPOET_RE = /(\bacteur\b|\bactrice\b|actor|actress|com\u00e9dien|com\u00e9dienne|peintre|painter|sculpteur|sculptor|graveur|dessinateur|illustrateur|caricaturiste|humoriste|sc\u00e9nariste|metteur en sc\u00e8ne|chor\u00e9graphe|danseur|danseuse|homme politique|femme politique|politicien|politicienne|footballeur|footballeuse|joueur de|joueuse de|g\u00e9n\u00e9ral de division|amiral|mar[ée]chal|math\u00e9maticien|m\u00e9decin|chirurgien|ing\u00e9nieur|juriste|magistrat|industriel|chef d'entreprise|escrimeur|boxeur|cycliste|tennisman|journaliste|reporter|photographe|pr\u00e9sentateur|pr\u00e9sentatrice|animateur de radio|animatrice de radio|animateur de t\u00e9l\u00e9vision|animatrice de t\u00e9l\u00e9vision|r\u00e9alisateur|r\u00e9alisatrice|producteur de cin\u00e9ma|productrice de cin\u00e9ma)/i;
const NON_PERSON_RE = /(commune fran|commune du d\u00e9partement|canton fran|arrondissement|communaut\u00e9 de communes|groupe musical|\balbum\b|extended play|\bfilm\b|s\u00e9rie t\u00e9l\u00e9vis\u00e9e|[\u00e9e]mission de t\u00e9l\u00e9vision|[\u00e9e]glise|ch\u00e2teau|monument historique|\bstade\b|\bprovince\b|district historique|municipality|circonscription [\u00e9e]lectorale|station de m\u00e9tro|gare de|\brue\b|\bavenue\b|\bboulevard\b|\bquartier\b)/i;

function nonPoetReason(a) {
  const txt = [(a.occupations || []).join(' '), a.description || '', String(a.bio || '').slice(0, 400), authorityText(a)].join(' ');
  if (POET_STRONG_RE.test(txt)) return null;
  const hits = [];
  for (const re of [MUSIC_OCC_RE, CLERGY_RE, OTHER_NONPOET_RE, LITERARY_GENERIC_RE]) {
    const m = txt.match(new RegExp(re.source, 'gi'));
    if (m) for (const hit of m) hits.push(hit.toLowerCase());
  }
  const uniq = [];
  for (const h of hits) if (uniq.indexOf(h) < 0) uniq.push(h);
  return uniq.length ? uniq.slice(0, 3).join(', ') : null;
}
function isNonPoetAuthor(a) { return !!nonPoetReason(a); }
function isMusicianAuthor(a) {
  const txt = [(a.occupations || []).join(' '), a.description || '', String(a.bio || '').slice(0, 400), authorityText(a)].join(' ');
  return MUSIC_OCC_RE.test(txt) && !POET_STRONG_RE.test(txt);
}
function suspectAuthor(a) {
  if (POET_STRONG_RE.test([(a.occupations || []).join(' '), a.description || '', String(a.bio || '').slice(0, 400), authorityText(a)].join(' '))) return false;
  if (NON_PERSON_RE.test(a.description || '')) return true;
  return isNonPoetAuthor(a);
}

/*
 * Sources officielles stockées dans la fiche : notice BnF (bnfArk — Bibliothèque nationale de France),
 * ISNI/VIAF (autorités internationales), Wikidata. Une fiche sans aucune de ces ancres ne peut pas
 * être validée en ligne : elle est listée « sans source officielle » — jamais supprimée pour autant.
 */
function officialSources(a) {
  const src = [];
  const evidence = authorityEvidence(a);
  const add = source => { if (!src.includes(source)) src.push(source); };
  if (a.bnfArk || evidence.bnf.poet || evidence.bnf.nonPoet) add('BnF');
  if (a.isniId) add('ISNI');
  if (a.viafId || evidence.viaf.poet || evidence.viaf.nonPoet) add('VIAF');
  if (a.gndId) add('GND');
  if (a.locId || evidence.loc.poet || evidence.loc.nonPoet) add('LoC');
  if (a.wikidataId) add('Wikidata');
  return src;
}

function authorVerdict(a) {
  const src = officialSources(a);
  if (suspectAuthor(a) || isMusicianAuthor(a)) return { verdict: 'suspect', sources: src };
  if (!src.length) return { verdict: 'sans-source', sources: src };
  return { verdict: 'valide', sources: src };
}

function auditAuthors(authors) {
  const out = { valide: [], suspect: [], 'sans-source': [] };
  for (const a of authors) {
    const v = authorVerdict(a);
    out[v.verdict].push({ id: a.id, nom: authorName(a), sources: v.sources, oeuvres: (a.works || []).length });
  }
  return out;
}

/*
 * Statut persisté par auteur (a.authorCert), qui fait avancer les passages :
 *  - 'certifie'   : au moins une œuvre certifiée poésie — validé ;
 *  - 'poete'      : poète confirmé par sa biographie/occupations, mais aucune œuvre
 *                   certifiée — conservé, en attente de certification des œuvres ;
 *  - 'a-verifier' : ajouté par un utilisateur sans preuve — relecture admin, jamais écarté automatiquement ;
 *  - 'ecarte'     : identité non poétique claire (journaliste, musicien, politique…) ET aucune œuvre
 *                   poétique certifiée — retiré seulement avec --prune-authors ;
 *  - 'inconnu'    : aucune information exploitable en ligne — conservé en l'état, plus jamais retraité.
 */
function certifiedWorkCount(a, cert, period) {
  return countCertifiedByPeriod(a, cert, period, (author, key, value) => hasReliableWorkCert(author, { [key]: value }) || USER_CERTS.has(value));
}

function poetProof(a, cert) {
  const reliableCount = certifiedWorkCount(a, cert);
  if (reliableCount) return { status: 'certifie', src: reliableCount + ' \u0153uvre(s) certifi\u00e9e(s)' };
  const authority = authorityProof(a);
  if (authority && authority.status === 'certifie') return authority;
  const txt = [(a.occupations || []).join(' '), a.description || '', String(a.bio || '').slice(0, 400), authorityText(a)].join(' ');
  if (POET_STRONG_RE.test(txt) || a.poetProfile) return { status: 'poete', src: a.poetProfile && !POET_STRONG_RE.test(txt) ? 'po\u00e8te confirm\u00e9 par Wikidata (aucune \u0153uvre certifi\u00e9e)' : 'po\u00e8te confirm\u00e9 par sa biographie (aucune \u0153uvre certifi\u00e9e)' };
  return null;
}

function authorCertStatus(a, cert) {
  const manualAdmin = manualAdminAuthorDecision(a);
  if (manualAdmin) return manualAdmin;
  const addedBy = String(a.addedBy || '');
  const proof = poetProof(a, cert);
  if (proof) return proof;
  if (/^u\d+/.test(addedBy)) return { status: 'a-verifier', src: 'ajout\u00e9 par un utilisateur — relecture admin' };
  const authority = authorityProof(a);
  const txt = [(a.occupations || []).join(' '), a.description || '', String(a.bio || '').slice(0, 400), authorityText(a)].join(' ');
  if (authority && authority.status === 'ecarte' && !a.poetProfile && !POET_STRONG_RE.test(txt)) return authority;
  if (suspectAuthor(a) || isMusicianAuthor(a)) {
    const reliableCount = certifiedWorkCount(a, cert);
    if (!reliableCount) {
      return { status: 'ecarte', src: 'profil non po\u00e9tique : ' + (nonPoetReason(a) || 'm\u00e9tier non po\u00e9tique') + ' (aucune \u0153uvre de po\u00e9sie certifi\u00e9e)' };
    }
    return { status: 'certifie', src: reliableCount + ' \u0153uvre(s) certifi\u00e9e(s) (profil non po\u00e9tique mais \u0153uvres valid\u00e9es)' };
  }
  const reliableCount = certifiedWorkCount(a, cert);
  if (!reliableCount && a.authorCert && a.authorCert.status === 'certifie') {
    return { status: 'poete', src: 'po\u00e8te confirm\u00e9 par sa biographie (aucune \u0153uvre certifi\u00e9e)' };
  }
  return { status: 'inconnu', src: officialSources(a).length ? 'sources officielles sans preuve po\u00e9tique' : 'aucune information en ligne' };
}

function stampAuthorCert(a, st) {
  const previous = a.authorCert || {};
  const proof = st.proof || (st.status === 'certifie' ? previous.proof || a.authorProof : null);
  a.authorCert = { status: st.status, src: st.src, date: new Date().toISOString() };
  if (proof) {
    a.authorCert.proof = proof;
    a.authorProof = proof;
  }
}

/* ================= Pool de workers ================= */

async function pool(items, n, fn) {
  let i = 0;
  const workers = [];
  for (let w = 0; w < Math.max(1, n); w++) {
    workers.push((async () => {
      while (i < items.length) {
        const idx = i++;
        try { await fn(items[idx], idx); } catch (e) {
          process.stderr.write('Erreur sur l\'élément ' + idx + ' : ' + e.message + '\n');
        }
      }
    })());
  }
  await Promise.all(workers);
}

/* ================= GitHub : téléchargement / publication ================= */

function localDataPath(name) { return path.join(__dirname, '..', '..', 'poesie-xxe', 'data', name); }
function readLocalJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) {
    if (e.code !== 'ENOENT') process.stderr.write('Fichier local illisible (' + file + ') : ' + e.message + '\n');
    return null;
  }
}
function emptyRemovalsData() { return { ecartes: [], oeuvres: [], reprisesAuteurs: [], reprisesOeuvres: [], invalidations: [] }; }
function normalizeRemovalsData(value) {
  const d = value || {};
  return {
    ecartes: Array.isArray(d.ecartes) ? d.ecartes : [],
    oeuvres: Array.isArray(d.oeuvres) ? d.oeuvres : [],
    reprisesAuteurs: Array.isArray(d.reprisesAuteurs) ? d.reprisesAuteurs : [],
    reprisesOeuvres: Array.isArray(d.reprisesOeuvres) ? d.reprisesOeuvres : [],
    invalidations: Array.isArray(d.invalidations) ? d.invalidations : []
  };
}

async function ghDownloadBase(repo) {
  const url = 'https://raw.githubusercontent.com/' + repo + '/main/poesie-xxe/data/base.json';
  const res = await fetchTO(url, { headers: { 'User-Agent': 'Laniakeon-Certificateur/1.0' }, timeout: DOWNLOAD_TIMEOUT });
  if (!res.ok) throw new Error('Téléchargement base.json : HTTP ' + res.status);
  const base = await responseJSON(res, DOWNLOAD_TIMEOUT);
  if (!base || !Array.isArray(base.authors)) throw new Error('base.json invalide : tableau authors absent');
  return base;
}

async function ghDownloadRemovals(repo) {
  try {
    const url = 'https://raw.githubusercontent.com/' + repo + '/main/poesie-xxe/data/removals.json';
    const res = await fetchTO(url, { headers: { 'User-Agent': 'Laniakeon-Certificateur/1.0' }, timeout: DOWNLOAD_TIMEOUT });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return normalizeRemovalsData(await responseJSON(res, DOWNLOAD_TIMEOUT));
  } catch (e) {
    const local = readLocalJson(localDataPath('removals.json'));
    if (local) {
      process.stderr.write('Journal distant indisponible (' + e.message + ') — utilisation du journal local.\n');
      return normalizeRemovalsData(local);
    }
    return emptyRemovalsData();
  }
}

async function ghPushFile(repo, token, filePath, obj, message) {
  const url = 'https://api.github.com/repos/' + repo + '/contents/' + filePath;
  const metaRes = await fetchTO(url, { headers: { 'User-Agent': 'Laniakeon-Certificateur/1.0', Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json' } });
  let sha = null;
  if (metaRes.ok) sha = (await responseJSON(metaRes)).sha;
  const payload = { message, content: Buffer.from(JSON.stringify(obj), 'utf8').toString('base64'), branch: 'main' };
  if (sha) payload.sha = sha;
  const res = await fetchTO(url, {
    method: 'PUT',
    headers: { 'User-Agent': 'Laniakeon-Certificateur/1.0', Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  if (!res.ok) throw new Error('Publication ' + filePath + ' : HTTP ' + res.status + ' — ' + (await responseText(res)).slice(0, 200));
  return true;
}

async function ghPushBase(repo, token, base, message, removals) {
  await ghPushFile(repo, token, 'poesie-xxe/data/base.json', base, message);
  if (removals) {
    const latest = await ghDownloadRemovals(repo);
    const merged = mergeRemovalsData(latest, removals);
    await ghPushFile(repo, token, 'poesie-xxe/data/removals.json', merged, 'Certificateur de bureau \u2014 journal des auteurs \u00e9cart\u00e9s et des \u0153uvres retir\u00e9es');
  }
  return true;
}

/* ===== Mode reprise : réintégrer les auteurs écartés et les œuvres retirées à tort ===== */

/* Sources de retrait d'œuvre qui se sont avérées faillibles (partitions BnF d'un vrai
 * recueil) — celles-là seules sont réintégrées ; « filtre de titre » reste définitif. */
function reintegrableWork(src) { return String(src || '').indexOf('BnF') === 0; }

function planReprise(oldAuthors, curAuthors, removals) {
  const curByName = new Map();
  for (const a of (curAuthors || [])) { const k = normNameKey(authorName(a)); if (k && !curByName.has(k)) curByName.set(k, a); }
  const oldByName = new Map();
  for (const a of (oldAuthors || [])) { const k = normNameKey(authorName(a)); if (k && !oldByName.has(k)) oldByName.set(k, a); }
  const dejaAuteurs = new Set((removals.reprisesAuteurs || []).map(n => normNameKey(n)));
  const invalidations = new Set((removals.invalidations || []).map(e => normNameKey(e && (e.nom || e.auteur))));
  const toAdd = [];
  const seen = new Set();
  const ecartes = [];
  const nomsRepris = [];
  for (const e of (removals.ecartes || [])) {
    const k = normNameKey(e && e.nom);
    if (!k || dejaAuteurs.has(k) || invalidations.has(k)) { ecartes.push(e); continue; }
    if (curByName.has(k) || seen.has(k)) { continue; }
    seen.add(k);
    const old = oldByName.get(k);
    if (old) {
      const rec = JSON.parse(JSON.stringify(old));
      if (rec.authorCert && rec.authorCert.status === 'ecarte') delete rec.authorCert;
      toAdd.push(rec);
    } else {
      toAdd.push({ fullName: e.nom, works: [], manualWorks: [], owned: [], status: 'library', addedBy: 'reprise' });
    }
    nomsRepris.push(e.nom);
  }
  const dejaOeuvres = new Set((removals.reprisesOeuvres || []).map(o => (o && o.auteur) + '|' + (o && o.oeuvre)));
  const oeuvres = [];
  const oeuvresReprises = [];
  let reintegreesOeuvres = 0;
  for (const o of (removals.oeuvres || [])) {
    if (!reintegrableWork(o && o.source)) { oeuvres.push(o); continue; }
    const pair = (o && o.auteur) + '|' + (o && o.oeuvre);
    if (dejaOeuvres.has(pair)) { oeuvres.push(o); continue; }
    const ak = normNameKey((o && o.auteur) || '');
    const wk = normWorkKey((o && o.oeuvre) || '');
    const holder = ak ? (toAdd.find(x => normNameKey(authorName(x)) === ak) || curByName.get(ak)) : null;
    if (!holder || !wk) { oeuvres.push(o); continue; }
    const all = [].concat(holder.works || [], holder.manualWorks || [], holder.owned || []);
    if (all.some(w => normWorkKey(w) === wk)) { reintegreesOeuvres++; oeuvresReprises.push({ auteur: o.auteur, oeuvre: o.oeuvre }); continue; }
    holder.works = (holder.works || []).concat([o.oeuvre]);
    if (holder.workCert) delete holder.workCert[wk];
    if (holder.workCertTrace) delete holder.workCertTrace[wk];
    reintegreesOeuvres++;
    oeuvresReprises.push({ auteur: o.auteur, oeuvre: o.oeuvre });
  }
  return { toAdd, ecartes, oeuvres, reintegreesOeuvres, nomsRepris, oeuvresReprises };
}

async function ghListCommits(repo, token) {
  const url = 'https://api.github.com/repos/' + repo + '/commits?path=' + encodeURIComponent('poesie-xxe/data/base.json') + '&per_page=30';
  const headers = { 'User-Agent': 'Laniakeon-Certificateur/1.0', Accept: 'application/vnd.github+json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetchTO(url, { headers });
  if (!res.ok) throw new Error('Historique base.json : HTTP ' + res.status);
  const arr = await responseJSON(res);
  return (Array.isArray(arr) ? arr : []).map(c => ({
    sha: c.sha,
    parent: (c.parents && c.parents[0] && c.parents[0].sha) || null,
    message: (c.commit && c.commit.message) || ''
  }));
}

async function ghBaseAtSha(repo, sha) {
  const url = 'https://raw.githubusercontent.com/' + repo + '/' + sha + '/poesie-xxe/data/base.json';
  const res = await fetchTO(url, { headers: { 'User-Agent': 'Laniakeon-Certificateur/1.0' } });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return await responseJSON(res);
}

async function runReprise(opts) {
  process.stderr.write('Reprise : téléchargement de la base partagée et du journal des écartés…\n');
  const base = await ghDownloadBase(opts.repo);
  const rem = await ghDownloadRemovals(opts.repo);
  if (!rem.ecartes.length && !rem.oeuvres.length) { console.log('Journal vide : rien à réintégrer.'); return; }
  const commits = await ghListCommits(opts.repo, opts.token);
  const idx = commits.findIndex(c => /certificateur/i.test(c.message));
  const target = idx >= 0 ? commits[idx] : commits[0];
  let oldAuthors = [];
  if (target && target.parent) {
    process.stderr.write('Reprise : récupération de la base d\u2019avant le dernier passage (commit ' + target.parent.slice(0, 7) + ')…\n');
    try {
      oldAuthors = ((await ghBaseAtSha(opts.repo, target.parent)).authors || []);
    } catch (e) {
      console.log('  historique illisible (' + e.message + ') — les fiches seront recréées minimales (nom seul).');
    }
  }
  const plan = planReprise(oldAuthors, base.authors, rem);
  const complets = plan.toAdd.filter(a => (a.works || []).length || a.bio || a.bnfArk || a.wikidataId).length;
  console.log('--- Reprise ---');
  console.log('auteurs réintégrés : ' + plan.toAdd.length + ' (' + complets + ' avec leur fiche complète d\u2019avant passage, ' + (plan.toAdd.length - complets) + ' recréé(s) minimal) ');
  console.log('œuvres réintégrées : ' + plan.reintegreesOeuvres + ' (sources BnF — partitions d\u2019un vrai recueil)');
  console.log('restent écartés/retirés : ' + plan.ecartes.length + ' auteur(s), ' + plan.oeuvres.length + ' œuvre(s)');
  console.log('immunité : les ' + plan.nomsRepris.length + ' nom(s) réintégré(s) ne seront plus jamais réintégrés par une reprise ultérieure (une seule chance par nom).');
  if (!plan.toAdd.length && !plan.reintegreesOeuvres) { console.log('Rien à réintégrer : la base est déjà à jour.'); return; }
  base.authors = (base.authors || []).concat(plan.toAdd);
  const removals = {
    maj: new Date().toISOString(),
    ecartes: plan.ecartes,
    oeuvres: plan.oeuvres,
    reprisesAuteurs: (rem.reprisesAuteurs || []).concat(plan.nomsRepris).slice(-2000),
    reprisesOeuvres: (rem.reprisesOeuvres || []).concat(plan.oeuvresReprises).slice(-4000),
    invalidations: rem.invalidations || []
  };
  if (opts.out) {
    fs.writeFileSync(opts.out, JSON.stringify(base));
    fs.writeFileSync(opts.out.replace(/\.json$/, '') + '-removals.json', JSON.stringify(removals, null, 1));
    console.log('Base écrite : ' + opts.out);
  }
  if (opts.push) {
    if (opts.dryRun) { console.log('--dry-run : publication ignorée.'); return; }
    if (!opts.token) { console.error('--push nécessite --token ghp_… ou GH_TOKEN.'); process.exit(1); }
    process.stderr.write('Publication de la base et du journal allégé…\n');
    await ghPushBase(opts.repo, opts.token, base, 'Certificateur de bureau — reprise : ' + plan.toAdd.length + ' auteur(s) réintégré(s), ' + plan.reintegreesOeuvres + ' œuvre(s) réintégrée(s)', removals);
    console.log('Publié sur ' + opts.repo + ' — le prochain passage normal rejugera les réintégrés avec les règles à jour.');
  } else if (!opts.out) {
    console.log('Aperçu uniquement (ni --out ni --push) : aucune donnée écrite.');
  }
}

/* ================= Découverte de nouveaux auteurs (port des pistes Wikidata de l'APK) ================= */

const WD_FIRST_YEAR = 1830;
const WD_LAST_YEAR = 2000;
const DISCOVERY_CYCLE_GAP = 30000;

async function decPoetsBorn(year) {
  const query =
    'SELECT ?item ?label WHERE {' +
    ' ?item wdt:P106 wd:Q49757 ; wdt:P569 ?birth .' +
    ' FILTER(YEAR(?birth) = ' + year + ')' +
    ' ?article schema:about ?item ; schema:isPartOf <https://fr.wikipedia.org/> .' +
    ' ?item rdfs:label ?label .' +
    ' FILTER(LANG(?label) = "fr")' +
    '} LIMIT 60';
  const data = await apiJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query));
  const out = [];
  for (const b of ((data.results && data.results.bindings) || [])) {
    const qid = ((b.item && b.item.value) || '').split('/').pop();
    const label = (b.label && b.label.value) || '';
    if (qid && label) out.push({ qid, label });
  }
  return out;
}

async function decPoetsBornIntl(year) {
  const query =
    'SELECT ?item ?label WHERE {' +
    ' ?item wdt:P106 wd:Q49757 ; wdt:P569 ?birth .' +
    ' FILTER(YEAR(?birth) = ' + year + ')' +
    ' ?item wdt:P1412 wd:Q150 .' +
    ' ?item wikibase:sitelinks ?sl . FILTER(?sl >= 1)' +
    ' ?item rdfs:label ?label .' +
    ' FILTER(LANG(?label) = "fr")' +
    '} LIMIT 60';
  const data = await apiJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query));
  const out = [];
  for (const b of ((data.results && data.results.bindings) || [])) {
    const qid = ((b.item && b.item.value) || '').split('/').pop();
    const label = (b.label && b.label.value) || '';
    if (qid && label) out.push({ qid, label });
  }
  return out;
}

async function decPoetsFrenchNat(year) {
  const query =
    'SELECT ?item ?label WHERE {' +
    ' ?item wdt:P106 wd:Q49757 ; wdt:P569 ?birth ; wdt:P27 wd:Q142 .' +
    ' FILTER(YEAR(?birth) = ' + year + ')' +
    ' ?item rdfs:label ?label .' +
    ' FILTER(LANG(?label) = "fr")' +
    '} LIMIT 200';
  const data = await apiJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query));
  const out = [];
  for (const b of ((data.results && data.results.bindings) || [])) {
    const qid = ((b.item && b.item.value) || '').split('/').pop();
    const label = (b.label && b.label.value) || '';
    if (qid && label) out.push({ qid, label });
  }
  return out;
}

function parseFrenchPoetRows(data) {
  const out = [];
  const byQid = new Map();
  for (const b of ((data.results && data.results.bindings) || [])) {
    const qid = ((b.item && b.item.value) || '').split('/').pop();
    const label = (b.label && b.label.value) || '';
    if (!qid || !label || /^[Qq]\d+$/.test(label)) continue;
    let row = byQid.get(qid);
    if (!row) {
      row = {
        qid, label,
        birth: b.birth ? rawYear(b.birth.value) : null,
        death: b.death ? rawYear(b.death.value) : null,
        natQid: null, natQids: [], description: '', occupations: []
      };
      byQid.set(qid, row);
      out.push(row);
    }
    const nat = b.nat ? ((b.nat.value || '').split('/').pop()) : '';
    if (nat) {
      if (!row.natQid) row.natQid = nat;
      if (!row.natQids.includes(nat)) row.natQids.push(nat);
    }
    if (!row.description && b.desc) row.description = b.desc.value;
  }
  return out;
}

function frenchDiscoveryCriterion(opts) {
  if (opts && opts.francophone) {
    return '{ ?item wdt:P27 wd:Q142 } UNION { ?item wdt:P19 ?pob . ?pob wdt:P17 wd:Q142 }' +
      ' UNION { ?item wdt:P1412 wd:Q150 } UNION { ?item wdt:P103 wd:Q150 }';
  }
  return '{ ?item wdt:P27 wd:Q142 }';
}

function filterFrenchDiscoveryRows(rows, opts) {
  if (opts && opts.francophone) return rows;
  return rows.filter(row => {
    const french = row.natQid === 'Q142' || (row.natQids || []).includes('Q142');
    return french && !!(row.birth || row.death);
  });
}

async function decPoetsFrenchTwentieth(year, opts) {
  const selectedYear = Number.isInteger(year) && year >= WD_FIRST_YEAR && year <= WD_LAST_YEAR ? year : null;
  const birthFilter = selectedYear
    ? 'FILTER(YEAR(?birth) = ' + selectedYear + ')'
    : 'FILTER(YEAR(?birth) >= ' + WD_FIRST_YEAR + ' && YEAR(?birth) <= ' + WD_LAST_YEAR + ')';
  const franceCriterion = frenchDiscoveryCriterion(opts);
  const query =
    'SELECT ?item ?label ?birth ?death ?nat ?desc WHERE {' +
    ' { SELECT DISTINCT ?item ?label ?birth ?death WHERE {' +
    ' ?item wdt:P106/wdt:P279* wd:Q49757 ; wdt:P569 ?birth .' +
    ' OPTIONAL { ?item wdt:P570 ?death . }' +
    ' ' + franceCriterion + ' ' +
    ' OPTIONAL { ?item rdfs:label ?lfr . FILTER(LANG(?lfr) = "fr") }' +
    ' OPTIONAL { ?item rdfs:label ?len . FILTER(LANG(?len) = "en") }' +
    ' BIND(COALESCE(?lfr, ?len, ?item) AS ?label)' +
    ' ' + birthFilter +
    ' FILTER(!BOUND(?death) || YEAR(?death) >= 1901)' +
    ' FILTER(!STRSTARTS(STR(?label), "http"))' +
    ' } LIMIT 500' +
    ' }' +
    ' OPTIONAL { ?item wdt:P27 ?nat . }' +
    ' OPTIONAL { ?item schema:description ?descFr . FILTER(LANG(?descFr) = "fr") }' +
    ' OPTIONAL { ?item schema:description ?descEn . FILTER(LANG(?descEn) = "en") }' +
    ' BIND(COALESCE(?descFr, ?descEn, "") AS ?desc)' +
    '} LIMIT 5000';
  const request = opts && opts.apiJSON || apiJSON;
  const data = await request('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query), opts);
  return filterFrenchDiscoveryRows(parseFrenchPoetRows(data), opts);
}

async function decPoetsFrenchActiveXX(year, opts) {
  const options = opts || (year && typeof year === 'object' ? year : {});
  const franceCriterion = frenchDiscoveryCriterion(options);
  const evidenceFilter = options.francophone ? '' : ' FILTER(BOUND(?birth) || BOUND(?death))';
  const query =
    'SELECT ?item ?label ?birth ?death ?nat ?desc WHERE {' +
    ' { SELECT DISTINCT ?item ?label ?birth ?death WHERE {' +
    ' ?item wdt:P106/wdt:P279* wd:Q49757 .' +
    ' OPTIONAL { ?item wdt:P569 ?birth . }' +
    ' OPTIONAL { ?item wdt:P570 ?death . }' +
    ' ' + franceCriterion + ' ' +
    ' OPTIONAL { ?item rdfs:label ?lfr . FILTER(LANG(?lfr) = "fr") }' +
    ' OPTIONAL { ?item rdfs:label ?len . FILTER(LANG(?len) = "en") }' +
    ' BIND(COALESCE(?lfr, ?len, ?item) AS ?label)' +
    ' FILTER(!BOUND(?birth) || YEAR(?birth) < ' + WD_FIRST_YEAR + ')' +
    evidenceFilter +
    ' FILTER(!BOUND(?death) || YEAR(?death) >= 1901)' +
    ' FILTER(!STRSTARTS(STR(?label), "http"))' +
    ' } LIMIT 300' +
    ' }' +
    ' OPTIONAL { ?item wdt:P27 ?nat . }' +
    ' OPTIONAL { ?item schema:description ?descFr . FILTER(LANG(?descFr) = "fr") }' +
    ' OPTIONAL { ?item schema:description ?descEn . FILTER(LANG(?descEn) = "en") }' +
    ' BIND(COALESCE(?descFr, ?descEn, "") AS ?desc)' +
    '} LIMIT 3000';
  const request = options.apiJSON || apiJSON;
  const data = await request('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query), options);
  return filterFrenchDiscoveryRows(parseFrenchPoetRows(data), options);
}

async function decPoetsByLangYear(year, langQid, langCode) {
  const query =
    'SELECT ?item ?label WHERE {' +
    ' ?item wdt:P106 wd:Q49757 ; wdt:P569 ?birth .' +
    ' { ?item wdt:P1412 wd:' + langQid + ' } UNION { ?item wdt:P103 wd:' + langQid + ' } .' +
    ' FILTER(YEAR(?birth) = ' + year + ')' +
    ' OPTIONAL { ?item rdfs:label ?lfr . FILTER(LANG(?lfr) = "fr") }' +
    ' OPTIONAL { ?item rdfs:label ?llang . FILTER(LANG(?llang) = "' + langCode + '") }' +
    ' OPTIONAL { ?item rdfs:label ?len . FILTER(LANG(?len) = "en") }' +
    ' BIND(COALESCE(?lfr, ?llang, ?len) AS ?label)' +
    ' FILTER(BOUND(?label))' +
    '} LIMIT 200';
  const data = await apiJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query));
  const out = [];
  for (const b of ((data.results && data.results.bindings) || [])) {
    const qid = ((b.item && b.item.value) || '').split('/').pop();
    const label = (b.label && b.label.value) || '';
    if (qid && label) out.push({ qid, label });
  }
  return out;
}

async function decPoetesses(year) {
  const query =
    'SELECT ?item ?label ?nat WHERE {' +
    ' ?item wdt:P106 wd:Q49757 ; wdt:P569 ?birth ; wdt:P21 wd:Q6581072 .' +
    ' FILTER(YEAR(?birth) = ' + year + ')' +
    ' OPTIONAL { ?item wdt:P27 ?nat }' +
    ' OPTIONAL { ?item rdfs:label ?lfr . FILTER(LANG(?lfr) = "fr") }' +
    ' OPTIONAL { ?item rdfs:label ?lar . FILTER(LANG(?lar) = "ar") }' +
    ' BIND(COALESCE(?lfr, ?lar, "") AS ?label)' +
    '} LIMIT 80';
  const data = await apiJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query));
  const out = [];
  for (const b of ((data.results && data.results.bindings) || [])) {
    const qid = ((b.item && b.item.value) || '').split('/').pop();
    const label = (b.label && b.label.value) || '';
    const nat = ((b.nat && b.nat.value) || '').split('/').pop();
    if (qid && label) out.push({ qid, label, natQid: nat });
  }
  return out;
}

async function decPoetsFrancophonie(year) {
  const query =
    'SELECT ?item ?label ?nat WHERE {' +
    ' ?item wdt:P106 wd:Q49757 ; wdt:P569 ?birth ; wdt:P27 ?nat .' +
    ' FILTER(YEAR(?birth) = ' + year + ')' +
    ' FILTER(?nat IN (wd:Q31, wd:Q39, wd:Q16, wd:Q32, wd:Q235, wd:Q262, wd:Q1028, wd:Q948, wd:Q79, wd:Q822, wd:Q858, wd:Q796, wd:Q219060))' +
    ' OPTIONAL { ?item rdfs:label ?lfr . FILTER(LANG(?lfr) = "fr") }' +
    ' OPTIONAL { ?item rdfs:label ?lar . FILTER(LANG(?lar) = "ar") }' +
    ' BIND(COALESCE(?lfr, ?lar, "") AS ?label)' +
    '} LIMIT 80';
  const data = await apiJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query));
  const out = [];
  for (const b of ((data.results && data.results.bindings) || [])) {
    const qid = ((b.item && b.item.value) || '').split('/').pop();
    const label = (b.label && b.label.value) || '';
    const nat = ((b.nat && b.nat.value) || '').split('/').pop();
    if (qid && label) out.push({ qid, label, natQid: nat });
  }
  return out;
}

async function decPoetsByNats(year, natQids, limit) {
  const query =
    'SELECT ?item ?label ?nat WHERE {' +
    ' ?item wdt:P106 wd:Q49757 ; wdt:P569 ?birth ; wdt:P27 ?nat .' +
    ' FILTER(YEAR(?birth) = ' + year + ')' +
    ' FILTER(?nat IN (wd:' + natQids.join(', wd:') + '))' +
    ' OPTIONAL { ?item rdfs:label ?lfr . FILTER(LANG(?lfr) = "fr") }' +
    ' OPTIONAL { ?item rdfs:label ?lar . FILTER(LANG(?lar) = "ar") }' +
    ' BIND(COALESCE(?lfr, ?lar, "") AS ?label)' +
    '} LIMIT ' + (limit || 80);
  const data = await apiJSON('https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query));
  const out = [];
  for (const b of ((data.results && data.results.bindings) || [])) {
    const qid = ((b.item && b.item.value) || '').split('/').pop();
    const label = (b.label && b.label.value) || '';
    const nat = ((b.nat && b.nat.value) || '').split('/').pop();
    if (qid && label) out.push({ qid, label, natQid: nat });
  }
  return out;
}

const AFRIQUE_NATS = ['Q1041', 'Q912', 'Q1008', 'Q1006', 'Q1009', 'Q1019', 'Q790', 'Q962', 'Q965', 'Q945', 'Q1032', 'Q971', 'Q974', 'Q1000'];

const DECOUVRIR_PISTES = [
  {
    key: 'frenchXX',
    unique: true,
    sources: [
      { fn: decPoetsFrenchTwentieth, source: year => 'Wikidata — poésie française du XXe siècle' + (year ? ' — naissance ' + year : '') },
      { fn: decPoetsFrenchActiveXX, source: () => 'Wikidata — poètes français actifs au XXe siècle hors fenêtre de naissance', once: true }
    ]
  }
];

function decPointeurPath() { return path.join(__dirname, 'decouverte-pointeur.json'); }

function decLoadPointeur(filePath) {
  try { return JSON.parse(fs.readFileSync(filePath || decPointeurPath(), 'utf8')) || {}; } catch (e) { return {}; }
}

function decSavePointeur(pt, filePath) {
  try { fs.writeFileSync(filePath || decPointeurPath(), JSON.stringify(pt, null, 1)); } catch (e) { /* lecture seule : reprise impossible, sans gravité */ }
}

function decAborted(opts) { return !!(opts.signal && opts.signal.aborted); }

async function decPause(opts, milliseconds) {
  if (decAborted(opts) || !milliseconds) return;
  await new Promise(resolve => {
    let timer = null;
    const finish = () => {
      if (timer) clearTimeout(timer);
      if (opts.signal) opts.signal.removeEventListener('abort', finish);
      resolve();
    };
    timer = setTimeout(finish, milliseconds);
    if (opts.signal) opts.signal.addEventListener('abort', finish, { once: true });
  });
}

function dedupeWorksList(items) {
  const seen = new Set();
  const out = [];
  for (const it of items) {
    const title = String((it && it.title) || '').trim();
    if (!title || /^[Qq]\d+$/.test(title)) continue;
    const k = normWorkKey(title);
    const ek = editionKey(title);
    if (k && seen.has(k)) continue;
    if (ek && seen.has(ek)) continue;
    if (k) seen.add(k);
    if (ek) seen.add(ek);
    const k2 = k.replace(/\b(1[5-9]\d{2}|20\d{2})\b/g, '#').replace(/\b\d{1,2}\b/g, '#').replace(/\s+/g, ' ').trim();
    if (k2 && k2 !== k) {
      if (seen.has(k2)) continue;
      seen.add(k2);
    }
    out.push({ title, year: (it && it.year) || null });
  }
  return out.slice(0, 200);
}

function isTwentiethCentury(row) {
  if (!row.birth) return true;
  const birth = parseInt(row.birth, 10);
  const death = parseInt(row.death, 10);
  if (!birth || birth > 2000) return false;
  if (birth < 1830) return !!death && death >= 1901;
  if (death && death < birth) return false;
  return !death || death >= 1901;
}

async function decouvrirRevues(opts) {
  const options = opts || {};
  const rows = options.revueRows || await fetchWikidataRevues({
    timeout: options.revueTimeout || 30000,
    apiJSON: options.revueApiJSON
  });
  const revues = filterRevues(rows, { q: options.revueQuery || '', limit: options.revueLimit || 1000 });
  process.stderr.write('Chercheur : ' + revues.length + ' revue(s) poétique(s) du XXe siècle trouvée(s), sans les confondre avec les auteurs ou les œuvres.\n');
  if (typeof options.onRevues === 'function') await options.onRevues(revues);
  return revues;
}

async function decouvrirAuteurs(base, opts) {
  const metrics = opts.metrics || null;
  const yearMode = opts.recherche === true;
  const continuous = yearMode && opts.decouvrirAnnees == null;
  const workDateBudget = opts.workDateBudget || { remaining: opts.workDateCap == null ? 50 : Math.max(0, parseInt(opts.workDateCap, 10) || 0) };
  const pointerFile = opts.pointerFile || decPointeurPath();
  const pointeur = decLoadPointeur(pointerFile);
  const annees = Math.max(1, parseInt(opts.decouvrirAnnees, 10) || 3);
  const existingQ = new Set((base.authors || []).map(a => a.wikidataId && String(a.wikidataId).toUpperCase()).filter(Boolean));
  const existingN = new Set((base.authors || []).map(a => normNameKey(a.fullName || authorName(a))).filter(Boolean));
  const discoveryKey = row => keyOf({ wikidataId: row.qid, fullName: row.label });
  if (decAborted(opts)) return 0;
  const rem = opts.removals !== undefined ? opts.removals : await ghDownloadRemovals(opts.repo);
  if (decAborted(opts)) return 0;
  process.stderr.write('Découverte : lecture des candidats Wikidata…\n');
  const addRemovalNames = removals => {
    const value = removals || {};
    for (const e of (value.ecartes || [])) existingN.add(normNameKey(e.nom));
    for (const e of (value.invalidations || [])) existingN.add(normNameKey(e.nom || e.auteur || (e.fiche && (e.fiche.fullName || [e.fiche.first, e.fiche.last].filter(Boolean).join(' ')))));
    for (const e of (value.ecartes || []).concat(value.invalidations || [])) {
      const qid = e && (e.wikidataId || e.qid || (e.fiche && e.fiche.wikidataId));
      if (qid) existingQ.add(String(qid).toUpperCase());
    }
  };
  addRemovalNames(rem);
  const refreshLocalRemovals = () => {
    if (!continuous || opts.removals !== undefined) return;
    const local = readLocalJson(localDataPath('removals.json'));
    if (local) {
      addRemovalNames(normalizeRemovalsData(local));
      for (const name of existingN) seenN.add(name);
    }
  };
  const seenQ = new Set();
  const seenN = new Set(existingN);
  for (const key of opts.knownNames || []) seenN.add(key);
  const bulkWorksFn = opts.wikidataAuthorsWorksBulk || wikidataAuthorsWorksBulk;
  const authorWorksFn = opts.wikidataAuthorWorks || wikidataAuthorWorks;
  let added = 0, skipped = 0, unproven = 0;
  const discoveryPistes = opts.discoveryPistes || DECOUVRIR_PISTES;
  for (const originalPiste of discoveryPistes) {
    const piste = Object.assign({}, originalPiste, { unique: originalPiste.unique && !yearMode });
    let y = parseInt(opts.decouvrirAnnee, 10) || parseInt(pointeur[piste.key], 10) || WD_FIRST_YEAR;
    if (isNaN(y) || y < WD_FIRST_YEAR || y > WD_LAST_YEAR) y = WD_FIRST_YEAR;
    const iterations = piste.unique ? 1 : continuous ? Infinity : annees;
    let continuousCompleted = false;
    const onceAttempted = new Set();
    for (let i = 0; i < iterations && (piste.unique || continuous || y <= WD_LAST_YEAR); i++) {
      if (decAborted(opts)) break;
      refreshLocalRemovals();
      const year = piste.unique ? 0 : y;
      let failed = false;
      for (const src of piste.sources) {
        if (decAborted(opts)) break;
        if (src.once && onceAttempted.has(src)) continue;
        if (src.once) onceAttempted.add(src);
        if (metrics) metrics.requests++;
        let rows = [];
        try {
          rows = await src.fn(year, opts);
        } catch (e) {
          failed = true;
          process.stderr.write('  Découverte : ' + src.source(year) + ' indisponible (' + e.message + ') — à réessayer au prochain tour\n');
          continue;
        }
        if (decAborted(opts)) break;
        if (metrics) metrics.rows += rows.length;
        process.stderr.write('Découverte : ' + rows.length + ' résultat(s) Wikidata, certification des œuvres en flux par lots…\n');
        const batchQ = new Set();
        const pendingN = new Set();
        const eligibleRow = row => row && row.qid && row.label && !/^[Qq]\d+$/.test(row.label) && isTwentiethCentury(row) && !seenQ.has(row.qid) && !existingQ.has(row.qid) && !seenN.has(normNameKey(row.label)) && !pendingN.has(normNameKey(row.label)) && !(opts.knownKeys && opts.knownKeys.has(discoveryKey(row)));
        const firstRow = rows.find(eligibleRow);
        const remainingRows = firstRow ? rows.filter(row => row !== firstRow) : rows;
        const batchSize = Math.max(1, Math.min(20, opts.bulkSize || 10));
        const batches = firstRow ? [[firstRow]] : [];
        for (let i = 0; i < remainingRows.length; i += batchSize) batches.push(remainingRows.slice(i, i + batchSize));
        await pool(batches, Math.max(1, Math.min(4, opts.sourceWorkers || opts.workers || 3)), async batchRows => {
          const bulkQids = Array.from(new Set(batchRows.filter(eligibleRow).map(row => row.qid)));
          const bulkWorksP = bulkQids.length ? bulkWorksFn(bulkQids, opts).catch(() => new Map()) : Promise.resolve(new Map());
          let nouv = 0;
          await pool(batchRows, opts.workers || 3, async row => {
            if (decAborted(opts) || !row.qid || !row.label || /^[Qq]\d+$/.test(row.label)) return;
            if (!isTwentiethCentury(row)) { seenQ.add(row.qid); skipped++; return; }
            if (batchQ.has(row.qid) || seenQ.has(row.qid) || existingQ.has(row.qid) || (opts.knownKeys && opts.knownKeys.has(discoveryKey(row)))) return;
            batchQ.add(row.qid);
            const nameKey = normNameKey(row.label);
            if (seenN.has(nameKey) || pendingN.has(nameKey)) { seenQ.add(row.qid); skipped++; return; }
            pendingN.add(nameKey);
            try {
              let works = [];
              let rawWorks = [];
              try {
                const bulkWorks = await bulkWorksP;
                if (decAborted(opts)) return;
                const bulkQid = String(row.qid).toUpperCase();
                rawWorks = bulkWorks.has(bulkQid) ? bulkWorks.get(bulkQid) : await authorWorksFn(row.qid, opts);
                rawWorks = rawWorks || [];
                const candidate = { fullName: row.label, wikidataId: row.qid, description: row.description || '', occupations: row.occupations || [], poetProfile: true };
                const hasPoeticEvidence = rawWorks.some(work => work && work.verdict === 'poetic');
                const decision = integrationDecision(candidate, rawWorks);
                if (!decision.integrate && rawWorks.some(work => work && work.verdict === 'prose') && !opts.delegateCertificationToAgent) {
                  seenQ.add(row.qid); seenN.add(nameKey);
                  if (hasPoeticEvidence) skipped++; else unproven++;
                  return;
                }
                works = dedupeWorksList(rawWorks);
              } catch (e) {
                failed = true;
                process.stderr.write('  Découverte : œuvres de ' + row.label + ' indisponibles (' + e.message + ') — fiche ignorée, à reprendre au prochain tour\n');
                return;
              }
              if (!works.length) { unproven++; seenQ.add(row.qid); seenN.add(nameKey); return; }
              if (decAborted(opts) || seenN.has(nameKey)) return;
              const parts = String(row.label).trim().split(/\s+/);
              const entry = {
                id: 'a' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7),
                first: parts.length > 1 ? parts.slice(0, -1).join(' ') : row.label.trim(),
                last: parts.length > 1 ? parts[parts.length - 1] : '',
                fullName: row.label.trim(),
                status: 'library',
                wikidataId: row.qid,
                poetProfile: true,
                source: src.source(year),
                addedBy: 'certificateur',
                addedAt: Date.now(),
                works: works.map(w => w.title)
              };
              if (row.natQid) entry.natQid = row.natQid;
              if (Array.isArray(row.natQids) && row.natQids.length) entry.natQids = row.natQids.slice();
              if (opts.onCandidate) {
                entry.researchEvidence = rawWorks.map(w => ({ title: w.title, verdict: w.verdict, src: 'Wikidata', lang: w.lang || null, year: w.year || null }));
                entry.researchAuthorLabel = rawWorks.autLabel || null;
              }
              if (opts.delegateCertificationToAgent && opts.onCandidate) {
                entry.state = 'attente';
                const queued = await opts.onCandidate(entry);
                seenQ.add(row.qid); seenN.add(nameKey);
                existingQ.add(row.qid); existingN.add(normNameKey(entry.fullName));
                if (queued !== false) { nouv++; added++; }
                return;
              }
              const preliminary = applyCertification(entry, rawWorks, null, {});
              entry.works = preliminary.works;
              entry.workCert = preliminary.cert;
              entry.workCertTrace = preliminary.certTrace;
              let decision = quickAuthorDecision(entry);
              if (!hasReliableWorkCert(entry, entry.workCert) || !decision || decision.status !== 'certifie') {
                try {
                  const certifyDiscovery = opts.certifyDiscovery || opts.certifyResearch || certifyAuthor;
                  const certification = await certifyDiscovery(entry, Object.assign({}, opts, {
                    quickOnly: false,
                    webCap: Math.min(opts.webCap || 30, 8),
                    onQuickDecision: undefined
                  })) || {};
                  entry.works = certification.works || entry.works;
                  entry.workCert = certification.cert || {};
                  entry.workCertTrace = certification.certTrace || entry.workCertTrace || {};
                  decision = certification.authorDecision || authorCertStatus(entry, entry.workCert);
                } catch (e) {
                  failed = true;
                  process.stderr.write('  Découverte : certification de ' + row.label + ' impossible (' + e.message + ') — fiche ignorée, à reprendre au prochain tour\n');
                  return;
                }
              }
              if (!hasReliableWorkCert(entry, entry.workCert) || !decision || decision.status !== 'certifie') {
                unproven++;
                seenQ.add(row.qid); seenN.add(nameKey); return;
              }
              stampAuthorCert(entry, decision);
              await enrichResearchWorkDates(entry, Object.assign({}, opts, { workDateBudget }));
              process.stderr.write('  ✅ ' + authorName(entry) + ' : ' + certifiedWorkCount(entry, entry.workCert) + ' œuvre(s) certifiée(s) — certification immédiate\n');
              if (opts.onCandidate) entry.state = 'certifie';
              const queued = opts.onCandidate ? await opts.onCandidate(entry) : (base.authors.push(entry), true);
              seenQ.add(row.qid); seenN.add(nameKey);
              existingQ.add(row.qid); existingN.add(normNameKey(entry.fullName));
              if (queued === false) return;
              nouv++; added++;
            } finally {
              pendingN.delete(nameKey);
            }
          });
          if (nouv) process.stderr.write('  Découverte : ' + src.source(year) + ' — ' + nouv + (opts.delegateCertificationToAgent ? ' candidat(s) transmis(s) au second agent' : (opts.onCandidate ? ' auteur(s) certifié(s) transmis(s) à l’intégration' : ' nouveau(x) auteur(s) avec preuve')) + '\n');
        });
      }
      if (!piste.unique && !decAborted(opts) && !failed) {
        if (continuous && year >= WD_LAST_YEAR) {
          pointeur[piste.key] = WD_FIRST_YEAR;
          decSavePointeur(pointeur, pointerFile);
          continuousCompleted = true;
          break;
        }
        pointeur[piste.key] = year + 1;
        y = pointeur[piste.key];
        decSavePointeur(pointeur, pointerFile);
      }
      const pause = failed ? 2000 : year >= WD_LAST_YEAR ? DISCOVERY_CYCLE_GAP : (opts.discoveryGap == null ? 500 : opts.discoveryGap);
      if (continuous && !decAborted(opts)) await decPause(opts, pause);
    }
    if (continuousCompleted) process.stderr.write('Découverte : passe annuelle ' + piste.key + ' terminée (1830–2000), sans reprise automatique.\n');
    if (piste.unique && !decAborted(opts)) {
      pointeur[piste.key] = WD_LAST_YEAR;
      decSavePointeur(pointeur, pointerFile);
    }
  }
  decSavePointeur(pointeur, pointerFile);
  if (metrics) Object.assign(metrics, { added, skipped, unproven });
  if (decAborted(opts)) process.stderr.write('Découverte : arrêt demandé — pointeur conservé pour la reprise.\n');
  process.stderr.write('  Découverte : bilan ' + added + (opts.delegateCertificationToAgent ? ' candidat(s) transmis(s) au second agent' : ' ajout(s) avec preuve') + ', ' + skipped + ' déjà connu(s), ' + unproven + ' sans preuve poétique — pointeurs enregistrés\n');
  return added;
}

async function loadRunBase(opts) {
  if (opts.in) return JSON.parse(fs.readFileSync(opts.in, 'utf8'));
  const download = opts.downloadBase || ghDownloadBase;
  const localFile = opts.localBase || localDataPath('base.json');
  const local = (opts.recherche || opts.out || opts.agent) ? readLocalJson(localFile) : null;
  if (local) process.stderr.write('Base locale disponible (' + ((local && local.authors) || []).length + ' auteur(s)) — repli automatique si GitHub est lent.\n');
  process.stderr.write('Téléchargement de la base partagée…\n');
  try {
    const base = await download(opts.repo);
    if (!base || !Array.isArray(base.authors)) throw new Error('base.json invalide : tableau authors absent');
    const localCount = local ? (local.authors || []).length : 0;
    const remoteCount = base.authors.length;
    const keepLocal = localCount > 0 && (!remoteCount || (localCount > remoteCount && (local.baseVersion || 0) >= (base.baseVersion || 0)));
    if (keepLocal) {
      process.stderr.write('Base distante vide ou moins complète (' + remoteCount + ' auteur(s)) — conservation de la base locale (' + localCount + ' auteur(s)) pour éviter une perte de données.\n');
      return local;
    }
    process.stderr.write('Base partagée chargée : ' + base.authors.length + ' auteur(s).\n');
    return base;
  } catch (error) {
    if (!local) throw error;
    process.stderr.write('GitHub indisponible (' + error.message + ') — utilisation de la base locale ' + localFile + '.\n');
    return local;
  }
}

function hasLegacyBnFCertification(a) {
  return Object.entries(a && a.workCert || {}).some(([key, value]) => {
    if (value !== 'bnf') return false;
    const trace = a.workCertTrace && a.workCertTrace[key];
    return !trace || (trace.proofType !== 'subject' && trace.proofType !== 'genre') || trace.sourceCode !== 'bnf' || trace.verdict !== 'poetic';
  });
}

function needsCertification(a) {
  if (a.status !== 'library' || !(a.works || []).length) return false;
  const status = a.authorCert && a.authorCert.status;
  if (status === 'ecarte' || status === 'a-verifier') return false;
  const cert = a.workCert || {};
  const manual = a.manualWorks || [];
  const owned = a.owned || [];
  const uncertified = (a.works || []).some(work => manual.indexOf(work) < 0 && owned.indexOf(work) < 0 && !cert[normWorkKey(work)]);
  return uncertified || !status || hasLegacyBnFCertification(a);
}

function applyAnalyzedInvalidations(base, removals) {
  const entries = (removals.invalidations || []).concat((removals.ecartes || []).filter(entry => entry && entry.invalidation));
  const seen = new Set();
  let removed = 0;
  base.authors = base.authors || [];
  for (const entry of entries) {
    if (!entry || !(entry.statut === 'analyse' || (entry.analyse && !/^Analyse à compléter/.test(entry.analyse)))) continue;
    const fiche = entry.fiche || {};
    const id = entry.id || fiche.id || null;
    const qid = entry.wikidataId || entry.qid || fiche.wikidataId || null;
    const name = normNameKey(entry.nom || entry.auteur || fiche.fullName || [fiche.first, fiche.last].filter(Boolean).join(' '));
    const marker = [id ? 'i:' + id : '', qid ? 'q:' + String(qid).toUpperCase() : '', name ? 'n:' + name : ''].filter(Boolean).join('|');
    if (!marker || seen.has(marker)) continue;
    seen.add(marker);
    const before = base.authors.length;
    base.authors = base.authors.filter(author => {
      const sameId = id && author.id === id;
      const sameQid = qid && author.wikidataId && String(author.wikidataId).toUpperCase() === String(qid).toUpperCase();
      const sameName = name && normNameKey(authorName(author)) === name;
      return !(sameId || sameQid || sameName);
    });
    removed += before - base.authors.length;
  }
  return removed;
}

function agentAborted(opts) {
  return !!(opts.signal && opts.signal.aborted);
}

function agentNeedsEnrichment(author) {
  if (author.enrichTried === APP_VER) return false;
  return !author.natQid && !(author.natQids || []).length || !author.imageUrl || !author.bio || !author.birth || !author.death || !author.description;
}

function hasUnknownCertifiedPeriod(author) {
  return Object.entries(author.workCert || {}).some(([key, value]) =>
    (hasReliableWorkCert(author, { [key]: value }) || USER_CERTS.has(value)) && getWorkPeriod(author, key) === 'inconnu'
  );
}

function agentNeedsCertification(author) {
  const status = author.authorCert && author.authorCert.status;
  if (status === 'ecarte' || status === 'a-verifier') return false;
  if (hasLegacyBnFCertification(author)) return true;
  if (hasUnknownCertifiedPeriod(author) && author.workTried !== APP_VER) return true;
  if (status === 'inconnu' || author.workTried === APP_VER) return false;
  return needsCertification(author) || !author.authorCert;
}

function agentMatchesEntry(author, entry) {
  const authorQid = author.wikidataId && String(author.wikidataId).toUpperCase();
  const entryQid = entry.wikidataId && String(entry.wikidataId).toUpperCase();
  if (authorQid && entryQid) return authorQid === entryQid;
  return normNameKey(authorName(author)) === normNameKey(authorName(entry));
}

const AUTHOR_ENRICHMENT_FIELDS = [
  'wikidataId', 'bnfArk', 'viafId', 'isniId', 'gndId', 'idrefId', 'imageUrl',
  'birth', 'death', 'description', 'natQid', 'natQids', 'natSrc', 'bio',
  'wikiTitle', 'wikiUrl', 'occupations', 'bnfEvidence', 'authorProof'
];

function copyAuthorEnrichment(source, target) {
  for (const field of AUTHOR_ENRICHMENT_FIELDS) {
    const value = source && source[field];
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value) && !value.length) continue;
    target[field] = value;
  }
  if (source && source.workYears) target.workYears = Object.assign({}, source.workYears, target.workYears || {});
  if (source && source.enrichTried) target.enrichTried = source.enrichTried;
  else delete target.enrichTried;
}

function agentProtected(author) {
  const values = Object.values(author.workCert || {});
  return (author.owned || []).length > 0 || (author.manualWorks || []).length > 0 || author.addedBy === 'admin' || /^u\d+/.test(String(author.addedBy || '')) || values.some(value => value === 'fiable' || value === 'admin' || RELIABLE_CERTS.has(value));
}

function pruneAgentExclusions(base, authors) {
  const before = base.authors.length;
  base.authors = base.authors.filter(author => !authors.some(candidate => agentMatchesEntry(author, candidate)) || agentProtected(author));
  return before - base.authors.length;
}

function agentTargets(base, predicate, limit, entries) {
  let authors = (base.authors || []).filter(author => author.status === 'library');
  if (entries) authors = authors.filter(author => entries.some(entry => agentMatchesEntry(author, entry)));
  else authors = authors.filter(predicate);
  return authors.slice(0, Math.max(1, limit || 200));
}

function hasMissingWorkDates(author) {
  return (author.works || []).some(work => !getWorkYear(author, work));
}

function workDatesMarker(author) {
  return APP_VER + ':' + (author.works || []).map(work => normWorkKey(work)).sort().join('|');
}

function agentNeedsWorkDates(author) {
  return hasMissingWorkDates(author) && author.workDatesTried !== workDatesMarker(author);
}

async function enrichAuthorWorkDates(author, opts) {
  const options = opts || {};
  const sources = options.sources || {};
  const budget = options.workDateBudget || { remaining: 0 };
  let changed = 0, attempted = false, failed = false;
  const datedCount = () => (author.works || []).filter(work => getWorkYear(author, work)).length;
  const missing = () => (author.works || []).filter(work => !getWorkYear(author, work));
  const apply = entries => {
    const before = datedCount();
    syncWorkYears(author, entries || []);
    changed += Math.max(0, datedCount() - before);
  };
  apply(author.researchEvidence || []);
  if (!missing().length) return { changed, attempted, failed };
  if (author.wikidataId) {
    attempted = true;
    try {
      const load = sources.wikidataAuthorWorks || options.wikidataAuthorWorks || wikidataAuthorWorks;
      apply(await load(author.wikidataId, options));
    } catch (e) { failed = true; }
  }
  if (missing().length) {
    attempted = true;
    try {
      const load = sources.bnfCatalog || bnfAuthorCatalog;
      const records = await load(authorName(author), options);
      apply((records || []).map(record => ({ title: record && record.title, year: record && record.year })));
    } catch (e) { failed = true; }
  }
  const targets = missing().slice(0, Math.max(0, budget.remaining));
  await pool(targets, Math.max(1, Math.min(3, options.sourceWorkers || 3)), async work => {
    if (agentAborted(options) || budget.remaining <= 0) return;
    budget.remaining--;
    let year = null;
    try {
      const load = sources.ol || olWorkLookup;
      const docs = await load(work, authorName(author));
      const record = (docs || []).find(item => item && titleMatches(item.title, work));
      year = record && (record.year || record.firstPublishYear || (Array.isArray(record.publishYears) ? record.publishYears[0] : null));
    } catch (e) {}
    if (!year) {
      try {
        const load = sources.gb || googleBooksLookup;
        const items = await load(work, authorName(author));
        const record = (items || []).find(item => {
          const info = item && item.volumeInfo || {};
          return info.title && titleMatches(info.title, work) && authorCompatible(info.authors, authorName(author));
        });
        year = record && yearOf(record.volumeInfo.publishedDate);
      } catch (e) {}
    }
    if (year) apply([{ title: work, year }]);
  });
  return { changed, attempted, failed };
}

async function enrichWorkDates(authors, opts) {
  const options = opts || {};
  const stats = { changed: 0, attempted: false, failed: false };
  const budget = options.workDateBudget || {
    remaining: options.workDateCap == null ? 50 : Math.max(0, parseInt(options.workDateCap, 10) || 0)
  };
  await pool(authors || [], 3, async author => {
    if (!agentNeedsWorkDates(author)) return;
    const result = await enrichAuthorWorkDates(author, Object.assign({}, options, { workDateBudget: budget }));
    stats.changed += result.changed;
    stats.attempted = stats.attempted || result.attempted;
    stats.failed = stats.failed || result.failed;
    if (result.attempted && !result.failed) author.workDatesTried = workDatesMarker(author);
  });
  return stats;
}

async function enrichResearchWorkDates(author, opts) {
  const options = Object.assign({}, opts || {});
  if (!author || options.enrichWorkDates !== true || !agentNeedsWorkDates(author)) return { changed: 0, attempted: false, failed: false };
  if (!options.workDateBudget) {
    options.workDateBudget = { remaining: options.workDateCap == null ? 50 : Math.max(0, parseInt(options.workDateCap, 10) || 0) };
  }
  try {
    const result = await enrichWorkDates([author], options);
    if (result.changed) process.stderr.write('  ' + authorName(author) + ' : dates des œuvres — +' + result.changed + ' date(s) ajoutée(s)\n');
    return result;
  } catch (error) {
    process.stderr.write('  ' + authorName(author) + ' : dates des œuvres indisponibles (' + error.message + ') — certification conservée\n');
    return { changed: 0, attempted: true, failed: true };
  }
}

async function enrichAgentAuthors(authors, opts) {
  if (!authors.length) return { changed: 0 };
  const profiles = opts.enrichProfiles || enrichAuthorProfiles;
  const authorities = opts.enrichAuthorities || enrichAuthorAuthorities;
  let profileStats = {};
  let authorityStats = {};
  let failed = false;
  if (opts.enrichProfiles !== false) {
    try { profileStats = await profiles({ authors }, opts); }
    catch (error) { failed = true; process.stderr.write('Enrichissement des portraits indisponible (' + error.message + ') — certification poursuivie.\n'); }
  }
  if (opts.enrichAuthorities !== false && !agentAborted(opts)) {
    try { authorityStats = await authorities(authors, opts); }
    catch (error) { failed = true; process.stderr.write('Enrichissement des autorités indisponible (' + error.message + ') — certification poursuivie.\n'); }
  }
  let dateStats = { changed: 0, attempted: false, failed: false };
  if (opts.enrichWorkDates === true) {
    try {
      dateStats = await enrichWorkDates(authors, opts);
      if (dateStats.attempted) process.stderr.write('  dates des œuvres : ' + dateStats.changed + ' date(s) ajoutée(s)…\n');
    } catch (error) {
      failed = true;
      process.stderr.write('Enrichissement des dates d’œuvres indisponible (' + error.message + ') — certification poursuivie.\n');
    }
  }
  failed = failed || !!(profileStats && profileStats.failed) || !!(authorityStats && authorityStats.failed) || !!dateStats.failed;
  if (!failed) for (const author of authors) author.enrichTried = APP_VER;
  const p = profileStats || {};
  const a = authorityStats || {};
  const changed = (p.photos || 0) + (p.dates || 0) + (p.qids || 0) + (p.descs || 0) + (a.natFlags || 0) + (a.nBio || 0) + dateStats.changed;
  if (changed) for (const author of authors) {
    delete author.researchTried;
    delete author.researchFailed;
  }
  return { changed, profiles: p, authorities: a, workDates: dateStats, failed };
}

function reliableCertificationResult(author, result) {
  const cert = result && result.cert ? result.cert : author.workCert || {};
  const traceAuthor = Object.assign({}, author, {
    workCertTrace: Object.assign({}, author.workCertTrace || {}, result && result.certTrace || {})
  });
  return Object.entries(cert || {}).some(([key, value]) =>
    hasReliableWorkCert(traceAuthor, { [key]: value }) || USER_CERTS.has(value)
  );
}

function needsFullCertificationFallback(author, result) {
  if (!result || result.authorDecision && result.authorDecision.status === 'ecarte') return false;
  if (reliableCertificationResult(author, result)) return false;
  const manual = author.manualWorks || [];
  const owned = author.owned || [];
  return (author.works || []).some(work => manual.indexOf(work) < 0 && owned.indexOf(work) < 0);
}

async function certifyAgentAuthors(authors, opts) {
  const stats = { changed: 0, certified: 0, removed: 0, flagged: 0, statusChanged: 0, processed: [], excludedAuthors: [] };
  const certify = opts.certifyAgent || certifyAuthor;
  const countCert = (author, cert) => certifiedWorkCount(author, cert);
  await pool(authors, Math.max(1, Math.min(4, opts.workers || 3)), async author => {
    if (agentAborted(opts)) return;
    const beforeWorks = JSON.stringify(author.works || []);
    const beforeYears = JSON.stringify(author.workYears || {});
    const beforeCert = Object.assign({}, author.workCert || {});
    const beforeStatus = author.authorCert && author.authorCert.status;
    const beforeSource = author.authorCert && author.authorCert.src;
    let result = await certify(author, Object.assign({}, opts, { quickOnly: opts.agentFull ? false : true }));
    if (opts.agentFallback === true && !opts.agentFull && !agentAborted(opts) && needsFullCertificationFallback(author, result)) {
      process.stderr.write('  ' + authorName(author) + ' : passe rapide sans preuve fiable — certification complète bornée…\n');
      const fullResult = await certify(author, Object.assign({}, opts, {
        quickOnly: false,
        webCap: Math.min(opts.webCap || 30, 8)
      }));
      if (fullResult) result = fullResult;
    }
    stats.processed.push(author);
    if (!result) { author.workTried = APP_VER; return; }
    author.works = result.works || author.works || [];
    author.workCert = result.cert || author.workCert || {};
    author.workCertTrace = result.certTrace || author.workCertTrace || {};
    const madeProgress = (result.certified || 0) > 0 || (result.removed || 0) > 0 || countCert(author, author.workCert) > countCert(author, beforeCert) || beforeWorks !== JSON.stringify(author.works) || beforeYears !== JSON.stringify(author.workYears || {});
    if (madeProgress) {
      delete author.workTried;
      delete author.researchTried;
      delete author.researchFailed;
    } else author.workTried = APP_VER;
    const decision = result.authorDecision || authorCertStatus(author, author.workCert);
    stampAuthorCert(author, decision);
    if (decision.status === 'ecarte') {
      stats.excludedAuthors.push(author);
      if (opts.onAuthorDecision) opts.onAuthorDecision(author, decision);
    }
    stats.certified += Math.max(0, countCert(author, author.workCert) - countCert(author, beforeCert));
    stats.removed += result.removed || 0;
    stats.flagged += result.flagged || 0;
    if (beforeStatus !== author.authorCert.status || beforeSource !== author.authorCert.src) stats.statusChanged++;
    if (beforeWorks !== JSON.stringify(author.works) || beforeYears !== JSON.stringify(author.workYears || {}) || JSON.stringify(beforeCert) !== JSON.stringify(author.workCert) || beforeStatus !== author.authorCert.status || beforeSource !== author.authorCert.src) stats.changed++;
  });
  return stats;
}

async function runAgentCycleImpl(opts, base, removals, context) {
  const options = opts || {};
  const ctx = context || {};
  const journal = Object.assign({}, removals || {}, normalizeRemovalsData(removals));
  const stats = { invalidated: 0, excluded: 0, pruned: 0, integrated: 0, enriched: 0, certified: 0, removed: 0, flagged: 0, statusChanged: 0, changed: 0, finalized: 0, published: false, written: false, processed: [], excludedAuthors: [] };
  const entries = ctx.entries;
  const needsEnrichment = author => agentNeedsEnrichment(author) || (options.enrichWorkDates === true && agentNeedsWorkDates(author));
  const certifyBase = options.agentCertifyBase !== false;
  let dirty = false;
  const persist = async () => {
    if (options.dryRun || (!options.push && !options.out)) {
      if (ctx.persist) ctx.persist();
      dirty = false;
      return;
    }
    if (options.push) {
      if (!options.token) throw new Error('--push nécessite un jeton : --token ghp_… ou variable d\'environnement GH_TOKEN.');
      const now = new Date().toISOString();
      base.baseVersion = (base.baseVersion || 0) + 1;
      base.publishedAt = now;
      const nextRemovals = Object.assign({}, journal, { maj: now });
      const pushBase = options.pushBase || ghPushBase;
      await pushBase(options.repo, options.token, base, 'Certificateur — second agent — base v' + base.baseVersion, nextRemovals);
      stats.published = true;
    }
    if (options.out) {
      fs.writeFileSync(options.out, JSON.stringify(base, null, 1) + '\n');
      stats.written = true;
    }
    if (entries) {
      stats.finalized += markIntegratedEntries(entries);
      if (ctx.persist) ctx.persist();
    } else {
      stats.finalized += finalizeIntegration(options.attenteFile);
    }
    dirty = false;
  };
  const checkpoint = async () => { if (dirty) await persist(); };
  const accumulate = certification => {
    stats.certified += certification.certified || 0;
    stats.removed += certification.removed || 0;
    stats.flagged += certification.flagged || 0;
    stats.statusChanged += certification.statusChanged || 0;
    stats.changed += certification.changed || 0;
    stats.processed.push(...(certification.processed || []));
    stats.excludedAuthors.push(...(certification.excludedAuthors || []));
  };
  const enrichCertifiedResearchDates = async authors => {
    if (!options.enrichResearchDates) return;
    for (const author of authors || []) {
      if (certificationState(author) !== 'certifie') continue;
      const result = await enrichResearchWorkDates(author, options);
      if (result.changed) {
        dirty = true;
        stats.enriched += result.changed;
        stats.changed += result.changed;
      }
    }
  };
  const pruneExcluded = () => {
    if (options.agentPrune === false || !stats.excludedAuthors.length) return;
    const pruned = pruneAgentExclusions(base, stats.excludedAuthors);
    stats.pruned += pruned;
    if (pruned) dirty = true;
  };
  stats.invalidated = applyAnalyzedInvalidations(base, journal);
  const certificationOptions = Object.assign({}, options, {
    onAuthorDecision: (author, decision) => {
      const key = normNameKey(authorName(author));
      if (!key || journal.ecartes.some(entry => normNameKey(entry && (entry.nom || entry.auteur)) === key)) return;
      const analyzed = analyzeInvalidation({
        nom: authorName(author),
        raison: decision.src || 'profil non poétique sans œuvre poétique fiable',
        erreur: 'certification automatique sans preuve poétique suffisante',
        analyse: 'Le second contrôle doit exiger une preuve poétique explicite avant toute certification.'
      });
      analyzed.invalidation = false;
      journal.ecartes.push(analyzed);
      stats.excluded++;
    }
  });
  if (entries && entries.length) {
    for (const entry of entries) {
      if (entry.state === 'attente' && certificationState(entry) === 'certifie') entry.state = 'certifie';
    }
    const existingAuthors = new Set(base.authors);
    const previouslyCertified = new Set(entries.filter(entry => isCertifiedQueueEntry(entry)));
    const actionableEntries = entries.filter(entry => entry.state !== 'ecarte' && entry.state !== 'integre');
    const fallbackEnabled = !options.agentFull && options.agentFallback !== false;
    const pendingLimit = fallbackEnabled ? Math.min(options.agentLimit || 200, 20) : (options.agentLimit || 200);
    const pendingEntries = actionableEntries
      .filter(entry => !previouslyCertified.has(entry) && entry.workTried !== APP_VER)
      .slice(0, pendingLimit);
    const enrichmentAttempts = [];
    if (options.agentEnrich !== false && !agentAborted(options)) {
      const enrichmentEntries = [];
      for (const entry of actionableEntries) {
        if (previouslyCertified.has(entry) || !needsEnrichment(entry)) continue;
        if (enrichmentEntries.some(target => agentMatchesEntry(target, entry))) continue;
        enrichmentEntries.push(entry);
        if (enrichmentEntries.length >= pendingLimit) break;
      }
      if (enrichmentEntries.length) {
        enrichmentAttempts.push(...enrichmentEntries);
        const enriched = await enrichAgentAuthors(enrichmentEntries, options);
        for (const entry of enrichmentEntries) {
          for (const author of base.authors) {
            if (agentMatchesEntry(author, entry)) copyAuthorEnrichment(entry, author);
          }
        }
        stats.enriched += enriched.changed;
        stats.changed += enriched.changed;
        if (enriched.changed) dirty = true;
      }
    }
    if (pendingEntries.length && options.agentCertify !== false && !agentAborted(options)) {
      const certification = await certifyAgentAuthors(pendingEntries, Object.assign({}, certificationOptions, { agentFallback: options.agentFallback !== false }));
      accumulate(certification);
      for (const entry of pendingEntries) {
        entry.state = certificationState(entry);
        if (entry.state === 'certifie') {
          entry.certifiedAt = new Date().toISOString();
          delete entry.lastError;
        } else {
          delete entry.certifiedAt;
        }
      }
      if (certification.changed || certification.excludedAuthors.length) dirty = true;
    }
    await enrichCertifiedResearchDates(pendingEntries);
    stats.integrated = integrateCertified(base, options.attenteFile, false, journal, entries);
    pruneExcluded();
    dirty = dirty || stats.invalidated > 0 || stats.integrated > 0 || stats.excluded > 0 || stats.pruned > 0;
    await checkpoint();
    const entryAuthors = agentTargets(base, null, options.enrichLimit || options.bioCap || 300, entries)
      .filter(author => actionableEntries.some(entry => agentMatchesEntry(author, entry)));
    const baseAuthors = options.includeBase ? Array.from(new Set([
      ...agentTargets(base, needsEnrichment, options.enrichLimit || options.bioCap || 300),
      ...(certifyBase ? agentTargets(base, agentNeedsCertification, options.agentLimit || 200) : [])
    ])) : [];
    const priorityAuthors = Array.from(new Set(entryAuthors.concat(baseAuthors)));
    const certificationAuthors = priorityAuthors.filter(author => {
      if (pendingEntries.some(entry => agentMatchesEntry(author, entry))) return false;
      if (!agentNeedsCertification(author)) return false;
      const entryMatch = actionableEntries.some(entry => agentMatchesEntry(author, entry));
      const baseOnly = options.includeBase && !entryMatch && baseAuthors.includes(author);
      if (baseOnly) return certifyBase && agentNeedsCertification(author);
      const previouslyCertifiedMatch = actionableEntries.some(entry => previouslyCertified.has(entry) && agentMatchesEntry(author, entry));
      if (options.includeBase && previouslyCertifiedMatch && !existingAuthors.has(author)) return false;
      return existingAuthors.has(author) || previouslyCertifiedMatch;
    });
    const enrichPriorityAuthors = async () => {
      if (options.agentEnrich === false || agentAborted(options)) return;
      const enriched = await enrichAgentAuthors(priorityAuthors.filter(author =>
        base.authors.includes(author) && needsEnrichment(author) &&
        !enrichmentAttempts.some(entry => agentMatchesEntry(author, entry))
      ), options);
      stats.enriched += enriched.changed;
      stats.changed += enriched.changed;
      if (enriched.changed) dirty = true;
    };
    if (options.includeBase) await enrichPriorityAuthors();
    if (options.agentCertify !== false && certificationAuthors.length && !agentAborted(options)) {
      const restoredEvidence = [];
      for (const author of certificationAuthors) {
        const entry = entries.find(candidate => agentMatchesEntry(author, candidate));
        if (entry && Array.isArray(entry.researchEvidence) && !author.researchEvidence) {
          author.researchEvidence = entry.researchEvidence;
          if (entry.researchAuthorLabel && !author.researchAuthorLabel) author.researchAuthorLabel = entry.researchAuthorLabel;
          restoredEvidence.push(author);
        }
      }
      let certification;
      try {
        certification = await certifyAgentAuthors(certificationAuthors, certificationOptions);
        accumulate(certification);
      } finally {
        for (const author of restoredEvidence) {
          delete author.researchEvidence;
          delete author.researchAuthorLabel;
        }
      }
      if (certification && (certification.changed || certification.excludedAuthors.length)) dirty = true;
    }
    await enrichCertifiedResearchDates(certificationAuthors);
    pruneExcluded();
    if (!options.includeBase) await enrichPriorityAuthors();
  } else {
    stats.integrated = integrateCertified(base, options.attenteFile, false, journal);
    dirty = dirty || stats.invalidated > 0 || stats.integrated > 0;
    await checkpoint();
    if (options.includeBase !== false && options.agentEnrich !== false && !agentAborted(options)) {
      const enriched = await enrichAgentAuthors(agentTargets(base, needsEnrichment, options.enrichLimit || options.bioCap || 300), options);
      stats.enriched += enriched.changed;
      stats.changed += enriched.changed;
      if (enriched.changed) dirty = true;
    }
    if (options.includeBase !== false && certifyBase && options.agentCertify !== false && !agentAborted(options)) {
      const targets = agentTargets(base, agentNeedsCertification, options.agentLimit || 200);
      const certification = await certifyAgentAuthors(targets, certificationOptions);
      accumulate(certification);
      if (certification.changed || certification.excludedAuthors.length) dirty = true;
    }
  }
  pruneExcluded();
  stats.changed += stats.invalidated + stats.excluded + stats.pruned + stats.integrated;
  if (dirty) await persist();
  else if (ctx.persist) ctx.persist();
  return stats;
}

async function runAgentCycle(opts, base, removals, context) {
  return runWithLogChannel('agent', () => runAgentCycleImpl(opts, base, removals, context));
}

function nextAgentInterval(current, stats) {
  const numeric = Number(current);
  const base = Number.isFinite(numeric) && numeric > 0 ? numeric : 60000;
  const pending = Math.max(0, Number(stats && stats.pending) || 0);
  const changed = Math.max(0, Number(stats && stats.changed) || 0);
  const failed = !!(stats && stats.failed);
  let next = base;
  if (failed) next = base * 2;
  else if (pending > 0 && changed > 0) next = base * 0.75;
  else if (!pending && !changed) next = base * 1.25;
  const min = Math.min(5000, base);
  const max = Math.max(300000, base);
  return Math.round(Math.max(min, Math.min(max, next)));
}

async function runSecondAgent(opts) {
  if (opts.push && !opts.dryRun && !opts.token) throw new Error('--push nécessite un jeton : --token ghp_… ou variable d\'environnement GH_TOKEN.');
  let lastStats = null;
  let lastError = null;
  let consecutiveFailures = 0;
  let interval = opts.agentInterval == null ? 60000 : opts.agentInterval;
  const queueFile = opts.attenteFile || DEFAULT_QUEUE_FILE;
  do {
    if (opts.signal && opts.signal.aborted) break;
    try {
      const base = await loadRunBase(opts);
      const removals = opts.removals !== undefined ? opts.removals : (opts.in ? emptyRemovalsData() : await ghDownloadRemovals(opts.repo));
      const entries = loadQueue(queueFile);
      const stats = await runAgentCycle(Object.assign({}, opts, { includeBase: opts.includeBase !== false && (!opts.agentQueueOnly || opts.agentEnrichBase === true) }), base, removals, {
        entries,
        persist: () => saveQueue(queueFile, entries)
      });
      lastStats = stats;
      lastError = null;
      consecutiveFailures = 0;
      runWithLogChannel('agent', () => console.log('Second agent : ' + stats.invalidated + ' invalidation(s) manuelle(s), ' + stats.pruned + ' auteur(s) écarté(s), ' + stats.integrated + ' auteur(s) intégré(s), ' + stats.enriched + ' enrichment(s), ' + stats.certified + ' œuvre(s) certifiée(s), ' + stats.removed + ' œuvre(s) retirée(s).'));
      interval = nextAgentInterval(interval, { pending: queueStats(queueFile).enAttente, changed: stats.changed });
      stats.agentInterval = interval;
    } catch (error) {
      if (!opts.agentContinuous) throw error;
      lastError = error;
      consecutiveFailures++;
      let pending = 0;
      try { pending = queueStats(queueFile).enAttente; } catch (e) {}
      interval = nextAgentInterval(interval, { pending, changed: 0, failed: true });
      if (lastStats) lastStats.agentInterval = interval;
      runWithLogChannel('agent', () => console.log('Second agent : passe interrompue (' + error.message + ') — nouvelle tentative dans ' + (interval < 1000 ? interval + ' ms' : Math.round(interval / 1000) + ' s') + '.'));
      if (consecutiveFailures >= 3) throw error;
    }
    if (!opts.agentContinuous || (opts.signal && opts.signal.aborted)) break;
    await decPause(opts, interval);
  } while (!opts.signal || !opts.signal.aborted);
  if (!lastStats && lastError) throw lastError;
  return lastStats || {};
}

async function runRecherche(opts) {
  resetSourceQuotas();
  const base = await loadRunBase(opts);
  const queueFile = opts.attenteFile || DEFAULT_QUEUE_FILE;
  const autoIntegrate = opts.autoIntegrate === true || opts.push === true || !!opts.out;
  const researchOpts = Object.assign({}, opts, {
    workTriedVersion: APP_VER,
    delegateCertificationToAgent: autoIntegrate && opts.agentCertify !== false,
    workDateBudget: opts.workDateBudget || { remaining: opts.workDateCap == null ? 50 : Math.max(0, parseInt(opts.workDateCap, 10) || 0) },
    metrics: { requests: 0, rows: 0, added: 0, skipped: 0, unproven: 0 }
  });
  let revueCount = 0;
  if (opts.revues) {
    try {
      const revues = await decouvrirRevues(researchOpts);
      revueCount = revues.length;
    } catch (error) {
      process.stderr.write('Chercheur : recherche des revues indisponible (' + error.message + ') — la recherche des auteurs continue.\n');
    }
  }
  const initialQueue = queueStats(queueFile);
  process.stderr.write('File locale : ' + queueFile + ' — ' + initialQueue.enAttente + ' entrée(s) en attente, ' + initialQueue.certifiesAttente + ' certifié(s) à intégrer.\n');
  const removals = opts.removals !== undefined ? opts.removals : (opts.in ? emptyRemovalsData() : (opts.push || opts.download || autoIntegrate ? await ghDownloadRemovals(opts.repo) : null));
  let controllerFailure = null;
  let initialProcessed = new Set();
  const certifiedEntries = new Set();
  let certifiedTotal = autoIntegrate ? initialQueue.certifiesAttente : 0;
  const agentTotals = { invalidated: 0, excluded: 0, pruned: 0, integrated: 0, enriched: 0, certified: 0, removed: 0 };
  const accumulateAgentTotals = stats => {
    for (const key of Object.keys(agentTotals)) agentTotals[key] += Number(stats && stats[key]) || 0;
  };
  const writeAgentSummary = (label, stats) => {
    runWithLogChannel('agent', () => process.stderr.write(
      'Second agent : ' + label + ' — ' + (stats.integrated || 0) + ' auteur(s) intégré(s), ' +
      (stats.certified || 0) + ' œuvre(s) certifiée(s), ' +
      (stats.removed || 0) + ' œuvre(s) retirée(s), ' +
      (stats.enriched || 0) + ' enrichment(s).\n'
    ));
  };
  if (autoIntegrate) {
    runWithLogChannel('agent', () => process.stderr.write('Second agent : intégration initiale, puis certification et enrichissement…\n'));
    try {
      const initialStats = await runAgentCycle(Object.assign({}, opts, { includeBase: false, agentEnrich: false, agentCertify: false }), base, removals, {});
      initialProcessed = new Set(initialStats.processed || []);
      accumulateAgentTotals(initialStats);
      writeAgentSummary('première passe', initialStats);
    } catch (error) {
      controllerFailure = error;
      runWithLogChannel('agent', () => process.stderr.write('Second agent : première passe interrompue (' + error.message + ') — la recherche continue avec la file conservée.\n'));
    }
  }
  const controllerQueue = [];
  let controllerTimer = null;
  let controllerRunning = false;
  const countCertifiedEntry = entry => {
    const countable = isCertifiedQueueEntry(entry) || (entry && entry.state === 'integre' && certificationState(entry) === 'certifie');
    if (countable && !certifiedEntries.has(entry)) {
      certifiedEntries.add(entry);
      certifiedTotal++;
    }
  };
  const persistBatch = batch => {
    for (const item of batch) {
      try {
        item.persist();
        if (typeof item.persist.flush === 'function') item.persist.flush();
      } catch (error) { controllerFailure = controllerFailure || error; }
    }
  };
  const flushController = async () => {
    if (controllerRunning) return;
    const batch = controllerQueue.splice(0);
    if (!batch.length) return;
    controllerRunning = true;
    try {
      const stats = await runAgentCycle(Object.assign({}, opts, { includeBase: false, agentEnrich: opts.agentEnrich !== false, agentFallback: opts.agentFallback !== false, agentLimit: Math.min(opts.agentLimit || 20, 20), enrichResearchDates: true, workDateBudget: researchOpts.workDateBudget }), base, removals, {
        entries: batch.map(item => item.entry),
        persist: () => persistBatch(batch)
      });
      accumulateAgentTotals(stats);
      for (const item of batch) countCertifiedEntry(item.entry);
      if (stats.published || stats.written) runWithLogChannel('agent', () => process.stderr.write('Second agent : ' + stats.integrated + ' auteur(s) intégré(s), base ' + (stats.published ? 'publiée' : 'écrite localement') + '.\n'));
      else writeAgentSummary('lot', stats);
    } catch (error) {
      controllerFailure = controllerFailure || error;
      runWithLogChannel('agent', () => process.stderr.write('Second agent : intégration différée (' + error.message + ') — les candidats restent dans la file.\n'));
    } finally {
      controllerRunning = false;
      for (const item of batch) countCertifiedEntry(item.entry);
      persistBatch(batch);
      if (controllerQueue.length && !controllerTimer) {
        controllerTimer = setTimeout(() => { controllerTimer = null; flushController(); }, 100);
      }
    }
  };
  const scheduleController = (entry, persist) => {
    countCertifiedEntry(entry);
    controllerQueue.push({ entry, persist });
    if (!controllerRunning && !controllerTimer) {
      controllerTimer = setTimeout(() => { controllerTimer = null; flushController(); }, 150);
    }
  };
  const drainController = async () => {
    if (controllerTimer) { clearTimeout(controllerTimer); controllerTimer = null; }
    while (controllerQueue.length || controllerRunning) {
      if (!controllerRunning) await flushController();
      else await new Promise(resolve => setTimeout(resolve, 25));
      if (controllerTimer) { clearTimeout(controllerTimer); controllerTimer = null; }
    }
  };
  process.stderr.write('Recherche : initialisation de la file et de la découverte…\n');
  if (removals) researchOpts.removals = removals;
  let result;
  let researchError = null;
  try {
    result = await runParallelResearch(base, researchOpts, {
      initial: autoIntegrate && opts.decouvrir !== false && opts.researchBaseInitial !== true
        ? []
        : (base.authors || []).filter(author => (autoIntegrate ? agentNeedsCertification(author) : needsCertification(author)) && !initialProcessed.has(author)),
      discover: opts.decouvrir === false ? null : (baseToSearch, options) => runWithLogChannel('research', () => (opts.discoverAuthors || decouvrirAuteurs)(baseToSearch, options)),
      certify: (author, progress, meta) => runWithLogChannel('research', async () => {
        if (researchOpts.delegateCertificationToAgent && meta && meta.discovered) return author;
        const localOpts = Object.assign({}, opts, {
          quickOnly: !(meta && meta.backlog),
          webCap: meta && meta.backlog ? Math.min(opts.webCap || 30, 8) : opts.webCap,
          onQuickDecision: (current, decision) => {
            stampAuthorCert(current, decision);
            progress();
          }
        });
        const certification = await (opts.certifyResearch || certifyAuthor)(author, localOpts);
        author.works = certification.works;
        author.workCert = certification.cert;
        author.workCertTrace = certification.certTrace || author.workCertTrace || {};
        const decision = certification.authorDecision || authorCertStatus(author, certification.cert);
        stampAuthorCert(author, decision);
        if (decision.status === 'certifie') await enrichResearchWorkDates(author, researchOpts);
        if (decision.status === 'certifie') process.stderr.write('  ✅ ' + authorName(author) + ' : ' + certifiedWorkCount(author, certification.cert) + ' œuvre(s) certifiée(s) — candidat certifié\n');
        return author;
      }),
      onProcessed: autoIntegrate ? scheduleController : undefined
    });
  } catch (error) {
    researchError = error;
  }
  if (autoIntegrate) {
    try { await drainController(); }
    catch (error) { controllerFailure = controllerFailure || error; }
    try {
      const finalStats = await runAgentCycle(Object.assign({}, opts, { includeBase: false, agentEnrich: false, agentCertify: false }), base, removals, {});
      accumulateAgentTotals(finalStats);
    } catch (error) { controllerFailure = controllerFailure || error; }
    writeAgentSummary('bilan', agentTotals);
  }
  if (researchError) throw researchError;
  if (controllerFailure) throw controllerFailure;
  if (!autoIntegrate) certifiedTotal = result.certified.length;
  const finalPending = queueStats(queueFile).enAttente;
  console.log('Recherche terminée : ' + certifiedTotal + ' auteur(s) certifié(s) détecté(s), ' + finalPending + ' en attente — ' + researchOpts.metrics.requests + ' requête(s) de découverte, ' + researchOpts.metrics.rows + ' candidat(s) lu(s) — file : ' + queueFile);
  return { certified: certifiedTotal, pending: finalPending, agent: agentTotals, revues: revueCount, metrics: researchOpts.metrics };
}

async function runIntegration(opts) {
  if (opts.push && !opts.dryRun && !opts.token) throw new Error('--push nécessite un jeton : --token ghp_… ou variable d\'environnement GH_TOKEN.');
  const base = await loadRunBase(opts);
  const prior = (opts.push || (!opts.in && opts.download)) ? await ghDownloadRemovals(opts.repo) : null;
  const integrated = integrateCertified(base, opts.attenteFile, false, prior);
  console.log('Intégration de la file d’attente : ' + integrated + ' auteur(s) certifié(s).');
  if (opts.out) {
    fs.writeFileSync(opts.out, JSON.stringify(base));
    console.log('Base écrite : ' + opts.out);
  }
  if (opts.push) {
    if (opts.dryRun) {
      console.log('--dry-run : publication ignorée.');
      return;
    }
    const now = new Date().toISOString();
    const removals = Object.assign({}, prior, { maj: now });
    base.baseVersion = (base.baseVersion || 0) + 1;
    base.publishedAt = now;
    await ghPushBase(opts.repo, opts.token, base, 'Certificateur — intégration des auteurs certifiés — base v' + base.baseVersion, removals);
    finalizeIntegration(opts.attenteFile);
    console.log('Base publiée : v' + base.baseVersion + ' — ' + integrated + ' auteur(s) intégré(s).');
  } else if (!opts.out) {
    console.log('Aperçu uniquement : la file d’attente n’a pas été marquée comme intégralement traitée.');
  } else {
    finalizeIntegration(opts.attenteFile);
  }
}

/* ================= Main ================= */

function parseArgs(argv) {
  const o = { workers: 3, sourceWorkers: 3, bulkSize: 10, limit: 0, sleep: 0, enrichWorkDates: true, workDateCap: 50 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--repo') o.repo = argv[++i];
    else if (a === '--token') o.token = argv[++i];
    else if (a === '--in') o.in = argv[++i];
    else if (a === '--out') o.out = argv[++i];
    else if (a === '--local-base') o.localBase = argv[++i];
    else if (a === '--workers') o.workers = parseInt(argv[++i], 10) || 3;
    else if (a === '--source-workers') o.sourceWorkers = parseInt(argv[++i], 10) || 3;
    else if (a === '--bulk-size') o.bulkSize = parseInt(argv[++i], 10) || 10;
    else if (a === '--web-cap') o.webCap = parseInt(argv[++i], 10) || 30;
    else if (a === '--bio-cap') o.bioCap = parseInt(argv[++i], 10) || 300;
    else if (a === '--limit') o.limit = parseInt(argv[++i], 10) || 0;
    else if (a === '--ollama') o.ollama = argv[++i];
    else if (a === '--model') o.model = argv[++i];
    else if (a === '--prune-authors') o.pruneAuthors = true;
    else if (a === '--reset') o.reset = true;
    else if (a === '--sans-controle') o.secondControl = false;
    else if (a === '--reprise') o.reprise = true;
    else if (a === '--push') o.push = true;
    else if (a === '--download') o.download = true;
    else if (a === '--dry-run') o.dryRun = true;
    else if (a === '--recherche') { o.recherche = true; o.decouvrir = true; }
    else if (a === '--agent') o.agent = true;
    else if (a === '--auto-integrate') o.autoIntegrate = true;
    else if (a === '--agent-limit') o.agentLimit = parseInt(argv[++i], 10) || 200;
    else if (a === '--research-queue-limit') o.researchQueueLimit = parseInt(argv[++i], 10) || 20;
    else if (a === '--enrich-limit') o.enrichLimit = parseInt(argv[++i], 10) || 300;
    else if (a === '--agent-full') o.agentFull = true;
    else if (a === '--agent-queue-only') o.agentQueueOnly = true;
    else if (a === '--agent-enrich-base') o.agentEnrichBase = true;
    else if (a === '--agent-no-base-certify') o.agentCertifyBase = false;
    else if (a === '--agent-continuous') o.agentContinuous = true;
    else if (a === '--agent-interval') o.agentInterval = parseInt(argv[++i], 10) || 60000;
    else if (a === '--integrer-attente') o.integrerAttente = true;
    else if (a === '--decouvrir') o.decouvrir = true;
    else if (a === '--revues') o.revues = true;
    else if (a === '--sans-revues') o.revues = false;
    else if (a === '--enrichir') o.enrichir = true;
    else if (a === '--sans-dates-oeuvres') o.enrichWorkDates = false;
    else if (a === '--work-date-cap') o.workDateCap = Math.max(0, parseInt(argv[++i], 10) || 0);
    else if (a === '--decouvrir-annees') o.decouvrirAnnees = parseInt(argv[++i], 10) || 3;
    else if (a === '--decouvrir-annee') o.decouvrirAnnee = parseInt(argv[++i], 10) || 0;
    else if (a === '--decouvrir-francophone') o.francophone = true;
    else if (a === '--research-base-initial') o.researchBaseInitial = true;
  }
  return o;
}

function resetBase(base) {
  let n = 0;
  for (const a of base.authors || []) {
    if (a.authorCert || (a.workCert && Object.keys(a.workCert).length) || (a.workCertTrace && Object.keys(a.workCertTrace).length)) {
      delete a.authorCert;
      a.workCert = {};
      a.workCertTrace = {};
      n++;
    }
  }
  return n;
}

async function main() {
  const opts = parseArgs(process.argv);
  opts.repo = opts.repo || 'joriscarabia-dev/Laniakeon';
  opts.token = opts.token || process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
  const t0 = Date.now();

  if (opts.reprise) { await runReprise(opts); return; }
  if (opts.recherche || opts.agent) {
    const controller = new AbortController();
    const requestStop = () => {
      if (controller.signal.aborted) return;
      controller.abort();
      process.stderr.write('Arrêt demandé — fin du cycle en cours et sauvegarde de la file…\n');
    };
    opts.signal = controller.signal;
    setActiveFetchSignal(controller.signal);
    process.once('SIGINT', requestStop);
    process.once('SIGTERM', requestStop);
    try { if (opts.agent) await runSecondAgent(opts); else await runRecherche(opts); }
    finally {
      setActiveFetchSignal(null);
      process.removeListener('SIGINT', requestStop);
      process.removeListener('SIGTERM', requestStop);
    }
    return;
  }
  if (opts.integrerAttente) { await runIntegration(opts); return; }

  resetSourceQuotas();
  let base;
  if (opts.in) {
    base = JSON.parse(fs.readFileSync(opts.in, 'utf8'));
  } else if (opts.download || opts.push) {
    process.stderr.write('Téléchargement de la base partagée…\n');
    base = await ghDownloadBase(opts.repo);
  } else {
    console.error('Précisez --in <fichier> ou --download. Exemples dans README.md.');
    process.exit(1);
  }
  {
    const nBadWiki = sanitizeWikiLinks(base);
    if (nBadWiki) process.stderr.write('Nettoyage : ' + nBadWiki + ' lien(s) Wikipédia de liste/portail retiré(s) (bio fausse effacée si besoin — ré-enrichissement au prochain passage).\n');
  }
  {
    const fstats = importerFiables(base);
    if (fstats.auteurs || fstats.introuvables.length) {
      process.stderr.write('Liste fiable (fiables.csv) : ' + fstats.auteurs + ' auteur(s), ' + fstats.certifiees + ' œuvre(s) certifiée(s) d\u2019office (' + fstats.ajoutees + ' ajoutée(s) à la base, jamais retirées)' + (fstats.introuvables.length ? ' — introuvable(s) : ' + fstats.introuvables.slice(0, 10).join(', ') : '') + '\n');
    }
  }
  {
    let mig = 0;
    for (const a of (base.authors || [])) {
      if (a.authorCert && a.authorCert.status === 'certifie' && /biographie po\u00e9tique/.test(a.authorCert.src || '')) {
        a.authorCert.status = 'poete';
        a.authorCert.src = 'po\u00e8te confirm\u00e9 par sa biographie (aucune \u0153uvre certifi\u00e9e)';
        mig++;
      }
    if (a.authorCert && a.authorCert.status === 'certifie' && !Object.keys(a.workCert || {}).length) {
        a.authorCert.status = 'poete';
        a.authorCert.src = 'po\u00e8te confirm\u00e9 par sa biographie (aucune \u0153uvre certifi\u00e9e)';
        mig++;
      }
    }
    if (mig) process.stderr.write('Statuts : ' + mig + ' auteur(s) reclassé(s) « poète (biographie) » — « certifié » signifie désormais au moins une œuvre certifiée.\n');
  }
  if (opts.enrichir) {
    const en = await enrichAuthorProfiles(base, opts);
    console.log('Enrichissement : +' + en.photos + ' photo(s), +' + en.dates + ' date(s), +' + en.qids + ' identifiant(s) Wikidata, +' + en.descs + ' description(s)');
  }
  if (opts.reset) {
    const n = resetBase(base);
    process.stderr.write('Mode --reset : verdicts effac\u00e9s sur ' + n + ' fiche(s) \u2014 toute la base va \u00eatre rejug\u00e9e avec les r\u00e8gles actuelles ; les \u0153uvres retir\u00e9es lors des passages pr\u00e9c\u00e9dents ne reviennent pas (voir --reprise).\n');
  }
  if (opts.decouvrir) {
    process.stderr.write('Découverte : recherche consolidée de poésie française du XXe siècle…\n');
    const n = await decouvrirAuteurs(base, opts);
    if (!n) process.stderr.write('Découverte : aucun nouvel auteur sur les années balayées.\n');
  }
  const libAll = (base.authors || []).filter(a => a.status === 'library');
  const authors = libAll.filter(a => (a.works || []).length);
  const dejaTraites = authors.filter(a => a.authorCert && a.authorCert.status);
  const pending = authors.filter(a => !(a.authorCert && a.authorCert.status));
  const flaggedWorksOf = a => {
    const cert = a.workCert || {};
    const manual = a.manualWorks || [];
    const owned = a.owned || [];
    return (a.works || []).filter(w => manual.indexOf(w) < 0 && owned.indexOf(w) < 0 && isPoetryWork(w) && !cert[normWorkKey(w) || String(w).toLowerCase()]);
  };
  const aReprendre = dejaTraites
    .filter(a => a.authorCert.status !== 'a-verifier' && a.workTried !== APP_VER && flaggedWorksOf(a).length)
    .slice(0, opts.limit || 200);
  const aAdmin = dejaTraites.filter(a => a.repriseAnalyses);
  let targets = aAdmin
    .concat(opts.limit ? pending.slice(0, opts.limit) : pending)
    .concat(aReprendre);
  if (opts.limit && targets.length > opts.limit) targets = targets.slice(0, opts.limit);
  process.stderr.write('Base charg\u00e9e : ' + (base.authors || []).length + ' fiches \u2014 ' + authors.length + ' avec des \u0153uvres \u2014 ' + dejaTraites.length + ' d\u00e9j\u00e0 trait\u00e9(s) \u2014 ' + pending.length + ' nouveau(x) \u00e0 traiter' + (opts.limit ? ' (--limit ' + opts.limit + ')' : '') + ' \u2014 ' + aReprendre.length + ' repris pour leurs \u0153uvres sans verdict' + (aAdmin.length ? ' \u2014 ' + aAdmin.length + ' fiche(s) d\u2019admin \u00e0 compl\u00e9ter en priorit\u00e9' : '') + '\n');
  process.stderr.write('Étape 1/4 : biographies et drapeaux (Wikipédia + Wikidata)…\n');
  await enrichAuthorAuthorities(targets, opts);
  if (aAdmin.length && !opts.enrichir) {
    process.stderr.write('  fiches d\u2019admin : compl\u00e9tion bio, drapeau et langue (' + aAdmin.length + ')\u2026\n');
    await enrichAuthorAuthorities(aAdmin, opts);
  }
  const nowIso = new Date().toISOString();
  const ecartesNow = [];
  let reJugees = 0, reEcartes = 0;
  for (const a of libAll) {
    if (!a.authorCert || !a.authorCert.status || a.authorCert.status === 'a-verifier') continue;
    const st = secondAuthor(a, a.workCert) || authorCertStatus(a, a.workCert);
    if (st.status !== a.authorCert.status) {
      reJugees++;
      if (st.status === 'ecarte' && !Object.keys(a.workCert || {}).length) { reEcartes++; ecartesNow.push({ nom: authorName(a), raison: st.src, date: nowIso }); }
      stampAuthorCert(a, st);
    }

  }
  if (reJugees) process.stderr.write('  re-qualification : ' + reJugees + ' fiche(s) rejug\u00e9e(s) selon les r\u00e8gles renforc\u00e9es \u2014 ' + reEcartes + ' \u00e9cartement(s) suppl\u00e9mentaire(s)\n');
  process.stderr.write('Étape 2/4 : audit des auteurs par sources officielles…\n');

  const audit = auditAuthors(libAll);
  console.log('--- Auteurs / sources officielles ---');
  console.log('validés (notice BnF, ISNI/VIAF, GND, LoC ou Wikidata) : ' + audit.valide.length);
  console.log('suspects non poétiques (musiciens, politiques…) : ' + audit.suspect.length);
  console.log('sans source officielle (aucune ancre en ligne) : ' + audit['sans-source'].length + ' — conservés, jamais supprimés');
  if (opts.pruneAuthors || opts.decouvrir) {
    const before = base.authors.length;
    const kept = [];
    for (const a of base.authors) {
      const stNow = (a.status === 'library' && (a.works || []).length) ? authorCertStatus(a, a.workCert) : null;
      if (stNow && stNow.status === 'ecarte' && !Object.keys(a.workCert || {}).length && !(a.owned || []).length && !(a.manualWorks || []).length
          && a.addedBy !== 'admin' && !/^u\d+/.test(String(a.addedBy || ''))) {
        ecartesNow.push({ nom: authorName(a), raison: stNow.src, date: nowIso });
      } else { kept.push(a); }
    }
    base.authors = kept;
    console.log('Filtrage auteurs : ' + (before - base.authors.length) + ' fiche(s) non po\u00e9tique(s) exclue(s) de la base (journalistes, musiciens, politiques\u2026 sans aucune \u0153uvre de po\u00e9sie certifi\u00e9e ; \u0153uvres poss\u00e9d\u00e9es, manuelles, ajouts admin et users toujours prot\u00e9g\u00e9s).');
  }

  const activeTargets = targets.filter(a => (base.authors || []).indexOf(a) >= 0);
  const detail = [];
  opts.detail = detail;
  process.stderr.write('Étape 3/4 : certification des œuvres (' + activeTargets.length + ' auteurs, ' + (opts.workers || 3) + ' requêtes en parallèle)…\n');
  let totalCertified = 0, totalRemoved = 0, totalFlagged = 0, done = 0;
  const certsBeforePassage = new Map();
  const globalCertsBeforePassage = new Map(authors.map(a => [a, Object.assign({}, a.workCert || {})]));
  await pool(activeTargets, opts.workers, async a => {
    certsBeforePassage.set(a, Object.assign({}, a.workCert || {}));
    const before = detail.length;
    const r = await certifyAuthor(a, opts);
    a.works = r.works;
    a.workCert = r.cert;
    a.workCertTrace = r.certTrace || a.workCertTrace || {};
    stampAuthorCert(a, r.authorDecision || authorCertStatus(a, r.cert));
    delete a.repriseAnalyses;
    if (!r.certified && !r.removed) a.workTried = APP_VER; else delete a.workTried;
    totalCertified += r.certified;
    totalRemoved += r.removed;
    totalFlagged += r.flagged || 0;
    done++;
    const d = detail.slice(before).filter(x => x.id === a.id);
    const rem = d.filter(x => x.action.indexOf('retir\u00e9e') >= 0).map(x => x.oeuvre);
    const nCert = d.filter(x => x.action.indexOf('certifi\u00e9e') >= 0).length;
    const nVerif = d.filter(x => x.action.indexOf('\u00e0 v\u00e9rifier') >= 0).length;
    const nProt = d.filter(x => x.action.indexOf('prot\u00e9g\u00e9e') >= 0).length;
    process.stderr.write('[' + done + '/' + activeTargets.length + '] ' + authorName(a) + ' — ' + r.works.length + ' \u0153uvre(s) : +' + nCert + ' certifi\u00e9e(s), -' + rem.length + ' retir\u00e9e(s), ' + nVerif + ' \u00e0 v\u00e9rifier' + (nProt ? ', ' + nProt + ' prot\u00e9g\u00e9e(s)' : '') + '\n');
    for (const x of d) {
      process.stderr.write('    \u2022 ' + x.oeuvre + ' \u2192 ' + x.action + (x.source ? ' [' + x.source + ']' : '') + '\n');
    }
    if (done % 50 === 0) process.stderr.write('—— bilan : ' + done + '/' + activeTargets.length + ' auteurs (+' + totalCertified + ' certifiées, -' + totalRemoved + ' retirées, ' + totalFlagged + ' à vérifier)\n');
    if (opts.sleep) await sleep(opts.sleep);
  });

  if (opts.decouvrir) {
    const excluded = activeTargets.filter(a => a.authorCert && a.authorCert.status === 'ecarte' && !Object.keys(a.workCert || {}).length
      && !(a.owned || []).length && !(a.manualWorks || []).length && a.addedBy !== 'admin' && !/^u\d+/.test(String(a.addedBy || '')));
    if (excluded.length) {
      base.authors = base.authors.filter(a => excluded.indexOf(a) < 0);
      for (const a of excluded) ecartesNow.push({ nom: authorName(a), raison: a.authorCert.src, date: nowIso, secondControl: true });
      console.log('Second contrôle : ' + excluded.length + ' auteur(s) non poétique(s) exclu(s) de la base.');
    }
  }

  process.stderr.write('\u00c9tape 4/4 : journal des \u00e9cart\u00e9s\u2026\n');
  const removedWorks = detail.filter(x => String(x.action).indexOf('retir\u00e9e') >= 0)
    .map(x => ({ auteur: x.auteur, oeuvre: x.oeuvre, source: x.source || '', date: nowIso }));
  const prior = await ghDownloadRemovals(opts.repo);
  const dedupeKey = (arr, k) => { const seen = new Set(); const out = []; for (const x of arr) { const key = k(x); if (seen.has(key)) continue; seen.add(key); out.push(x); } return out; };
  const removals = {
    maj: nowIso,
    ecartes: dedupeKey(ecartesNow.concat(prior.ecartes || []), x => x.nom).slice(0, 2000),
    oeuvres: dedupeKey(removedWorks.concat(prior.oeuvres || []), x => x.auteur + '|' + x.oeuvre).slice(0, 4000),
    reprisesAuteurs: prior.reprisesAuteurs || [],
    reprisesOeuvres: prior.reprisesOeuvres || [],
    invalidations: prior.invalidations || []
  };
  const removalsPath = opts.out ? opts.out.replace(/\.json$/, '') + '-removals.json' : path.join(__dirname, 'removals.json');
  fs.writeFileSync(removalsPath, JSON.stringify(removals, null, 1));
  console.log('Journal des \u00e9cart\u00e9s : ' + removals.ecartes.length + ' auteur(s) \u00e9cart\u00e9(s), ' + removals.oeuvres.length + ' \u0153uvre(s) retir\u00e9e(s) \u2014 ' + removalsPath);
  const rep = repairBase(base);
  if (rep.noms || rep.dates || rep.doublonsAuteurs || rep.doublonsOeuvres) {
    console.log('Réparation de la base : ' + rep.noms + ' nom(s) corrigé(s), ' + rep.dates + ' date(s) impossible(s) effacée(s), ' + rep.doublonsAuteurs + ' doublon(s) d\u2019auteur fusionné(s), ' + rep.doublonsOeuvres + ' doublon(s) d\u2019\u0153uvre retiré(s)');
  }
  const stCount = { certifie: 0, poete: 0, 'a-verifier': 0, inconnu: 0, ecarte: 0 };
  for (const a of (base.authors || [])) { if (a.authorCert && stCount[a.authorCert.status] != null) stCount[a.authorCert.status]++; }
  const summary = 'Auteurs trait\u00e9s ce passage : ' + done + ' — \u0153uvres certifi\u00e9es : +' + totalCertified + ' — retir\u00e9es : -' + totalRemoved + ' — sans verdict (conserv\u00e9es) : ' + totalFlagged + ' — dur\u00e9e : ' + Math.round((Date.now() - t0) / 1000) + ' s';
  const statusLine = 'Statuts auteurs : ' + stCount.certifie + ' certifi\u00e9(s) par leurs \u0153uvres, ' + stCount.poete + ' po\u00e8te(s) confirm\u00e9(s) par biographie (en attente d\u2019\u0153uvres), ' + stCount['a-verifier'] + ' \u00e0 v\u00e9rifier (ajouts users), ' + stCount.inconnu + ' sans information (conserv\u00e9(s)), ' + stCount.ecarte + ' \u00e9cart\u00e9(s)';
  const endLine = '='.repeat(64);
  const { certificationRate, rateEvolution } = certificationStats(activeTargets, certsBeforePassage);
  const rateSign = Number(rateEvolution) >= 0 ? '+' : '';

  console.log('\n' + endLine);
  console.log('✔  PASSAGE TERMINÉ');
  console.log('    ' + summary);
  console.log('    ' + statusLine);
  const stats = certificationStats(activeTargets, certsBeforePassage, authors, globalCertsBeforePassage);
  console.log('    Taux de certification : ' + stats.certificationRate + '% (' + (Number(stats.rateEvolution) >= 0 ? '+' : '') + stats.rateEvolution + 'pp vs dernier passage) — priorité 1 : piloter ce taux.');
  console.log('    Taux global d\u0153uvres certifi\u00e9es : ' + stats.globalRate + '% (' + (Number(stats.globalRateEvolution) >= 0 ? '+' : '') + stats.globalRateEvolution + 'pp vs dernier passage)');
  if (opts.push) console.log('    La base nettoyée a été publiée — l\'application la récupérera via « Mettre à jour la base ».');
  else if (!opts.out) console.log('    Aperçu uniquement : aucune donnée publiée.');
  console.log(endLine);

  if (opts.out) {
    fs.writeFileSync(opts.out, JSON.stringify(base));
    console.log('Base écrite : ' + opts.out);
  }
  if (opts.push) {
    if (opts.dryRun) { console.log('--dry-run : publication ignorée.'); return; }
    if (!opts.token) { console.error('--push nécessite un jeton : --token ghp_… ou variable d\'environnement GH_TOKEN (scope repo).'); process.exit(1); }
    base.baseVersion = (base.baseVersion || 0) + 1;
    base.publishedAt = nowIso;
    process.stderr.write('Version de la base : v' + base.baseVersion + '\n');
    process.stderr.write('Publication de base.json sur main…\n');
    await ghPushBase(opts.repo, opts.token, base, 'Certificateur de bureau — certification des œuvres (+' + totalCertified + ' certifiées, -' + totalRemoved + ' retirées) — base v' + base.baseVersion, removals);
    console.log('Publié sur ' + opts.repo + ' (main) — base v' + base.baseVersion + ' — l\'APK téléchargera la base à jour.');
  } else if (!opts.out) {
    console.log('Aperçu uniquement (ni --out ni --push) : aucune donnée écrite.');
  }

}

if (require.main === module) main().catch(e => { console.error('ERREUR :', e.message); process.exit(1); });

function editionKey(s) {
  let k = normWorkKey(s);
  if (!k) return '';
  const cutEd = k.search(/\b(?:\d+(?:e|eme|ere)?|nouvelles?|derniere|revue|augmentee|enrichie|complete|illustree)\s+edition\b/);
  if (cutEd > 10) k = k.slice(0, cutEd).trim();
  const m = k.match(/^(.{6,}?)\s+(?:[ivx]{1,4}|\d{1,2})\s+(.+)$/);
  if (m) {
    const head3 = m[1].split(' ').slice(0, 3).join(' ');
    const pos = m[2].indexOf(head3);
    if (head3.length >= 6 && pos >= 0 && pos <= 4) k = m[1];
  }
  return k.trim();
}


/* ===== Liste fiable (fiables.csv) : auteurs et œuvres affirmés par l'utilisateur =====
 * Une ligne « Auteur;Titre » ajoute l'œuvre si absente et la certifie d'office (source « fiable »,
 * protégée : jamais retirée ni dé-certifiée par les passages suivants). Une ligne « Auteur » seule
 * est acceptée (les œuvres pourront venir plus tard). Format : UTF-8, séparateur ; ou tabulation. */
const FIABLES_FILE = path.join(__dirname, 'fiables.csv');
function importerFiables(base) {
  const vide = { auteurs: 0, oeuvres: 0, ajoutees: 0, certifiees: 0, introuvables: [] };
  let txt = '';
  try { txt = fs.readFileSync(FIABLES_FILE, 'utf8').replace(/^\uFEFF/, ''); } catch (e) { return vide; }
  const byKey = new Map();
  for (const a of (base.authors || [])) {
    const k = normNameKey(authorName(a));
    if (k && !byKey.has(k)) byKey.set(k, a);
    const kl = normNameKey(String(a.last || ''));
    if (kl && kl.length >= 4 && !byKey.has(kl)) byKey.set(kl, a);
  }
  const stats = { auteurs: 0, oeuvres: 0, ajoutees: 0, certifiees: 0, introuvables: [] };
  const vus = new Set();
  const liteOf = s => normWorkKey(String(s).replace(/\([^)]*\)/g, ' ')) || normWorkKey(s) || String(s).toLowerCase().trim();
  for (const ligne of txt.split(/\r?\n/)) {
    const l = ligne.trim();
    if (!l || l[0] === '#') continue;
    const parts = l.split(/[;\t]/).map(s => s.trim()).filter(Boolean);
    if (!parts.length) continue;
    const a = byKey.get(normNameKey(parts[0]));
    if (!a) { if (stats.introuvables.indexOf(parts[0]) < 0) stats.introuvables.push(parts[0]); continue; }
    if (!vus.has(a)) { vus.add(a); stats.auteurs++; }
    if (!parts[1]) continue;
    stats.oeuvres++;
    if (!a._fiableLites) {
      a._fiableLites = new Map();
      for (const w of (a.works || [])) {
        const ek = normWorkKey(w) || String(w).toLowerCase().trim();
        if (!a._fiableLites.has(liteOf(w))) a._fiableLites.set(liteOf(w), ek);
        if (!a._fiableLites.has(ek)) a._fiableLites.set(ek, ek);
      }
    }
    const lk = liteOf(parts[1]);
    let target = a._fiableLites.get(lk) || null;
    if (!target) {
      a.works = [].concat(a.works || [], [parts[1]]);
      stats.ajoutees++;
      target = normWorkKey(parts[1]) || String(parts[1]).toLowerCase().trim();
      a._fiableLites.set(lk, target);
      if (!a._fiableLites.has(target)) a._fiableLites.set(target, target);
    }
    if (!a.workCert) a.workCert = {};
    if (!a.workCertTrace) a.workCertTrace = {};
    if (!a.workCert[target]) {
      a.workCert[target] = 'fiable';
      a.workCertTrace[target] = {
        source: 'fiables.csv', sourceCode: 'fiable', verdict: 'poetic',
        reason: 'œuvre inscrite dans la liste fiable de l’utilisateur', proofType: 'user',
        date: new Date().toISOString(), rule: 'V' + APP_VER, subjects: [], types: [], deweys: [], arks: []
      };
      stats.certifiees++;
    }
  }
  for (const a of vus) delete a._fiableLites;
  return stats;
}

module.exports = { certificationStats, fetchTO, setActiveFetchSignal, isPoetryWork, workVerdict, descVerdict, wikidataAuthorWorks, wikidataAuthorsWorksBulk, parseWikidataWorksRows, wikidataIdentityConflict, googleBooksVerdict, normWorkKey, editionKey, applyCertification, certifyAuthor, importerFiables, parseArgs, auditAuthors, authorVerdict, authorCertStatus, poetProof, suspectAuthor, nonPoetReason, parseBnfTypes, bnfWorkVerdict, parseBnfNoticeHtml, bnfWorkVerdictWithNotice, bnfQuickEvidenceAsync, bnfAuthorCatalog, authorCompatible, parseOlDocs, olWorkVerdict, titleMatches, parseBnfCountry, MARC_CODE_TO_QID, gndCountryQids, ISO_TO_QID, idrefCountryQids, bnfIdrefArk, normNameKey, planReprise, reintegrableWork, resetBase, secondControl, secondAuthor, integrationDecision, analyzeInvalidation, runRecherche, runIntegration, runSecondAgent, runAgentCycle, applyAnalyzedInvalidations, enrichAuthorProfiles, enrichAuthorAuthorities, enrichAgentAuthors, enrichWorkDates, enrichResearchWorkDates, loadRunBase, responseText, apiJSON, httpText, olWorkLookup, ghDownloadRemovals, decouvrirAuteurs, decouvrirRevues, decPoetsFrenchTwentieth, decPoetsFrenchActiveXX, nextAgentInterval, isTwentiethCentury, enrichApply, normalizeImageUrl, needsEnrich, sanitizeName, repairBase, normalizeRemovalsData, mergeRemovalsData, emptyRemovalsData, parseViafAuthor, parseBnfAuthor, parseLocAuthor, authorityProof, authorityText, authorityEvidence, extractDeweyCodes, isFrenchLiteratureDewey };
