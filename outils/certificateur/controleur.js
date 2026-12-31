'use strict';

const { authorityProof, authorityText, authorityEvidence } = require('./authorites');

const RELIABLE_CERTS = new Set(['bnf', 'wd', 'ol', 'gb']);
const USER_CERTS = new Set(['fiable', 'admin']);
const POET_RE = /(po\u00e8te|poete|po\u00e9tesse|po\u00e9sie|po\u00e9tique|poet\b|poems|poetry)/i;
const NON_POET_RE = /(journaliste|reporter|compositeur|compositrice|musicien|musicienne|organiste|pianiste|peintre|sculpteur|graveur|acteur|actrice|homme politique|femme politique|math\u00e9maticien|m\u00e9decin|chirurgien|ing\u00e9nieur|juriste|photographe|réalisateur|realisateur)/i;
const NON_PERSON_RE = /(commune fran|commune du d\u00e9partement|canton fran|arrondissement|groupe musical|\balbum\b|\bfilm\b|s\u00e9rie t\u00e9l\u00e9vis\u00e9e|monument historique|station de m\u00e9tro)/i;

function normKey(value) {
  return String(value || '').toLowerCase().replace(/\u0153/g, 'oe').replace(/\u0152/g, 'oe').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim().replace(/^(le|la|les|l|un|une|du|de la|des|d) /, '');
}

function authorName(a) {
  return [a && a.first, a && a.last].filter(Boolean).join(' ') || (a && a.fullName) || '—';
}

function authorText(a) {
  const occupations = a && Array.isArray(a.occupations) ? a.occupations : [];
  return [occupations.join(' '), a && a.description || '', String(a && a.bio || '').slice(0, 600), authorityText(a)].join(' ');
}

function officialSources(a) {
  const sources = [];
  const evidence = authorityEvidence(a);
  const add = source => { if (!sources.includes(source)) sources.push(source); };
  if (a && (a.bnfArk || evidence.bnf.poet || evidence.bnf.nonPoet)) add('BnF');
  if (a && a.isniId) add('ISNI');
  if (a && (a.viafId || evidence.viaf.poet || evidence.viaf.nonPoet)) add('VIAF');
  if (a && a.gndId) add('GND');
  if (a && (a.locId || evidence.loc.poet || evidence.loc.nonPoet)) add('LoC');
  if (a && a.wikidataId) add('Wikidata');
  return sources;
}

function integrationDecision(a, works) {
  const list = Array.isArray(works) ? works : [];
  const poetic = list.filter(w => w && w.verdict === 'poetic');
  const text = authorText(a);
  const textualPoet = POET_RE.test(text);
  const nonPoet = NON_PERSON_RE.test((a && a.description) || '') || (NON_POET_RE.test(text) && !textualPoet);
  if (nonPoet && !poetic.length) {
    return { integrate: false, reason: 'profil non poétique sans œuvre poétique fiable' };
  }
  if (!poetic.length) {
    return { integrate: false, reason: 'aucune œuvre poétique fiable dans les sources consultées' };
  }
  return { integrate: true, reason: poetic.length ? poetic.length + ' œuvre(s) poétique(s) source(s)' : 'poète confirmé par Wikidata' };
}

function evidenceSource(source) {
  const s = String(source || '').toLowerCase();
  if (s.indexOf('wikidata') >= 0) return 'wd';
  if (s.indexOf('bnf') >= 0 || s.indexOf('b.n.f') >= 0) return 'bnf';
  if (s.indexOf('openlibrary') >= 0) return 'ol';
  if (s.indexOf('google books') >= 0) return 'gb';
  return '';
}

function matchingEvidence(title, evidence) {
  const key = normKey(title);
  if (!key) return [];
  return (Array.isArray(evidence) ? evidence : []).filter(item => {
    if (!item) return false;
    const other = normKey(item.title);
    return other === key || (key.length >= 4 && other && key.indexOf(other) >= 0) || (other.length >= 4 && key.indexOf(other) >= 0);
  });
}

function reliableWorkCert(author, key, value) {
  if (!RELIABLE_CERTS.has(value)) return false;
  if (value !== 'bnf') return true;
  const trace = author && author.workCertTrace && author.workCertTrace[key];
  return !!trace && (trace.proofType === 'subject' || trace.proofType === 'genre') && trace.sourceCode === 'bnf' && trace.verdict === 'poetic';
}

function hasReliableWorkCert(author, cert) {
  return Object.entries(cert || {}).some(([key, value]) => reliableWorkCert(author, key, value));
}

function manualAdminAuthorDecision(a) {
  const cert = a && a.authorCert;
  const proof = cert && cert.proof;
  if (!cert || cert.status !== 'certifie' || !proof || proof.type !== 'user' || proof.source !== 'admin') return null;
  return { status: 'certifie', src: cert.src || 'certification manuelle de l’administrateur', proof };
}

function reliablePoeticEvidence(item) {
  if (!item || item.verdict !== 'poetic') return false;
  const source = evidenceSource(item.src);
  return source === 'bnf' ? item.proofType === 'subject' || item.proofType === 'genre' : !!source;
}

function quickAuthorDecision(a) {
  const manualAdmin = manualAdminAuthorDecision(a);
  if (manualAdmin) return manualAdmin;
  const cert = Object.assign({}, a && a.workCert || {});
  const evidence = a && Array.isArray(a.researchEvidence) ? a.researchEvidence : [];
  let reliableEvidence = hasReliableWorkCert(a, cert);
  for (const item of evidence) {
    if (!reliablePoeticEvidence(item)) continue;
    const source = evidenceSource(item.src || (a.wikidataId ? 'Wikidata' : ''));
    if (source && normKey(item.title)) {
      cert[normKey(item.title)] = source;
      reliableEvidence = true;
    }
  }
  if (reliableEvidence) {
    return { status: 'certifie', src: 'au moins une œuvre associée est poétique dans une source fiable' };
  }
  const authority = authorityProof(a);
  if (authority && authority.status === 'certifie') return authority;
  const text = authorText(a);
  const textualPoet = POET_RE.test(text);
  const nonPoet = NON_PERSON_RE.test((a && a.description) || '') || (NON_POET_RE.test(text) && !textualPoet);
  if (!nonPoet && officialSources(a).length && (textualPoet || (a && a.poetProfile === true))) {
    return { status: 'poete', src: 'poète confirmé par les indices biographiques et une ancre officielle' };
  }
  if (authority && authority.status === 'ecarte' && !textualPoet && !(a && a.poetProfile === true)) return authority;
  return null;
}

function secondWork(title, source, evidence) {
  if (USER_CERTS.has(source)) return { cert: source };
  const matches = matchingEvidence(title, evidence);
  const poetic = matches.find(reliablePoeticEvidence);
  const prose = matches.find(item => item.verdict === 'prose' && evidenceSource(item.src));
  if (poetic) {
    return { cert: source === 'llm' ? evidenceSource(poetic.src) : source, source: poetic.src || source, proofType: poetic.proofType };
  }
  if (prose) return { cert: null, reason: 'une source fiable contredit la certification : ' + (prose.src || 'source fiable') };
  if (source === 'llm') return { cert: null, reason: 'Ollama seul ne suffit pas : une source fiable est requise' };
  return { cert: source };
}

function secondAuthor(a, cert) {
  const manualAdmin = manualAdminAuthorDecision(a);
  if (manualAdmin) return manualAdmin;
  const values = Object.values(cert || {});
  const reliable = hasReliableWorkCert(a, cert);
  const userProof = values.some(value => USER_CERTS.has(value));
  const sources = officialSources(a);
  const text = authorText(a);
  const textualPoet = POET_RE.test(text);
  const poet = textualPoet || (a && a.poetProfile === true);
  const nonPoet = NON_PERSON_RE.test((a && a.description) || '') || (NON_POET_RE.test(text) && !textualPoet);
  const current = a && a.authorCert && a.authorCert.status;
  const authority = authorityProof(a);
  if (authority && authority.status === 'certifie') return authority;
  if (authority && authority.status === 'ecarte' && !reliable && !userProof && !textualPoet && !(a && a.poetProfile === true)) return authority;
  if (nonPoet && !reliable && !userProof && !textualPoet) {
    return { status: 'ecarte', src: 'second contrôle : profil non poétique sans œuvre ni référence utilisateur fiable' };
  }
  if (current === 'certifie' && !reliable && !userProof) {
    if (poet && sources.length) return { status: 'poete', src: 'second contrôle : poète confirmé par une source officielle, sans œuvre fiable' };
    return { status: 'inconnu', src: 'second contrôle : certification auteur sans source fiable' };
  }
  if (current === 'poete' && !sources.length && !reliable && !userProof) {
    return { status: 'inconnu', src: 'second contrôle : biographie poétique sans ancre officielle' };
  }
  return null;
}

function secondControl(author, result, evidence) {
  const cert = Object.assign({}, result && result.cert || {});
  const certTrace = Object.assign({}, result && result.certTrace || author && author.workCertTrace || {});
  const notes = [];
  let withdrawn = 0;
  for (const work of result && result.works || []) {
    const key = normKey(work);
    const source = cert[key];
    if (!source) continue;
    const trace = certTrace[key];
    if (source === 'bnf' && (!trace || (trace.proofType !== 'subject' && trace.proofType !== 'genre') || trace.sourceCode !== 'bnf' || trace.verdict !== 'poetic')) {
      delete cert[key];
      delete certTrace[key];
      withdrawn++;
      notes.push({ oeuvre: work, action: 'conservée — à vérifier : ancienne certification BnF sans preuve de genre ou de sujet explicite', source: 'réconciliation des preuves' });
      continue;
    }
    const decision = secondWork(work, source, evidence);
    if (!decision.cert) {
      delete cert[key];
      delete certTrace[key];
      withdrawn++;
      notes.push({ oeuvre: work, action: 'conservée — à vérifier : certification non confirmée par le second contrôle', source: decision.reason || '' });
    } else {
      const previousTrace = certTrace[key];
      const year = previousTrace && previousTrace.year || (matchingEvidence(work, evidence).find(item => item && item.year) || {}).year || null;
      if (decision.cert !== source) {
        cert[key] = decision.cert;
        if (previousTrace && previousTrace.sourceCode === decision.cert) {
          certTrace[key] = year && !previousTrace.year ? Object.assign({}, previousTrace, { year }) : previousTrace;
        } else {
          certTrace[key] = {
            source: decision.source || decision.cert,
            sourceCode: decision.cert,
            verdict: 'poetic',
            reason: 'certification confirmée par le second contrôle',
            proofType: decision.cert === 'bnf' ? (decision.proofType === 'genre' ? 'genre' : 'subject') : 'source',
            date: new Date().toISOString(),
            rule: 'second-controle',
            year
          };
        }
        notes.push({ oeuvre: work, action: 'certifiée par le second contrôle avec une source fiable', source: decision.source || decision.cert });
      } else if (year && previousTrace && !previousTrace.year) {
        certTrace[key] = Object.assign({}, previousTrace, { year });
      }
    }
  }
  for (const key of Object.keys(certTrace)) if (!cert[key]) delete certTrace[key];
  return { cert, certTrace, notes, withdrawn, authorDecision: secondAuthor(Object.assign({}, author, { workCertTrace: certTrace }), cert) };
}

function analyzeInvalidation(entry) {
  const value = entry || {};
  const reason = String(value.raison || value.pourquoi || '').trim();
  const error = String(value.erreur || value.erreurCommise || '').trim();
  const analysis = String(value.analyse || '').trim();
  const text = (reason + ' ' + error).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let categorie = 'autre';
  if (/homonym|mauvaise personne|identite/.test(text)) categorie = 'homonymie';
  else if (/source|bnf|wikidata|openlibrary|google books/.test(text)) categorie = 'source';
  else if (/filtre|titre|mot.cle|expression/.test(text)) categorie = 'filtre';
  else if (/oeuvre|poesie|poeme|vers/.test(text)) categorie = 'oeuvre';
  else if (/auteur|poete|profil/.test(text)) categorie = 'auteur';
  const corrections = {
    homonymie: 'Contrôler l’identité avec le QID, l’ark BnF et les dates avant toute certification.',
    source: 'Exiger une source fiable et indépendante ; ne pas transformer un indice en certification.',
    filtre: 'Revoir le filtre de titre et ajouter un test de non-régression avec ce cas.',
    oeuvre: 'Vérifier le genre de l’œuvre dans au moins une source fiable avant certification.',
    auteur: 'Revoir les occupations et la biographie ; exiger une preuve poétique explicite.',
    autre: 'Documenter la règle à modifier et ajouter un test de non-régression.'
  };
  return Object.assign({}, value, {
    nom: value.nom || value.auteur || '',
    date: value.date || new Date().toISOString(),
    raison: reason,
    erreurCommise: error,
    categorie,
    correction: corrections[categorie],
    analyse: analysis || 'Analyse à compléter : pourquoi cette erreur s’est-elle produite et quelle règle faut-il corriger ?',
    statut: analysis ? 'analyse' : 'a-analyser'
  });
}

module.exports = {
  RELIABLE_CERTS,
  USER_CERTS,
  normKey,
  authorName,
  officialSources,
  reliableWorkCert,
  hasReliableWorkCert,
  manualAdminAuthorDecision,
  integrationDecision,
  quickAuthorDecision,
  secondWork,
  secondAuthor,
  secondControl,
  analyzeInvalidation
};
