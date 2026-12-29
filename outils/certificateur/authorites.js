'use strict';

const POET_RE = /(?:\bpo[eéè]t\w*\b|\bpoet(?:s)?\b|\bpo[eéè]sie\b|\bpoetry\b|\bpoems?\b)/i;
const OCCUPATION_POET_RE = /\b(?:po[eéè]t(?:e|es|esse)?|poet(?:s)?|po[eéè]sie|poetry|po[eéè]mes?)\b/i;
const NON_POET_RE = /\b(journaliste|journalist|reporter|historien|historienne|historian|dessinateur|dessinatrice|designer|romancier|romancière|novelist|essayiste|essayist|peintre|painter|sculpteur|sculptor|graveur|acteur|actrice|actor|actress|comédien|comédienne|musicien|musicienne|musician|compositeur|compositrice|composer|pianiste|pianist|organiste|homme politique|femme politique|politician|mathématicien|mathematician|médecin|doctor|chirurgien|surgeon|ingénieur|engineer|juriste|lawyer|photographe|photographer|réalisateur|réalisatrice|filmmaker)\b/i;

function decodeEntities(value) {
  return String(value || '')
    .replace(/&amp;/gi, '&').replace(/&lt;/gi, '<').replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(parseInt(n, 10)));
}

function textOf(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(textOf).join(' ');
  if (typeof value === 'object') return Object.values(value).map(textOf).join(' ');
  return String(value);
}

function plainText(value) {
  return decodeEntities(textOf(value)).normalize('NFC').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
}

function marcValues(input, tags) {
  const wanted = new Set((tags || []).map(String));
  const text = String(input || '');
  const out = [];
  const fieldRe = /<(?:[\w.-]+:)?datafield\b([^>]*)>([\s\S]*?)<\/(?:[\w.-]+:)?datafield\s*>/gi;
  let field;
  while ((field = fieldRe.exec(text))) {
    const tagMatch = /\btag\s*=\s*["']([^"']+)["']/i.exec(field[1]);
    if (!tagMatch || !wanted.has(tagMatch[1])) continue;
    const subRe = /<(?:[\w.-]+:)?subfield\b([^>]*)>([\s\S]*?)<\/(?:[\w.-]+:)?subfield\s*>/gi;
    let subfield;
    while ((subfield = subRe.exec(field[2]))) {
      const codeMatch = /\bcode\s*=\s*["']([^"']+)["']/i.exec(subfield[1]);
      const value = plainText(subfield[2]).replace(/^‡[a-z]\s*/i, '').trim();
      if (value) out.push({ tag: tagMatch[1], code: codeMatch ? codeMatch[1] : '', value });
    }
  }
  return out;
}

function addDewey(out, value) {
  const text = plainText(value).replace(/^DDC\s*/i, '').trim();
  const exact = /^(\d{3}(?:\.\d+)?)$/.exec(text);
  if (exact) {
    if (!out.includes(exact[1])) out.push(exact[1]);
    return;
  }
  const re = /(^|[^\d.])(\d{3}(?:\.\d+)?)(?=[^\d.]|$)/g;
  let match;
  while ((match = re.exec(text))) {
    if (!out.includes(match[2])) out.push(match[2]);
  }
}

function extractDeweyCodes(input) {
  const out = [];
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    for (const key of ['deweys', 'dewey', 'deweyCodes']) {
      const value = input[key];
      if (Array.isArray(value)) value.forEach(item => addDewey(out, item));
      else if (value != null) addDewey(out, value);
    }
  }
  if (Array.isArray(input) && input.every(item => typeof item === 'string' && /^\d{3}(?:\.\d+)?$/.test(item.trim()))) {
    input.forEach(item => addDewey(out, item));
    return out;
  }
  const text = String(input || '');
  const fields = marcValues(text, ['080', '082', '606', '608']);
  if (fields.length) {
    for (const field of fields) addDewey(out, field.value);
  } else if (/^(?:DDC\s*)?\d{3}(?:\.\d+)?$/i.test(plainText(input))) {
    addDewey(out, input);
  } else if (/dewey|\b0(?:80|82)\b/i.test(text)) {
    addDewey(out, plainText(input));
  }
  const french = /(^|[^\d.])(841(?:\.\d+)?)(?=[^\d.]|$)/g;
  const plain = plainText(input);
  const searchable = text + ' ' + plain;
  let match;
  while ((match = french.exec(searchable))) {
    if (!out.includes(match[2])) out.push(match[2]);
  }
  return out;
}

function isFrenchLiteratureDewey(code) {
  return /^841(?:\.\d+)?$/.test(plainText(code).replace(/^DDC\s*/i, '').trim());
}

function occupationValues(input) {
  const values = marcValues(input, ['300']).map(field => field.value);
  if (Array.isArray(input) && input.every(item => typeof item === 'string')) values.push(...input.map(plainText));
  const plain = plainText(input);
  const labelRe = /(?:occupations?|activit(?:é|e)s?)\s*:\s*([^.;]{1,300})/gi;
  let match;
  while ((match = labelRe.exec(plain))) values.push(match[1].trim());
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    if (Array.isArray(input.occupations)) values.push(...input.occupations.map(plainText));
    if (typeof input.occupation === 'string') values.push(plainText(input.occupation));
    const visit = value => {
      if (!value || typeof value !== 'object') return;
      for (const [key, child] of Object.entries(value)) {
        if (/occupation|activit|note|300/i.test(key) && typeof child !== 'object') values.push(plainText(child));
        else if (child && typeof child === 'object') visit(child);
      }
    };
    visit(input);
  }
  const out = [];
  for (const value of values) {
    const clean = plainText(value).replace(/^‡[a-z]\s*/i, '').trim();
    if (!clean) continue;
    if (!out.includes(clean)) out.push(clean);
    for (const part of clean.split(/\s+-\s+|,\s*/)) {
      const item = part.trim();
      if (item && item.length < 160 && !out.includes(item)) out.push(item);
    }
  }
  return out;
}

function parseViafAuthor(input) {
  const occupations = occupationValues(input);
  const structured = occupations.join(' ');
  const plain = plainText(input);
  const decisionText = structured || (typeof input === 'string' && plain.length < 1000 ? plain : '');
  const deweys = extractDeweyCodes(input);
  const poet = POET_RE.test(decisionText);
  return {
    occupations,
    text: decisionText,
    poet,
    nonPoet: !poet && NON_POET_RE.test(decisionText),
    deweys,
    deweyPoet: deweys.some(isFrenchLiteratureDewey)
  };
}

function parseBnfAuthor(input) {
  const viaf = parseViafAuthor(input);
  const deweys = extractDeweyCodes(input);
  const deweyPoet = deweys.some(isFrenchLiteratureDewey);
  return Object.assign({}, viaf, {
    deweys,
    deweyPoet,
    poet: viaf.poet || deweyPoet,
    nonPoet: !viaf.poet && !deweyPoet && viaf.nonPoet
  });
}

function parseLocAuthor(input) {
  let data = input;
  if (Array.isArray(data) && data.every(item => typeof item === 'string')) return parseViafAuthor({ occupations: data });
  if (typeof data === 'string') {
    try { data = JSON.parse(data); } catch (e) { return parseViafAuthor(input); }
  }
  const nodes = Array.isArray(data) ? data : [data];
  const occupations = [];
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue;
    const types = node['@type'] || node.type || [];
    const isOccupation = (Array.isArray(types) ? types : [types]).some(type => /Occupation/i.test(String(type)));
    const label = node['http://www.w3.org/2000/01/rdf-schema#label'] || node.label || node.name;
    const value = Array.isArray(label) ? label.map(item => item && item['@value'] || item).join(' ') : label && label['@value'] || label;
    if (value && (isOccupation || /poet|journalist|novelist|essayist/i.test(plainText(value)))) occupations.push(plainText(value));
  }
  return parseViafAuthor({ occupations });
}

function emptyEvidence() {
  return { occupations: [], text: '', poet: false, nonPoet: false, deweys: [], deweyPoet: false };
}

function normalizeEvidence(value, parser) {
  if (!value) return emptyEvidence();
  if (typeof value === 'object' && !Array.isArray(value) && ('poet' in value || 'nonPoet' in value || 'deweys' in value)) {
    const evidence = Object.assign(emptyEvidence(), value);
    evidence.occupations = Array.isArray(value.occupations) ? value.occupations.map(plainText).filter(Boolean) : [];
    evidence.deweys = Array.isArray(value.deweys) ? value.deweys.map(plainText).filter(Boolean) : extractDeweyCodes(value);
    evidence.deweyPoet = !!value.deweyPoet || evidence.deweys.some(isFrenchLiteratureDewey);
    evidence.poet = !!value.poet || evidence.deweyPoet;
    evidence.nonPoet = !!value.nonPoet && !evidence.poet;
    return evidence;
  }
  return parser(value);
}

function mergeEvidence(target, incoming) {
  target.occupations = Array.from(new Set(target.occupations.concat(incoming.occupations || [])));
  target.text = [target.text, incoming.text].filter(Boolean).join(' ');
  target.poet = target.poet || !!incoming.poet;
  target.nonPoet = target.nonPoet || !!incoming.nonPoet;
  target.deweys = Array.from(new Set(target.deweys.concat(incoming.deweys || [])));
  target.deweyPoet = target.deweyPoet || !!incoming.deweyPoet || target.deweys.some(isFrenchLiteratureDewey);
  target.poet = target.poet || target.deweyPoet;
  return target;
}

function authorityEvidence(author) {
  const result = { viaf: emptyEvidence(), bnf: emptyEvidence(), loc: emptyEvidence() };
  if (!author) return result;
  for (const key of ['viafEvidence', 'viafRecord', 'viafXml', 'viafData']) {
    if (author[key]) mergeEvidence(result.viaf, normalizeEvidence(author[key], parseViafAuthor));
  }
  for (const key of ['bnfEvidence', 'bnfAuthorRecord', 'bnfRecord', 'bnfData']) {
    if (author[key]) mergeEvidence(result.bnf, normalizeEvidence(author[key], parseBnfAuthor));
  }
  for (const key of ['locEvidence', 'locRecord', 'locData', 'locOccupations']) {
    if (author[key]) mergeEvidence(result.loc, normalizeEvidence(author[key], parseLocAuthor));
  }
  for (const record of (Array.isArray(author.authorities) ? author.authorities : [])) {
    const type = String(record && (record.type || record.source) || '').toLowerCase();
    if (type.includes('viaf')) mergeEvidence(result.viaf, normalizeEvidence(record.data || record.record || record, parseViafAuthor));
    if (type.includes('bnf')) mergeEvidence(result.bnf, normalizeEvidence(record.data || record.record || record, parseBnfAuthor));
    if (type.includes('loc') || type.includes('congress')) mergeEvidence(result.loc, normalizeEvidence(record.data || record.record || record, parseLocAuthor));
  }
  return result;
}

function hasExplicitPoetOccupation(evidence) {
  return !!evidence && (evidence.occupations.some(occupation => OCCUPATION_POET_RE.test(occupation)) || (!!evidence.poet && !evidence.text && !evidence.deweyPoet));
}

function authorityProof(author) {
  const evidence = authorityEvidence(author);
  if (hasExplicitPoetOccupation(evidence.viaf)) return { status: 'certifie', source: 'viaf', src: 'VIAF : occupation poet/poète', proof: { type: 'author', source: 'viaf', proofType: 'occupation' } };
  if (evidence.bnf.poet) {
    const code = evidence.bnf.deweys.find(isFrenchLiteratureDewey);
    const explicitPoet = hasExplicitPoetOccupation(evidence.bnf);
    if (explicitPoet) return { status: 'certifie', source: 'bnf', src: 'BnF auteur : occupation de poète explicite', proof: { type: 'author', source: 'bnf', proofType: 'occupation' } };
    if (code) return { status: 'poete', source: 'bnf', src: 'BnF auteur : Dewey ' + code + ' — indice seulement, occupation poétique requise', proof: { type: 'author', source: 'bnf', proofType: 'dewey' } };
  }
  if (hasExplicitPoetOccupation(evidence.loc)) return { status: 'certifie', source: 'loc', src: 'LoC : occupation poet/poète', proof: { type: 'author', source: 'loc', proofType: 'occupation' } };
  if (evidence.viaf.nonPoet) return { status: 'ecarte', source: 'viaf', src: 'VIAF : occupations non poétiques sans mention de poète', proof: { type: 'author', source: 'viaf' } };
  if (evidence.bnf.nonPoet) return { status: 'ecarte', source: 'bnf', src: 'BnF auteur : occupations non poétiques sans mention de poète', proof: { type: 'author', source: 'bnf' } };
  if (evidence.loc.nonPoet) return { status: 'ecarte', source: 'loc', src: 'LoC : occupations non poétiques sans mention de poète', proof: { type: 'author', source: 'loc' } };
  return null;
}

function authorityText(author) {
  const evidence = authorityEvidence(author);
  return [evidence.viaf.text, evidence.bnf.text, evidence.loc.text, evidence.viaf.occupations.join(' '), evidence.bnf.occupations.join(' '), evidence.loc.occupations.join(' ')].filter(Boolean).join(' ');
}

module.exports = {
  POET_RE,
  NON_POET_RE,
  plainText,
  marcValues,
  extractDeweyCodes,
  isFrenchLiteratureDewey,
  parseViafAuthor,
  parseBnfAuthor,
  parseLocAuthor,
  authorityEvidence,
  authorityProof,
  authorityText
};
