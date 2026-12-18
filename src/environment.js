import * as THREE from "three";
import {
  TAU,
  DEG,
  lerp,
  clamp,
  smoothstep,
  shoreRadius,
  terrainHeight,
  cloudTexture,
  surfaceNoiseTexture,
  createPathRibbon
} from "./lib.js";

/* ============================================================
   Дорожки парка (координаты в плане x, z)
   ============================================================ */

export const PATH_DEFINITIONS = {
  main: {
    width: 2.6,
    points: [
      [0.2, 32.6], [0.3, 29.2], [0.62, 26.0], [1.25, 22.6], [2.2, 19.1],
      [2.75, 15.7], [2.92, 12.4], [2.85, 8.8], [2.8, 6.6]
    ]
  },
  east: {
    width: 2.42,
    points: [
      [7.65, 8.75], [8.8, 10.6], [9.45, 12.7], [9.9, 14.8], [10.55, 16.9],
      [11.35, 19.0], [11.62, 21.25], [11.05, 23.5], [9.65, 25.65], [7.55, 27.35],
      [5.15, 28.25], [2.65, 28.45], [0.72, 28.0]
    ]
  },
  west: {
    width: 2.4,
    points: [
      [-0.2, 10.05], [-1.6, 12.4], [-3.0, 15.3], [-5.15, 17.55], [-7.8, 19.35],
      [-10.45, 20.65], [-12.7, 21.6], [-15.3, 21.95], [-17.75, 22.25], [-19.75, 23.5],
      [-21.0, 25.1]
    ]
  },
  wheel: {
    width: 2.35,
    points: [
      [6.85, 3.55], [9.15, 2.4], [11.35, 1.42], [13.25, 0.25], [14.72, -1.18]
    ]
  },
  carousel: {
    width: 2.2,
    points: [
      [-0.78, 9.15], [-1.95, 9.95], [-3.2, 10.65], [-3.75, 10.92]
    ]
  },
  tentTeal: {
    width: 2.15,
    points: [
      [12.75, 0.12], [14.95, 1.0], [16.8, 2.55], [18.05, 4.4], [18.95, 6.05]
    ]
  },
  tentSouth: {
    width: 2.1,
    points: [
      [19.55, 10.25], [18.75, 11.8], [17.6, 13.65], [16.25, 15.6],
      [14.85, 17.45], [13.75, 19.2], [12.45, 20.65]
    ]
  }
};

/* ============================================================
   Небо, солнце и океан
   ============================================================ */

const SUN_POSITION = new THREE.Vector3(-52, 62, 38);
const SUN_DIRECTION = SUN_POSITION.clone().normalize();
const HORIZON_COLOR = 0xc5ecff;

function buildSky(scene) {
  const uniforms = {
    uSunDir: { value: SUN_DIRECTION.clone() },
    uHorizon: { value: new THREE.Color(0xc4edff) },
    uMid: { value: new THREE.Color(0x65c9ff) },
    uZenith: { value: new THREE.Color(0x2079dd) },
    uWarm: { value: new THREE.Color(0xffd28e) },
    uSunColor: { value: new THREE.Color(0xfff2c0) },
    uBodyCos: { value: 0.99976 },
    uStars: { value: 0 },
    uTime: { value: 0 }
  };

  const sky = new THREE.Mesh(
    new THREE.SphereGeometry(1400, 48, 28),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      vertexShader: [
        "varying vec3 vDir;",
        "void main() {",
        "  vDir = normalize(position);",
        "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
        "}"
      ].join("\n"),
      fragmentShader: [
        "uniform vec3 uSunDir, uHorizon, uMid, uZenith, uWarm, uSunColor;",
        "uniform float uBodyCos, uStars, uTime;",
        "varying vec3 vDir;",
        "float hash21(vec2 p) {",
        "  p = fract(p * vec2(123.34, 456.21));",
        "  p += dot(p, p + 45.32);",
        "  return fract(p.x * p.y);",
        "}",
        "void main() {",
        "  vec3 dir = normalize(vDir);",
        "  float h = clamp(dir.y, 0.0, 1.0);",
        "  vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.11, h));",
        "  col = mix(col, uZenith, smoothstep(0.055, 0.40, h));",
        "  if (uStars > 0.001) {",
        "    vec2 uv = vec2(atan(dir.z, dir.x) / 6.2831853, asin(clamp(dir.y, -1.0, 1.0)) / 3.14159265);",
        "    vec2 grid = uv * vec2(260.0, 160.0);",
        "    vec2 cell = floor(grid);",
        "    vec2 f = fract(grid);",
        "    float rnd = hash21(cell + 13.7);",
        "    vec2 off = vec2(hash21(cell + 3.1), hash21(cell + 9.7)) * 0.7 + 0.15;",
        "    float star = step(0.90, rnd) * smoothstep(0.072, 0.0, length(f - off));",
        "    star *= 0.72 + 0.28 * sin(uTime * 1.8 + rnd * 80.0);",
        "    col += vec3(0.82, 0.90, 1.0) * star * uStars * smoothstep(0.015, 0.16, h);",
        "    // Млечный Путь: очень мягкая светящаяся полоса и звёздная пыль.",
        "    float milkyBand = exp(-pow((dir.y - 0.42 + 0.13 * sin(dir.x * 3.1 + dir.z * 2.4)) / 0.15, 2.0));",
        "    float milkyNoise = 0.5 + 0.5 * sin(dir.x * 43.0 + sin(dir.z * 27.0) * 2.6) * sin(dir.z * 37.0 + sin(dir.x * 31.0) * 2.2);",
        "    float milky = milkyBand * (0.38 + 0.62 * milkyNoise) * smoothstep(0.45, 1.0, uStars);",
        "    col += vec3(0.11, 0.15, 0.31) * milky * 0.52;",
        "  }",
        "  float sd = max(dot(dir, normalize(uSunDir)), 0.0);",
        "  col += uWarm * pow(sd, 5.0) * 0.17;",
        "  col += uSunColor * pow(sd, 64.0) * 0.36;",
        "  col += uSunColor * smoothstep(uBodyCos - 0.00012, uBodyCos + 0.00005, sd) * 1.8;",
        "  gl_FragColor = vec4(col, 1.0);",
        "  #include <colorspace_fragment>",
        "}"
      ].join("\n")
    })
  );
  sky.name = "Небо";
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  scene.add(sky);
  return { sky, uniforms };
}

const OCEAN_COMMON = /* glsl */ `
  float shoreR(float theta) {
    return 36.0 + 3.4 * sin(3.0 * theta + 0.7) + 2.4 * sin(5.0 * theta - 0.3)
               + 1.5 * sin(7.0 * theta + 1.9) + 0.8 * sin(11.0 * theta + 0.5);
  }
  float shoreFactor(vec2 p) {
    return length(p) / shoreR(atan(p.y, p.x));
  }
  float waveHeight(vec2 p, float t) {
    float h = 0.0;
    h += sin(dot(p, vec2(0.055, 0.030)) + t * 0.90) * 0.38;
    h += sin(dot(p, vec2(-0.080, 0.065)) + t * 1.25 + 1.1) * 0.20;
    h += sin(dot(p, vec2(0.140, -0.090)) + t * 1.65 + 0.4) * 0.075;
    h += sin(dot(p, vec2(-0.230, 0.190)) + t * 2.10 + 2.2) * 0.040;
    return h;
  }
  void addWaveGrad(vec2 p, float t, vec2 k, float amp, float omega, float phase, inout float dx, inout float dz) {
    float ph = dot(p, k) + t * omega + phase;
    float c = cos(ph) * amp;
    dx += c * k.x;
    dz += c * k.y;
  }
  vec3 waveNormal(vec2 p, float t) {
    float dx = 0.0;
    float dz = 0.0;
    addWaveGrad(p, t, vec2(0.055, 0.030), 0.38, 0.90, 0.0, dx, dz);
    addWaveGrad(p, t, vec2(-0.080, 0.065), 0.20, 1.25, 1.1, dx, dz);
    addWaveGrad(p, t, vec2(0.140, -0.090), 0.075, 1.65, 0.4, dx, dz);
    addWaveGrad(p, t, vec2(-0.230, 0.190), 0.040, 2.10, 2.2, dx, dz);
    // мелкая зыбь, заметная в основном по бликам
    addWaveGrad(p, t, vec2(0.61, 0.27), 0.016, 2.75, 0.3, dx, dz);
    addWaveGrad(p, t, vec2(-0.35, 0.72), 0.012, 3.25, 1.7, dx, dz);
    addWaveGrad(p, t, vec2(0.91, -0.58), 0.008, 3.85, 2.4, dx, dz);
    return normalize(vec3(-dx, 1.0, -dz));
  }
`;

function buildOcean(scene) {
  const uniforms = {
    uTime: { value: 0 },
    uSunDir: { value: SUN_DIRECTION.clone() },
    uDeep: { value: new THREE.Color(0x07538f) },
    uMid: { value: new THREE.Color(0x0b89b5) },
    uShallow: { value: new THREE.Color(0x31d8cf) },
    uSkyHorizon: { value: new THREE.Color(0xc5ecff) },
    uSkyZenith: { value: new THREE.Color(0x4bb8f8) },
    uSunColor: { value: new THREE.Color(0xfff0c7) },
    uFog: { value: new THREE.Color(HORIZON_COLOR) },
    uGlitter: { value: 1 },
    uBioluminescence: { value: 0 }
  };

  const geometry = new THREE.PlaneGeometry(1100, 1100, 160, 160);
  geometry.rotateX(-Math.PI / 2);

  const material = new THREE.ShaderMaterial({
    uniforms,
    fog: false,
    toneMapped: false,
    vertexShader: [
      "uniform float uTime;",
      "varying vec3 vWorldPos;",
      OCEAN_COMMON,
      "void main() {",
      "  vec3 p = position;",
      "  float sf = shoreFactor(p.xz);",
      "  float damp = 0.16 + 0.84 * smoothstep(1.02, 1.24, sf);",
      "  p.y += waveHeight(p.xz, uTime) * damp;",
      "  vec4 wp = modelMatrix * vec4(p, 1.0);",
      "  vWorldPos = wp.xyz;",
      "  gl_Position = projectionMatrix * viewMatrix * wp;",
      "}"
    ].join("\n"),
    fragmentShader: [
      "uniform float uTime;",
      "uniform vec3 uSunDir, uDeep, uMid, uShallow, uSkyHorizon, uSkyZenith, uSunColor, uFog;",
      "uniform float uGlitter, uBioluminescence;",
      "varying vec3 vWorldPos;",
      OCEAN_COMMON,
      "void main() {",
      "  vec2 p = vWorldPos.xz;",
      "  vec3 N = waveNormal(p, uTime);",
      "  vec3 V = normalize(cameraPosition - vWorldPos);",
      "  float nv = max(dot(N, V), 0.0);",
      "  float fresnel = pow(1.0 - nv, 4.0);",
      "  float sf = shoreFactor(p);",
      "  float theta = atan(p.y, p.x);",
      "  float shallowMix = 1.0 - smoothstep(1.025, 1.46, sf);",
      "  vec3 base = mix(uDeep, uMid, smoothstep(1.12, 1.85, sf));",
      "  base = mix(base, uShallow, shallowMix * 0.96);",
      "  float shoalGlow = smoothstep(1.005, 1.07, sf) * (1.0 - smoothstep(1.09, 1.36, sf));",
      "  base += vec3(0.035, 0.13, 0.10) * shoalGlow;",
      "  float wh = waveHeight(p, uTime);",
      "  float crestTone = smoothstep(-0.30, 0.55, wh);",
      "  base *= 0.86 + 0.29 * crestTone;",
      "  float swell = 0.5 + 0.5 * sin(dot(p, vec2(0.06, 0.11)) + uTime * 0.62 + sin(p.y * 0.045) * 1.7);",
      "  base += vec3(0.022, 0.065, 0.060) * swell * 0.45;",
      "  float ndl = max(dot(N, normalize(vec3(-0.35, 0.85, 0.40))), 0.0);",
      "  base *= 0.84 + 0.26 * ndl;",
      "  vec3 R = reflect(-V, N);",
      "  R.y = abs(R.y) + 0.015;",
      "  R = normalize(R);",
      "  vec3 skyCol = mix(uSkyHorizon, uSkyZenith, smoothstep(0.03, 0.82, R.y));",
      "  vec3 col = mix(base, skyCol, clamp(fresnel * 0.92, 0.0, 0.74));",
      "  vec3 sd = normalize(uSunDir);",
      "  float sunDot = max(dot(R, sd), 0.0);",
      "  col += uSunColor * (pow(sunDot, 230.0) * 1.45 + pow(sunDot, 22.0) * 0.07);",
      "  // Подробная солнечная/лунная дорожка: мелкие подвижные блики на зыби.",
      "  float micro = sin(p.x * 2.8 + uTime * 1.8 + sin(p.y * 1.3 + uTime * 0.55) * 2.1) * sin(p.y * 5.9 - uTime * 1.45 + sin(p.x * 2.2) * 1.7);",
      "  float broken = smoothstep(-0.32, 0.7, micro);",
      "  col += uSunColor * pow(sunDot, 480.0) * (0.16 + 0.84 * broken) * uGlitter * 3.1;",
      "  col += uSunColor * pow(sunDot, 36.0) * (0.45 + 0.55 * broken) * uGlitter * 0.055;",
      "  // пенистый прибой у песчаного берега",
      "  float waves = 0.58 + 0.42 * sin(sf * 115.0 - uTime * 1.05 + sin(theta * 17.0) * 1.5);",
      "  float foamBand = smoothstep(1.085, 1.018, sf) * (1.0 - smoothstep(0.997, 1.004, sf));",
      "  float foam = foamBand * waves * 0.8;",
      "  foam += smoothstep(1.038, 1.002, sf) * 0.38;",
      "  float crest = smoothstep(0.43, 0.68, wh) * (1.0 - smoothstep(1.16, 1.36, sf));",
      "  foam += crest * 0.11;",
      "  float crestBreak = smoothstep(-0.12, 0.30, 0.17 * sin(p.x * 0.31 + p.y * 0.17 + uTime * 0.8) + 0.11 * sin(p.x * 0.13 - p.y * 0.23 - uTime * 0.55));",
      "  float crestFoam = smoothstep(0.26, 0.60, wh) * crestBreak * (1.0 - smoothstep(1.18, 1.55, sf));",
      "  foam += crestFoam * 0.34;",
      "  col = mix(col, vec3(0.90, 0.985, 0.98), clamp(foam, 0.0, 0.9));",
      "  // Ночной планктон: бирюзовые искры только в прибое и на гребнях волн.",
      "  float bioWave = smoothstep(0.25, 0.92, 0.5 + 0.5 * sin(p.x * 1.9 + uTime * 0.72 + sin(p.y * 1.4 - uTime * 0.32) * 2.0));",
      "  float bioSpark = smoothstep(0.86, 0.99, 0.5 + 0.5 * sin(p.x * 5.3 + uTime * 1.2) * sin(p.y * 4.7 - uTime * 0.8 + p.x * 0.5));",
      "  float bioGlow = foam * (0.22 + 0.78 * bioWave) * 0.82 + crestFoam * 0.34 + crest * bioSpark * 0.52;",
      "  col += vec3(0.055, 0.52, 0.42) * uBioluminescence * bioGlow;",
      "  // дымка у горизонта",
      "  float dist = distance(cameraPosition, vWorldPos);",
      "  float fogF = smoothstep(135.0, 440.0, dist);",
      "  col = mix(col, uFog, fogF);",
      "  float dither = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);",
      "  col += (dither - 0.5) / 255.0;",
      "  gl_FragColor = vec4(col, 1.0);",
      "  #include <colorspace_fragment>",
      "}"
    ].join("\n")
  });

  const ocean = new THREE.Mesh(geometry, material);
  ocean.name = "Океан";
  ocean.frustumCulled = false;
  scene.add(ocean);
  return { ocean, uniforms };
}

function buildClouds(scene) {
  const group = new THREE.Group();
  group.name = "Облака";
  const layout = [
    { az: -68, dist: 322, y: 51, w: 140, h: 62, v: 1, opacity: 0.94 },
    { az: -50, dist: 342, y: 37, w: 116, h: 50, v: 2, opacity: 0.9 },
    { az: -30, dist: 356, y: 54, w: 112, h: 50, v: 0, opacity: 0.93 },
    { az: -16, dist: 342, y: 60, w: 128, h: 55, v: 1, opacity: 0.96 },
    { az: -4, dist: 332, y: 71, w: 96, h: 42, v: 2, opacity: 0.9 },
    { az: 40, dist: 318, y: 80, w: 108, h: 47, v: 1, opacity: 0.9 },
    { az: 82, dist: 330, y: 56, w: 124, h: 54, v: 0, opacity: 0.95 },
    { az: 121, dist: 345, y: 74, w: 104, h: 46, v: 2, opacity: 0.88 },
    { az: 163, dist: 335, y: 64, w: 126, h: 55, v: 1, opacity: 0.92 },
    { az: -104, dist: 318, y: 55, w: 104, h: 47, v: 2, opacity: 0.93 },
    { az: -141, dist: 332, y: 72, w: 116, h: 52, v: 0, opacity: 0.9 }
  ];
  layout.forEach((c, index) => {
    const material = new THREE.SpriteMaterial({
      map: cloudTexture(c.v),
      transparent: true,
      opacity: c.opacity,
      depthWrite: false,
      depthTest: true,
      fog: false,
      toneMapped: false
    });
    const sprite = new THREE.Sprite(material);
    const az = c.az * DEG;
    sprite.position.set(Math.sin(az) * c.dist, c.y, -Math.cos(az) * c.dist);
    sprite.scale.set(c.w, c.h, 1);
    sprite.userData.baseOpacity = c.opacity;
    sprite.renderOrder = -2 + (index % 2);
    group.add(sprite);
  });
  scene.add(group);
  return group;
}

/* ============================================================
   Остров: рельеф с вершинными цветами
   ============================================================ */

function buildTerrain(scene) {
  const radial = 48;
  const angular = 192;
  const maxT = 1.165;
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];

  const grassDeep = new THREE.Color(0x358d4d);
  const grassMid = new THREE.Color(0x58b355);
  const grassLight = new THREE.Color(0x95d75e);
  const sandLight = new THREE.Color(0xffe9b2);
  const sandGold = new THREE.Color(0xf5d08b);
  const wetSand = new THREE.Color(0xc9a973);
  const seaBed = new THREE.Color(0x238d88);

  for (let i = 0; i <= radial; i++) {
    const t = (i / radial) * maxT;
    for (let j = 0; j < angular; j++) {
      const theta = (j / angular) * TAU;
      const r = t * shoreRadius(theta);
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      const y = terrainHeight(x, z);
      positions.push(x, y, z);
      uvs.push(x * 0.085, z * 0.085);

      const n1 = clamp(
        0.5 +
          0.28 * Math.sin(x * 0.26 + 1.3) * Math.cos(z * 0.21 - 0.4) +
          0.15 * Math.sin(x * 0.49 + z * 0.37 + 0.9) +
          0.1 * Math.cos(x * 0.13 - z * 0.31 + 2.0),
        0,
        1
      );
      const n2 = clamp(0.5 + 0.34 * Math.sin(x * 0.21 + z * 0.17 + 1.7) + 0.12 * Math.sin(x * 0.61 - z * 0.43), 0, 1);
      const grass = grassDeep
        .clone()
        .lerp(grassMid, smoothstep(0.08, 0.56, n1))
        .lerp(grassLight, smoothstep(0.56, 1.0, n1));
      const sand = sandGold.clone().lerp(sandLight, smoothstep(0.15, 0.85, n2));
      const color = grass.lerp(sand, smoothstep(0.765, 0.87, t));
      color.lerp(wetSand, smoothstep(0.935, 1.0, t) * 0.68);
      if (t > 1.0) color.lerp(seaBed, smoothstep(1.0, 1.06, t) * 0.82);
      colors.push(color.r, color.g, color.b);
    }
  }

  for (let i = 0; i < radial; i++) {
    for (let j = 0; j < angular; j++) {
      const j1 = (j + 1) % angular;
      const a = i * angular + j;
      const b = i * angular + j1;
      const c = (i + 1) * angular + j;
      const d = (i + 1) * angular + j1;
      indices.push(a, b, c, b, d, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.94,
    metalness: 0,
    bumpMap: surfaceNoiseTexture(),
    bumpScale: 0.24,
    envMapIntensity: 0.42
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "Остров";
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

/* ============================================================
   Карта отражённого света для материалов (Image-based lighting)
   ============================================================ */

function buildEnvironmentMap(renderer) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d");

  // Верх — небо, середина — освещённый горизонт, низ — тёплая земля.
  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, "#3e8fe1");
  gradient.addColorStop(0.3, "#7bc5ff");
  gradient.addColorStop(0.47, "#e5f5ff");
  gradient.addColorStop(0.515, "#fff2d0");
  gradient.addColorStop(0.56, "#aec68f");
  gradient.addColorStop(0.76, "#5f8765");
  gradient.addColorStop(1, "#4a3a2d");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Мягкое тёплое окно солнца и светлые облачные полосы дают материалам
  // живые блики, не требуя ни одной внешней текстуры.
  const sunGlow = ctx.createRadialGradient(118, 78, 0, 118, 78, 104);
  sunGlow.addColorStop(0, "rgba(255,249,224,1)");
  sunGlow.addColorStop(0.16, "rgba(255,242,196,0.94)");
  sunGlow.addColorStop(0.48, "rgba(255,216,156,0.34)");
  sunGlow.addColorStop(1, "rgba(255,216,156,0)");
  ctx.fillStyle = sunGlow;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  for (const [cx, cy, rx, ry, alpha] of [
    [330, 72, 82, 16, 0.34],
    [438, 91, 58, 11, 0.23],
    [234, 58, 42, 9, 0.2],
    [30, 104, 58, 12, 0.22]
  ]) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, ry / rx);
    const cloud = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    cloud.addColorStop(0, `rgba(255,255,248,${alpha})`);
    cloud.addColorStop(1, "rgba(255,255,248,0)");
    ctx.fillStyle = cloud;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  const equirect = new THREE.CanvasTexture(canvas);
  equirect.mapping = THREE.EquirectangularReflectionMapping;
  equirect.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromEquirectangular(equirect);
  equirect.dispose();
  pmrem.dispose();
  return target.texture;
}

/* ============================================================
   Сборка окружения
   ============================================================ */

export function createEnvironment(scene, renderer) {
  scene.fog = new THREE.Fog(HORIZON_COLOR, 115, 450);
  scene.environment = buildEnvironmentMap(renderer);
  scene.environmentIntensity = 0.12;

  const hemisphere = new THREE.HemisphereLight(0xd7f2ff, 0xffbd7d, 1.35);
  scene.add(hemisphere);

  const sun = new THREE.DirectionalLight(0xffd5a0, 3.15);
  sun.name = "Тёплое солнце";
  sun.position.copy(SUN_POSITION);
  sun.target.position.set(0, 2.5, 0);
  sun.castShadow = true;
  const compactScreen = Math.min(window.innerWidth, window.innerHeight) < 700;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -43;
  sun.shadow.camera.right = 43;
  sun.shadow.camera.top = 43;
  sun.shadow.camera.bottom = -43;
  sun.shadow.camera.near = 15;
  sun.shadow.camera.far = 172;
  sun.shadow.bias = -0.00008;
  sun.shadow.normalBias = 0.026;
  sun.shadow.radius = compactScreen ? 3.2 : 3.6;
  sun.shadow.blurSamples = compactScreen ? 10 : 12;
  scene.add(sun.target);
  scene.add(sun);

  const fill = new THREE.DirectionalLight(0xa7ddff, 0.52);
  fill.position.set(36, 28, 48);
  fill.target.position.set(0, 5, 0);
  scene.add(fill.target);
  scene.add(fill);

  // Мягкий контровой свет отделяет силуэты от моря и неба.
  const rim = new THREE.DirectionalLight(0x9fd9ff, 0.36);
  rim.name = "Контровой свет";
  rim.position.set(38, 24, -40);
  rim.target.position.set(0, 4.5, 0);
  scene.add(rim.target);
  scene.add(rim);

  const sky = buildSky(scene);
  const ocean = buildOcean(scene);
  const clouds = buildClouds(scene);
  const terrain = buildTerrain(scene);

  // Дорожки
  const paths = {};
  const pathSamples = [];
  for (const [name, def] of Object.entries(PATH_DEFINITIONS)) {
    const built = createPathRibbon(def.points, def.width, { yLift: 0.085, vScale: 4.1 });
    built.group.name = `Дорожка: ${name}`;
    scene.add(built.group);
    paths[name] = built;
    const half = def.width * 0.5 + 0.42;
    const samples = Math.ceil(built.curve.getLength() * 2.2);
    for (let i = 0; i <= samples; i++) {
      const p = built.curve.getPointAt(i / samples);
      pathSamples.push({ x: p.x, z: p.z, r: half });
    }
  }

  let time = 0;
  function update(dt) {
    time += dt;
    sky.uniforms.uTime.value = time;
    ocean.uniforms.uTime.value = time;
  }

  return {
    sun,
    sunDirection: SUN_DIRECTION.clone(),
    hemisphere,
    fill,
    rim,
    environmentMap: scene.environment,
    sky: sky.sky,
    skyUniforms: sky.uniforms,
    ocean: ocean.ocean,
    oceanUniforms: ocean.uniforms,
    clouds,
    terrain,
    paths,
    pathSamples,
    update
  };
}
