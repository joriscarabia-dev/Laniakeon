(function () {
  'use strict';

  const Organic = window.LaniakeonOrganic;
  const STAR_RADIUS = 6;
  const GROWTH_DURATION = 54;
  const dom = {};
  const reducedMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let quality;
  let renderer;
  let scene;
  let camera;
  let controls;
  let coreGroup;
  let coreHitMesh;
  let coreMaterial;
  let glowMaterial;
  let halo;
  let structureGroup;
  let particleMaterial;
  let lineMaterial;
  let network = [];
  let running = true;
  let ready = false;
  let elapsed = 0;
  let growth = 0;
  let eruption = 0;
  let lastFrame = performance.now();
  let fpsStamp = lastFrame;
  let frameCount = 0;
  let lastPercent = -1;
  let lastStage = -1;
  let lastGrowthUi = -1;
  let toastTimer;
  let gesture = null;
  let touchPoint;
  let raycaster;
  let pointer;

  const coreVertexShader = `
    uniform float uTime;
    uniform float uGrowth;
    varying float vNoise;
    varying vec3 vWorldNormal;
    varying vec3 vWorldPosition;

    float hash31(vec3 p) {
      p = fract(p * 0.1031);
      p += dot(p, p.yzx + 33.33);
      return fract((p.x + p.y) * p.z);
    }

    float noise3(vec3 p) {
      vec3 i = floor(p);
      vec3 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(
        mix(mix(hash31(i), hash31(i + vec3(1.0, 0.0, 0.0)), f.x),
            mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),
        mix(mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), f.x),
            mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), f.x), f.y),
        f.z
      );
    }

    float fbm(vec3 p) {
      float value = noise3(p) * 0.55;
      value += noise3(p * 2.03 + vec3(17.1, 9.2, 13.7)) * 0.28;
      value += noise3(p * 4.01 + vec3(3.4, 21.2, 7.9)) * 0.17;
      return value;
    }

    void main() {
      vec3 n = normalize(normal);
      float field = fbm(n * 3.4 + vec3(uTime * 0.075, uTime * 0.045, -uTime * 0.06));
      float fine = noise3(n * 11.0 - vec3(uTime * 0.16));
      float displacement = (field - 0.5) * 0.72 + (fine - 0.5) * 0.18;
      vec3 transformed = position + n * displacement * (0.35 + uGrowth * 0.65);
      vec4 world = modelMatrix * vec4(transformed, 1.0);
      vNoise = field * 0.82 + fine * 0.18;
      vWorldNormal = normalize(mat3(modelMatrix) * n);
      vWorldPosition = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `;

  const coreFragmentShader = `
    uniform float uTime;
    varying float vNoise;
    varying vec3 vWorldNormal;
    varying vec3 vWorldPosition;

    void main() {
      vec3 viewDir = normalize(cameraPosition - vWorldPosition);
      float fresnel = pow(1.0 - max(dot(normalize(vWorldNormal), viewDir), 0.0), 2.5);
      float cells = smoothstep(0.22, 0.78, vNoise);
      vec3 color = mix(vec3(0.09, 0.002, 0.008), vec3(1.0, 0.16, 0.012), cells);
      color = mix(color, vec3(1.0, 0.68, 0.2), pow(cells, 3.0) * 0.72);
      color += vec3(1.0, 0.09, 0.025) * fresnel * 0.85;
      float pulse = 0.95 + 0.05 * sin(uTime * 2.2 + vNoise * 5.0);
      gl_FragColor = vec4(color * pulse, 1.0);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }
  `;

  const glowVertexShader = `
    varying vec3 vWorldNormal;
    varying vec3 vWorldPosition;

    void main() {
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorldNormal = normalize(mat3(modelMatrix) * normal);
      vWorldPosition = world.xyz;
      gl_Position = projectionMatrix * viewMatrix * world;
    }
  `;

  const glowFragmentShader = `
    uniform float uTime;
    uniform float uGrowth;
    varying vec3 vWorldNormal;
    varying vec3 vWorldPosition;

    void main() {
      vec3 viewDir = normalize(cameraPosition - vWorldPosition);
      float rim = pow(1.0 - abs(dot(normalize(vWorldNormal), viewDir)), 3.2);
      float waves = 0.82 + 0.18 * sin(uTime * 1.7 + vWorldPosition.y * 0.35);
      vec3 color = mix(vec3(1.0, 0.19, 0.025), vec3(0.62, 0.015, 0.22), rim);
      color = mix(color, vec3(0.12, 0.55, 1.0), pow(rim, 5.0) * 0.32);
      gl_FragColor = vec4(color * waves, rim * (0.18 + uGrowth * 0.34));
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }
  `;

  const lineVertexShader = `
    attribute vec3 aColor;
    attribute float aProgress;
    attribute float aBirth;
    uniform float uGrowth;
    varying vec3 vColor;
    varying float vAlpha;

    void main() {
      float local = smoothstep(aBirth, min(1.0, aBirth + 0.2), uGrowth);
      float head = max(local, 0.0001);
      float visible = (1.0 - smoothstep(head, head + 0.025, aProgress)) * step(0.0001, local);
      float tip = exp(-abs(aProgress - head) * 35.0) * step(0.0001, local);
      vAlpha = visible * (0.2 + tip * 0.72);
      vColor = aColor + vec3(1.0, 0.55, 0.2) * tip * 0.55;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `;

  const lineFragmentShader = `
    varying vec3 vColor;
    varying float vAlpha;

    void main() {
      if (vAlpha < 0.005) discard;
      gl_FragColor = vec4(vColor, vAlpha);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }
  `;

  const particleVertexShader = `
    attribute vec3 aColor;
    attribute float aSize;
    attribute float aKind;
    attribute vec4 aSeed;
    attribute vec3 aCurveA;
    attribute vec3 aCurveB;
    attribute vec3 aCurveC;
    attribute vec4 aCurveParams;
    uniform float uTime;
    uniform float uGrowth;
    uniform float uPixelRatio;
    uniform float uEruption;
    uniform float uRadius;
    uniform vec3 uTouchPoint;
    varying vec3 vColor;
    varying float vAlpha;

    vec3 curvePoint(vec3 a, vec3 b, vec3 c, float t) {
      float u = 1.0 - t;
      return a * u * u + b * 2.0 * u * t + c * t * t;
    }

    vec3 curveTangent(vec3 a, vec3 b, vec3 c, float t) {
      return normalize((b - a) * 2.0 * (1.0 - t) + (c - b) * 2.0 * t);
    }

    void main() {
      float appear = smoothstep(aCurveParams.x, min(1.0, aCurveParams.x + 0.16), uGrowth);
      float life = fract(aSeed.x + uTime * (0.025 + aSeed.y * 0.035));
      float twinkle = 0.78 + 0.22 * sin(uTime * 5.0 + aSeed.w * 30.0);
      vec3 p = position;

      if (aKind > 0.5) {
        float local = smoothstep(aCurveParams.x, min(1.0, aCurveParams.x + 0.22), uGrowth);
        float head = max(local, 0.0001);
        float t = fract(aSeed.x + uTime * aCurveParams.y) * head;
        vec3 point = curvePoint(aCurveA, aCurveB, aCurveC, t);
        vec3 tangent = curveTangent(aCurveA, aCurveB, aCurveC, t);
        vec3 helper = vec3(0.0, 1.0, 0.0);
        if (abs(tangent.y) > 0.92) helper = vec3(1.0, 0.0, 0.0);
        vec3 normalDir = normalize(cross(helper, tangent));
        vec3 binormal = normalize(cross(tangent, normalDir));
        float angle = t * 6.28318 * aCurveParams.z + uTime * (1.5 + aSeed.w * 3.0) + aSeed.w * 6.28318;
        float radius = aCurveParams.w * (0.25 + 0.75 * sin(t * 3.14159));
        p = point + (normalDir * cos(angle) + binormal * sin(angle)) * radius;
        float tip = exp(-abs(t - head) * 28.0) * step(0.001, local);
        vColor = mix(aColor, vec3(1.0, 0.88, 0.58), tip * 0.65);
        vAlpha = appear * (0.25 + 0.75 * sin(t * 3.14159)) * (0.45 + 0.55 * local);
      } else {
        float reach = (22.0 + aSeed.z * 115.0) * (0.08 + 0.92 * uGrowth);
        float envelope = sin(life * 3.14159);
        float radial = uRadius + envelope * reach * (0.45 + aSeed.y * 1.15);
        vec3 direction = normalize(aCurveA);
        p = direction * radial;
        float turbulence = (1.5 + life * 7.0) * appear;
        p += vec3(
          sin(p.y * 0.09 + uTime * 0.7 + aSeed.w * 20.0),
          sin(p.z * 0.08 + uTime * 0.6 + aSeed.x * 20.0),
          sin(p.x * 0.1 + uTime * 0.5 + aSeed.y * 20.0)
        ) * turbulence;
        p += direction * sin(life * 6.28318 + aSeed.w * 6.28318) * life * 4.0;
        vColor = mix(aColor, vec3(1.0, 0.82, 0.48), pow(1.0 - life, 3.0) * 0.5);
        vAlpha = appear * pow(max(envelope, 0.0), 0.45) * (0.35 + 0.65 * aSeed.w);
      }

      vec3 away = p - uTouchPoint;
      float touchDistance = length(away);
      float influence = (1.0 - smoothstep(0.0, 42.0, touchDistance)) * uEruption;
      vec3 burstDirection = normalize(away + normalize(p + vec3(0.0001)) * 0.65 + vec3(0.0001));
      p += burstDirection * influence * (18.0 + aSeed.z * 42.0) * (0.3 + life);
      vAlpha *= 1.0 + influence * 1.4;

      vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);
      float perspective = 240.0 / max(1.0, -mvPosition.z);
      gl_PointSize = clamp(aSize * uPixelRatio * perspective * twinkle * (1.0 + influence), 1.0, 18.0);
      vAlpha *= 1.0 - smoothstep(190.0, 430.0, -mvPosition.z);
      gl_Position = projectionMatrix * mvPosition;
    }
  `;

  const particleFragmentShader = `
    varying vec3 vColor;
    varying float vAlpha;

    void main() {
      float radius = length(gl_PointCoord - vec2(0.5));
      if (radius > 0.5 || vAlpha < 0.003) discard;
      float glow = pow(max(0.0, 1.0 - radius * 2.0), 2.4);
      float center = pow(max(0.0, 1.0 - radius * 2.0), 8.0);
      vec3 color = mix(vColor, vec3(1.0, 0.95, 0.82), center * 0.7);
      gl_FragColor = vec4(color * (1.0 + center * 0.8), glow * vAlpha * 0.85);
      #include <tonemapping_fragment>
      #include <encodings_fragment>
    }
  `;

  function cacheDom() {
    [
      'canvas-container', 'loading', 'loading-text', 'fatal', 'fatal-message', 'btn-retry',
      'stage-name', 'stage-detail', 'growth-value', 'growth-progress', 'particle-count',
      'branch-count', 'fps-value', 'btn-pause', 'pause-icon', 'pause-label', 'btn-erupt',
      'btn-reset', 'btn-info', 'btn-close-info', 'info-panel', 'toast', 'gesture-hint'
    ].forEach(function (id) {
      dom[id] = document.getElementById(id);
    });
    dom['btn-retry'].addEventListener('click', function () { window.location.reload(); });
  }

  function selectQuality() {
    const memory = navigator.deviceMemory || 4;
    const cores = navigator.hardwareConcurrency || 4;
    const low = memory <= 2 || cores <= 4;
    const high = memory >= 8 && cores >= 8 && !reducedMotion;
    return {
      particles: low ? 26000 : high ? 68000 : 44000,
      primaryCount: low ? 32 : high ? 52 : 42,
      pixelRatio: Math.min(window.devicePixelRatio || 1, low ? 1.25 : high ? 1.8 : 1.5),
      antialias: !low
    };
  }

  function showFatal(message) {
    dom.loading.hidden = true;
    dom.fatal.hidden = false;
    dom['fatal-message'].textContent = message;
  }

  function showToast(message) {
    window.clearTimeout(toastTimer);
    dom.toast.textContent = message;
    dom.toast.classList.add('visible');
    toastTimer = window.setTimeout(function () {
      dom.toast.classList.remove('visible');
    }, 2200);
  }

  function initRenderer() {
    renderer = new THREE.WebGLRenderer({
      antialias: quality.antialias,
      alpha: false,
      powerPreference: 'high-performance'
    });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(quality.pixelRatio);
    renderer.setClearColor(0x000103, 1);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.22;
    renderer.outputEncoding = THREE.sRGBEncoding;
    dom['canvas-container'].appendChild(renderer.domElement);
    renderer.domElement.setAttribute('aria-label', 'Organisme solaire interactif en trois dimensions');
    renderer.domElement.addEventListener('webglcontextlost', function (event) {
      event.preventDefault();
      running = false;
      showFatal('Le contexte graphique a été interrompu. Touchez « Réessayer » pour recréer l’organisme.');
    });
  }

  function initScene() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x000103);
    scene.fog = new THREE.FogExp2(0x000103, 0.0015);
    camera = new THREE.PerspectiveCamera(52, window.innerWidth / window.innerHeight, 0.1, 1600);
    camera.position.set(0, 32, 118);
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.045;
    controls.enablePan = false;
    controls.rotateSpeed = 0.55;
    controls.zoomSpeed = 0.75;
    controls.minDistance = 14;
    controls.maxDistance = 380;
    controls.autoRotate = running && !reducedMotion;
    controls.autoRotateSpeed = 0.32;
    structureGroup = new THREE.Group();
    scene.add(structureGroup);
    createStarfield();
    createCore();
  }

  function createStarfield() {
    const random = Organic.createRandom(0x51A7E);
    const count = quality.particles <= 26000 ? 900 : 1500;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const color = new THREE.Color();
    for (let i = 0; i < count; i += 1) {
      const direction = Organic.randomDirection(random);
      const radius = 240 + random() * 520;
      positions[i * 3] = direction[0] * radius;
      positions[i * 3 + 1] = direction[1] * radius;
      positions[i * 3 + 2] = direction[2] * radius;
      color.setHSL(random() < 0.18 ? 0.53 : 0.08 + random() * 0.08, 0.45, 0.45 + random() * 0.45);
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size: 0.72,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.72,
      vertexColors: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const stars = new THREE.Points(geometry, material);
    stars.frustumCulled = false;
    scene.add(stars);
  }

  function createHaloTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    const context = canvas.getContext('2d');
    const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128);
    gradient.addColorStop(0, 'rgba(255, 183, 100, 0.34)');
    gradient.addColorStop(0.18, 'rgba(255, 92, 28, 0.2)');
    gradient.addColorStop(0.46, 'rgba(255, 32, 78, 0.065)');
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 256, 256);
    return new THREE.CanvasTexture(canvas);
  }

  function createCore() {
    coreGroup = new THREE.Group();
    scene.add(coreGroup);
    const innerGeometry = new THREE.SphereGeometry(STAR_RADIUS * 0.9, 48, 32);
    const innerMaterial = new THREE.MeshBasicMaterial({ color: 0x120204 });
    coreHitMesh = new THREE.Mesh(innerGeometry, innerMaterial);
    coreGroup.add(coreHitMesh);

    coreMaterial = new THREE.ShaderMaterial({
      vertexShader: coreVertexShader,
      fragmentShader: coreFragmentShader,
      uniforms: { uTime: { value: 0 }, uGrowth: { value: 0 } }
    });
    const surface = new THREE.Mesh(new THREE.SphereGeometry(STAR_RADIUS, 80, 56), coreMaterial);
    coreGroup.add(surface);

    glowMaterial = new THREE.ShaderMaterial({
      vertexShader: glowVertexShader,
      fragmentShader: glowFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uGrowth: { value: 0 }
      },
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false
    });
    const glow = new THREE.Mesh(new THREE.SphereGeometry(STAR_RADIUS * 1.18, 64, 40), glowMaterial);
    coreGroup.add(glow);

    const haloMaterial = new THREE.SpriteMaterial({
      map: createHaloTexture(),
      color: 0xff8a4a,
      transparent: true,
      opacity: 0.3,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    halo = new THREE.Sprite(haloMaterial);
    halo.scale.set(42, 42, 1);
    coreGroup.add(halo);
  }

  function plasmaColor(random, generation) {
    const color = new THREE.Color();
    const value = random();
    if (generation === 2 && value < 0.3) {
      color.setHSL(0.52 + random() * 0.06, 1, 0.64);
    } else if (value < 0.4) {
      color.setHSL(0.045 + random() * 0.035, 1, 0.5);
    } else if (value < 0.7) {
      color.setHSL(0.93 + random() * 0.07, 0.95, 0.48);
    } else if (value < 0.92) {
      color.setHSL(0.1 + random() * 0.04, 1, 0.6);
    } else {
      color.setHSL(0.52 + random() * 0.06, 1, 0.66);
    }
    return color;
  }

  function clearStructure() {
    while (structureGroup.children.length) {
      const child = structureGroup.children[0];
      structureGroup.remove(child);
      if (child.geometry) child.geometry.dispose();
      if (child.material) child.material.dispose();
    }
  }

  function buildLines(random) {
    const positions = [];
    const colors = [];
    const progress = [];
    const births = [];
    const segments = quality.particles <= 26000 ? 28 : 40;

    function push(vertex, t, color, birth) {
      positions.push(vertex[0], vertex[1], vertex[2]);
      colors.push(color.r, color.g, color.b);
      progress.push(t);
      births.push(birth);
    }

    network.forEach(function (curve) {
      const color = plasmaColor(random, curve.generation).multiplyScalar(curve.generation === 0 ? 0.45 : curve.generation === 1 ? 0.68 : 0.9);
      let previous = Organic.quadraticPoint(curve, 0);
      for (let segment = 1; segment <= segments; segment += 1) {
        const t = segment / segments;
        const point = Organic.quadraticPoint(curve, t);
        push(previous, (segment - 1) / segments, color, curve.birth);
        push(point, t, color, curve.birth);
        previous = point;
      }
    });

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.Float32BufferAttribute(colors, 3));
    geometry.setAttribute('aProgress', new THREE.Float32BufferAttribute(progress, 1));
    geometry.setAttribute('aBirth', new THREE.Float32BufferAttribute(births, 1));
    lineMaterial = new THREE.ShaderMaterial({
      vertexShader: lineVertexShader,
      fragmentShader: lineFragmentShader,
      uniforms: { uGrowth: { value: 0 } },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const lines = new THREE.LineSegments(geometry, lineMaterial);
    lines.frustumCulled = false;
    structureGroup.add(lines);
  }

  function buildParticles(random) {
    const count = quality.particles;
    const loopCount = Math.floor(count * 0.68);
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const kinds = new Float32Array(count);
    const seeds = new Float32Array(count * 4);
    const curveA = new Float32Array(count * 3);
    const curveB = new Float32Array(count * 3);
    const curveC = new Float32Array(count * 3);
    const curveParams = new Float32Array(count * 4);

    function writeVector(array, index, vector) {
      array[index * 3] = vector[0];
      array[index * 3 + 1] = vector[1];
      array[index * 3 + 2] = vector[2];
    }

    for (let i = 0; i < count; i += 1) {
      const isLoop = i < loopCount;
      const curve = network[i % network.length];
      const color = plasmaColor(random, isLoop ? curve.generation : 0);
      const seedOffset = i * 4;
      seeds[seedOffset] = random();
      seeds[seedOffset + 1] = random();
      seeds[seedOffset + 2] = random();
      seeds[seedOffset + 3] = random();
      sizes[i] = 0.72 + random() * (isLoop ? 1.75 : 2.15);
      kinds[i] = isLoop ? 1 : 0;
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;

      if (isLoop) {
        writeVector(positions, i, curve.start);
        writeVector(curveA, i, curve.start);
        writeVector(curveB, i, curve.control);
        writeVector(curveC, i, curve.end);
        curveParams[seedOffset] = curve.birth;
        curveParams[seedOffset + 1] = 0.04 + random() * 0.08;
        curveParams[seedOffset + 2] = curve.twist;
        curveParams[seedOffset + 3] = 0.16 + random() * 0.72;
      } else {
        const direction = Organic.randomDirection(random);
        const start = Organic.normalize(direction).map(function (value) { return value * STAR_RADIUS; });
        writeVector(positions, i, start);
        writeVector(curveA, i, direction);
        writeVector(curveB, i, direction);
        writeVector(curveC, i, direction);
        curveParams[seedOffset] = random() * 0.45;
        curveParams[seedOffset + 1] = 0;
        curveParams[seedOffset + 2] = 0;
        curveParams[seedOffset + 3] = 0;
      }
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geometry.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
    geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 4));
    geometry.setAttribute('aCurveA', new THREE.BufferAttribute(curveA, 3));
    geometry.setAttribute('aCurveB', new THREE.BufferAttribute(curveB, 3));
    geometry.setAttribute('aCurveC', new THREE.BufferAttribute(curveC, 3));
    geometry.setAttribute('aCurveParams', new THREE.BufferAttribute(curveParams, 4));
    particleMaterial = new THREE.ShaderMaterial({
      vertexShader: particleVertexShader,
      fragmentShader: particleFragmentShader,
      uniforms: {
        uTime: { value: 0 },
        uGrowth: { value: 0 },
        uPixelRatio: { value: quality.pixelRatio },
        uEruption: { value: 0 },
        uRadius: { value: STAR_RADIUS },
        uTouchPoint: { value: touchPoint }
      },
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthWrite: false
    });
    const particles = new THREE.Points(geometry, particleMaterial);
    particles.frustumCulled = false;
    structureGroup.add(particles);
    dom['particle-count'].textContent = count.toLocaleString('fr-FR');
  }

  function rebuild(seed) {
    clearStructure();
    const random = Organic.createRandom(seed);
    network = Organic.buildBranchNetwork(random, {
      primaryCount: quality.primaryCount,
      radius: STAR_RADIUS,
      secondaryPerPrimary: 2,
      tertiaryChance: 0.74
    });
    buildLines(random);
    buildParticles(random);
    dom['branch-count'].textContent = network.length.toLocaleString('fr-FR');
    elapsed = 0;
    growth = 0;
    eruption = 0;
    running = true;
    lastPercent = -1;
    lastStage = -1;
    lastGrowthUi = -1;
    lastFrame = performance.now();
    updatePauseUi();
    updateGrowthUi(true);
  }

  function updatePauseUi() {
    dom['pause-icon'].textContent = running ? 'Ⅱ' : '▶';
    dom['pause-label'].textContent = running ? 'Pause' : 'Reprendre';
    dom['btn-pause'].setAttribute('aria-pressed', String(!running));
    dom['btn-pause'].setAttribute('aria-label', running ? 'Mettre la simulation en pause' : 'Reprendre la simulation');
    controls.autoRotate = running && !reducedMotion;
  }

  function togglePause() {
    running = !running;
    lastFrame = performance.now();
    updatePauseUi();
    showToast(running ? 'Croissance reprise' : 'Organisme en suspension');
  }

  function triggerEruption(point) {
    if (point) touchPoint.copy(point);
    if (!running) {
      running = true;
      updatePauseUi();
    }
    eruption = 1.35;
    showToast('Éruption localisée · énergie libérée');
    dom['gesture-hint'].style.opacity = '0.25';
  }

  function eruptFromButton() {
    const point = camera.position.clone().normalize().multiplyScalar(STAR_RADIUS * coreGroup.scale.x);
    triggerEruption(point);
  }

  function updatePointer(event) {
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObject(coreHitMesh, false);
    if (hits.length) triggerEruption(hits[0].point);
  }

  function bindPointerEvents() {
    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', function (event) {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, time: performance.now(), moved: false };
    });
    canvas.addEventListener('pointermove', function (event) {
      if (!gesture || gesture.id !== event.pointerId) return;
      if (Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 9) gesture.moved = true;
    });
    canvas.addEventListener('pointerup', function (event) {
      if (!gesture || gesture.id !== event.pointerId) return;
      const distance = Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y);
      const duration = performance.now() - gesture.time;
      if (!gesture.moved && distance <= 9 && duration < 400) updatePointer(event);
      gesture = null;
    });
    canvas.addEventListener('pointercancel', function () {
      gesture = null;
    });
  }

  function toggleInfo(force) {
    const visible = force === undefined ? dom['info-panel'].hidden : force;
    dom['info-panel'].hidden = !visible;
    dom['btn-info'].setAttribute('aria-expanded', String(visible));
    dom['btn-info'].setAttribute('aria-label', visible ? 'Masquer les informations' : 'Afficher les informations');
  }

  function bindUi() {
    dom['btn-pause'].addEventListener('click', togglePause);
    dom['btn-erupt'].addEventListener('click', eruptFromButton);
    dom['btn-reset'].addEventListener('click', function () {
      rebuild((Date.now() ^ Math.floor(Math.random() * 0xFFFFFFFF)) >>> 0);
      showToast('Nouvel organisme · nouvelle graine');
    });
    dom['btn-info'].addEventListener('click', function () { toggleInfo(); });
    dom['btn-close-info'].addEventListener('click', function () { toggleInfo(false); });
    document.addEventListener('visibilitychange', function () {
      lastFrame = performance.now();
      fpsStamp = lastFrame;
      frameCount = 0;
    });
    window.addEventListener('resize', function () {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.setPixelRatio(quality.pixelRatio);
      if (particleMaterial) particleMaterial.uniforms.uPixelRatio.value = renderer.getPixelRatio();
    });
  }

  function updateGrowthUi(force) {
    const percent = Math.round(growth * 100);
    const stage = Organic.stageAt(growth);
    if (force || percent !== lastPercent) {
      dom['growth-value'].innerHTML = percent + '<span>%</span>';
      lastPercent = percent;
    }
    if (force || stage.index !== lastStage) {
      dom['stage-name'].textContent = stage.name;
      dom['stage-detail'].textContent = stage.detail;
      lastStage = stage.index;
    }
    if (force || Math.abs(growth - lastGrowthUi) > 0.001) {
      dom['growth-progress'].style.transform = 'scaleX(' + growth.toFixed(4) + ')';
      lastGrowthUi = growth;
    }
  }

  function updateFps(now) {
    frameCount += 1;
    const duration = now - fpsStamp;
    if (duration < 1000) return;
    dom['fps-value'].textContent = String(Math.round(frameCount * 1000 / duration));
    frameCount = 0;
    fpsStamp = now;
  }

  function dismissLoading() {
    if (ready) return;
    ready = true;
    dom.loading.classList.add('dismissed');
    window.setTimeout(function () {
      dom.loading.hidden = true;
    }, 750);
  }

  function animate(now) {
    window.requestAnimationFrame(animate);
    const delta = Math.min(0.05, Math.max(0, (now - lastFrame) / 1000));
    lastFrame = now;
    if (running) {
      elapsed += delta;
      eruption = Math.max(0, eruption - delta * 0.52);
    }
    growth = Organic.growthAt(elapsed, GROWTH_DURATION);
    const fieldOfView = 52 + growth * 12;
    if (Math.abs(camera.fov - fieldOfView) > 0.01) {
      camera.fov = fieldOfView;
      camera.updateProjectionMatrix();
    }
    const pulse = (0.74 + growth * 0.26) * (1 + Math.sin(elapsed * 2.1) * 0.014 + Math.sin(elapsed * 0.63) * 0.012);
    coreGroup.scale.set(pulse, pulse, pulse);
    coreGroup.rotation.y = elapsed * 0.025;
    coreMaterial.uniforms.uTime.value = elapsed;
    coreMaterial.uniforms.uGrowth.value = growth;
    glowMaterial.uniforms.uTime.value = elapsed;
    glowMaterial.uniforms.uGrowth.value = growth;
    halo.material.opacity = 0.16 + growth * 0.28 + Math.min(eruption, 1) * 0.12;
    const haloScale = 34 + growth * 18 + Math.min(eruption, 1) * 8;
    halo.scale.set(haloScale, haloScale, 1);
    if (particleMaterial) {
      particleMaterial.uniforms.uTime.value = elapsed;
      particleMaterial.uniforms.uGrowth.value = growth;
      particleMaterial.uniforms.uEruption.value = eruption;
    }
    if (lineMaterial) lineMaterial.uniforms.uGrowth.value = growth;
    controls.update();
    renderer.render(scene, camera);
    updateGrowthUi(false);
    updateFps(now);
    dismissLoading();
  }

  function init() {
    cacheDom();
    quality = selectQuality();
    if (!window.THREE || !Organic) {
      showFatal('Les composants locaux du moteur 3D n’ont pas pu être chargés.');
      return;
    }
    try {
      touchPoint = new THREE.Vector3(STAR_RADIUS, 0, 0);
      raycaster = new THREE.Raycaster();
      pointer = new THREE.Vector2();
      initRenderer();
      initScene();
      bindUi();
      bindPointerEvents();
      rebuild(0x1A11A);
      window.requestAnimationFrame(animate);
    } catch (error) {
      showFatal('L’accélération graphique n’a pas pu démarrer. ' + (error && error.message ? error.message : ''));
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
