(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.LaniakeonOrganic = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const STAGES = Object.freeze([
    Object.freeze({ name: 'Germination', detail: 'Le noyau s’éveille', min: 0 }),
    Object.freeze({ name: 'Éveil', detail: 'Les premières couronnes émergent', min: 0.12 }),
    Object.freeze({ name: 'Ramification', detail: 'Le réseau magnétique se divise', min: 0.3 }),
    Object.freeze({ name: 'Floraison', detail: 'Les filaments colonisent l’espace', min: 0.55 }),
    Object.freeze({ name: 'Expansion', detail: 'Le plasma repousse ses limites', min: 0.8 }),
    Object.freeze({ name: 'Apogée', detail: 'L’organisme solaire rayonne', min: 1 })
  ]);

  function clamp01(value) {
    return Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  }

  function smoothstep(edge0, edge1, value) {
    if (edge1 <= edge0) return value < edge0 ? 0 : 1;
    const t = clamp01((value - edge0) / (edge1 - edge0));
    return t * t * (3 - 2 * t);
  }

  function smootherstep(edge0, edge1, value) {
    if (edge1 <= edge0) return value < edge0 ? 0 : 1;
    const t = clamp01((value - edge0) / (edge1 - edge0));
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  function growthAt(elapsed, duration) {
    const length = duration === undefined ? 54 : duration;
    if (length <= 0) return 1;
    return smootherstep(0, 1, clamp01(elapsed / length));
  }

  function localGrowth(birth, growth, span) {
    const start = clamp01(birth);
    const width = span === undefined ? 0.2 : Math.max(0.001, span);
    return smoothstep(start, Math.min(1, start + width), growth);
  }

  function stageAt(growth) {
    const value = clamp01(growth);
    for (let i = STAGES.length - 1; i >= 0; i -= 1) {
      if (value >= STAGES[i].min) return { index: i, name: STAGES[i].name, detail: STAGES[i].detail };
    }
    return { index: 0, name: STAGES[0].name, detail: STAGES[0].detail };
  }

  function createRandom(seed) {
    let value = seed >>> 0;
    return function () {
      value += 0x6D2B79F5;
      let t = value;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function add(a, b) {
    return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
  }

  function scale(vector, scalar) {
    return [vector[0] * scalar, vector[1] * scalar, vector[2] * scalar];
  }

  function cross(a, b) {
    return [
      a[1] * b[2] - a[2] * b[1],
      a[2] * b[0] - a[0] * b[2],
      a[0] * b[1] - a[1] * b[0]
    ];
  }

  function length(vector) {
    return Math.hypot(vector[0], vector[1], vector[2]);
  }

  function normalize(vector) {
    const magnitude = length(vector);
    if (magnitude < 0.000001) return [0, 1, 0];
    return scale(vector, 1 / magnitude);
  }

  function randomDirection(random) {
    const z = random() * 2 - 1;
    const angle = random() * Math.PI * 2;
    const radius = Math.sqrt(Math.max(0, 1 - z * z));
    return [radius * Math.cos(angle), radius * Math.sin(angle), z];
  }

  function quadraticPoint(curve, t) {
    const u = 1 - t;
    const a = u * u;
    const b = 2 * u * t;
    const c = t * t;
    return [
      curve.start[0] * a + curve.control[0] * b + curve.end[0] * c,
      curve.start[1] * a + curve.control[1] * b + curve.end[1] * c,
      curve.start[2] * a + curve.control[2] * b + curve.end[2] * c
    ];
  }

  function quadraticTangent(curve, t) {
    return normalize([
      2 * (1 - t) * (curve.control[0] - curve.start[0]) + 2 * t * (curve.end[0] - curve.control[0]),
      2 * (1 - t) * (curve.control[1] - curve.start[1]) + 2 * t * (curve.end[1] - curve.control[1]),
      2 * (1 - t) * (curve.control[2] - curve.start[2]) + 2 * t * (curve.end[2] - curve.control[2])
    ]);
  }

  function buildBranchNetwork(random, options) {
    const settings = options || {};
    const primaryCount = settings.primaryCount === undefined ? 42 : settings.primaryCount;
    const radius = settings.radius === undefined ? 6 : settings.radius;
    const secondaryPerPrimary = settings.secondaryPerPrimary === undefined ? 2 : settings.secondaryPerPrimary;
    const tertiaryChance = settings.tertiaryChance === undefined ? 0.72 : settings.tertiaryChance;
    const clusterCount = Math.min(7, Math.max(3, Math.round(primaryCount / 6)));
    const clusters = [];
    for (let i = 0; i < clusterCount; i += 1) clusters.push(randomDirection(random));
    const curves = [];

    for (let i = 0; i < primaryCount; i += 1) {
      const clusterIndex = i % clusterCount;
      const startDirection = normalize(add(
        scale(clusters[clusterIndex], 0.9 + random() * 0.3),
        scale(randomDirection(random), 0.3 + random() * 0.5)
      ));
      const start = scale(startDirection, radius * (0.96 + random() * 0.05));
      let axis = cross(startDirection, randomDirection(random));
      if (length(axis) < 0.001) axis = cross(startDirection, [0, 1, 0]);
      if (length(axis) < 0.001) axis = cross(startDirection, [1, 0, 0]);
      axis = normalize(axis);
      const angle = 0.3 + random() * 1.15;
      const endDirection = normalize(add(
        scale(startDirection, Math.cos(angle)),
        scale(axis, Math.sin(angle))
      ));
      const end = scale(endDirection, radius * (0.96 + random() * 0.05));
      const middle = normalize(add(start, end));
      const apex = radius + 6 + Math.pow(random(), 1.4) * 26;
      const control = scale(middle, Math.max(radius + 8, apex * 2 - radius * Math.cos(angle / 2)));
      const withinCluster = Math.floor(i / clusterCount);
      const clusterSize = Math.ceil(primaryCount / clusterCount);
      curves.push({
        start: start,
        control: control,
        end: end,
        birth: clamp01((clusterIndex / clusterCount) * 0.26 + (withinCluster / Math.max(1, clusterSize)) * 0.12 + random() * 0.05),
        generation: 0,
        parent: -1,
        twist: 2.5 + random() * 7.5
      });
    }

    const primaryCurves = curves.slice();
    primaryCurves.forEach(function (parent, parentIndex) {
      for (let j = 0; j < secondaryPerPrimary; j += 1) {
        const t = 0.28 + random() * 0.48;
        const start = quadraticPoint(parent, t);
        const tangent = quadraticTangent(parent, t);
        const radial = normalize(start);
        let side = cross(tangent, randomDirection(random));
        if (length(side) < 0.001) side = cross(tangent, [0, 1, 0]);
        side = normalize(side);
        const outward = normalize(add(add(
          scale(radial, 0.35 + random() * 0.65),
          scale(side, 0.75 + random() * 0.85)
        ), scale(tangent, (random() - 0.5) * 1.1)));
        const reach = 10 + random() * 26;
        const control = add(add(start, scale(outward, reach * (0.45 + random() * 0.25))), scale(side, (random() - 0.5) * 10));
        curves.push({
          start: start,
          control: control,
          end: add(start, scale(outward, reach)),
          birth: Math.min(0.94, parent.birth + 0.16 + t * 0.22 + random() * 0.08),
          generation: 1,
          parent: parentIndex,
          twist: 2 + random() * 6
        });
      }
    });

    const secondaryCurves = curves.slice(primaryCount);
    secondaryCurves.forEach(function (parent, secondaryIndex) {
      if (random() >= tertiaryChance) return;
      const t = 0.38 + random() * 0.45;
      const start = quadraticPoint(parent, t);
      const tangent = quadraticTangent(parent, t);
      const radial = normalize(start);
      let side = cross(tangent, randomDirection(random));
      if (length(side) < 0.001) side = cross(tangent, [0, 1, 0]);
      side = normalize(side);
      const outward = normalize(add(add(
        scale(radial, 0.45 + random() * 0.55),
        scale(side, (random() - 0.5) * 2.2)
      ), scale(tangent, (random() - 0.5) * 0.8)));
      const reach = 6 + random() * 18;
      curves.push({
        start: start,
        control: add(add(start, scale(outward, reach * 0.42)), scale(side, (random() - 0.5) * reach * 1.1)),
        end: add(start, scale(outward, reach)),
        birth: Math.min(0.97, parent.birth + 0.12 + t * 0.18 + random() * 0.06),
        generation: 2,
        parent: primaryCount + secondaryIndex,
        twist: 1.5 + random() * 5
      });
    });

    return curves;
  }

  return Object.freeze({
    STAGES: STAGES,
    add: add,
    buildBranchNetwork: buildBranchNetwork,
    clamp01: clamp01,
    createRandom: createRandom,
    growthAt: growthAt,
    length: length,
    localGrowth: localGrowth,
    normalize: normalize,
    quadraticPoint: quadraticPoint,
    quadraticTangent: quadraticTangent,
    randomDirection: randomDirection,
    smoothstep: smoothstep,
    smootherstep: smootherstep,
    stageAt: stageAt
  });
});
