const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Organic = require('../www/organic.js');

const root = path.resolve(__dirname, '..');

test('la croissance reste bornée, monotone et douce aux extrémités', () => {
  assert.equal(Organic.growthAt(-10, 54), 0);
  assert.equal(Organic.growthAt(0, 54), 0);
  assert.equal(Organic.growthAt(54, 54), 1);
  assert.equal(Organic.growthAt(100, 54), 1);
  assert.equal(Organic.growthAt(10, 0), 1);
  let previous = 0;
  for (let time = 0; time <= 54; time += 0.25) {
    const value = Organic.growthAt(time, 54);
    assert.ok(value >= previous);
    assert.ok(value >= 0 && value <= 1);
    previous = value;
  }
  assert.ok(Organic.growthAt(5.4, 54) < 0.1);
  assert.ok(Organic.growthAt(48.6, 54) > 0.9);
});

test('les six stades biologiques suivent les seuils de croissance', () => {
  const expectations = [
    [0, 'Germination'],
    [0.12, 'Éveil'],
    [0.3, 'Ramification'],
    [0.55, 'Floraison'],
    [0.8, 'Expansion'],
    [1, 'Apogée']
  ];
  expectations.forEach(([growth, name], index) => {
    const stage = Organic.stageAt(growth);
    assert.equal(stage.name, name);
    assert.equal(stage.index, index);
  });
  assert.equal(Organic.stageAt(0.299).name, 'Éveil');
  assert.equal(Organic.stageAt(2).name, 'Apogée');
});

test('la croissance locale respecte la naissance de chaque branche', () => {
  assert.equal(Organic.localGrowth(0.4, 0.39), 0);
  assert.equal(Organic.localGrowth(0.4, 0.4), 0);
  assert.equal(Organic.localGrowth(0.4, 1), 1);
  let previous = 0;
  for (let growth = 0; growth <= 1; growth += 0.01) {
    const value = Organic.localGrowth(0.4, growth, 0.2);
    assert.ok(value >= previous);
    previous = value;
  }
});

test('le générateur aléatoire et les directions sont reproductibles', () => {
  const a = Organic.createRandom(123456);
  const b = Organic.createRandom(123456);
  for (let i = 0; i < 100; i += 1) {
    assert.equal(a(), b());
    const direction = Organic.randomDirection(Organic.createRandom(i));
    assert.ok(Math.abs(Organic.length(direction) - 1) < 0.000001);
  }
});

test('le réseau biologique est déterministe et contient trois générations', () => {
  const options = { primaryCount: 8, radius: 6, secondaryPerPrimary: 2, tertiaryChance: 1 };
  const network = Organic.buildBranchNetwork(Organic.createRandom(42), options);
  const duplicate = Organic.buildBranchNetwork(Organic.createRandom(42), options);
  const different = Organic.buildBranchNetwork(Organic.createRandom(43), options);
  assert.deepEqual(network, duplicate);
  assert.notDeepEqual(network, different);
  assert.equal(network.length, 40);
  assert.deepEqual(network.reduce((counts, curve) => {
    counts[curve.generation] += 1;
    return counts;
  }, [0, 0, 0]), [8, 16, 16]);
});

test('les arches et les fourches possèdent une courbure biologique non nulle', () => {
  const network = Organic.buildBranchNetwork(Organic.createRandom(42), {
    primaryCount: 8,
    radius: 6,
    secondaryPerPrimary: 2,
    tertiaryChance: 1
  });
  function curvature(curve) {
    const middle = Organic.quadraticPoint(curve, 0.5);
    return Math.hypot(
      middle[0] - (curve.start[0] + curve.end[0]) / 2,
      middle[1] - (curve.start[1] + curve.end[1]) / 2,
      middle[2] - (curve.start[2] + curve.end[2]) / 2
    );
  }
  network.filter(curve => curve.generation === 0).forEach(curve => {
    assert.ok(curvature(curve) > 0.5);
  });
  assert.ok(network.filter(curve => curve.generation === 2).some(curve => curvature(curve) > 0.05));
});

test('chaque branche fille naît après son parent et reste finie', () => {
  const network = Organic.buildBranchNetwork(Organic.createRandom(107704), {
    primaryCount: 20,
    radius: 6,
    secondaryPerPrimary: 2,
    tertiaryChance: 0.8
  });
  network.forEach((curve, index) => {
    assert.ok(curve.birth >= 0 && curve.birth <= 1);
    assert.ok(curve.twist > 0);
    ['start', 'control', 'end'].forEach((key) => {
      assert.equal(curve[key].length, 3);
      curve[key].forEach((value) => assert.ok(Number.isFinite(value)));
    });
    if (curve.generation === 0) {
      assert.equal(curve.parent, -1);
      assert.ok(Math.abs(Organic.length(curve.start) - 6) < 0.4);
    } else {
      assert.ok(curve.parent >= 0 && curve.parent < index);
      const parent = network[curve.parent];
      assert.equal(curve.generation, parent.generation + 1);
      assert.ok(curve.birth >= parent.birth);
    }
    const start = Organic.quadraticPoint(curve, 0);
    const end = Organic.quadraticPoint(curve, 1);
    start.forEach((value, axis) => assert.ok(Math.abs(value - curve.start[axis]) < 0.000001));
    end.forEach((value, axis) => assert.ok(Math.abs(value - curve.end[axis]) < 0.000001));
    Organic.quadraticTangent(curve, 0.5).forEach((value) => assert.ok(Number.isFinite(value)));
  });
});

test('l’application référence uniquement des ressources locales existantes', () => {
  const html = fs.readFileSync(path.join(root, 'www', 'index.html'), 'utf8');
  const references = Array.from(html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g), (match) => match[1]);
  assert.ok(references.length >= 5);
  references.forEach((reference) => {
    assert.ok(fs.existsSync(path.join(root, 'www', reference)), reference);
  });
  assert.doesNotMatch(html, /(?:src|href)="https?:\/\//);
  assert.match(html, /connect-src 'none'/);
  const app = fs.readFileSync(path.join(root, 'www', 'app.js'), 'utf8');
  assert.doesNotMatch(app, /https?:\/\//);
});
