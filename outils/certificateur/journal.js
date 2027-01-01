/*
 * Envoi du journal de passage vers l'issue GitHub dédiée « 🧾 Journal du certificateur ».
 * Canal séparé des publications de base (issue #86) : uniquement des rapports de fin de passage.
 * Appelé par interface.js quand le processus du certificateur se termine
 * (fin naturelle, arrêt manuel ou fermeture de la fenêtre).
 */
'use strict';
const https = require('https');

const REPO = 'joriscarabia-dev/Laniakeon';
const ISSUE_TITLE = '\ud83e\uddfe Journal du certificateur';
const MAX_COMMENT = 55000;
const MAX_REPORT_INVALIDATIONS = 8;
const MAX_INVALIDATION_TEXT = 600;
const MAX_INVALIDATIONS_SECTION = 18000;

function ghReq(method, urlPath, token, body) {
  return new Promise((resolve, reject) => {
    const payload = body ? JSON.stringify(body) : null;
    const req = https.request({
      hostname: 'api.github.com',
      path: urlPath,
      method,
      headers: {
        'User-Agent': 'certificateur-laniakeon',
        'Accept': 'application/vnd.github+json',
        'Authorization': 'Bearer ' + token,
        'Content-Length': payload ? Buffer.byteLength(payload) : 0,
      },
      timeout: 20000,
    }, (res) => {
      let data = '';
      res.on('data', (d) => { data += d; });
      res.on('end', () => {
        let json = null;
        try { json = data ? JSON.parse(data) : null; } catch (e) {}
        resolve({ status: res.statusCode, data: json, raw: data });
      });
    });
    req.on('error', reject);
    req.on('timeout', () => { req.destroy(new Error('délai dépassé')); });
    if (payload) req.write(payload);
    req.end();
  });
}

async function findOrCreateIssue(token, request = ghReq) {
  const r = await request('GET', '/repos/' + REPO + '/issues?state=open&per_page=100&sort=created&direction=desc', token);
  if (r.status === 200 && Array.isArray(r.data)) {
    const found = r.data.find((i) => !i.pull_request && i.state === 'open' && i.title === ISSUE_TITLE);
    if (found) return found.number;
  } else if (r.status === 401 || r.status === 403) {
    throw new Error('jeton refusé par GitHub (code ' + r.status + ') — vérifiez le jeton et sa permission « Issues »');
  }
  const c = await request('POST', '/repos/' + REPO + '/issues', token, {
    title: ISSUE_TITLE,
    body: 'Rapports de fin de passage du certificateur, envoyés automatiquement à chaque arrêt (naturel ou manuel).\n\nCanal réservé au journal : les publications de base sont suivies dans #86.\n\U0001F916 Les entrées sont préfixées 🤖 et adressées à l\'agent (Vibe).',
  });
  if (c.status === 201 && c.data && c.data.number) return c.data.number;
  throw new Error('impossible de créer l\'issue du journal (code ' + c.status + ')');
}

function chunk(text, max) {
  const parts = [];
  let cur = '';
  for (const line of text.split('\n')) {
    if ((cur + line + '\n').length > max && cur) { parts.push(cur); cur = ''; }
    if (line.length > max) {
      for (let i = 0; i < line.length; i += max) parts.push(line.slice(i, i + max));
      continue;
    }
    cur += line + '\n';
  }
  if (cur.trim()) parts.push(cur);
  return parts;
}

function fmtDur(ms) {
  if (!ms || ms < 0) return '—';
  const s = Math.round(ms / 1000);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? h + ' h ' + m + ' min' : (m ? m + ' min ' + (s % 60) + ' s' : s + ' s');
}

function maskSecrets(value) {
  return String(value == null ? '' : value)
    .replace(/gh[pousr]_[A-Za-z0-9]{20,}/g, '[jeton masqué]')
    .replace(/github_pat_[A-Za-z0-9_]{20,}/g, '[jeton masqué]')
    .replace(/sk-[A-Za-z0-9]{20,}/g, '[jeton masqué]')
    .replace(/Bearer\s+[A-Za-z0-9_\-.]{20,}/gi, 'Bearer [jeton masqué]');
}

function cleanInvalidationText(value) {
  return maskSecrets(value)
    .replace(/```/g, "'''")
    .trim()
    .slice(0, MAX_INVALIDATION_TEXT);
}

function publicInvalidation(entry) {
  const value = entry || {};
  const fiche = value.fiche || {};
  const nom = value.auteur || value.nom || fiche.fullName || [fiche.first, fiche.last].filter(Boolean).join(' ');
  return {
    auteur: cleanInvalidationText(nom) || 'Auteur inconnu',
    date: cleanInvalidationText(value.date),
    raison: cleanInvalidationText(value.raison || value.pourquoi),
    erreurCommise: cleanInvalidationText(value.erreurCommise || value.erreur),
    analyse: cleanInvalidationText(value.analyse),
    categorie: cleanInvalidationText(value.categorie) || 'autre',
    correction: cleanInvalidationText(value.correction),
    statut: cleanInvalidationText(value.statut) || 'a-analyser'
  };
}

function formatInvalidations(entries) {
  const list = (Array.isArray(entries) ? entries : []).slice(0, MAX_REPORT_INVALIDATIONS).map(publicInvalidation);
  while (list.length) {
    const section = '## Invalidations manuelles à analyser\n```json\n' + JSON.stringify(list, null, 2) + '\n```';
    if (section.length <= MAX_INVALIDATIONS_SECTION) return section;
    list.pop();
  }
  return '';
}

function updateReportStats(stats, line) {
  const target = stats || {};
  const value = String(line || '');
  const add = (key, amount) => { target[key] = (Number(target[key]) || 0) + amount; };
  const candidate = value.match(/✅.*?:\s*(\d+)\s+œuvre\(s\)\s+certifiée\(s\)/);
  if (candidate) add('certified', Number(candidate[1]));
  const integrated = value.match(/Second agent : (\d+) auteur\(s\) intégré\(s\), base /);
  if (integrated) add('integrated', Number(integrated[1]));
  const cycle = value.match(/Second agent : .*?(\d+) invalidation\(s\).*?(\d+) auteur\(s\) intégré\(s\).*?(\d+) enrichment\(s\).*?(\d+) œuvre\(s\) certifiée\(s\).*?(\d+) œuvre\(s\) retirée\(s\)/);
  if (cycle) {
    add('integrated', Number(cycle[2]));
    add('agentCertified', Number(cycle[4]));
    add('agentRemoved', Number(cycle[5]));
  }
  const summary = value.match(/Second agent : (première passe|lot|bilan) — (\d+) auteur\(s\) intégré\(s\), (\d+) œuvre\(s\) certifiée\(s\), (\d+) œuvre\(s\) retirée\(s\), (\d+) enrichment\(s\)/);
  if (summary) {
    const values = {
      integrated: Number(summary[2]),
      agentCertified: Number(summary[3]),
      agentRemoved: Number(summary[4])
    };
    if (summary[1] === 'bilan') {
      target.integrated = values.integrated;
      target.agentCertified = values.agentCertified;
      target.agentRemoved = values.agentRemoved;
    } else {
      add('integrated', values.integrated);
      add('agentCertified', values.agentCertified);
      add('agentRemoved', values.agentRemoved);
    }
  }
  return target;
}

function header(rep) {
  const fin = rep.signal
    ? (rep.reason === 'manuel' ? '🛑 arrêt manuel (bouton Arrêter)' : '🛑 arrêté (fermeture ou signal ' + rep.signal + ')')
    : (rep.code === 0 ? '✅ terminé normalement' : '⚠️ terminé avec le code ' + rep.code);
  const L = [];
  L.push('\ud83e\udd16 **Rapport de passage — certificateur V' + rep.version + '**');
  L.push('- Fin : ' + fin);
  L.push('- Durée : ' + fmtDur(rep.durationMs));
  L.push('- Mode : ' + rep.job + (rep.opts ? ' — ' + rep.opts : ''));
  const st = rep.stats || {};
  const kv = [];
  if (st.total) kv.push('auteurs ' + (st.done || 0) + '/' + st.total + (st.total ? ' (' + Math.round(((st.done || 0) / st.total) * 100) + ' %)' : ''));
  if (st.certified != null) kv.push('œuvres certifiées (chercheur) ' + st.certified);
  if (st.agentCertified != null && (Number(st.agentCertified) > 0 || rep.job === 'recherche' || rep.job === 'integration')) kv.push('œuvres certifiées (second agent) ' + st.agentCertified);
  if (st.integrated != null) kv.push('auteurs intégrés ' + st.integrated);
  if (st.removed != null) kv.push('retirées ' + st.removed);
  if (Number(st.agentRemoved) > 0) kv.push('retirées par le second agent ' + st.agentRemoved);
  if (st.unverified != null) kv.push('à vérifier ' + st.unverified);
  if (st.authors != null) kv.push('validés ' + st.authors);
  if (st.suspects != null) kv.push('suspects ' + st.suspects);
  if (st.noSource != null) kv.push('sans source ' + st.noSource);
  if (st.ecartes != null) kv.push('écartés ' + st.ecartes);
  if (st.requalif != null) kv.push('re-qualifiés ' + st.requalif);
  if (kv.length) L.push('- Bilan : ' + kv.join(' · '));
  L.push('');
  const head = maskSecrets(L.join('\n') + '\n');
  const invalidations = formatInvalidations(rep.invalidations);
  return maskSecrets(head + (invalidations ? '\n' + invalidations + '\n' : ''));
}

/*
 * rep = { token, version, job, reason, code, signal, startedAt, endedAt, opts, stats, logLines }
 * Renvoie { ok, issue, comments } ou lève une Erreur (le message est affiché dans l'interface).
 */
async function sendReport(rep) {
  if (!rep.token) throw new Error('jeton absent — le journal n\'a pas pu être envoyé (collez un jeton pour activer l\'envoi).');
  const num = await findOrCreateIssue(rep.token);
  const head = header(rep);
  const logLines = (Array.isArray(rep.logLines) ? rep.logLines : []).map(maskSecrets);
  const total = logLines.length;
  let text = head + '```' + (logLines.join('\n') || '(journal vide)') + '```';
  let note = '';
  if (text.length > MAX_COMMENT) {
    const tail = [];
    let used = head.length;
    for (let i = total - 1; i >= 0; i--) {
      const l = logLines[i];
      if (used + l.length + 1 > MAX_COMMENT - 200) break;
      tail.unshift(l); used += l.length + 1;
    }
    note = '> Journal tronqué : ' + tail.length + ' dernières lignes sur ' + total + '.\n\n';
    text = head + note + '```' + tail.join('\n') + '```';
  }
  const parts = chunk(text, MAX_COMMENT);
  let posted = 0;
  for (const p of parts) {
    const r = await ghReq('POST', '/repos/' + REPO + '/issues/' + num + '/comments', rep.token, { body: p });
    if (r.status !== 201) throw new Error('envoi refusé par GitHub (code ' + r.status + ') — la permission « Issues » du jeton est-elle active ?');
    posted++;
  }
  return { ok: true, issue: num, comments: posted };
}

module.exports = { sendReport, header, chunk, ghReq, findOrCreateIssue, ISSUE_TITLE, REPO, formatInvalidations, publicInvalidation, updateReportStats, maskSecrets };
