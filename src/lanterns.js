import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  clamp,
  lerp,
  terrainHeight,
  std,
  addMesh,
  addRounded,
  addSphere,
  addCylinder,
  addBoxInstances
} from "./lib.js";

/* ============================================================
   Реестр фонариков: единое включение/выключение и учёт режима суток
   ============================================================ */

export const lanternRegistry = {
  basicMaterials: new Map(),
  emissiveMaterials: new Set(),
  halos: new Set(),
  pointLights: new Set()
};

/** Цветной «стеклянный» светильник на MeshBasicMaterial (без карты): днём/вечером/ночью яркость меняется. */
export function registerBasicBulbMaterial(material, { offColor = 0x2c3038, day = 0.84, evening = 1.0, night = 1.0 } = {}) {
  if (!lanternRegistry.basicMaterials.has(material)) {
    lanternRegistry.basicMaterials.set(material, {
      material,
      onColor: material.color.clone(),
      offColor: new THREE.Color(offColor),
      day,
      evening,
      night
    });
  }
  return material;
}

/** Лампочка/абажур на MeshStandardMaterial с собственным излучением. */
export function registerEmissiveBulbMaterial(material, { day = 0.78, evening = 1.9, night = 2.4, off = 0.012 } = {}) {
  if (!lanternRegistry.emissiveMaterials.has(material)) {
    lanternRegistry.emissiveMaterials.add({ material, day, evening, night, off });
  }
  return material;
}

/** Мягкое гало (спрайт, Points или аддитивный меш): управляет прозрачностью и видимостью. */
export function registerHaloMaterial(material, { day = 0.3, evening = 0.9, night = 1.0 } = {}) {
  if (!lanternRegistry.halos.has(material)) {
    lanternRegistry.halos.add({
      material,
      baseOpacity: material.opacity,
      day,
      evening,
      night
    });
  }
  return material;
}

/** Тёплый точечный источник у фонарей (не отбрасывает тени). */
function registerPointLight(light, { day = 0.04, evening = 0.86, night = 1.0 } = {}) {
  light.castShadow = false;
  light.intensity = 0;
  if (!lanternRegistry.pointLights.has(light)) {
    lanternRegistry.pointLights.add({
      light,
      baseIntensity: 0,
      day,
      evening,
      night,
      configured: false
    });
  }
  return light;
}

function addConfiguredPointLight(parent, x, y, z, color, baseIntensity, distance, levels = {}) {
  const light = new THREE.PointLight(color, 0, distance, 2);
  light.position.set(x, y, z);
  parent.add(light);
  registerPointLight(light, levels);
  const rec = [...lanternRegistry.pointLights].find((r) => r.light === light);
  rec.baseIntensity = baseIntensity;
  rec.configured = true;
  return light;
}

const _colorA = new THREE.Color();

/**
 * Применяет состояние ко всем зарегистрированным фонарям.
 * weights — доли режимов {day, evening, night}; lightsAmount — плавная яркость 0…1.
 */
export function applyLanternState(weights, lightsAmount) {
  const amount = clamp(lightsAmount, 0, 1);
  for (const rec of lanternRegistry.basicMaterials.values()) {
    const brightness = weights.day * rec.day + weights.evening * rec.evening + weights.night * rec.night;
    _colorA.copy(rec.onColor).multiplyScalar(brightness * amount);
    rec.material.color.copy(rec.offColor).lerp(_colorA, amount);
  }
  for (const rec of lanternRegistry.emissiveMaterials) {
    const level = weights.day * rec.day + weights.evening * rec.evening + weights.night * rec.night;
    rec.material.emissiveIntensity = lerp(rec.off, level, amount);
  }
  for (const rec of lanternRegistry.halos) {
    const factor = weights.day * rec.day + weights.evening * rec.evening + weights.night * rec.night;
    rec.material.opacity = rec.baseOpacity * factor * amount;
    rec.material.visible = rec.material.opacity > 0.0015;
  }
  for (const rec of lanternRegistry.pointLights) {
    if (!rec.configured) continue;
    const factor = weights.day * rec.day + weights.evening * rec.evening + weights.night * rec.night;
    rec.light.intensity = rec.baseIntensity * factor * amount;
  }
}

/* ============================================================
   Вспомогательные материалы и геометрия
   ============================================================ */

function makeGlowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,0.95)");
  g.addColorStop(0.18, "rgba(255,255,255,0.78)");
  g.addColorStop(0.42, "rgba(255,255,255,0.32)");
  g.addColorStop(0.72, "rgba(255,255,255,0.08)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}

function mergeColored(group, material, castShadow = true, receiveShadow = true) {
  group.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const geometries = [];
  const old = [];
  const relative = new THREE.Matrix4();
  group.traverse((object) => {
    if (!object.isMesh || object.isInstancedMesh) return;
    old.push(object);
    let g = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
    relative.multiplyMatrices(inverse, object.matrixWorld);
    g.applyMatrix4(relative);
    for (const name of Object.keys(g.attributes)) {
      if (name !== "position" && name !== "normal") g.deleteAttribute(name);
    }
    if (!g.attributes.normal) g.computeVertexNormals();
    const count = g.attributes.position.count;
    const colors = new Float32Array(count * 3);
    const c = object.material.color;
    for (let i = 0; i < count; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;
    }
    g.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    g.morphAttributes = {};
    g.clearGroups();
    geometries.push(g);
  });
  for (const object of old) if (object.parent) object.parent.remove(object);
  const merged = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.frustumCulled = false;
  group.add(mesh);
  return mesh;
}

function mainPathXAtZ(z) {
  const pts = [
    [0.2, 32.6], [0.3, 29.2], [0.62, 26.0], [1.25, 22.6], [2.2, 19.1],
    [2.75, 15.7], [2.92, 12.4], [2.85, 8.8], [2.8, 6.6]
  ];
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, z0] = pts[i];
    const [x1, z1] = pts[i + 1];
    if ((z <= z0 && z >= z1) || (z >= z0 && z <= z1)) {
      const t = (z - z0) / (z1 - z0);
      return x0 + (x1 - x0) * t;
    }
  }
  return 2.8;
}

/* ============================================================
   Новые фонарики: гирлянды, бумажные фонари, садовые фонари,
   светящиеся шары и тики-факелы
   ============================================================ */

export function createLanterns(scene, environment) {
  const group = new THREE.Group();
  group.name = "Фонарики";
  scene.add(group);

  const glowTexture = makeGlowTexture();
  const sharedBodyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.63,
    metalness: 0.1
  });

  const paperMats = new Map();
  const glassMats = new Map();
  const orbMats = new Map();

  function getPaperMat(hex) {
    if (paperMats.has(hex)) return paperMats.get(hex);
    const m = new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: 0.4,
      roughness: 0.64,
      metalness: 0.02
    });
    registerEmissiveBulbMaterial(m, { day: 0.4, evening: 1.65, night: 2.35, off: 0.018 });
    paperMats.set(hex, m);
    return m;
  }

  function getGlassMat(hex) {
    if (glassMats.has(hex)) return glassMats.get(hex);
    const m = new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: 0.3,
      roughness: 0.25,
      metalness: 0.08
    });
    registerEmissiveBulbMaterial(m, { day: 0.2, evening: 1.6, night: 2.25, off: 0.01 });
    glassMats.set(hex, m);
    return m;
  }

  function getOrbMat(hex) {
    if (orbMats.has(hex)) return orbMats.get(hex);
    const m = new THREE.MeshStandardMaterial({
      color: hex,
      emissive: hex,
      emissiveIntensity: 0.35,
      roughness: 0.24,
      metalness: 0.06
    });
    registerEmissiveBulbMaterial(m, { day: 0.22, evening: 1.8, night: 2.55, off: 0.012 });
    orbMats.set(hex, m);
    return m;
  }

  function addGlowSprite(parent, x, y, z, color, size, opacity, levels = {}) {
    const mat = new THREE.SpriteMaterial({
      map: glowTexture,
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      toneMapped: false
    });
    registerHaloMaterial(mat, levels);
    const sprite = new THREE.Sprite(mat);
    sprite.position.set(x, y, z);
    sprite.scale.set(size, size, 1);
    parent.add(sprite);
    return sprite;
  }

  // общие цвета для декора
  const gold = std(0xe7ad49, { roughness: 0.36, metalness: 0.44 });
  const darkMetal = std(0x1a444e, { roughness: 0.55, metalness: 0.16 });
  const cream = std(0xfff0cc, { roughness: 0.62 });
  const coral = std(0xf0705c, { roughness: 0.6 });
  const aqua = std(0x24b6b1, { roughness: 0.55 });
  const wood = std(0x95653e, { roughness: 0.84 });
  const woodDark = std(0x6f4a31, { roughness: 0.86 });
  const stone = std(0xd7c7a8, { roughness: 0.92, flatShading: true });

  const swayers = [];
  const orbPulses = [];
  const flameFlickers = [];

  /* ---------- 1. Бумажные фонарики на гирляндах площади ---------- */

  const plazaCx = 2.8;
  const plazaCz = 6.1;
  const postAngles = [-2.25, -1.25, 1.15, 2.95];
  const postTops = postAngles.map((a) => {
    const x = plazaCx + Math.cos(a) * 5.43;
    const z = plazaCz + Math.sin(a) * 5.43;
    return new THREE.Vector3(x, terrainHeight(x, z) + 4.45, z);
  });
  const lanternHangPairs = [
    { ia: 0, ib: 1, sag: 0.5, color: 0xffcb5c, phase: 0.3 },
    { ia: 1, ib: 2, sag: 0.62, color: 0xff7161, phase: 1.5 },
    { ia: 2, ib: 3, sag: 0.54, color: 0x31c7bd, phase: 2.7 },
    { ia: 3, ib: 0, sag: 0.52, color: 0xff8cb0, phase: 3.8 },
    { ia: 0, ib: 1, sag: 0.5, color: 0xffa34f, phase: 4.1, t: 0.27 },
    { ia: 0, ib: 1, sag: 0.5, color: 0x8edcff, phase: 5.3, t: 0.73 },
    { ia: 1, ib: 2, sag: 0.62, color: 0xffd45e, phase: 6.1, t: 0.27 },
    { ia: 1, ib: 2, sag: 0.62, color: 0xbd8fff, phase: 7.4, t: 0.73 },
    { ia: 2, ib: 3, sag: 0.54, color: 0xff94b6, phase: 8.2, t: 0.27 },
    { ia: 2, ib: 3, sag: 0.54, color: 0xffd06a, phase: 9.3, t: 0.73 },
    { ia: 3, ib: 0, sag: 0.52, color: 0x55ddbf, phase: 10.2, t: 0.27 },
    { ia: 3, ib: 0, sag: 0.52, color: 0xff986a, phase: 11.1, t: 0.73 }
  ];
  let paperCount = 0;
  for (const item of lanternHangPairs) {
    const a = postTops[item.ia];
    const b = postTops[item.ib];
    const ctrl = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    ctrl.y = (a.y + b.y) * 0.5 - item.sag * 2;
    const wire = new THREE.QuadraticBezierCurve3(a.clone(), ctrl, b.clone());
    const anchor = wire.getPointAt(item.t ?? 0.5);
    const lantern = new THREE.Group();
    lantern.position.copy(anchor);
    group.add(lantern);

    const radius = 0.285;
    const height = 0.56;
    const drop = 0.34;
    const centerY = -drop - height / 2;
    const parts = new THREE.Group();
    lantern.add(parts);
    addCylinder(parts, woodDark, 0.012, 0.012, drop + 0.025, 6, 0, -(drop + 0.025) / 2, 0, false, false);
    addCylinder(parts, gold, 0.092, 0.125, 0.06, 14, 0, centerY + height / 2 + 0.01, 0, true, true);
    addCylinder(parts, gold, 0.125, 0.09, 0.06, 14, 0, centerY - height / 2 - 0.01, 0, true, true);
    for (const yOff of [-height * 0.21, height * 0.2]) {
      const rib = addMesh(parts, new THREE.TorusGeometry(radius * Math.cos((yOff / (height / 2)) * Math.PI * 0.5) + 0.004, 0.012, 4, 24), darkMetal, 0, centerY + yOff, 0, false, false);
      rib.rotation.x = Math.PI / 2;
    }
    addCylinder(parts, coral, 0.018, 0.026, 0.17, 6, 0, centerY - height / 2 - 0.125, 0, false, false);
    addSphere(parts, gold, 0.036, 0, centerY - height / 2 - 0.215, 0, false, false, 8);
    mergeColored(parts, sharedBodyMat, false, true);

    const shade = addMesh(
      lantern,
      new THREE.SphereGeometry(1, 20, 14),
      getPaperMat(item.color),
      0,
      centerY,
      0,
      true,
      true
    );
    shade.scale.set(radius, height / 2, radius);
    addGlowSprite(lantern, 0, centerY, 0, item.color, radius * 5.1, 0.34, { day: 0.15, evening: 0.9, night: 1.0 });
    swayers.push({ group: lantern, phase: item.phase, amp: 0.046 });
    paperCount++;
  }

  /* ---------- 2. Гирлянды лампочек над главной аллеей ---------- */

  const stringDefs = [
    { z: 27.0, half: 2.34, sag: 0.52, count: 11, phase: 0.2 },
    { z: 22.4, half: 2.32, sag: 0.48, count: 11, phase: 1.4 },
    { z: 13.5, half: 2.3, sag: 0.5, count: 11, phase: 2.7 },
    { z: 18.0, half: 1.38, sag: 0.42, count: 9, phase: 1.9 }
  ];
  const poleParts = new THREE.Group();
  group.add(poleParts);
  const wirePositions = [];
  const stringBulbItems = [];
  const stringGlowPositions = [];
  const stringGlowColors = [];
  const stringBulbColors = [0xfff1b7, 0xffd27c, 0xffb36a, 0xffe8a3];
  const stringEndPoints = [];

  for (const def of stringDefs) {
    const cx = mainPathXAtZ(def.z);
    const leftX = cx - def.half;
    const rightX = cx + def.half;
    const lg = terrainHeight(leftX, def.z);
    const rg = terrainHeight(rightX, def.z);
    const leftTop = new THREE.Vector3(leftX, lg + 3.72, def.z);
    const rightTop = new THREE.Vector3(rightX, rg + 3.72, def.z);
    stringEndPoints.push({ leftTop, rightTop, lg, rg });
    // столбики гирлянды
    for (const [px, pz, gy] of [[leftX, def.z, lg], [rightX, def.z, rg]]) {
      addCylinder(poleParts, stone, 0.23, 0.3, 0.2, 10, px, gy + 0.09, pz);
      addCylinder(poleParts, wood, 0.065, 0.095, 3.56, 10, px, gy + 1.98, pz);
      addCylinder(poleParts, cream, 0.098, 0.105, 0.09, 10, px, gy + 1.35, pz);
      addCylinder(poleParts, coral, 0.098, 0.103, 0.08, 10, px, gy + 2.42, pz);
      addCylinder(poleParts, aqua, 0.103, 0.108, 0.075, 10, px, gy + 3.23, pz);
      addSphere(poleParts, gold, 0.125, px, gy + 3.88, pz, true, true, 12);
    }
    const ctrl = new THREE.Vector3().addVectors(leftTop, rightTop).multiplyScalar(0.5);
    ctrl.y = (leftTop.y + rightTop.y) * 0.5 - def.sag * 2;
    const curve = new THREE.QuadraticBezierCurve3(leftTop, ctrl, rightTop);
    // проволока
    const samples = 32;
    let prev = curve.getPointAt(0);
    for (let i = 1; i <= samples; i++) {
      const p = curve.getPointAt(i / samples);
      wirePositions.push(prev.x, prev.y, prev.z, p.x, p.y, p.z);
      prev = p;
    }
    for (let i = 0; i < def.count; i++) {
      const t = 0.075 + (i / (def.count - 1)) * 0.85;
      const p = curve.getPointAt(t);
      const color = new THREE.Color(stringBulbColors[(i + Math.round(def.phase * 10)) % stringBulbColors.length]);
      stringBulbItems.push({
        position: new THREE.Vector3(p.x, p.y - 0.092, p.z),
        quaternion: new THREE.Quaternion(),
        scale: new THREE.Vector3(0.084, 0.084, 0.084),
        color
      });
      stringGlowPositions.push(p.x, p.y - 0.08, p.z);
      stringGlowColors.push(color.r, color.g, color.b);
    }
    // один тёплый точечный светильник на середину гирлянды
    const mid = curve.getPointAt(0.5);
    addConfiguredPointLight(group, mid.x, mid.y - 0.38, mid.z, 0xffc16a, 23, 8.5, { day: 0.04, evening: 0.86, night: 1.0 });
  }
  mergeColored(poleParts, sharedBodyMat, true, true);

  // проволока одной LineSegments
  {
    const wireGeo = new THREE.BufferGeometry();
    wireGeo.setAttribute("position", new THREE.Float32BufferAttribute(wirePositions, 3));
    const wireMat = new THREE.LineBasicMaterial({ color: 0x55473b, transparent: true, opacity: 0.82 });
    group.add(new THREE.LineSegments(wireGeo, wireMat));
  }
  // лампочки гирлянд — один InstancedMesh
  {
    const bulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
    registerBasicBulbMaterial(bulbMat, { day: 0.8, evening: 1.0, night: 1.0 });
    addBoxInstances(group, stringBulbItems, bulbMat, new THREE.SphereGeometry(1, 9, 7), false, false);
  }
  // мягкое гало всех лампочек — одна Points-система
  {
    const glowGeo = new THREE.BufferGeometry();
    glowGeo.setAttribute("position", new THREE.Float32BufferAttribute(stringGlowPositions, 3));
    glowGeo.setAttribute("color", new THREE.Float32BufferAttribute(stringGlowColors, 3));
    const glowMat = new THREE.PointsMaterial({
      map: glowTexture,
      size: 0.62,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.8,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
      vertexColors: true
    });
    registerHaloMaterial(glowMat, { day: 0.2, evening: 0.82, night: 1.0 });
    const points = new THREE.Points(glowGeo, glowMat);
    points.frustumCulled = false;
    group.add(points);
  }

  /* ---------- 3. Садовые фонарики на газонах ---------- */

  const gardenDefs = [
    { x: 8.1, z: 14.9, color: 0xffd36e, phase: 0.3 },
    { x: -8.5, z: 22.1, color: 0x70e1d2, phase: 1.1 },
    { x: -2.9, z: 18.0, color: 0xff9a70, phase: 2.0 },
    { x: 8.1, z: 0.2, color: 0xffd36e, phase: 2.9 },
    { x: 7.9, z: 23.4, color: 0xb4e86a, phase: 3.8 },
    { x: 4.6, z: 25.6, color: 0xffa4c0, phase: 4.4 },
    { x: -18.0, z: 22.4, color: 0xffd36e, phase: 5.2 },
    { x: 12.5, z: 24.2, color: 0x70e1d2, phase: 6.0 },
    { x: 17.8, z: 17.2, color: 0xff9a70, phase: 6.8 },
    { x: 26.6, z: 13.2, color: 0xffd36e, phase: 7.5 },
    { x: -22.8, z: 8.0, color: 0xb4e86a, phase: 8.1 },
    { x: -19.5, z: -4.0, color: 0xffd36e, phase: 8.8 },
    { x: -7.5, z: -17.5, color: 0x70e1d2, phase: 9.5 },
    { x: 7.0, z: -18.0, color: 0xffa4c0, phase: 10.2 },
    { x: 20.0, z: -16.0, color: 0xffd36e, phase: 10.9 },
    { x: 27.0, z: -6.0, color: 0x70e1d2, phase: 11.6 },
    { x: 10.5, z: 6.7, color: 0xffd36e, phase: 12.3 }
  ];
  for (const def of gardenDefs) {
    const gy = terrainHeight(def.x, def.z);
    const g = new THREE.Group();
    g.position.set(def.x, gy, def.z);
    g.rotation.y = def.phase * 1.4;
    group.add(g);
    const parts = new THREE.Group();
    g.add(parts);
    addCylinder(parts, stone, 0.22, 0.27, 0.16, 10, 0, 0.08, 0);
    addCylinder(parts, darkMetal, 0.05, 0.075, 1.02, 10, 0, 0.66, 0);
    addCylinder(parts, darkMetal, 0.2, 0.22, 0.06, 8, 0, 1.15, 0);
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        addRounded(parts, darkMetal, 0.04, 0.38, 0.04, 0.012, sx * 0.148, 1.35, sz * 0.148);
      }
    }
    addRounded(parts, darkMetal, 0.35, 0.065, 0.35, 0.025, 0, 1.545, 0);
    const roof = addMesh(parts, new THREE.ConeGeometry(0.3, 0.23, 4), darkMetal, 0, 1.69, 0);
    roof.rotation.y = Math.PI / 4;
    addSphere(parts, gold, 0.056, 0, 1.835, 0, true, true, 10);
    mergeColored(parts, sharedBodyMat, true, true);

    addRounded(g, getGlassMat(def.color), 0.285, 0.345, 0.285, 0.045, 0, 1.35, 0);
    addGlowSprite(g, 0, 1.35, 0, def.color, 1.02, 0.36, { day: 0.16, evening: 0.9, night: 1.0 });
  }

  /* ---------- 4. Светящиеся шары в траве ---------- */

  const orbDefs = [
    { x: -1.3, z: 16.6, color: 0xffbf55, phase: 0.4 },
    { x: 5.6, z: 21.4, color: 0xff7f9d, phase: 1.7 },
    { x: 15.1, z: 9.4, color: 0x54d9d5, phase: 3.1 },
    { x: -2.8, z: 24.5, color: 0xb4e963, phase: 4.6 },
    { x: -12.3, z: 23.0, color: 0xffbf55, phase: 5.4 },
    { x: 17.4, z: 23.6, color: 0x54d9d5, phase: 6.2 },
    { x: -24.5, z: 6.0, color: 0xff7f9d, phase: 7.0 },
    { x: 24.5, z: -15.0, color: 0xb4e963, phase: 7.8 }
  ];
  for (const def of orbDefs) {
    const gy = terrainHeight(def.x, def.z);
    const g = new THREE.Group();
    g.position.set(def.x, gy, def.z);
    group.add(g);
    const parts = new THREE.Group();
    g.add(parts);
    addCylinder(parts, stone, 0.22, 0.27, 0.14, 12, 0, 0.07, 0);
    addCylinder(parts, darkMetal, 0.055, 0.085, 0.42, 10, 0, 0.34, 0);
    addCylinder(parts, gold, 0.075, 0.12, 0.06, 12, 0, 0.59, 0);
    const band = addMesh(parts, new THREE.TorusGeometry(0.267, 0.025, 6, 24), darkMetal, 0, 0.77, 0, false, false);
    band.rotation.x = Math.PI / 2;
    mergeColored(parts, sharedBodyMat, true, true);

    const orb = addMesh(g, new THREE.SphereGeometry(0.26, 20, 14), getOrbMat(def.color), 0, 0.77, 0, true, true);
    const halo = addGlowSprite(g, 0, 0.77, 0, def.color, 1.45, 0.42, { day: 0.16, evening: 0.9, night: 1.0 });
    orbPulses.push({ orb, halo, phase: def.phase, haloSize: 1.45 });
  }

  /* ---------- 5. Тики-факелы ---------- */

  const tikiDefs = [
    { x: -4.1, z: 33.1, lean: 0.045, phase: 0.4 },
    { x: 4.35, z: 33.1, lean: -0.05, phase: 1.5 },
    { x: -12.4, z: 27.6, lean: 0.07, phase: 2.6 },
    { x: 18.6, z: 23.4, lean: -0.06, phase: 3.8 },
    { x: -22.5, z: 25.0, lean: 0.05, phase: 4.6 },
    { x: -27.0, z: 12.0, lean: -0.04, phase: 5.5 },
    { x: -13.5, z: -23.0, lean: 0.06, phase: 6.4 },
    { x: 2.0, z: -27.0, lean: -0.05, phase: 7.2 },
    { x: 17.0, z: -21.5, lean: 0.04, phase: 8.0 },
    { x: 27.3, z: 5.0, lean: -0.05, phase: 8.8 },
    { x: 25.8, z: 18.0, lean: 0.04, phase: 9.6 }
  ];
  const flameMat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false });
  registerBasicBulbMaterial(flameMat, { day: 0.92, evening: 1.0, night: 1.0 });
  // общая форма пламени из двух капель (inner/outer), соберём один раз и будем клонировать
  let flameGeometry = null;
  function getFlameGeometry() {
    if (flameGeometry) return flameGeometry;
    const outer = new THREE.SphereGeometry(1, 10, 8).toNonIndexed();
    const p = outer.attributes.position;
    const colors = new Float32Array(p.count * 3);
    const cOuter = new THREE.Color(0xff7a2e);
    for (let i = 0; i < p.count; i++) {
      // вытягиваем верхушку капли
      const y = p.getY(i);
      const k = y > 0 ? 1 + y * 0.9 : 1;
      p.setXYZ(i, p.getX(i) * 0.115 * (1 - Math.max(0, y) * 0.25), y * 0.24 * k + 0.18, p.getZ(i) * 0.115 * (1 - Math.max(0, y) * 0.25));
      colors[i * 3] = cOuter.r;
      colors[i * 3 + 1] = cOuter.g;
      colors[i * 3 + 2] = cOuter.b;
    }
    const inner = new THREE.SphereGeometry(1, 8, 6).toNonIndexed();
    const ip = inner.attributes.position;
    const cInner = new THREE.Color(0xffe886);
    const extra = ip.count;
    for (let i = 0; i < extra; i++) {
      const y = ip.getY(i);
      const k = y > 0 ? 1 + y * 0.9 : 1;
      ip.setXYZ(i, ip.getX(i) * 0.06, y * 0.135 * k + 0.145, ip.getZ(i) * 0.06);
    }
    const merged = new THREE.BufferGeometry();
    const pos = new Float32Array(p.count * 3 + extra * 3);
    pos.set(p.array, 0);
    pos.set(ip.array, p.count * 3);
    const cols = new Float32Array(pos.length);
    cols.set(colors, 0);
    for (let i = 0; i < extra; i++) {
      cols[(p.count + i) * 3] = cInner.r;
      cols[(p.count + i) * 3 + 1] = cInner.g;
      cols[(p.count + i) * 3 + 2] = cInner.b;
    }
    merged.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    merged.setAttribute("color", new THREE.BufferAttribute(cols, 3));
    merged.computeVertexNormals();
    flameGeometry = merged;
    return merged;
  }

  let tikiCount = 0;
  for (const def of tikiDefs) {
    const gy = terrainHeight(def.x, def.z);
    const g = new THREE.Group();
    g.position.set(def.x, gy, def.z);
    g.rotation.z = def.lean;
    group.add(g);
    const parts = new THREE.Group();
    g.add(parts);
    addCylinder(parts, stone, 0.18, 0.23, 0.13, 8, 0, 0.065, 0);
    addCylinder(parts, wood, 0.055, 0.075, 1.55, 8, 0, 0.84, 0);
    addCylinder(parts, cream, 0.08, 0.086, 0.07, 8, 0, 0.55, 0);
    addCylinder(parts, coral, 0.082, 0.086, 0.065, 8, 0, 1.0, 0);
    addCylinder(parts, aqua, 0.082, 0.086, 0.065, 8, 0, 1.36, 0);
    addCylinder(parts, woodDark, 0.15, 0.07, 0.27, 12, 0, 1.7, 0);
    addCylinder(parts, gold, 0.16, 0.155, 0.045, 12, 0, 1.83, 0);
    mergeColored(parts, sharedBodyMat, true, true);

    const flame = new THREE.Mesh(getFlameGeometry(), flameMat);
    flame.position.y = 1.84;
    flame.castShadow = false;
    g.add(flame);
    const halo = addGlowSprite(g, 0, 2.06, 0, 0xffa04b, 1.06, 0.42, { day: 0.15, evening: 0.86, night: 1.0 });
    flameFlickers.push({ flame, halo, haloSize: 1.06, phase: def.phase });
    tikiCount++;
  }

  /* ---------- тёплые точечные источники для ключевых зон ---------- */

  const plazaY = terrainHeight(plazaCx, plazaCz) + 0.135;
  addConfiguredPointLight(group, plazaCx - 2.9, plazaY + 3.05, plazaCz + 1.0, 0xffc16a, 54, 13.5, { day: 0.045, evening: 0.85, night: 1.0 });
  addConfiguredPointLight(group, plazaCx + 2.9, plazaY + 3.2, plazaCz - 0.8, 0xffb15c, 50, 13.5, { day: 0.045, evening: 0.85, night: 1.0 });

  const wheelGy = terrainHeight(15.6, -4.6);
  addConfiguredPointLight(group, 14.0, wheelGy + 4.6, -1.0, 0xffcf7e, 42, 11.5, { day: 0.04, evening: 0.86, night: 1.0 });
  const carGy = terrainHeight(-6.6, 11.2);
  addConfiguredPointLight(group, -6.6, carGy + 4.4, 13.7, 0xffbe78, 36, 10.5, { day: 0.04, evening: 0.86, night: 1.0 });
  const kioskGy = terrainHeight(12.6, 12.3);
  addConfiguredPointLight(group, 12.6, kioskGy + 3.3, 12.3, 0xffc47a, 27, 9.5, { day: 0.04, evening: 0.86, night: 1.0 });
  addConfiguredPointLight(group, 0.15, terrainHeight(0.15, 33.1) + 2.35, 33.1, 0xff9a50, 17, 8.0, { day: 0.04, evening: 0.86, night: 1.0 });

  function update(time, dt) {
    for (const s of swayers) {
      s.group.rotation.x = Math.sin(time * 0.86 + s.phase) * s.amp * 0.72;
      s.group.rotation.z = Math.cos(time * 0.73 + s.phase) * s.amp;
    }
    for (const o of orbPulses) {
      const pulse = 1 + Math.sin(time * 1.8 + o.phase) * 0.045;
      o.orb.scale.setScalar(pulse);
      const hs = o.haloSize * (0.96 + Math.sin(time * 1.8 + o.phase) * 0.075);
      o.halo.scale.set(hs, hs, 1);
    }
    for (const f of flameFlickers) {
      const flick = Math.sin(time * 9.2 + f.phase) * 0.08 + Math.sin(time * 14.7 + f.phase * 2.1) * 0.045;
      f.flame.scale.set(1 + flick * 0.28, 1 + flick, 1 + flick * 0.28);
      f.flame.rotation.z = Math.sin(time * 7.3 + f.phase) * 0.07;
      const hs = f.haloSize * (1 + flick * 0.45);
      f.halo.scale.set(hs, hs, 1);
    }
  }
  update(0, 0);

  return {
    group,
    update,
    counts: {
      paper: paperCount,
      festoonStrings: stringDefs.length,
      festoonBulbs: stringBulbItems.length,
      garden: gardenDefs.length,
      orbs: orbDefs.length,
      tiki: tikiCount
    }
  };
}
