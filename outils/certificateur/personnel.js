'use strict';

const fs = require('fs');
const path = require('path');

function emptyPersonal() {
  return { authors: [], works: {}, owned: {}, revueIssues: {}, revueOwned: {}, revueBios: {} };
}

function norm(value) {
  return String(value == null ? '' : value).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

function asArray(value) {
  if (Array.isArray(value)) return value;
  if (value == null) return [];
  if (typeof value !== 'object') return [value];
  const keys = Object.keys(value);
  return keys.every(key => /^\d+$/.test(key)) ? keys.map(key => value[key]) : keys;
}

function revueIssueKey(qid, title, year) {
  return String(qid || '').toUpperCase() + '|' + norm(title) + '|' + (year ? String(year).trim() : '');
}

function objectEntries(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? Object.entries(value) : [];
}

function cleanRevueIssue(qid, entry) {
  const title = String((entry && (entry.title || entry.titre)) || (typeof entry === 'string' ? entry : '')).trim();
  if (!title) return null;
  const year = String((entry && (entry.year || entry.annee)) || '').trim();
  return { key: revueIssueKey(qid, title, year), title, year };
}

function nameOf(author) {
  return [author && author.first, author && author.last].filter(Boolean).join(' ') || (author && author.fullName) || '';
}

function cleanAuthor(author) {
  const copy = Object.assign({}, author);
  for (const key of ['works', 'manualWorks', 'owned', 'ignoredWorks', 'natQids']) {
    if (copy[key] != null) copy[key] = asArray(copy[key]).map(value => String(value == null ? '' : value)).filter(Boolean);
  }
  for (const key of ['workCert', 'workCertTrace', 'workYears']) {
    if (!copy[key] || typeof copy[key] !== 'object' || Array.isArray(copy[key])) copy[key] = {};
  }
  return copy;
}

function normalizePersonal(value) {
  const out = emptyPersonal();
  if (!value || typeof value !== 'object') return out;
  out.authors = (Array.isArray(value.authors) ? value.authors : [])
    .filter(author => author && typeof author === 'object').map(cleanAuthor);
  for (const key of ['works', 'owned']) {
    const source = value[key] && typeof value[key] === 'object' && !Array.isArray(value[key]) ? value[key] : {};
    for (const [id, entries] of Object.entries(source)) {
      if (!id) continue;
      if (key === 'works') {
        out.works[id] = asArray(entries).map(entry => {
          if (typeof entry === 'string') return { title: entry, year: '' };
          const title = String((entry && (entry.title || entry.titre)) || '').trim();
          if (!title) return null;
          return { title, year: String((entry && (entry.year || entry.annee)) || '').trim() };
        }).filter(Boolean);
      } else {
        out.owned[id] = asArray(entries).map(entry => String(entry == null ? '' : entry).trim()).filter(Boolean);
      }
    }
  }
  for (const [qid, entries] of objectEntries(value.revueIssues)) {
    if (!qid) continue;
    out.revueIssues[qid.toUpperCase()] = asArray(entries).map(entry => cleanRevueIssue(qid, entry)).filter(Boolean);
  }
  for (const [qid, entries] of objectEntries(value.revueOwned)) {
    if (!qid) continue;
    out.revueOwned[qid.toUpperCase()] = Array.from(new Set(asArray(entries)
      .map(entry => String(entry && entry.key ? entry.key : entry == null ? '' : entry).trim())
      .filter(Boolean)));
  }
  for (const [qid, bio] of objectEntries(value.revueBios)) {
    if (!qid) continue;
    const text = String(bio && bio.bio ? bio.bio : bio || '').trim();
    if (text) out.revueBios[qid.toUpperCase()] = text;
  }
  return out;
}

function readPersonal(filePath) {
  try {
    return normalizePersonal(JSON.parse(fs.readFileSync(filePath, 'utf8')));
  } catch (error) {
    if (error.code === 'ENOENT') return emptyPersonal();
    throw error;
  }
}

function writePersonal(filePath, value) {
  const data = normalizePersonal(value);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(data, null, 1) + '\n', { mode: 0o600 });
  return data;
}

function cloneBase(base) {
  const copy = JSON.parse(JSON.stringify(base && typeof base === 'object' ? base : { authors: [] }));
  if (!Array.isArray(copy.authors)) copy.authors = [];
  return copy;
}

function includesTitle(list, title) {
  const expected = norm(title);
  return (list || []).some(item => norm(item && item.title ? item.title : item) === expected);
}

function applyPersonal(base, value) {
  const personal = normalizePersonal(value);
  const result = cloneBase(base);
  for (const author of personal.authors) {
    if (!result.authors.some(existing => existing.id === author.id)) result.authors.push(cleanAuthor(author));
  }
  for (const [id, entries] of Object.entries(personal.works)) {
    const author = result.authors.find(existing => existing.id === id);
    if (!author) continue;
    author.works = asArray(author.works).map(item => String(item == null ? '' : item)).filter(Boolean);
    author.manualWorks = asArray(author.manualWorks).map(item => String(item == null ? '' : item)).filter(Boolean);
    author.workYears = author.workYears && typeof author.workYears === 'object' ? author.workYears : {};
    for (const entry of entries) {
      if (!includesTitle(author.works, entry.title)) author.works.push(entry.title);
      if (!includesTitle(author.manualWorks, entry.title)) author.manualWorks.push(entry.title);
      if (entry.year) author.workYears[entry.title] = entry.year;
    }
  }
  for (const [id, titles] of Object.entries(personal.owned)) {
    const author = result.authors.find(existing => existing.id === id);
    if (!author) continue;
    author.works = asArray(author.works).map(item => String(item == null ? '' : item)).filter(Boolean);
    author.owned = asArray(author.owned).map(item => String(item == null ? '' : item)).filter(Boolean);
    for (const title of titles) {
      if (!includesTitle(author.works, title)) author.works.push(title);
      if (!includesTitle(author.owned, title)) author.owned.push(title);
    }
  }
  for (const key of ['revueOwned', 'revueBios']) {
    result[key] = Object.assign({}, result[key] || {}, personal[key] || {});
  }
  const revueIssues = {};
  for (const source of [result.revueIssues || {}, personal.revueIssues || {}]) {
    for (const [qid, entries] of Object.entries(source)) {
      const key = qid.toUpperCase();
      const merged = new Map((revueIssues[key] || []).map(entry => [entry.key, entry]));
      for (const entry of asArray(entries)) {
        if (entry == null) continue;
        const normalized = cleanRevueIssue(key, entry);
        if (normalized) merged.set(normalized.key, normalized);
      }
      revueIssues[key] = Array.from(merged.values());
    }
  }
  result.revueIssues = revueIssues;
  return result;
}

function addAuthor(personal, input, base) {
  const data = normalizePersonal(personal);
  const first = String((input && input.first) || '').trim();
  const last = String((input && input.last) || '').trim();
  const fullName = String((input && input.fullName) || [first, last].filter(Boolean).join(' ')).trim();
  if (!fullName) throw new Error('Indiquez au moins un prénom ou un nom.');
  const merged = applyPersonal(base || { authors: [] }, data);
  if (merged.authors.some(author => norm(nameOf(author)) === norm(fullName))) {
    throw new Error('Cet auteur est déjà dans la base.');
  }
  const author = cleanAuthor({
    id: 'local-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8),
    first, last, fullName, status: 'library', addedAt: new Date().toISOString(), addedBy: 'certificateur',
    description: String((input && input.description) || '').trim(),
    natQid: (input && input.natQid) || null,
    natQids: (input && input.natQid) ? [input.natQid] : [],
    works: [], manualWorks: [], owned: [], ignoredWorks: [],
    workCert: {}, workCertTrace: {}, workYears: {}
  });
  data.authors.push(author);
  return { personal: data, author };
}

function addWork(personal, base, id, input) {
  const data = normalizePersonal(personal);
  const merged = applyPersonal(base, data);
  const author = merged.authors.find(existing => existing.id === id);
  if (!author) throw new Error('Auteur introuvable.');
  const title = String((input && (input.title || input.titre)) || '').trim();
  if (!title) throw new Error('Indiquez un titre d’œuvre.');
  const year = String((input && (input.year || input.annee)) || '').trim();
  const entries = data.works[id] || [];
  const existing = entries.find(entry => norm(entry.title) === norm(title));
  if (existing) {
    if (year) existing.year = year;
  } else {
    entries.push({ title, year });
  }
  data.works[id] = entries;
  return { personal: data, work: { title, year } };
}

function setOwned(personal, base, id, title, owned) {
  const data = normalizePersonal(personal);
  const merged = applyPersonal(base, data);
  const author = merged.authors.find(existing => existing.id === id);
  if (!author) throw new Error('Auteur introuvable.');
  const canonical = (author.works || []).find(work => norm(work) === norm(title));
  if (!canonical) throw new Error('Œuvre introuvable dans cette fiche.');
  const wanted = owned === true || owned === 'true' || owned === 1;
  const current = data.owned[id] || [];
  data.owned[id] = wanted
    ? current.concat(current.some(item => norm(item) === norm(canonical)) ? [] : [canonical])
    : current.filter(item => norm(item) !== norm(canonical));
  return { personal: data, owned: wanted, title: canonical };
}

function addRevueIssue(personal, qid, input) {
  const data = normalizePersonal(personal);
  const id = String(qid || '').trim().toUpperCase();
  if (!id) throw new Error('Revue introuvable.');
  const issue = cleanRevueIssue(id, input);
  if (!issue) throw new Error('Indiquez un titre de numéro.');
  const entries = data.revueIssues[id] || [];
  const existing = entries.find(entry => entry.key === issue.key);
  if (existing) {
    if (issue.year) existing.year = issue.year;
  } else entries.push(issue);
  data.revueIssues[id] = entries;
  return { personal: data, issue: existing || issue };
}

function setRevueIssueOwned(personal, qid, input) {
  const data = normalizePersonal(personal);
  const id = String(qid || '').trim().toUpperCase();
  if (!id) throw new Error('Revue introuvable.');
  const value = input || {};
  const title = String(value.title || value.titre || '').trim();
  const year = String(value.year || value.annee || '').trim();
  const key = title ? revueIssueKey(id, title, year) : String(value.key || '').trim();
  if (!key || !key.startsWith(id + '|')) throw new Error('Numéro de revue invalide.');
  const entries = data.revueIssues[id] || [];
  if (title && !entries.some(entry => entry.key === key)) entries.push(cleanRevueIssue(id, { title, year }));
  if (!entries.some(entry => entry.key === key)) throw new Error('Numéro introuvable dans cette revue.');
  data.revueIssues[id] = entries;
  const owned = new Set(data.revueOwned[id] || []);
  const wanted = value.owned === true || value.owned === 'true' || value.owned === 1;
  if (wanted) owned.add(key); else owned.delete(key);
  data.revueOwned[id] = Array.from(owned);
  return { personal: data, owned: wanted, key };
}

function setRevueBio(personal, qid, bio) {
  const data = normalizePersonal(personal);
  const id = String(qid || '').trim().toUpperCase();
  if (!id) throw new Error('Revue introuvable.');
  const text = String(bio || '').trim();
  if (!text) delete data.revueBios[id];
  else data.revueBios[id] = text;
  return { personal: data, bio: text };
}

module.exports = {
  emptyPersonal,
  normalizePersonal,
  readPersonal,
  writePersonal,
  applyPersonal,
  addAuthor,
  addWork,
  setOwned,
  revueIssueKey,
  addRevueIssue,
  setRevueIssueOwned,
  setRevueBio
};
