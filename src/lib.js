import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;
export const UP = new THREE.Vector3(0, 1, 0);

export const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
export const lerp = (a, b, t) => a + (b - a) * t;

export function smoothstep(edge0, edge1, value) {
  const t = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function damp(current, target, lambda, dt) {
  return lerp(current, target, 1 - Math.exp(-lambda * dt));
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ============================================================
   Форма и рельеф острова
   ============================================================ */

export function shoreRadius(theta) {
  return (
    36 +
    3.4 * Math.sin(3 * theta + 0.7) +
    2.4 * Math.sin(5 * theta - 0.3) +
    1.5 * Math.sin(7 * theta + 1.9) +
    0.8 * Math.sin(11 * theta + 0.5)
  );
}

/**
 * Высота поверхности острова в мировых координатах.
 * Уровень моря — y = 0. Внутри острова — пологий луг на высоте ~2,25 м,
 * дальше — золотистый пляж, уходящий под воду.
 */
export function terrainHeight(x, z) {
  const r = Math.hypot(x, z);
  const theta = Math.atan2(z, x);
  const t = r / shoreRadius(theta);
  const landProfile = 2.25 * Math.pow(1 - smoothstep(0.68, 1.0, t), 1.15);
  const seaBed = t > 1 ? -3.8 * smoothstep(1.0, 1.16, t) : 0;
  let h = landProfile + seaBed;
  if (t < 0.9) {
    const fade = 1 - smoothstep(0.5, 0.86, t);
    h +=
      fade *
      (0.085 * Math.sin(x * 0.22 + 1.2) * Math.cos(z * 0.18 - 0.6) +
        0.042 * Math.sin(x * 0.43 + z * 0.31 + 1.4));
  }
  return h;
}

/* ============================================================
   Материалы и геометрия
   ============================================================ */

export const materials = {
  cream: new THREE.MeshStandardMaterial({ color: 0xfff1d2, roughness: 0.72 }),
  creamSoft: new THREE.MeshStandardMaterial({ color: 0xfff8e7, roughness: 0.85 }),
  sand: new THREE.MeshStandardMaterial({ color: 0xf8dba0, roughness: 0.93 }),
  terracotta: new THREE.MeshStandardMaterial({ color: 0xd67653, roughness: 0.79 }),
  coral: new THREE.MeshStandardMaterial({ color: 0xf16658, roughness: 0.56 }),
  coralDark: new THREE.MeshStandardMaterial({ color: 0xc6423b, roughness: 0.62 }),
  yellow: new THREE.MeshStandardMaterial({ color: 0xffc34b, roughness: 0.5 }),
  yellowDeep: new THREE.MeshStandardMaterial({ color: 0xe89b26, roughness: 0.55 }),
  teal: new THREE.MeshStandardMaterial({ color: 0x10a8ad, roughness: 0.48 }),
  tealDeep: new THREE.MeshStandardMaterial({ color: 0x0b6876, roughness: 0.52 }),
  leaf: new THREE.MeshStandardMaterial({ color: 0x4aa852, roughness: 0.84, flatShading: true }),
  leafDark: new THREE.MeshStandardMaterial({ color: 0x2d8549, roughness: 0.86, flatShading: true }),
  trunk: new THREE.MeshStandardMaterial({ color: 0x97714e, roughness: 0.94, flatShading: true }),
  wood: new THREE.MeshStandardMaterial({ color: 0xd5a469, roughness: 0.85 }),
  woodDark: new THREE.MeshStandardMaterial({ color: 0x9e7045, roughness: 0.88 }),
  stone: new THREE.MeshStandardMaterial({ color: 0xc7b9a5, roughness: 0.92, flatShading: true }),
  rock: new THREE.MeshStandardMaterial({ color: 0x7c8e8d, roughness: 0.95, flatShading: true })
};

export const geom = {
  box: new THREE.BoxGeometry(1, 1, 1),
  sphereLow: new THREE.IcosahedronGeometry(1, 2),
  sphereSmooth: new THREE.SphereGeometry(1, 20, 14),
  sphereSmall: new THREE.SphereGeometry(1, 10, 8),
  dodeca: new THREE.DodecahedronGeometry(1, 0),
  // Геометрии общих балок сделаны чуть подробнее: это заметно на близких ракурсах
  // и почти не влияет на общее число треугольников.
  cylinder8: new THREE.CylinderGeometry(1, 1, 1, 12, 1),
  cylinder12: new THREE.CylinderGeometry(1, 1, 1, 20, 1)
};

export function std(color, options = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: 0.64,
    metalness: 0.02,
    ...options
  });
}

export function addMesh(parent, geometry, material, x = 0, y = 0, z = 0, cast = true, receive = true) {
  if (!geometry || geometry.isBufferGeometry !== true) {
    throw new TypeError(`addMesh: ожидалась BufferGeometry, получено ${geometry === undefined ? "undefined" : geometry === null ? "null" : geometry.type || typeof geometry}`);
  }
  if (!geometry.morphAttributes) geometry.morphAttributes = {};
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

export function rounded(w, h, d, r = 0.12, segments = 2) {
  const radius = Math.min(r, Math.min(w, h, d) * 0.48);
  return new RoundedBoxGeometry(w, h, d, segments, radius);
}

export function addRounded(parent, material, w, h, d, r, x = 0, y = 0, z = 0, cast = true, receive = true, segments = 2) {
  return addMesh(parent, rounded(w, h, d, r, segments), material, x, y, z, cast, receive);
}

export function addSphere(parent, material, radius, x = 0, y = 0, z = 0, cast = true, receive = true, detail = 16) {
  const g = new THREE.SphereGeometry(1, detail, Math.max(6, Math.round(detail * 0.7)));
  const mesh = addMesh(parent, g, material, x, y, z, cast, receive);
  mesh.scale.setScalar(radius);
  return mesh;
}

export function addCylinder(parent, material, radiusTop, radiusBottom, height, segments, x = 0, y = 0, z = 0, cast = true, receive = true) {
  return addMesh(parent, new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments), material, x, y, z, cast, receive);
}

const _betweenDir = new THREE.Vector3();
const _betweenMid = new THREE.Vector3();
const _betweenQuat = new THREE.Quaternion();
const _betweenScale = new THREE.Vector3();

/** Матрица цилиндра единичного радиуса и высоты, протянутого от a до b. */
function matrixBetween(a, b, radius, out = new THREE.Matrix4()) {
  _betweenDir.subVectors(b, a);
  const length = _betweenDir.length();
  if (length < 1e-6) return out.identity();
  _betweenMid.addVectors(a, b).multiplyScalar(0.5);
  _betweenQuat.setFromUnitVectors(UP, _betweenDir.multiplyScalar(1 / length));
  _betweenScale.set(radius, length, radius);
  return out.compose(_betweenMid, _betweenQuat, _betweenScale);
}

/** Цилиндр-балка между двумя точками (локальные координаты родителя). */
export function addBeam(parent, a, b, radius, material, radialSegments = 8, cast = true, receive = true) {
  const g = radialSegments === 8 ? geom.cylinder8 : radialSegments === 12 ? geom.cylinder12 : new THREE.CylinderGeometry(1, 1, 1, radialSegments, 1);
  const mesh = new THREE.Mesh(g, material);
  matrixBetween(a, b, radius, mesh.matrix);
  mesh.matrixAutoUpdate = false;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

/** Набор цилиндров-балок одним InstancedMesh. items: [{a,b,r}] */
export function addBeamInstances(parent, items, material, radialSegments = 8, cast = true, receive = true) {
  if (!items.length) return null;
  const g = radialSegments === 8 ? geom.cylinder8 : radialSegments === 12 ? geom.cylinder12 : new THREE.CylinderGeometry(1, 1, 1, radialSegments, 1);
  const mesh = new THREE.InstancedMesh(g, material, items.length);
  const m = new THREE.Matrix4();
  for (let i = 0; i < items.length; i++) {
    matrixBetween(items[i].a, items[i].b, items[i].r, m);
    mesh.setMatrixAt(i, m);
  }
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

const _dummyObject = new THREE.Object3D();
const _dummyQuaternion = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3(1, 1, 1);

/** Набор коробок одним InstancedMesh. items: [{position, quaternion, scale, color?}] */
export function addBoxInstances(parent, items, material, geometry = geom.box, cast = true, receive = true) {
  if (!items.length) return null;
  const mesh = new THREE.InstancedMesh(geometry, material, items.length);
  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    _dummyObject.position.copy(item.position);
    _dummyObject.quaternion.copy(item.quaternion || _dummyQuaternion);
    _dummyObject.scale.copy(item.scale || _dummyScale);
    _dummyObject.updateMatrix();
    mesh.setMatrixAt(i, _dummyObject.matrix);
    if (item.color) mesh.setColorAt(i, item.color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  parent.add(mesh);
  return mesh;
}

/* ============================================================
   Ткани, вывески и процедурные текстуры
   ============================================================ */

const stripeTextures = new Map();

export function stripeTexture(colorA = "#ff7d62", colorB = "#fff2ce", count = 10) {
  const key = `${colorA}|${colorB}|${count}`;
  if (stripeTextures.has(key)) return stripeTextures.get(key);
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = colorB;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const stripeW = canvas.width / count;
  ctx.fillStyle = colorA;
  for (let i = 0; i < count; i += 2) {
    ctx.fillRect(i * stripeW, 0, stripeW + 0.5, canvas.height);
  }
  // едва заметный тканевый градиент
  const shade = ctx.createLinearGradient(0, 0, 0, canvas.height);
  shade.addColorStop(0, "rgba(255,255,255,.15)");
  shade.addColorStop(0.45, "rgba(255,255,255,0)");
  shade.addColorStop(1, "rgba(39,27,18,.12)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 4;
  stripeTextures.set(key, texture);
  return texture;
}

export function signTexture(text, { bg = "#0f6d7c", fg = "#fff4cf", accent = "#ffd26a", sub = "", width = 640, height = 168 } = {}) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, width, height);

  const r = height * 0.28;
  ctx.beginPath();
  ctx.roundRect(4, 4, width - 8, height - 8, r);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = Math.max(4, height * 0.032);
  ctx.strokeStyle = accent;
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(16, 16, width - 32, height - 32, Math.max(8, r - 12));
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255,255,255,.28)";
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const mainY = sub ? height * 0.43 : height * 0.52;
  let fontSize = height * 0.47;
  ctx.font = `900 ${fontSize}px "Arial Black", "Segoe UI Black", "Trebuchet MS", Arial, sans-serif`;
  const maxWidth = width - 82;
  while (ctx.measureText(text).width > maxWidth && fontSize > 24) {
    fontSize -= 3;
    ctx.font = `900 ${fontSize}px "Arial Black", "Segoe UI Black", "Trebuchet MS", Arial, sans-serif`;
  }
  ctx.fillStyle = "rgba(0,0,0,.22)";
  ctx.fillText(text, width / 2, mainY + 4);
  ctx.fillStyle = fg;
  ctx.fillText(text, width / 2, mainY);
  if (sub) {
    ctx.font = `700 ${height * 0.135}px "Segoe UI", "Trebuchet MS", Arial, sans-serif`;
    ctx.fillStyle = accent;
    ctx.fillText(sub, width / 2, height * 0.76);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function makeSignMaterial(texture) {
  return new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    toneMapped: false,
    side: THREE.FrontSide,
    depthWrite: false
  });
}

/**
 * Плоская вывеска. Лицевая сторона смотрит в локальный +Z.
 * Для двусторонней вывески сзади ставится точная копия, повёрнутая на 180°,
 * чтобы текст не зеркалился.
 */
export function addSignPlane(parent, texture, width, height, x = 0, y = 0, z = 0, back = false, rotY = 0) {
  const group = new THREE.Group();
  group.position.set(x, y, z);
  group.rotation.y = rotY;
  const front = new THREE.Mesh(new THREE.PlaneGeometry(width, height), makeSignMaterial(texture));
  front.castShadow = false;
  front.receiveShadow = false;
  front.renderOrder = 3;
  group.add(front);
  if (back) {
    const rear = new THREE.Mesh(new THREE.PlaneGeometry(width, height), makeSignMaterial(texture));
    rear.rotation.y = Math.PI;
    rear.position.z = -0.012;
    rear.renderOrder = 3;
    group.add(rear);
  }
  parent.add(group);
  return group;
}

let entranceTextureCache = null;
export function entranceSignTexture() {
  if (entranceTextureCache) return entranceTextureCache;
  const canvas = document.createElement("canvas");
  canvas.width = 1200;
  canvas.height = 260;
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.beginPath();
  ctx.roundRect(5, 5, canvas.width - 10, canvas.height - 10, 78);
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bg.addColorStop(0, "#128a98");
  bg.addColorStop(1, "#075a6d");
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.lineWidth = 10;
  ctx.strokeStyle = "#ffd46a";
  ctx.stroke();
  ctx.beginPath();
  ctx.roundRect(24, 24, canvas.width - 48, canvas.height - 48, 60);
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(255,244,206,.55)";
  ctx.stroke();

  // маленькие солнышки по краям
  for (const cx of [96, canvas.width - 96]) {
    ctx.save();
    ctx.translate(cx, canvas.height / 2);
    ctx.strokeStyle = "#ffd46a";
    ctx.fillStyle = "#ffd46a";
    ctx.lineWidth = 8;
    ctx.lineCap = "round";
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a) * 43, Math.sin(a) * 43);
      ctx.lineTo(Math.cos(a) * 62, Math.sin(a) * 62);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, TAU);
    ctx.fill();
    ctx.restore();
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const mainText = "СОЛНЕЧНЫЙ ОСТРОВ";
  let mainSize = 112;
  ctx.font = `900 ${mainSize}px "Arial Black", "Segoe UI Black", "Trebuchet MS", Arial, sans-serif`;
  while (ctx.measureText(mainText).width > 850 && mainSize > 54) {
    mainSize -= 2;
    ctx.font = `900 ${mainSize}px "Arial Black", "Segoe UI Black", "Trebuchet MS", Arial, sans-serif`;
  }
  ctx.fillStyle = "rgba(0,31,45,.36)";
  ctx.fillText(mainText, canvas.width / 2, 114);
  ctx.fillStyle = "#fff3c7";
  ctx.fillText(mainText, canvas.width / 2, 107);
  ctx.font = '700 32px "Segoe UI", "Trebuchet MS", Arial, sans-serif';
  ctx.fillStyle = "#ffd46a";
  ctx.fillText("Т Р О П И Ч Е С К И Й   П А Р К   Р А З В Л Е Ч Е Н И Й", canvas.width / 2, 205);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  entranceTextureCache = texture;
  return texture;
}

let pathTextureCache = null;
function pathTexture() {
  if (pathTextureCache) return pathTextureCache;
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 768;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#c99368";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  const palette = ["#ffe3b4", "#f9d39c", "#ffdba9", "#f5cb94", "#ffe8bf"];
  const tileW = 128;
  const tileH = 96;
  let seed = 13;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let row = -1; row < canvas.height / tileH + 1; row++) {
    const offset = row % 2 === 0 ? 0 : -tileW / 2;
    for (let col = -1; col < canvas.width / tileW + 1; col++) {
      const x = col * tileW + offset + 4 + rand() * 3;
      const y = row * tileH + 4 + rand() * 3;
      const w = tileW - 8 - rand() * 5;
      const h = tileH - 8 - rand() * 4;
      ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, 17 + rand() * 4);
      ctx.fill();
      ctx.strokeStyle = "rgba(255,244,217,.42)";
      ctx.lineWidth = 3;
      ctx.stroke();
      // лёгкий блик сверху
      ctx.fillStyle = "rgba(255,255,255,.12)";
      ctx.beginPath();
      ctx.roundRect(x + 9, y + 7, w - 18, h * 0.28, 9);
      ctx.fill();
    }
  }
  // тёплые крапинки, чтобы плитка не выглядела плоской
  for (let i = 0; i < 700; i++) {
    ctx.fillStyle = `rgba(113,68,43,${0.03 + rand() * 0.06})`;
    ctx.beginPath();
    ctx.arc(rand() * canvas.width, rand() * canvas.height, 1 + rand() * 2.4, 0, TAU);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  pathTextureCache = texture;
  return texture;
}

let mosaicTextureCache = null;
export function mosaicTexture() {
  if (mosaicTextureCache) return mosaicTextureCache;
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const c = size / 2;
  ctx.fillStyle = "#f8e5bd";
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.translate(c, c);
  // солнечные лучи
  const rays = 24;
  for (let i = 0; i < rays; i++) {
    const a0 = (i / rays) * TAU;
    const a1 = ((i + 0.62) / rays) * TAU;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a0) * 222, Math.sin(a0) * 222);
    ctx.lineTo(Math.cos(a0) * 416, Math.sin(a0) * 416);
    ctx.lineTo(Math.cos(a1) * 416, Math.sin(a1) * 416);
    ctx.lineTo(Math.cos(a1) * 222, Math.sin(a1) * 222);
    ctx.closePath();
    ctx.fillStyle = i % 2 === 0 ? "#f4a24d" : "#ffd16c";
    ctx.fill();
  }

  // центральные кольца
  const rings = [
    [426, 446, "#f7e3ba"],
    [414, 426, "#e26d4f"],
    [396, 408, "#178f9c"],
    [206, 230, "#178f9c"],
    [158, 206, "#f8e5bd"],
    [136, 158, "#e26d4f"],
    [58, 136, "#14818e"],
    [0, 58, "#f6be44"]
  ];
  for (const [r0, r1, color] of rings) {
    ctx.beginPath();
    ctx.arc(0, 0, r1, 0, TAU);
    ctx.arc(0, 0, r0, 0, TAU, true);
    ctx.fillStyle = color;
    ctx.fill();
  }

  // ромбики и точки на центральном кольце
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * TAU + 0.1;
    ctx.save();
    ctx.rotate(a);
    ctx.translate(315, 0);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = i % 2 === 0 ? "#0e7c8a" : "#fff2ca";
    ctx.fillRect(-21, -21, 42, 42);
    ctx.restore();
  }
  for (let i = 0; i < 48; i++) {
    const a = (i / 48) * TAU;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 436, Math.sin(a) * 436, 5.5, 0, TAU);
    ctx.fillStyle = "#ffe5a8";
    ctx.fill();
  }
  ctx.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  mosaicTextureCache = texture;
  return texture;
}

let carouselFloorTextureCache = null;
export function carouselFloorTexture() {
  if (carouselFloorTextureCache) return carouselFloorTextureCache;
  const size = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const c = size / 2;
  ctx.fillStyle = "#f8e7c0";
  ctx.fillRect(0, 0, size, size);
  ctx.save();
  ctx.translate(c, c);
  const wedges = 20;
  const colors = ["#f9d16c", "#fbe8bc", "#f17a62", "#fbe8bc", "#21a2a7", "#fbe8bc"];
  for (let i = 0; i < wedges; i++) {
    const a0 = (i / wedges) * TAU;
    const a1 = ((i + 1) / wedges) * TAU;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 494, a0, a1);
    ctx.closePath();
    ctx.fillStyle = colors[i % colors.length];
    ctx.fill();
  }
  for (const [r, w, col] of [[498, 14, "#0d7180"], [475, 10, "#fff8e8"], [175, 24, "#0d7180"], [148, 10, "#ffd166"]]) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, TAU);
    ctx.strokeStyle = col;
    ctx.lineWidth = w;
    ctx.stroke();
  }
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * TAU + 0.14;
    ctx.beginPath();
    ctx.arc(Math.cos(a) * 250, Math.sin(a) * 250, 10, 0, TAU);
    ctx.fillStyle = i % 2 ? "#fff4d0" : "#0e7684";
    ctx.fill();
  }
  ctx.restore();
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  carouselFloorTextureCache = texture;
  return texture;
}

const cloudTextureCache = [];
export function cloudTexture(variant = 0) {
  if (cloudTextureCache[variant]) return cloudTextureCache[variant];
  const canvas = document.createElement("canvas");
  canvas.width = 640;
  canvas.height = 320;
  const ctx = canvas.getContext("2d");
  const rand = mulberry32(412 + variant * 79);
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  const blob = (x, y, rx, ry, c0, c1, c2) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(-rx * 0.15, -rx * 0.18, rx * 0.15, 0, 0, rx);
    g.addColorStop(0, c0);
    g.addColorStop(0.62, c1);
    g.addColorStop(1, c2);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, TAU);
    ctx.fill();
    ctx.restore();
  };

  // мягкая голубоватая подложка-тень
  for (let i = 0; i < 8; i++) {
    const x = 100 + i * 57 + (rand() - 0.5) * 26;
    const y = 200 + (rand() - 0.5) * 22;
    blob(x, y, 82 + rand() * 36, 32 + rand() * 10, "rgba(143,200,226,.34)", "rgba(143,200,226,.18)", "rgba(143,200,226,0)");
  }
  // пышные белые вершины
  for (let i = 0; i < 11; i++) {
    const t = i / 10;
    const x = 90 + t * 460 + (rand() - 0.5) * 35;
    const dome = Math.sin(t * Math.PI);
    const y = 184 - dome * (60 + rand() * 45);
    const r = 48 + dome * 50 + rand() * 20;
    blob(x, y, r, r * (0.8 + rand() * 0.18), "rgba(255,255,250,.98)", "rgba(255,253,244,.86)", "rgba(255,253,244,0)");
  }
  for (let i = 0; i < 8; i++) {
    const x = 130 + i * 54 + (rand() - 0.5) * 30;
    const y = 178 + (rand() - 0.5) * 22;
    const r = 46 + rand() * 28;
    blob(x, y, r, r * 0.72, "rgba(255,255,252,.92)", "rgba(255,252,241,.72)", "rgba(255,252,241,0)");
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  cloudTextureCache[variant] = texture;
  return texture;
}

let surfaceNoiseTextureCache = null;

/**
 * Бесшовная зернистая карта рельефа для земли и покрытий. Это не цвет:
 * она используется только как bumpMap, поэтому не переводится в sRGB.
 */
export function surfaceNoiseTexture() {
  if (surfaceNoiseTextureCache) return surfaceNoiseTextureCache;
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  const image = ctx.createImageData(size, size);
  const rand = mulberry32(7351);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * TAU;
      const v = (y / size) * TAU;
      // Сумма периодических волн замыкается на краях, поэтому карта бесшовна.
      const broad =
        0.5 +
        0.19 * Math.sin(u * 2 + Math.sin(v * 3) * 1.2) +
        0.15 * Math.sin(v * 4 - Math.sin(u) * 1.5) +
        0.11 * Math.cos(u * 3 + v * 2);
      const grain = (rand() - 0.5) * 0.38 + (rand() - 0.5) * 0.16;
      const value = clamp(broad + grain, 0, 1) * 255;
      const k = (y * size + x) * 4;
      image.data[k] = value;
      image.data[k + 1] = value;
      image.data[k + 2] = value;
      image.data[k + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  surfaceNoiseTextureCache = texture;
  return texture;
}

/* ============================================================
   Геометрия листа пальмы
   ============================================================ */

export function createFrondGeometry() {
  const segments = 20;
  const columns = 5;
  const positions = [];
  const indices = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const w = 0.005 + 0.12 * Math.pow(Math.sin(Math.PI * Math.pow(t, 0.72)), 0.9);
    const yCenter = 0.03 - 0.34 * t * t + 0.075 * t;
    const lift = 0.06 * Math.sin(Math.PI * t);
    for (let j = 0; j < columns; j++) {
      const q = (j / (columns - 1)) * 2 - 1;
      // Поперечное сечение плавно изгибается от жилки к приподнятым краям.
      positions.push(t, yCenter + lift * Math.pow(Math.abs(q), 1.55), q * w);
    }
    if (i < segments) {
      for (let j = 0; j < columns - 1; j++) {
        const a = i * columns + j;
        const b = (i + 1) * columns + j;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

/* ============================================================
   Лента-дорожка, повторяющая рельеф
   ============================================================ */

const _ribbonSide = new THREE.Vector3();

function createRibbonGeometry(pointsXZ, width, yLift = 0.06, vScale = 4.0, segmentsPerMeter = 0.72) {
  const curve = new THREE.CatmullRomCurve3(
    pointsXZ.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    "centripetal"
  );
  const length = curve.getLength();
  const steps = Math.max(12, Math.ceil(length * segmentsPerMeter));
  const positions = [];
  const uvs = [];
  const indices = [];
  let distance = 0;
  let prev = null;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    _ribbonSide.set(-tangent.z, 0, tangent.x).normalize();
    if (prev) distance += p.distanceTo(prev);
    prev = p.clone();
    for (const sign of [-1, 1]) {
      const x = p.x + _ribbonSide.x * width * 0.5 * sign;
      const z = p.z + _ribbonSide.z * width * 0.5 * sign;
      positions.push(x, terrainHeight(x, z) + yLift, z);
      uvs.push(sign < 0 ? 0 : 1, distance / vScale);
    }
    if (i < steps) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return { geometry: g, curve, length };
}

export function createPathRibbon(pointsXZ, width = 2.6, { yLift = 0.085, vScale = 4.0 } = {}) {
  const group = new THREE.Group();
  group.name = "Дорожка";

  const borderMat = new THREE.MeshStandardMaterial({ color: 0xc98e62, roughness: 0.96 });
  const border = new THREE.Mesh(createRibbonGeometry(pointsXZ, width + 0.42, yLift - 0.035, vScale).geometry, borderMat);
  border.receiveShadow = true;
  group.add(border);

  const pathMap = pathTexture();
  const mainMat = new THREE.MeshStandardMaterial({
    map: pathMap,
    bumpMap: pathMap,
    bumpScale: 0.045,
    roughness: 0.88,
    metalness: 0,
    envMapIntensity: 0.65,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1
  });
  const surface = new THREE.Mesh(createRibbonGeometry(pointsXZ, width, yLift, vScale).geometry, mainMat);
  surface.receiveShadow = true;
  group.add(surface);

  return { group, curve: new THREE.CatmullRomCurve3(pointsXZ.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, "centripetal") };
}

/* ============================================================
   Статическая пакетная склейка
   ============================================================ */

/**
 * Склеивает все обычные однотонные непрозрачные стандартные материалы внутри
 * группы в несколько больших мешей с вершинными цветами. Это резко уменьшает
 * число draw call, не меняя внешний вид и сохраняя локальные трансформации
 * группы. Динамические узлы помечаются userData.noBatch = true и не трогаются.
 */
export function batchStaticGroup(group) {
  if (!group || group.userData?.noBatch) return group;
  group.updateWorldMatrix(true, true);
  const inverseGroup = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map();
  const originals = [];
  const relative = new THREE.Matrix4();

  const isBucketMaterial = (material) => {
    if (!material || Array.isArray(material)) return false;
    if (!material.isMeshStandardMaterial || material.isMeshPhysicalMaterial) return false;
    if (material.map || material.alphaMap || material.bumpMap || material.normalMap || material.roughnessMap || material.metalnessMap || material.emissiveMap) return false;
    if (material.transparent || material.opacity < 0.999 || material.side !== THREE.FrontSide || material.depthWrite === false) return false;
    if (material.vertexColors) return false;
    if (material.emissive && material.emissive.r + material.emissive.g + material.emissive.b > 0.002) return false;
    if (material.polygonOffset) return false;
    return true;
  };

  const visit = (object) => {
    if (object !== group && object.userData?.noBatch) return;
    if (object.isMesh && !object.isInstancedMesh && !object.isSkinnedMesh) {
      if (!isBucketMaterial(object.material)) return;
      const material = object.material;
      const bucketKey = `${material.flatShading ? "flat" : "smooth"}|${material.metalness >= 0.28 ? "metal" : material.roughness >= 0.68 ? "matte" : "paint"}`;
      if (!buckets.has(bucketKey)) {
        const metallic = material.metalness >= 0.28;
        buckets.set(bucketKey, {
          geometries: [],
          castShadow: false,
          receiveShadow: false,
          flatShading: Boolean(material.flatShading),
          roughness: metallic ? 0.25 : material.roughness >= 0.68 ? 0.83 : 0.4,
          metalness: metallic ? 0.58 : material.metalness >= 0.16 ? 0.18 : 0.02,
          // Общая интенсивность карты отражений невысокая, чтобы не выбеливать
          // матовые поверхности. Металлам даём более сильный локальный отклик.
          envMapIntensity: metallic ? 4.0 : 0.9
        });
      }
      const bucket = buckets.get(bucketKey);
      relative.multiplyMatrices(inverseGroup, object.matrixWorld);
      let geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
      geometry.applyMatrix4(relative);
      for (const name of Object.keys(geometry.attributes)) {
        if (name !== "position" && name !== "normal") geometry.deleteAttribute(name);
      }
      if (!geometry.attributes.normal) geometry.computeVertexNormals();
      const count = geometry.attributes.position.count;
      const colors = new Float32Array(count * 3);
      const color = material.color;
      for (let i = 0; i < count; i++) {
        colors[i * 3] = color.r;
        colors[i * 3 + 1] = color.g;
        colors[i * 3 + 2] = color.b;
      }
      geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
      geometry.morphAttributes = {};
      geometry.clearGroups();
      bucket.geometries.push(geometry);
      bucket.castShadow ||= object.castShadow;
      bucket.receiveShadow ||= object.receiveShadow;
      originals.push(object);
      return;
    }
    for (const child of [...object.children]) visit(child);
  };

  for (const child of [...group.children]) visit(child);
  if (!originals.length) return group;

  for (const object of originals) {
    if (object.parent) object.parent.remove(object);
  }

  for (const [key, bucket] of buckets) {
    const merged = bucket.geometries.length === 1 ? bucket.geometries[0] : mergeGeometries(bucket.geometries, false);
    if (!merged) continue;
    const material = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: bucket.roughness,
      metalness: bucket.metalness,
      flatShading: bucket.flatShading,
      envMapIntensity: bucket.envMapIntensity
    });
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = `Батч: ${key}`;
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    mesh.userData.isStaticBatch = true;
    group.add(mesh);
  }
  return group;
}
