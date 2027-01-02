'use strict';

const fs = require('fs');
const path = require('path');
const os = require('os');
const { authorityProof } = require('./authorites');
const { hasReliableWorkCert } = require('./controleur');
const { periodWorkKey } = require('./periods');

const DEFAULT_QUEUE_FILE = path.join(os.homedir(), '.laniakeon', 'attente.json');
const RELIABLE_CERTS = new Set(['bnf', 'wd', 'ol', 'gb', 'fiable', 'admin']);
const RELIABLE_AUTHOR_SOURCES = new Set(['bnf', 'viaf', 'loc']);

function hasReliableCertification(author) {
  return Object.entries(author && author.workCert || {}).some(([key, value]) => {
    if (!RELIABLE_CERTS.has(value)) return false;
    if (value !== 'bnf') return true;
    const trace = author.workCertTrace && author.workCertTrace[key];
    return !!trace && (trace.proofType === 'subject' || trace.proofType === 'genre') && trace.sourceCode === 'bnf' && trace.verdict === 'poetic';
  });
}

function hasReliableAuthorProof(author) {
  if (!author) return false;
  const authority = authorityProof(author);
  if (authority) return authority.status === 'certifie' && !!authority.proof;
  const stored = [author.authorProof, author.authorCert && author.authorCert.proof];
  return stored.some(proof => {
    if (!proof) return false;
    if (typeof proof === 'string') return /viaf|loc/i.test(proof) || (/bnf/i.test(proof) && !/dewey|\b841(?:\.\d+)?\b/i.test(proof) && /po[eéè]te|poet|occupation/i.test(proof));
    if (proof.proofType === 'dewey') return false;
    if (proof.source === 'bnf' && proof.proofType !== 'occupation') return false;
    return proof.type === 'author' && RELIABLE_AUTHOR_SOURCES.has(proof.source);
  });
}

function hasExplicitAdminProof(author) {
  const proofs = [author && author.authorProof, author && author.authorCert && author.authorCert.proof];
  return proofs.some(proof => proof && proof.type === 'user' && proof.source === 'admin');
}

function certificationState(author) {
  const status = author && author.authorCert && author.authorCert.status;
  if (status === 'certifie') {
    if (author && author.addedBy === 'certificateur' && !hasReliableCertification(author) && !hasExplicitAdminProof(author)) return 'attente';
    if (hasReliableCertification(author) || hasReliableAuthorProof(author) || hasExplicitAdminProof(author)) return 'certifie';
  }
  if (status === 'ecarte') return 'ecarte';
  return 'attente';
}

function mergeRemovalsData(remote, outgoing) {
  const before = remote || {};
  const after = outgoing || {};
  const keys = ['ecartes', 'oeuvres', 'reprisesAuteurs', 'reprisesOeuvres', 'invalidations'];
  const merged = Object.assign({}, before, after);
  for (const key of keys) {
    const current = Array.isArray(after[key]) ? after[key] : [];
    const previous = Array.isArray(before[key]) ? before[key] : [];
    const seen = new Set();
    merged[key] = [];
    for (const entry of current.concat(previous)) {
      const fullName = entry && (entry.nom || entry.auteur || entry.fiche && entry.fiche.fullName);
      const name = nameKeyOf({ fullName });
      const identity = key === 'invalidations'
        ? name + '|' + String(entry && entry.date || '') + '|' + String(entry && (entry.raison || entry.pourquoi) || '')
        : JSON.stringify(entry);
      if (seen.has(identity)) continue;
      seen.add(identity);
      merged[key].push(entry);
    }
  }
  merged.maj = after.maj || before.maj;
  return merged;
}

function isCertifiedQueueEntry(author) {
  return !!author && author.state === 'certifie' && certificationState(author) === 'certifie';
}

function nameKeyOf(author) {
  if (!author) return '';
  const name = [author.first, author.last].filter(Boolean).join(' ') || author.fullName || '';
  return String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9\u0600-\u06ff]+/g, '').toLowerCase();
}

function keyOf(author) {
  if (!author) return '';
  if (author.wikidataId) return 'q:' + String(author.wikidataId).toUpperCase();
  const normalized = nameKeyOf(author);
  if (normalized) return 'n:' + normalized;
  return author.id ? 'i:' + String(author.id) : '';
}

function queuePriority(author) {
  const natQids = author && Array.isArray(author.natQids) ? author.natQids : [];
  const natQid = author && author.natQid;
  const qids = natQids.concat(natQid ? [natQid] : []);
  let priority = qids.includes('Q142') ? 2 : 0;
  if (author && (author.researchEvidence || []).length) priority++;
  return priority;
}

const PRESERVED_ENRICHMENT_FIELDS = [
  'wikidataId', 'bnfArk', 'viafId', 'isniId', 'gndId', 'idrefId', 'imageUrl',
  'birth', 'death', 'description', 'natQid', 'natQids', 'natSrc', 'bio',
  'wikiTitle', 'wikiUrl', 'occupations', 'bnfEvidence', 'authorProof'
];

function restoreMissingEnrichment(existing, candidate, merged) {
  for (const field of PRESERVED_ENRICHMENT_FIELDS) {
    const value = candidate && candidate[field];
    const missing = value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
    if (missing && existing && existing[field] !== undefined && existing[field] !== null && existing[field] !== '') {
      merged[field] = existing[field];
    }
  }
}

function loadQueue(filePath) {
  const file = filePath || DEFAULT_QUEUE_FILE;
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'));
    const authors = Array.isArray(data) ? data : data.authors || [];
    return authors.map(author => Object.assign({}, author, { state: author.state === 'certification' ? 'attente' : author.state || 'attente' }));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

function saveQueue(filePath, authors) {
  const file = filePath || DEFAULT_QUEUE_FILE;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ maj: new Date().toISOString(), authors }, null, 1) + '\n');
}

function queueStats(filePath) {
  const authors = loadQueue(filePath);
  return {
    enAttente: authors.filter(author => author.state === 'attente' || author.state === 'certification' || (author.state === 'certifie' && !isCertifiedQueueEntry(author))).length,
    certifiesAttente: authors.filter(isCertifiedQueueEntry).length
  };
}

async function runParallelResearch(base, opts, handlers) {
  const file = opts.attenteFile || DEFAULT_QUEUE_FILE;
  const entries = loadQueue(file);
  const discoveredItems = new WeakSet();
  const backlogKeys = new Set();
  const backlog = entries.filter(author =>
    author.state === 'attente' && author.researchTried !== true &&
    (!opts.workTriedVersion || author.workTried !== opts.workTriedVersion)
  ).filter(author => {
    const key = keyOf(author);
    if (key && backlogKeys.has(key)) return false;
    if (key) backlogKeys.add(key);
    return true;
  }).sort((a, b) => Number(!!a.researchFailed) - Number(!!b.researchFailed) || queuePriority(b) - queuePriority(a));
  const backlogLimit = Math.max(1, parseInt(opts.researchQueueLimit, 10) || 20);
  let backlogProcessed = 0;
  const priorityQueue = [];
  const knownKeys = new Set(entries.map(keyOf).filter(Boolean));
  const knownNames = new Set(entries.map(nameKeyOf).filter(Boolean));
  const waiters = new Set();
  let active = 0;
  let done = !handlers.discover;
  let discoveryError = null;
  const aborted = () => !!(opts.signal && opts.signal.aborted);
  let saveTimer = null;
  let savePending = false;
  let saveError = null;
  const changed = () => {
    for (const resolve of waiters) resolve();
    waiters.clear();
  };
  const onAbort = () => { done = true; changed(); };
  if (opts.signal) {
    if (aborted()) onAbort();
    else opts.signal.addEventListener('abort', onAbort, { once: true });
  }
  const write = () => {
    savePending = false;
    try { saveQueue(file, entries); saveError = null; } catch (error) { saveError = error; }
  };
  const save = () => {
    savePending = true;
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      if (savePending) write();
    }, 25);
  };
  const flush = () => {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; }
    if (savePending) write();
    if (saveError) throw saveError;
  };
  save.flush = flush;
  const enqueue = async (author, dedupeName) => {
    const key = keyOf(author);
    const name = nameKeyOf(author);
    if ((key && knownKeys.has(key)) || (dedupeName && name && knownNames.has(name))) return false;
    const item = Object.assign({}, author, { state: 'attente', addedAt: author.addedAt || new Date().toISOString() });
    if (dedupeName) discoveredItems.add(item);
    const alreadyCertified = certificationState(item) === 'certifie';
    if (alreadyCertified) item.state = 'certifie';
    entries.push(item);
    if (key) knownKeys.add(key);
    if (name) knownNames.add(name);
    save();
    if (alreadyCertified) {
      try {
        if (handlers.onCertified) await handlers.onCertified(item, save);
        if (handlers.onProcessed) await handlers.onProcessed(item, save);
      } catch (error) { item.lastError = 'Traitement différé : ' + error.message; }
    } else {
      priorityQueue.push(item);
    }
    changed();
    return true;
  };
  for (const author of handlers.initial || []) await enqueue(author);

  const process = async (item, fromBacklog) => {
    item.state = 'certification';
    save();
    let certificationCompleted = false;
    try {
      const updated = await handlers.certify(item, save, { backlog: fromBacklog, discovered: discoveredItems.has(item) });
      certificationCompleted = true;
      delete item.researchFailed;
      if (updated && updated !== item) Object.assign(item, updated);
      item.state = certificationState(item);
      if (item.state === 'certifie') {
        item.certifiedAt = new Date().toISOString();
        delete item.lastError;
      } else {
        delete item.certifiedAt;
      }
      if (item.state === 'certifie' && handlers.onCertified) {
        try { await handlers.onCertified(item, save); }
        catch (error) { item.lastError = 'Intégration différée : ' + error.message; }
      }
    } catch (error) {
      item.state = 'attente';
      item.lastError = error.message;
      if (fromBacklog) item.researchFailed = true;
    } finally {
      if (fromBacklog && certificationCompleted && opts.workTriedVersion && item.state !== 'certifie') {
        item.researchTried = true;
        item.workTried = opts.workTriedVersion;
      }
      if (handlers.onProcessed) {
        try { await handlers.onProcessed(item, save); }
        catch (error) { item.lastError = 'Traitement différé : ' + error.message; }
      }
      save();
      active--;
      changed();
    }
  };

  const worker = async () => {
    while (true) {
      if (aborted()) return;
      let item = priorityQueue.shift();
      let fromBacklog = false;
      if (!item && backlogProcessed < backlogLimit && backlog.length) {
        item = backlog.shift();
        fromBacklog = true;
        backlogProcessed++;
      }
      if (item) {
        active++;
        await process(item, fromBacklog);
        continue;
      }
      if (done && active === 0 && !priorityQueue.length) return;
      await new Promise(resolve => waiters.add(resolve));
    }
  };

  let discovery = Promise.resolve();
  if (handlers.discover) {
    discovery = Promise.resolve()
      .then(() => handlers.discover(base, Object.assign({}, opts, { onCandidate: author => enqueue(author, true), knownKeys, knownNames })))
      .then(() => { done = true; changed(); }, error => { discoveryError = error; done = true; changed(); });
  } else {
    done = true;
    changed();
  }
  await Promise.resolve();
  const workers = Array.from({ length: Math.max(1, Math.min(4, opts.workers || 3)) }, () => worker());
  try {
    await Promise.all([discovery].concat(workers));
  } finally {
    if (opts.signal) opts.signal.removeEventListener('abort', onAbort);
    flush();
  }
  if (discoveryError) throw discoveryError;
  return {
    file,
    certified: entries.filter(isCertifiedQueueEntry),
    pending: entries.filter(author => author.state === 'attente' || author.state === 'certification' || (author.state === 'certifie' && !isCertifiedQueueEntry(author))).length
  };
}

function integrateCertified(base, filePath, markIntegrated, removals, suppliedEntries) {
  const file = filePath || DEFAULT_QUEUE_FILE;
  const entries = suppliedEntries || loadQueue(file);
  base.authors = base.authors || [];
  const byQid = new Map();
  const byName = new Map();
  const nameKey = nameKeyOf;
  const blockedNames = new Set();
  const blockedQids = new Set();
  const invalidations = ((removals && removals.invalidations) || []).concat(((removals && removals.ecartes) || []).filter(entry => entry && entry.invalidation));
  for (const entry of invalidations) {
    const name = nameKey({ fullName: entry && (entry.nom || entry.auteur || (entry.fiche && (entry.fiche.fullName || [entry.fiche.first, entry.fiche.last].filter(Boolean).join(' ')))) });
    if (name) blockedNames.add(name);
    const qid = entry && (entry.wikidataId || entry.qid || (entry.fiche && entry.fiche.wikidataId));
    if (qid) blockedQids.add(String(qid).toUpperCase());
  }
  let blocked = 0;
  for (const author of base.authors) {
    if (author.wikidataId) byQid.set(String(author.wikidataId).toUpperCase(), author);
    const key = nameKey(author);
    if (key && !byName.has(key)) byName.set(key, author);
  }
  const integratedIdentities = new Set();
  let integrated = 0;
  for (const entry of entries) {
    if (!isCertifiedQueueEntry(entry)) continue;
    const candidate = JSON.parse(JSON.stringify(entry));
    const authority = authorityProof(entry);
    if (authority && authority.status === 'certifie') {
      candidate.authorProof = candidate.authorProof || authority.proof;
      candidate.authorCert = Object.assign({}, candidate.authorCert, { proof: (candidate.authorCert && candidate.authorCert.proof) || authority.proof });
    }
    for (const field of ['state', 'certifiedAt', 'integratedAt', 'lastError', 'origin', 'researchEvidence', 'researchAuthorLabel', 'researchTried', 'researchFailed', 'viafRecord', 'viafXml', 'viafData', 'bnfAuthorRecord', 'bnfRecord', 'bnfData', 'authorities']) delete candidate[field];
    const qid = candidate.wikidataId ? String(candidate.wikidataId).toUpperCase() : '';
    const name = nameKey(candidate);
    if ((qid && blockedQids.has(qid)) || (name && blockedNames.has(name))) {
      entry.state = 'ecarte';
      entry.lastError = 'Invalidation manuelle conservée : réintégration bloquée.';
      blocked++;
      continue;
    }
    const nameMatch = name && byName.get(name);
    const existing = qid
      ? byQid.get(qid) || (nameMatch && (!nameMatch.wikidataId || nameMatch.wikidataId === candidate.wikidataId) ? nameMatch : null)
      : nameMatch;
    if (existing) {
      const existingCert = existing.workCert || {};
      const candidateCert = candidate.workCert || {};
      const protectedCert = Object.fromEntries(Object.entries(existingCert).filter(([key, value]) =>
        value === 'fiable' || value === 'admin' || hasReliableWorkCert(existing, { [key]: value })
      ));
      const protectedWorkKeys = new Set(Object.keys(protectedCert).map(periodWorkKey));
      const merged = Object.assign({}, existing, candidate);
      restoreMissingEnrichment(existing, candidate, merged);
      merged.id = existing.id;
      merged.status = existing.status;
      merged.addedBy = existing.addedBy;
      merged.works = [];
      const seenWorks = new Set();
      for (const work of (existing.works || []).concat(candidate.works || [])) {
        const key = periodWorkKey(work);
        if (!key || seenWorks.has(key)) continue;
        seenWorks.add(key);
        merged.works.push(work);
      }
      merged.owned = Array.from(new Set((existing.owned || []).concat(candidate.owned || [])));
      merged.manualWorks = Array.from(new Set((existing.manualWorks || []).concat(candidate.manualWorks || [])));
      merged.workCert = Object.assign({}, existingCert, candidateCert);
      for (const key of Object.keys(candidateCert)) {
        if (protectedWorkKeys.has(periodWorkKey(key))) delete merged.workCert[key];
      }
      Object.assign(merged.workCert, protectedCert);
      const protectedTrace = Object.fromEntries(Object.entries(existing.workCertTrace || {}).filter(([key]) => protectedWorkKeys.has(periodWorkKey(key))));
      merged.workCertTrace = Object.assign({}, existing.workCertTrace || {}, candidate.workCertTrace || {}, protectedTrace);
      const mergedCertKeys = new Set(Object.keys(merged.workCert).map(periodWorkKey));
      for (const key of Object.keys(merged.workCertTrace)) {
        if (!mergedCertKeys.has(periodWorkKey(key))) delete merged.workCertTrace[key];
      }
      const protectedYears = Object.fromEntries(Object.entries(existing.workYears || {}).filter(([title]) => protectedWorkKeys.has(periodWorkKey(title))));
      merged.workYears = Object.assign({}, existing.workYears || {}, candidate.workYears || {}, protectedYears);
      if (existing.addedBy === 'admin' || /^u\d+/.test(String(existing.addedBy || ''))) merged.authorCert = existing.authorCert || candidate.authorCert;
      Object.assign(existing, merged);
    } else {
      base.authors.push(candidate);
      if (candidate.wikidataId) byQid.set(qid, candidate);
      if (name) byName.set(name, candidate);
    }
    if (markIntegrated !== false) {
      entry.state = 'integre';
      entry.integratedAt = new Date().toISOString();
      delete entry.researchEvidence;
      delete entry.researchAuthorLabel;
    }
    const identityAuthor = existing || candidate;
    const identityQid = identityAuthor.wikidataId ? String(identityAuthor.wikidataId).toUpperCase() : '';
    const identityName = nameKey(identityAuthor);
    const identity = identityQid ? 'q:' + identityQid : identityName ? 'n:' + identityName : '';
    if (!identity || !integratedIdentities.has(identity)) {
      integrated++;
      if (identity) integratedIdentities.add(identity);
    }
  }
  if (!suppliedEntries && (markIntegrated !== false || blocked)) saveQueue(file, entries);
  return integrated;
}

function markIntegratedEntries(entries) {
  let finalized = 0;
  for (const entry of entries || []) {
    if (!isCertifiedQueueEntry(entry)) continue;
    entry.state = 'integre';
    entry.integratedAt = new Date().toISOString();
    delete entry.researchEvidence;
    delete entry.researchAuthorLabel;
    finalized++;
  }
  return finalized;
}

function finalizeIntegration(filePath) {
  const file = filePath || DEFAULT_QUEUE_FILE;
  const entries = loadQueue(file);
  const finalized = markIntegratedEntries(entries);
  saveQueue(file, entries);
  return finalized;
}

module.exports = {
  DEFAULT_QUEUE_FILE,
  keyOf,
  nameKeyOf,
  loadQueue,
  saveQueue,
  queueStats,
  hasReliableCertification,
  hasReliableAuthorProof,
  certificationState,
  mergeRemovalsData,
  isCertifiedQueueEntry,
  runParallelResearch,
  integrateCertified,
  markIntegratedEntries,
  finalizeIntegration
};
