'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { runRecherche, normWorkKey } = require('./certificateur');

function certification(author) {
  const cert = {};
  const certTrace = {};
  for (const work of author.works || []) {
    const key = normWorkKey(work);
    cert[key] = 'wd';
    certTrace[key] = { source: 'Wikidata', sourceCode: 'wd', verdict: 'poetic', proofType: 'source' };
  }
  return { works: author.works || [], cert, certTrace, authorDecision: { status: 'certifie', src: 'test' } };
}

async function main() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-demarrage-'));
  const baseFile = path.join(directory, 'base.json');
  const queueFile = path.join(directory, 'attente.json');
  const outFile = path.join(directory, 'base-out.json');
  const pointerFile = path.join(directory, 'pointeur.json');
  const events = [];
  try {
    fs.writeFileSync(baseFile, JSON.stringify({ authors: [{
      id: 'old', fullName: 'Ancien Auteur', status: 'library', works: ['Ancien recueil'], workCert: {}, workCertTrace: {}
    }] }));
    const result = await runRecherche({
      recherche: true,
      decouvrir: true,
      autoIntegrate: true,
      in: baseFile,
      out: outFile,
      attenteFile: queueFile,
      pointerFile,
      removals: { ecartes: [], oeuvres: [], reprisesAuteurs: [], reprisesOeuvres: [], invalidations: [] },
      decouvrirAnnees: 1,
      decouvrirAnnee: 1900,
      discoveryGap: 0,
      workers: 1,
      sourceWorkers: 1,
      secondControl: false,
      discoverAuthors: async (base, options) => {
        events.push('discover');
        await options.onCandidate({
          id: 'new', fullName: 'Nouvel Auteur', wikidataId: 'Q2', status: 'library', works: ['Poèmes nouveaux'],
          researchEvidence: [{ title: 'Poèmes nouveaux', verdict: 'poetic', src: 'Wikidata' }]
        });
        return 1;
      },
      certifyResearch: async author => {
        events.push('research:' + author.fullName);
        return certification(author);
      },
      certifyAgent: async author => {
        events.push('agent:' + author.fullName);
        return certification(author);
      },
      enrichProfiles: async () => { events.push('enrich-profiles'); return {}; },
      enrichAuthorities: async () => { events.push('enrich-authorities'); return {}; }
    });
    assert.ok(result);
    assert.ok(events.includes('discover'), 'la découverte doit être lancée');
    assert.ok(events.includes('enrich-profiles'), 'le second agent doit enrichir le candidat délégué');
    assert.ok(events.includes('enrich-authorities'), 'le second agent doit enrichir les autorités du candidat délégué');
    const firstEnrichment = events.indexOf('enrich-profiles');
    assert.ok(events.indexOf('discover') < firstEnrichment, 'la découverte ne doit pas attendre les enrichissements longs');
    assert.ok(events.indexOf('research:Ancien Auteur') < firstEnrichment, 'la certification du chercheur ne doit pas attendre les enrichissements longs');
    assert.ok(firstEnrichment < events.indexOf('agent:Nouvel Auteur'), 'le candidat brut doit être enrichi avant la certification de l’agent');
    assert.ok(fs.existsSync(queueFile), 'la file doit être sauvegardée');
    console.log('Test de démarrage immédiat de la recherche : OK');
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exit(1); });
