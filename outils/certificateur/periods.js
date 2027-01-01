'use strict';

const XXE_LAST_YEAR = 2000;

function periodWorkKey(value) {
  return String(value || '').toLowerCase().replace(/\u0153/g, 'oe').replace(/\u0152/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(le|la|les|l|un|une|du|de la|des|d) /, '');
}

function rawWorkKey(value) {
  return String(value || '').toLowerCase().trim();
}

function findWorkCert(cert, title) {
  const entries = Object.entries(cert || {});
  const key = periodWorkKey(title);
  const raw = rawWorkKey(title);
  const match = entries.find(([stored]) => stored === title || stored === key || stored === raw)
    || entries.find(([stored]) => (key && periodWorkKey(stored) === key) || rawWorkKey(stored) === raw);
  return match ? { key: match[0], value: match[1] } : { key, value: null };
}

function yearOf(value) {
  const match = String(value == null ? '' : value).match(/(\d{4})/);
  return match ? Number(match[1]) : null;
}

function periodOfYear(value) {
  const year = yearOf(value);
  if (!year) return 'inconnu';
  return year <= XXE_LAST_YEAR ? 'xxe' : 'xxi';
}

function findWorkTitle(author, key) {
  const normalized = periodWorkKey(key);
  const raw = rawWorkKey(key);
  const titles = [].concat(author && author.works || [], author && author.manualWorks || [], author && author.owned || []);
  return titles.find(work => periodWorkKey(work) === normalized || rawWorkKey(work) === raw) || key;
}

function getWorkYear(author, title) {
  const years = (author && author.workYears) || {};
  const traces = (author && author.workCertTrace) || {};
  const key = periodWorkKey(title);
  const raw = rawWorkKey(title);
  const workTitle = findWorkTitle(author, key);
  const candidates = [workTitle, String(title || ''), key, raw];
  for (const candidate of candidates) {
    if (candidate && years[candidate] != null) return years[candidate];
  }
  for (const [storedTitle, value] of Object.entries(years)) {
    if (value != null && ((key && periodWorkKey(storedTitle) === key) || rawWorkKey(storedTitle) === raw)) return value;
  }
  for (const candidate of candidates) {
    const trace = candidate && traces[candidate];
    if (trace && trace.year != null) return trace.year;
  }
  for (const [storedTitle, trace] of Object.entries(traces)) {
    if (trace && trace.year != null && ((key && periodWorkKey(storedTitle) === key) || rawWorkKey(storedTitle) === raw)) return trace.year;
  }
  return null;
}

function getWorkPeriod(author, title) {
  return periodOfYear(getWorkYear(author, title));
}

function setWorkYear(author, title, value) {
  const year = yearOf(value);
  const cleanTitle = String(title || '').trim();
  if (!year || !cleanTitle) return false;
  author.workYears = author.workYears || {};
  const key = periodWorkKey(cleanTitle);
  const raw = rawWorkKey(cleanTitle);
  const yearKeys = Object.keys(author.workYears);
  const yearKey = yearKeys.find(stored => stored === cleanTitle) || yearKeys.find(stored =>
    (key && periodWorkKey(stored) === key) || rawWorkKey(stored) === raw
  ) || cleanTitle;
  let changed = false;
  if (author.workYears[yearKey] !== year) {
    author.workYears[yearKey] = year;
    changed = true;
  }
  const traces = author.workCertTrace || {};
  const traceKeys = Object.keys(traces);
  const traceKey = traceKeys.find(stored => stored === cleanTitle) || traceKeys.find(stored =>
    (key && periodWorkKey(stored) === key) || rawWorkKey(stored) === raw
  );
  if (traceKey && traces[traceKey].year !== year) {
    traces[traceKey].year = year;
    changed = true;
  }
  return changed;
}

function syncWorkYears(author, entries) {
  let changed = false;
  for (const entry of entries || []) {
    if (!entry || typeof entry !== 'object' || !entry.title || !entry.year) continue;
    changed = setWorkYear(author, entry.title, entry.year) || changed;
  }
  return changed;
}

function countCertifiedByPeriod(author, cert, period, isReliable) {
  const known = new Set([].concat(author && author.works || [], author && author.manualWorks || [], author && author.owned || [])
    .map(periodWorkKey).filter(Boolean));
  return Object.entries(cert || {}).filter(([key, value]) => {
    if (!known.has(periodWorkKey(key)) || !isReliable(author, key, value)) return false;
    return !period || getWorkPeriod(author, key) === period;
  }).length;
}

function certifiedWorkYearRange(author, cert, isReliable) {
  const known = new Set([].concat(author && author.works || [], author && author.manualWorks || [], author && author.owned || [])
    .map(periodWorkKey).filter(Boolean));
  const years = [];
  for (const [key, value] of Object.entries(cert || {})) {
    if (!known.has(periodWorkKey(key)) || !isReliable(author, key, value)) continue;
    const year = yearOf(getWorkYear(author, key));
    if (year) years.push(year);
  }
  return years.length
    ? { min: Math.min(...years), max: Math.max(...years) }
    : { min: null, max: null };
}

function authorPeriod(author) {
  const periods = new Set();
  for (const work of (author && author.works) || []) {
    const period = getWorkPeriod(author, work);
    if (period !== 'inconnu') periods.add(period);
  }
  if (!periods.size) return 'inconnu';
  return periods.size > 1 ? 'mixte' : Array.from(periods)[0];
}

function authorHasPeriod(author, period) {
  return ((author && author.works) || []).some(work => getWorkPeriod(author, work) === period);
}

function centuryOfYear(value) {
  const year = yearOf(value);
  return year ? Math.floor((year - 1) / 100) + 1 : null;
}

function authorWorkCenturies(author) {
  const centuries = new Set();
  for (const work of (author && author.works) || []) {
    const century = centuryOfYear(getWorkYear(author, work));
    if (century) centuries.add(century);
  }
  return Array.from(centuries).sort((a, b) => a - b);
}

function authorCenturies(author) {
  const workCenturies = authorWorkCenturies(author);
  if (workCenturies.length) return workCenturies;
  const birthCentury = centuryOfYear(author && author.birth);
  const deathCentury = centuryOfYear(author && author.death);
  if (!birthCentury && !deathCentury) return [];
  const first = Math.min(birthCentury || deathCentury, deathCentury || birthCentury);
  const last = Math.max(birthCentury || deathCentury, deathCentury || birthCentury);
  const centuries = [];
  for (let century = first; century <= last && centuries.length < 10; century++) centuries.push(century);
  return centuries;
}

function authorCentury(author) {
  const centuries = authorCenturies(author);
  return centuries.length ? centuries[0] : null;
}

function authorHasCentury(author, century, includeUnknown) {
  const expected = Number(century);
  const centuries = authorCenturies(author);
  return expected > 0 && (centuries.includes(expected) || !!(includeUnknown && !centuries.length));
}

module.exports = {
  XXE_LAST_YEAR,
  periodWorkKey,
  yearOf,
  periodOfYear,
  getWorkYear,
  getWorkPeriod,
  findWorkCert,
  setWorkYear,
  syncWorkYears,
  countCertifiedByPeriod,
  certifiedWorkYearRange,
  authorPeriod,
  authorHasPeriod,
  centuryOfYear,
  authorWorkCenturies,
  authorCenturies,
  authorCentury,
  authorHasCentury
};
