import * as THREE from "three";
import { TAU, clamp, mulberry32, terrainHeight } from "./lib.js";

/* ============================================================
   Атмосфера: свои акценты для утра, заката и звёздной ночи
   ============================================================ */

function makeMistTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const rand = mulberry32(31415);
  for (let i = 0; i < 22; i++) {
    const cx = 256 + (rand() - 0.5) * 260;
    const cy = 80 + (rand() - 0.5) * 38;
    const radius = 44 + rand() * 72;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1, 0.26 + rand() * 0.16);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, radius);
    g.addColorStop(0, `rgba(255,255,255,${0.16 + rand() * 0.14})`);
    g.addColorStop(0.5, "rgba(255,255,255,0.08)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.fill();
    ctx.restore();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

function makeStreakTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 32;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(canvas.width, canvas.height);
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const u = x / (canvas.width - 1);
      const v = (y / (canvas.height - 1) - 0.5) * 2;
      const along = Math.pow(u, 2.4) * (1 - 0.35 * Math.pow(Math.max(0, u - 0.82) / 0.18, 2));
      const across = Math.exp(-v * v * 25);
      const head = Math.exp(-Math.pow((u - 0.9) / 0.055, 2) - v * v * 11) * 0.55;
      const alpha = clamp((along * across + head) * 0.95, 0, 1);
      const k = (y * canvas.width + x) * 4;
      image.data[k] = 255;
      image.data[k + 1] = 255;
      image.data[k + 2] = 255;
      image.data[k + 3] = Math.round(alpha * 255);
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

const PARTICLE_VERTEX = [
  "uniform float uTime;",
  "uniform float uPixelRatio;",
  "uniform float uPointScale;",
  "uniform float uBlink;",
  "attribute float aPhase;",
  "attribute float aSize;",
  "attribute float aSpeed;",
  "varying float vPulse;",
  "void main() {",
  "  float t = uTime * aSpeed;",
  "  vec3 p = position;",
  "  p.x += sin(t * 0.51 + aPhase * 6.28318) * 1.15 + sin(t * 0.19 + aPhase * 19.0) * 0.45;",
  "  p.y += sin(t * 0.37 + aPhase * 13.0) * 0.5 + sin(t * 0.13 + aPhase * 7.0) * 0.25;",
  "  p.z += cos(t * 0.47 + aPhase * 9.0) * 1.15 + cos(t * 0.21 + aPhase * 23.0) * 0.45;",
  "  vec4 mvPosition = modelViewMatrix * vec4(p, 1.0);",
  "  gl_Position = projectionMatrix * mvPosition;",
  "  float wave = 0.5 + 0.5 * sin(uTime * aSpeed * 1.35 + aPhase * 53.0);",
  "  float soft = 0.74 + 0.26 * sin(t * 0.83 + aPhase * 21.0);",
  "  float blink = 0.08 + 0.92 * pow(wave, 2.0);",
  "  vPulse = mix(soft, blink, uBlink);",
  "  gl_PointSize = clamp(aSize * uPointScale * uPixelRatio / max(-mvPosition.z, 1.0), 1.0, 30.0 * uPixelRatio);",
  "}"
].join("\n");

const PARTICLE_FRAGMENT = [
  "uniform vec3 uColor;",
  "uniform float uOpacity;",
  "varying float vPulse;",
  "void main() {",
  "  vec2 p = gl_PointCoord - vec2(0.5);",
  "  float d = length(p);",
  "  if (d > 0.5) discard;",
  "  float core = smoothstep(0.5, 0.0, d);",
  "  core = core * core;",
  "  gl_FragColor = vec4(uColor * (0.82 + 0.32 * core), core * vPulse * uOpacity);",
  "  #include <colorspace_fragment>",
  "}"
].join("\n");

function createParticleLayer({ name, count, seed, color, fill, sizeMin, sizeMax, blink, pointScale, pixelRatio }) {
  const rand = mulberry32(seed);
  const positions = new Float32Array(count * 3);
  const phases = new Float32Array(count);
  const sizes = new Float32Array(count);
  const speeds = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const p = fill(rand, i);
    positions[i * 3] = p.x;
    positions[i * 3 + 1] = p.y;
    positions[i * 3 + 2] = p.z;
    phases[i] = rand();
    sizes[i] = sizeMin + rand() * (sizeMax - sizeMin);
    speeds[i] = 0.55 + rand() * 0.9;
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));
  geometry.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute("aSpeed", new THREE.BufferAttribute(speeds, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: pixelRatio },
      uPointScale: { value: pointScale },
      uBlink: { value: blink },
      uOpacity: { value: 0 },
      uColor: { value: color.clone() }
    },
    vertexShader: PARTICLE_VERTEX,
    fragmentShader: PARTICLE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    depthTest: true,
    blending: THREE.AdditiveBlending,
    toneMapped: false,
    fog: false
  });
  const points = new THREE.Points(geometry, material);
  points.name = name;
  points.frustumCulled = false;
  points.renderOrder = 5;
  return points;
}

function randomOnIsland(rand, minR, maxR) {
  const r = Math.sqrt(minR * minR + rand() * (maxR * maxR - minR * minR));
  const a = rand() * TAU;
  return { x: Math.cos(a) * r, z: Math.sin(a) * r, r };
}

const _mistDay = new THREE.Color(0xd8f0ff);
const _mistEvening = new THREE.Color(0xffb29c);
const _mistNight = new THREE.Color(0x9dbaff);
const _mistColor = new THREE.Color();

export function createAtmosphereFX(scene, renderer) {
  const group = new THREE.Group();
  group.name = "Атмосферные эффекты";
  scene.add(group);
  const pixelRatio = renderer.getPixelRatio();

  // Днём — золотистая цветочная пыльца в тёплом воздухе.
  const pollen = createParticleLayer({
    name: "Дневная пыльца",
    count: 115,
    seed: 4411,
    color: new THREE.Color(0xf2bd63),
    fill: (rand) => {
      const p = randomOnIsland(rand, 2, 29);
      return { x: p.x, y: Math.max(terrainHeight(p.x, p.z), 0.4) + 0.8 + rand() * 12, z: p.z };
    },
    sizeMin: 0.18,
    sizeMax: 0.48,
    blink: 0.05,
    pointScale: 930,
    pixelRatio
  });

  // Вечером — низкие золотисто-розовые искры, медленно плывущие над парком.
  const eveningDust = createParticleLayer({
    name: "Вечерние искры",
    count: 100,
    seed: 7731,
    color: new THREE.Color(0xffa758),
    fill: (rand) => {
      const p = randomOnIsland(rand, 3, 27);
      return { x: p.x, y: Math.max(terrainHeight(p.x, p.z), 0.4) + 0.6 + rand() * 7.5, z: p.z };
    },
    sizeMin: 0.24,
    sizeMax: 0.62,
    blink: 0.34,
    pointScale: 980,
    pixelRatio
  });

  // Ночью — светлячки над газонами: тёплые точки с мягким мерцанием.
  const fireflies = createParticleLayer({
    name: "Ночные светлячки",
    count: 110,
    seed: 9187,
    color: new THREE.Color(0xe4ff8a),
    fill: (rand) => {
      const p = randomOnIsland(rand, 5, 29);
      return { x: p.x, y: Math.max(terrainHeight(p.x, p.z), 0.4) + 0.45 + rand() * 3.3, z: p.z };
    },
    sizeMin: 0.32,
    sizeMax: 0.78,
    blink: 0.92,
    pointScale: 920,
    pixelRatio
  });

  group.add(pollen, eveningDust, fireflies);

  // Низкая дымка над водой: днём едва заметная, на закате — розово-золотая, ночью — прохладная.
  const mistTexture = makeMistTexture();
  const mistSprites = [];
  const mistRand = mulberry32(80711);
  const mistCount = 15;
  for (let i = 0; i < mistCount; i++) {
    const material = new THREE.SpriteMaterial({
      map: mistTexture,
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: true,
      toneMapped: false,
      rotation: (mistRand() - 0.5) * 0.12
    });
    const sprite = new THREE.Sprite(material);
    // Полоса тумана лежит с дальней стороны острова и по бокам, не закрывая парк
    // от стартовой камеры. Она остаётся низкой и лёгкой даже при облёте.
    const angle = Math.PI + 0.1 + (i / (mistCount - 1)) * (Math.PI - 0.2) + (mistRand() - 0.5) * 0.18;
    const radius = 47 + mistRand() * 13;
    sprite.position.set(Math.cos(angle) * radius, 2.6 + mistRand() * 2.6, Math.sin(angle) * radius);
    const width = 18 + mistRand() * 14;
    sprite.scale.set(width, width * (0.21 + mistRand() * 0.04), 1);
    sprite.userData.baseOpacity = 0.38 + mistRand() * 0.28;
    sprite.renderOrder = 1;
    mistSprites.push(sprite);
    group.add(sprite);
  }

  // Падающая звезда — редкий ночной гость; направление выбирается относительно текущего взгляда.
  const meteor = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: makeStreakTexture(),
      color: 0xdce9ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false
    })
  );
  meteor.name = "Ночная падающая звезда";
  meteor.visible = false;
  meteor.frustumCulled = false;
  meteor.renderOrder = 2;
  group.add(meteor);
  const meteorRand = mulberry32(26491);
  const meteorFrom = new THREE.Vector3();
  const meteorTo = new THREE.Vector3();
  const meteorHead = new THREE.Vector3();
  const meteorTail = new THREE.Vector3();
  const meteorMid = new THREE.Vector3();
  const meteorDir = new THREE.Vector3();
  const meteorUp = new THREE.Vector3();
  const meteorNormal = new THREE.Vector3();
  const meteorView = new THREE.Vector3();
  const meteorNdc = new THREE.Vector3();
  const meteorBasis = new THREE.Matrix4();
  let meteorActive = false;
  let meteorAge = 0;
  let meteorDuration = 1;
  let meteorCountdown = 3.8;

  function screenToSky(camera, x, y, out) {
    meteorNdc.set((x / window.innerWidth) * 2 - 1, -(y / window.innerHeight) * 2 + 1, 0.5);
    meteorNdc.unproject(camera);
    meteorNdc.sub(camera.position).normalize();
    return out.copy(camera.position).addScaledVector(meteorNdc, 460);
  }

  function startMeteor(camera) {
    if (!camera) return;
    // Точка старта выбирается в свободном от панелей участке неба, чтобы
    // короткий росчерк был виден и не прятался за заголовком.
    const w = window.innerWidth;
    const h = window.innerHeight;
    const sx = w * (0.59 + meteorRand() * 0.09);
    const sy = h * (0.155 + meteorRand() * 0.055);
    const ex = sx - w * (0.085 + meteorRand() * 0.045);
    const ey = sy + h * (0.04 + meteorRand() * 0.035);
    screenToSky(camera, sx, sy, meteorFrom);
    screenToSky(camera, ex, ey, meteorTo);
    meteorAge = 0;
    meteorDuration = 0.82 + meteorRand() * 0.5;
    meteorActive = true;
  }

  function placeMeteor(camera) {
    const progress = clamp(meteorAge / meteorDuration, 0, 1);
    const fade = Math.sin(Math.PI * clamp(progress, 0, 1));
    const tailT = Math.max(0, progress - 0.32);
    meteorHead.lerpVectors(meteorFrom, meteorTo, progress);
    meteorTail.lerpVectors(meteorFrom, meteorTo, tailT);
    meteorMid.addVectors(meteorHead, meteorTail).multiplyScalar(0.5);
    meteorDir.subVectors(meteorHead, meteorTail);
    const length = meteorDir.length();
    if (length < 1e-5) {
      meteor.visible = false;
      return;
    }
    meteorDir.multiplyScalar(1 / length);
    meteorView.subVectors(camera.position, meteorMid).normalize();
    meteorUp.crossVectors(meteorView, meteorDir);
    if (meteorUp.lengthSq() < 1e-6) meteorUp.set(0, 1, 0);
    else meteorUp.normalize();
    meteorNormal.crossVectors(meteorDir, meteorUp).normalize();
    meteorBasis.makeBasis(meteorDir, meteorUp, meteorNormal);
    meteor.position.copy(meteorMid);
    meteor.quaternion.setFromRotationMatrix(meteorBasis);
    meteor.scale.set(length * 1.15, Math.min(12, Math.max(4.5, length * 0.17)), 1);
    meteor.material.opacity = fade * meteor.material.userData.nightWeight * 0.9;
  }

  meteor.material.userData.nightWeight = 0;

  function applyWeights(weights) {
    pollen.material.uniforms.uOpacity.value = weights.day * 0.82;
    eveningDust.material.uniforms.uOpacity.value = weights.evening * 0.92;
    fireflies.material.uniforms.uOpacity.value = weights.night;
    pollen.visible = pollen.material.uniforms.uOpacity.value > 0.002;
    eveningDust.visible = eveningDust.material.uniforms.uOpacity.value > 0.002;
    fireflies.visible = fireflies.material.uniforms.uOpacity.value > 0.002;

    const mistAmount = weights.day * 0.035 + weights.evening * 0.2 + weights.night * 0.18;
    _mistColor.setRGB(
      _mistDay.r * weights.day + _mistEvening.r * weights.evening + _mistNight.r * weights.night,
      _mistDay.g * weights.day + _mistEvening.g * weights.evening + _mistNight.g * weights.night,
      _mistDay.b * weights.day + _mistEvening.b * weights.evening + _mistNight.b * weights.night
    );
    for (const sprite of mistSprites) {
      sprite.material.color.copy(_mistColor);
      sprite.material.opacity = sprite.userData.baseOpacity * mistAmount;
      sprite.visible = sprite.material.opacity > 0.002;
    }
    meteor.material.userData.nightWeight = weights.night;
  }

  function update(dt, time, weights, camera) {
    pollen.material.uniforms.uTime.value = time;
    eveningDust.material.uniforms.uTime.value = time;
    fireflies.material.uniforms.uTime.value = time;
    applyWeights(weights);

    if (meteorActive) {
      meteorAge += dt;
      if (meteorAge >= meteorDuration || weights.night < 0.06 || !camera) {
        meteorActive = false;
        meteor.visible = false;
        meteor.material.opacity = 0;
        if (weights.night > 0.2) meteorCountdown = 5.2 + meteorRand() * 7.5;
      } else {
        meteor.visible = true;
        placeMeteor(camera);
      }
    } else {
      meteor.visible = false;
      if (weights.night > 0.35 && camera) {
        meteorCountdown -= dt;
        if (meteorCountdown <= 0) startMeteor(camera);
      }
    }
  }

  return {
    group,
    layers: { pollen, eveningDust, fireflies, mistSprites, meteor },
    update,
    applyWeights
  };
}
