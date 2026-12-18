import * as THREE from "three";
import {
  TAU,
  UP,
  lerp,
  mulberry32,
  terrainHeight,
  materials,
  std,
  rounded,
  addMesh,
  addRounded,
  addSphere,
  addCylinder,
  addBeam,
  addBeamInstances,
  addBoxInstances,
  addSignPlane,
  batchStaticGroup,
  signTexture,
  stripeTexture,
  mosaicTexture,
  entranceSignTexture
} from "./lib.js";
import { registerBasicBulbMaterial, registerEmissiveBulbMaterial, registerHaloMaterial } from "./lanterns.js";

/* ============================================================
   Развевающиеся флажки
   ============================================================ */

function addWavingFlag(parent, position, color, width, height, phase, flags, rotY = 0) {
  const geometry = new THREE.PlaneGeometry(width, height, 12, 4);
  geometry.translate(width * 0.5, 0, 0);
  const base = geometry.attributes.position.array.slice();
  const material = new THREE.MeshStandardMaterial({
    color,
    roughness: 0.72,
    metalness: 0.02,
    side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);
  mesh.rotation.y = rotY;
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.userData.noBatch = true;
  parent.add(mesh);
  flags.push({ mesh, base, width, height, phase });
  return mesh;
}

function updateWavingFlags(flags, time) {
  for (const flag of flags) {
    const pos = flag.mesh.geometry.attributes.position;
    const arr = pos.array;
    for (let i = 0; i < arr.length; i += 3) {
      const x = flag.base[i];
      const y = flag.base[i + 1];
      const z = flag.base[i + 2];
      const k = x / flag.width;
      arr[i + 2] = z + Math.sin(x * 5.1 - time * 5.3 + flag.phase + y * 1.8) * 0.125 * k;
      arr[i + 1] = y + Math.sin(x * 4.4 - time * 4.4 + flag.phase + 0.8) * 0.034 * k;
    }
    pos.needsUpdate = true;
    flag.mesh.geometry.computeVertexNormals();
  }
}

/* ============================================================
   Солнечная площадь, фонтан, фонари и гирлянды
   ============================================================ */

export function createPlaza(scene, obstacles) {
  const cx = 2.8;
  const cz = 6.1;
  const radius = 5.25;
  const y = terrainHeight(cx, cz) + 0.135;
  const group = new THREE.Group();
  group.name = "Солнечная площадь";
  group.position.set(cx, y, cz);
  scene.add(group);

  const creamMat = std(0xfff2d8, { roughness: 0.68 });
  const stoneMat = std(0xf1d8ae, { roughness: 0.86 });
  const coralMat = std(0xee725d, { roughness: 0.54 });
  const coralDeep = std(0xd35e4a, { roughness: 0.64 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf6bc41, roughness: 0.34, metalness: 0.32 });
  const goldDark = new THREE.MeshStandardMaterial({ color: 0xbe7e2b, roughness: 0.46, metalness: 0.38 });
  const tealMat = std(0x0f929a, { roughness: 0.44, metalness: 0.08 });

  // основание площади с мозаикой «солнце»
  addCylinder(group, coralDeep, radius + 0.08, radius + 0.18, 0.17, 80, 0, -0.1, 0, false, true);
  const mosaic = addMesh(
    group,
    new THREE.CircleGeometry(radius, 96),
    new THREE.MeshStandardMaterial({ map: mosaicTexture(), roughness: 0.87 }),
    0,
    0.004,
    0,
    false,
    true
  );
  mosaic.rotation.x = -Math.PI / 2;
  const border = addMesh(group, new THREE.TorusGeometry(radius - 0.035, 0.075, 8, 96), goldMat, 0, 0.015, 0, false, true);
  border.rotation.x = Math.PI / 2;

  /* ---------- фонтан ---------- */

  const fountain = new THREE.Group();
  fountain.name = "Фонтан «Золотой ананас»";
  group.add(fountain);

  const waterMat = new THREE.MeshPhysicalMaterial({
    color: 0x25cbd1,
    roughness: 0.14,
    metalness: 0.06,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    emissive: 0x0a4d5d,
    emissiveIntensity: 0.28
  });
  const waterMatUpper = waterMat.clone();
  waterMatUpper.color.set(0x53d9df);

  addCylinder(fountain, stoneMat, 2.2, 2.28, 0.16, 56, 0, 0.08, 0);
  addCylinder(fountain, coralMat, 2.08, 2.14, 0.43, 56, 0, 0.35, 0);
  const basinWater = addMesh(fountain, new THREE.CircleGeometry(1.88, 64), waterMat, 0, 0.572, 0, false, false);
  basinWater.rotation.x = -Math.PI / 2;
  const basinRim = addMesh(fountain, new THREE.TorusGeometry(2.055, 0.135, 12, 72), creamMat, 0, 0.59, 0);
  basinRim.rotation.x = Math.PI / 2;
  // декоративные вставки по бортику
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU;
    const stud = addSphere(fountain, i % 2 === 0 ? goldMat : tealMat, 0.085, Math.cos(a) * 2.055, 0.655, Math.sin(a) * 2.055, false, false, 8);
  }

  // центральная чаша и ананас
  addCylinder(fountain, creamMat, 0.52, 0.64, 0.2, 28, 0, 0.7, 0);
  addCylinder(fountain, goldMat, 0.3, 0.44, 1.02, 28, 0, 1.25, 0);
  const stemRing = addMesh(fountain, new THREE.TorusGeometry(0.37, 0.055, 8, 32), creamMat, 0, 1.78, 0);
  stemRing.rotation.x = Math.PI / 2;
  addCylinder(fountain, coralMat, 1.05, 0.35, 0.36, 36, 0, 1.82, 0);
  const upperWater = addMesh(fountain, new THREE.CircleGeometry(0.94, 48), waterMatUpper, 0, 2.004, 0, false, false);
  upperWater.rotation.x = -Math.PI / 2;
  const upperRim = addMesh(fountain, new THREE.TorusGeometry(1.035, 0.072, 10, 56), goldMat, 0, 2.008, 0);
  upperRim.rotation.x = Math.PI / 2;
  addCylinder(fountain, creamMat, 0.17, 0.25, 0.56, 20, 0, 2.28, 0);
  addCylinder(fountain, goldMat, 0.27, 0.3, 0.12, 20, 0, 2.57, 0);

  const pineappleMat = new THREE.MeshStandardMaterial({
    color: 0xf7b93f,
    roughness: 0.55,
    metalness: 0.05,
    flatShading: true
  });
  const pineapple = addMesh(fountain, new THREE.SphereGeometry(0.4, 12, 8), pineappleMat, 0, 2.95, 0, true, true);
  pineapple.scale.set(0.82, 1.27, 0.82);
  // фактурные «чешуйки» ананаса — маленькие золотистые ромбики
  const scaleMat = std(0xd9941e, { roughness: 0.6, flatShading: true });
  for (let i = 0; i < 16; i++) {
    const a = i * 2.399963;
    const hy = -0.68 + (i / 15) * 1.36;
    const rr = Math.sqrt(Math.max(0, 1 - hy * hy));
    const scale = addSphere(fountain, scaleMat, 0.064, Math.cos(a) * rr * 0.29, 2.95 + hy * 0.44, Math.sin(a) * rr * 0.29, false, false, 6);
    scale.scale.set(0.0576, 0.032, 0.0576);
  }
  const leafMatA = std(0x2e9a55, { roughness: 0.78, flatShading: true });
  const leafMatB = std(0x62be5d, { roughness: 0.78, flatShading: true });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.26;
    const leaf = addMesh(
      fountain,
      new THREE.ConeGeometry(0.105 + (i % 2) * 0.02, 0.7 + (i % 3) * 0.07, 6),
      i % 2 === 0 ? leafMatA : leafMatB,
      Math.cos(a) * 0.24,
      3.57 + (i % 3) * 0.04,
      Math.sin(a) * 0.24,
      true,
      false
    );
    leaf.rotation.z = -Math.cos(a) * 0.6;
    leaf.rotation.x = Math.sin(a) * 0.6;
  }
  addSphere(fountain, goldMat, 0.13, 0, 3.46, 0, false, false, 10);

  // струи-дуги
  const streams = new THREE.Group();
  fountain.add(streams);
  const streamMat = new THREE.MeshBasicMaterial({
    color: 0xccfbff,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    toneMapped: false
  });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    const start = new THREE.Vector3(Math.cos(a) * 0.74, 2.11, Math.sin(a) * 0.74);
    const ctrl = new THREE.Vector3(Math.cos(a) * 1.14, 2.84, Math.sin(a) * 1.14);
    const end = new THREE.Vector3(Math.cos(a) * 1.5, 0.61, Math.sin(a) * 1.5);
    const curve = new THREE.QuadraticBezierCurve3(start, ctrl, end);
    const stream = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.033, 5, false), streamMat);
    stream.castShadow = false;
    stream.receiveShadow = false;
    streams.add(stream);
    addSphere(streams, streamMat, 0.075, end.x, 0.63, end.z, false, false, 8);
    addSphere(streams, streamMat, 0.052, ctrl.x, 2.72, ctrl.z, false, false, 8);
  }
  // центральный вверх бьющий фонтанчик
  const jetMat = streamMat.clone();
  jetMat.opacity = 0.42;
  const jet = addMesh(fountain, new THREE.CylinderGeometry(0.018, 0.075, 0.95, 8, 1, true), jetMat, 0, 3.36, 0, false, false);
  addSphere(fountain, jetMat, 0.1, 0, 3.86, 0, false, false, 8);

  // расходящиеся круги на воде
  const ripples = [];
  const rippleGeo = new THREE.TorusGeometry(1, 0.012, 5, 64);
  for (let i = 0; i < 4; i++) {
    const mat = new THREE.MeshBasicMaterial({
      color: 0xe1fdff,
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      toneMapped: false
    });
    const ring = new THREE.Mesh(rippleGeo, mat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.582;
    ring.castShadow = false;
    fountain.add(ring);
    ripples.push({ ring, mat, phase: i / 4 });
  }

  /* ---------- фонари и гирлянды ---------- */

  const bunting = new THREE.Group();
  bunting.name = "Праздничные гирлянды";
  scene.add(bunting);
  const postAngles = [-2.25, -1.25, 1.15, 2.95];
  const postRadius = 5.43;
  const postTops = [];
  const postGroup = new THREE.Group();
  postGroup.name = "Фонари площади";
  scene.add(postGroup);
  const lampBulbMat = new THREE.MeshStandardMaterial({
    color: 0xffefb4,
    emissive: 0xffbd58,
    emissiveIntensity: 1.25,
    roughness: 0.3
  });
  registerEmissiveBulbMaterial(lampBulbMat, { day: 0.76, evening: 2.05, night: 2.6, off: 0.012 });
  for (const a of postAngles) {
    const px = cx + Math.cos(a) * postRadius;
    const pz = cz + Math.sin(a) * postRadius;
    const gy = terrainHeight(px, pz);
    const post = new THREE.Group();
    post.position.set(px, gy, pz);
    postGroup.add(post);
    addCylinder(post, std(0x0d5e6c, { roughness: 0.5, metalness: 0.18 }), 0.06, 0.1, 4.55, 12, 0, 2.28, 0);
    addCylinder(post, goldMat, 0.22, 0.27, 0.22, 16, 0, 0.11, 0);
    addCylinder(post, creamMat, 0.15, 0.15, 0.09, 14, 0, 0.3, 0);
    addMesh(post, new THREE.TorusGeometry(0.1, 0.03, 6, 18), goldMat, 0, 4.47, 0).rotation.x = Math.PI / 2;
    addSphere(post, lampBulbMat, 0.225, 0, 4.73, 0, false, false, 16);
    // мягкое полупрозрачное сияние вокруг фонаря
    const haloMaterial = new THREE.MeshBasicMaterial({
      color: 0xffd776,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      toneMapped: false,
      blending: THREE.AdditiveBlending
    });
    registerHaloMaterial(haloMaterial, { day: 0.32, evening: 0.95, night: 1.03 });
    addSphere(
      post,
      haloMaterial,
      0.42,
      0,
      4.73,
      0,
      false,
      false,
      12
    );
    addCylinder(post, std(0x0d5e6c, { roughness: 0.5, metalness: 0.18 }), 0.035, 0.2, 0.14, 12, 0, 5.02, 0);
    addSphere(post, goldMat, 0.07, 0, 5.12, 0, false, false, 8);
    postTops.push(new THREE.Vector3(px, gy + 4.45, pz));
    obstacles.push({ x: px, z: pz, r: 0.5 });
  }

  const triGeo = new THREE.BufferGeometry();
  triGeo.setAttribute(
    "position",
    new THREE.Float32BufferAttribute([-0.21, 0, 0, 0.21, 0, 0, 0, -0.5, 0], 3)
  );
  triGeo.computeVertexNormals();
  const flagItems = [];
  const flagColors = [0xff6d5d, 0xffcd4e, 0x18b7b1, 0xffe7bd, 0xff8db0, 0xfa9c44];
  const wireMat = new THREE.LineBasicMaterial({ color: 0x174f5a, transparent: true, opacity: 0.62 });
  const pairs = [[0, 1], [1, 2], [2, 3], [3, 0], [0, 2]];
  pairs.forEach(([ia, ib], lineIndex) => {
    const a = postTops[ia];
    const b = postTops[ib];
    const sag = [0.5, 0.62, 0.54, 0.52, 0.85][lineIndex];
    const mid = new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5);
    mid.y = (a.y + b.y) * 0.5 - sag * 2;
    const curve = new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone());
    const wirePoints = curve.getPoints(34);
    bunting.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(wirePoints), wireMat));
    for (let i = 0; i < 10; i++) {
      const t = 0.08 + (i / 9) * 0.84;
      const p = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t);
      const q = new THREE.Quaternion().setFromAxisAngle(UP, Math.atan2(tangent.x, tangent.z));
      const color = new THREE.Color(flagColors[(i + lineIndex * 2) % flagColors.length]);
      flagItems.push({
        position: new THREE.Vector3(p.x, p.y - 0.02, p.z),
        quaternion: q,
        scale: new THREE.Vector3(1.0, 1.0, 1.0),
        color
      });
    }
  });
  addBoxInstances(
    bunting,
    flagItems,
    new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, side: THREE.DoubleSide }),
    triGeo,
    false,
    false
  );

  obstacles.push({ x: cx, z: cz, r: radius + 0.65 });

  batchStaticGroup(postGroup);
  batchStaticGroup(group);

  function update(time) {
    for (const r of ripples) {
      const p = (time * 0.22 + r.phase) % 1;
      const s = lerp(0.35, 1.8, p);
      r.ring.scale.set(s, s, 1);
      r.mat.opacity = (1 - p) * 0.42;
    }
    streams.rotation.y = time * 0.19;
    const pulse = 1 + Math.sin(time * 2.2) * 0.025;
    jet.scale.y = pulse;
    tealMat.roughness = 0.44; // материал остаётся общим для декора, лишних движений нет
  }
  update(0);
  return { group, update, center: { x: cx, z: cz } };
}

/* ============================================================
   Разноцветные киоски
   ============================================================ */

function sphereCloud(anchor, palette, count = 10, spread = 0.48, yBase = 0.86) {
  const rand = mulberry32(0xc0ffee + count * 7);
  for (let i = 0; i < count; i++) {
    const mat = palette[i % palette.length];
    const x = (rand() - 0.5) * spread;
    const z = (rand() - 0.5) * spread;
    const r = 0.15 + rand() * 0.07;
    const y = yBase + rand() * 0.25 - Math.hypot(x, z) * 0.22;
    const puff = addSphere(anchor, mat, r, x, y, z, true, false, 12);
    puff.scale.y = 0.82;
  }
}

function propIceCream(anchor) {
  const coneMat = std(0xe0a860, { roughness: 0.83 });
  const cone = addMesh(anchor, new THREE.ConeGeometry(0.33, 0.9, 24), coneMat, 0, 0.45, 0);
  cone.rotation.z = Math.PI;
  addMesh(anchor, new THREE.TorusGeometry(0.275, 0.028, 6, 24), coneMat, 0, 0.62, 0).rotation.x = Math.PI / 2;
  addMesh(anchor, new THREE.TorusGeometry(0.22, 0.025, 6, 24), coneMat, 0, 0.42, 0).rotation.x = Math.PI / 2;

  const pink = new THREE.MeshStandardMaterial({ color: 0xff8eab, roughness: 0.46 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xfff0cf, roughness: 0.5 });
  const mint = new THREE.MeshStandardMaterial({ color: 0x9de4cf, roughness: 0.5 });
  addSphere(anchor, pink, 0.37, 0.01, 0.91, 0, true, true, 20);
  addSphere(anchor, cream, 0.31, -0.035, 1.2, 0.01, true, true, 20);
  addSphere(anchor, mint, 0.255, 0.03, 1.44, 0, true, true, 20);
  // подтёки глазури на нижнем шарике
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.3;
    addSphere(anchor, pink, 0.105, Math.cos(a) * 0.33, 0.69, Math.sin(a) * 0.33, true, false, 10).scale.set(0.0893, 0.1523, 0.0893);
  }
  const cherryMat = std(0xe63d3d, { roughness: 0.3, metalness: 0.15 });
  addSphere(anchor, cherryMat, 0.125, 0.035, 1.72, 0.01, true, true, 16);
  addBeam(anchor, new THREE.Vector3(0.04, 1.79, 0.01), new THREE.Vector3(0.18, 2.02, 0.03), 0.023, std(0x5d8f3f, { roughness: 0.7 }), 8, true, false);
}

function propCocktail(anchor) {
  const cupMat = new THREE.MeshStandardMaterial({
    map: stripeTexture("#17b6b0", "#fff7df", 12),
    roughness: 0.48
  });
  addMesh(anchor, new THREE.CylinderGeometry(0.37, 0.27, 0.64, 24, 1, false), cupMat, 0, 0.33, 0);
  const rimMat = std(0xfff4df, { roughness: 0.48 });
  addMesh(anchor, new THREE.TorusGeometry(0.365, 0.052, 8, 32), rimMat, 0, 0.655, 0).rotation.x = Math.PI / 2;
  const juiceMat = new THREE.MeshStandardMaterial({ color: 0xffb43e, roughness: 0.22, metalness: 0.05, emissive: 0x8f420c, emissiveIntensity: 0.2 });
  const surface = addMesh(anchor, new THREE.CircleGeometry(0.315, 28), juiceMat, 0, 0.662, 0, false, false);
  surface.rotation.x = -Math.PI / 2;

  addBeam(anchor, new THREE.Vector3(0.1, 0.64, 0.03), new THREE.Vector3(0.3, 1.36, 0.09), 0.035, std(0xff7d9e, { roughness: 0.42 }), 8, true, true);
  addBeam(anchor, new THREE.Vector3(-0.04, 0.64, 0.04), new THREE.Vector3(0.07, 1.22, 0.06), 0.03, std(0xfff0ce, { roughness: 0.54 }), 8, true, true);

  const stick = addBeam(anchor, new THREE.Vector3(-0.08, 0.65, -0.02), new THREE.Vector3(-0.24, 1.28, -0.02), 0.024, rimMat, 8, true, false);
  const umbrellaMat = new THREE.MeshStandardMaterial({
    map: stripeTexture("#ff7a68", "#ffe276", 12),
    roughness: 0.68,
    side: THREE.DoubleSide
  });
  addMesh(anchor, new THREE.ConeGeometry(0.47, 0.19, 16, 1, true), umbrellaMat, -0.25, 1.27, -0.02, true, false);
  addSphere(anchor, std(0xffd166, { roughness: 0.4 }), 0.055, -0.25, 1.4, -0.02, true, false, 8);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU;
    const tip = addSphere(anchor, i % 2 ? std(0xfff0cf, { roughness: 0.6 }) : std(0xff6d5e, { roughness: 0.6 }), 0.032, -0.25 + Math.cos(a) * 0.47, 1.172, -0.02 + Math.sin(a) * 0.47, false, false, 6);
  }
  const orangeMat = std(0xff9d36, { roughness: 0.42 });
  addMesh(anchor, new THREE.TorusGeometry(0.165, 0.055, 10, 28), orangeMat, -0.28, 0.79, 0.17, true, false);
  addMesh(anchor, new THREE.CircleGeometry(0.12, 18), std(0xffc45a, { roughness: 0.5 }), -0.28, 0.79, 0.171, false, false);
}

function propPopcorn(anchor) {
  const boxMat = new THREE.MeshStandardMaterial({
    map: stripeTexture("#ef5b52", "#fff5da", 8),
    roughness: 0.6,
    side: THREE.DoubleSide
  });
  const box = addMesh(anchor, new THREE.CylinderGeometry(0.43, 0.3, 0.86, 4, 1, true), boxMat, 0, 0.43, 0);
  box.rotation.y = Math.PI / 4;
  const dark = std(0xe5be62, { roughness: 0.7 });
  addCylinder(anchor, dark, 0.27, 0.28, 0.05, 4, 0, 0.02, 0);
  const butter = std(0xffe38b, { roughness: 0.58, flatShading: true });
  const pale = std(0xfff3c8, { roughness: 0.62, flatShading: true });
  sphereCloud(anchor, [butter, pale, butter], 13, 0.48, 0.84);
  const crownMat = std(0xffd35d, { roughness: 0.4 });
  addSphere(anchor, crownMat, 0.05, 0.02, 1.17, 0.02, false, false, 6);
  // маленькие звёздочки-искры вокруг попкорна
  for (const [sx, sy, sz, ss] of [[-0.34, 1.1, 0.1, 1], [0.36, 1.02, -0.02, 0.75], [0.08, 1.28, -0.08, 0.62]]) {
    const spark = addMesh(anchor, new THREE.OctahedronGeometry(0.055, 0), std(0xfff0ad, { roughness: 0.35, emissive: 0x9f7424, emissiveIntensity: 0.4 }), sx, sy, sz, false, false);
    spark.scale.set(ss, ss * 1.5, ss);
    spark.rotation.z = 0.45;
  }
}

function propBeachBall(anchor, spinners) {
  const palette = [0xff6e5f, 0xffcc45, 0x17b7b1, 0x8c74e8, 0xfff3d8, 0xff8daf, 0xfa9c3b, 0x5dc47a];
  const source = new THREE.SphereGeometry(0.57, 24, 16).toNonIndexed();
  const pos = source.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const panels = 8;
  const color = new THREE.Color();
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    let panel = Math.floor(((Math.atan2(cz, cx) + Math.PI) / TAU) * panels) % panels;
    if (Math.abs(cy) > 0.49) panel = 4; // светлые «полюса»
    color.setHex(palette[panel]);
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = color.r;
      colors[(i + k) * 3 + 1] = color.g;
      colors[(i + k) * 3 + 2] = color.b;
    }
  }
  source.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  source.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.3,
    metalness: 0.06
  });
  const ball = new THREE.Mesh(source, material);
  ball.position.set(0.02, 0.65, 0);
  ball.castShadow = true;
  ball.receiveShadow = true;
  ball.userData.noBatch = true;
  anchor.add(ball);
  if (spinners) spinners.push({ object: ball, speed: 0.42, phase: 0.6 });
  // маленькая подставка-кольцо, чтобы шар не «висел» в воздухе
  addMesh(anchor, new THREE.TorusGeometry(0.24, 0.045, 8, 22), materials.cream, 0.02, 0.1, 0).rotation.x = Math.PI / 2;
}

function buildKiosk(cfg, scene, obstacles, spinners) {
  const w = cfg.w || 2.55;
  const h = cfg.h || 2.0;
  const d = cfg.d || 1.78;
  const group = new THREE.Group();
  group.name = `Киоск «${cfg.label}»`;
  group.position.set(cfg.x, terrainHeight(cfg.x, cfg.z), cfg.z);
  group.rotation.y = cfg.yaw;
  scene.add(group);

  const bodyMat = std(cfg.body, { roughness: 0.52 });
  const accentMat = std(cfg.accent, { roughness: 0.5 });
  const creamMat = std(0xfff3db, { roughness: 0.64 });
  const darkMat = std(0x123f4a, { roughness: 0.5, metalness: 0.12 });
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0c4a5b,
    roughness: 0.14,
    metalness: 0.26,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    envMapIntensity: 2.2,
    emissive: 0x072b36,
    emissiveIntensity: 0.42
  });

  // подиум и корпус
  addRounded(group, std(0xe4cda4, { roughness: 0.86 }), w + 0.55, 0.16, d + 0.72, 0.08, 0, 0.06, 0.1);
  addRounded(group, accentMat, w - 0.72, 0.04, 0.58, 0.02, 0, 0.155, d / 2 + 0.52);
  addRounded(group, bodyMat, w, h, d, 0.2, 0, 0.16 + h / 2, 0);
  addRounded(group, accentMat, w + 0.2, 0.18, d + 0.2, 0.085, 0, 0.16 + h + 0.06, 0);
  addRounded(group, creamMat, w + 0.04, 0.09, d + 0.04, 0.045, 0, 0.44, 0);
  for (const side of [-1, 1]) {
    addRounded(group, creamMat, 0.13, h - 0.22, 0.13, 0.05, side * (w / 2 - 0.07), 0.16 + h / 2 - 0.03, d / 2 - 0.015);
  }

  // окно раздачи и стойка
  addRounded(group, glassMat, w - 0.72, 0.86, 0.085, 0.085, 0, 1.58, d / 2 + 0.012);
  addRounded(group, creamMat, w - 0.5, 0.15, 0.56, 0.065, 0, 1.12, d / 2 + 0.2);
  addRounded(group, accentMat, w - 0.7, 0.09, 0.57, 0.045, 0, 1.045, d / 2 + 0.2);
  addRounded(group, accentMat, w - 0.86, 0.3, 0.055, 0.035, 0, 0.72, d / 2 + 0.006);

  // продавец
  const skinMat = std(cfg.skin || 0xf2bf97, { roughness: 0.75 });
  const hairMat = std(cfg.hair || 0x4b3025, { roughness: 0.84 });
  const shirtMat = std(cfg.shirt || 0xfff3dc, { roughness: 0.76 });
  addRounded(group, shirtMat, 0.58, 0.46, 0.26, 0.12, 0, 1.34, 0.94);
  const head = addSphere(group, skinMat, 0.175, 0, 1.68, 0.95, true, true, 18);
  const hair = addSphere(group, hairMat, 0.183, 0, 1.74, 0.93, false, false, 14);
  hair.scale.set(0.1885, 0.1135, 0.1885);
  if (cfg.hatColor) {
    const hatMat = std(cfg.hatColor, { roughness: 0.56 });
    addCylinder(group, hatMat, 0.275, 0.275, 0.038, 22, 0, 1.83, 0.95);
    addCylinder(group, hatMat, 0.175, 0.2, 0.16, 22, 0, 1.91, 0.94);
  }
  // глаза и улыбка
  for (const side of [-1, 1]) {
    addSphere(group, darkMat, 0.022, side * 0.062, 1.7, 1.113, false, false, 8);
    const cheek = addSphere(group, std(0xffa58d, { roughness: 0.8 }), 0.03, side * 0.11, 1.635, 1.088, false, false, 8);
    cheek.scale.set(0.03, 0.018, 0.0135);
  }
  const smile = addMesh(group, new THREE.TorusGeometry(0.048, 0.011, 5, 14, Math.PI), darkMat, 0, 1.61, 1.121, false, false);
  smile.rotation.z = Math.PI;

  // полосатый навес со свисающим краем
  const awnMat = new THREE.MeshStandardMaterial({
    map: stripeTexture(cfg.awnA, cfg.awnB, 8),
    roughness: 0.78,
    side: THREE.DoubleSide
  });
  const awning = addMesh(group, new THREE.BoxGeometry(w + 0.48, 0.105, 1.22), awnMat, 0, 2.39, d / 2 + 0.48);
  awning.rotation.x = 0.17;
  addMesh(group, new THREE.BoxGeometry(w + 0.48, 0.29, 0.075), awnMat, 0, 2.205, d / 2 + 1.045);
  addRounded(group, creamMat, w + 0.5, 0.075, 0.09, 0.035, 0, 2.365, d / 2 + 1.08);

  // вывеска над крышей
  for (const side of [-1, 1]) {
    addRounded(group, darkMat, 0.085, 0.82, 0.085, 0.03, side * (w / 2 - 0.36), 2.72, 0.84);
  }
  const tex = signTexture(cfg.label, {
    bg: cfg.signBg,
    fg: "#fff4d2",
    accent: "#ffd264",
    sub: cfg.sub,
    width: 680,
    height: 172
  });
  const signW = 2.56;
  addSignPlane(group, tex, signW, signW * (172 / 680), 0, 2.98, 0.86, false);
  const signBack = addSignPlane(group, tex, signW, signW * (172 / 680), 0, 2.98, 0.845, false);
  signBack.rotation.y = Math.PI;

  // «сцена» для объёмного украшения на крыше
  const propAnchor = new THREE.Group();
  propAnchor.position.set(0, 0.16 + h + 0.15, -0.27);
  group.add(propAnchor);
  cfg.prop(propAnchor, spinners);

  // небольшой флажок на углу крыши
  addCylinder(group, darkMat, 0.02, 0.028, 0.84, 8, w / 2 - 0.16, 2.75, -0.78);
  const miniFlag = new THREE.Mesh(
    new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([0, 0.25, 0, 0, -0.15, 0, 0.52, 0.12, 0], 3)),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(cfg.flag || cfg.accent), side: THREE.DoubleSide, toneMapped: false })
  );
  miniFlag.position.set(w / 2 - 0.16, 3.12, -0.78);
  group.add(miniFlag);

  obstacles.push({ x: cfg.x, z: cfg.z, r: 2.38 });
  batchStaticGroup(group);
  return group;
}

export function createKiosks(scene, obstacles) {
  const spinners = [];
  const defs = [
    {
      x: 11.2,
      z: 10.1,
      yaw: -0.07,
      label: "МОРОЖЕНОЕ",
      sub: "САМОЕ СОЛНЕЧНОЕ",
      body: 0x8ce4dc,
      accent: 0xff7b9e,
      awnA: "#ff7ca4",
      awnB: "#fff4dd",
      signBg: "#bd3e62",
      shirt: 0xfff1db,
      hatColor: 0xff7b9e,
      skin: 0xf3c29c,
      hair: 0x6a4030,
      prop: propIceCream
    },
    {
      x: 14.15,
      z: 13.0,
      yaw: 0.2,
      label: "СОКИ И СМУЗИ",
      sub: "СО ВКУСОМ ТРОПИК",
      body: 0xffd25a,
      accent: 0x16a7a9,
      awnA: "#18b6b1",
      awnB: "#fff6dd",
      signBg: "#0b7481",
      shirt: 0xfff3db,
      hatColor: 0x16a7a9,
      skin: 0x9a6548,
      hair: 0x2e201a,
      prop: propCocktail
    },
    {
      x: -11.7,
      z: 16.0,
      yaw: 0.7,
      label: "ПОПКОРН",
      sub: "СВЕЖИЙ · ТЁПЛЫЙ",
      body: 0xf06458,
      accent: 0xffdf9f,
      awnA: "#f16258",
      awnB: "#fff5df",
      signBg: "#a93833",
      shirt: 0x0e7d89,
      hatColor: 0xfff2d5,
      skin: 0xf1bd96,
      hair: 0x805035,
      prop: propPopcorn
    },
    {
      x: 6.4,
      z: 17.3,
      yaw: 0.12,
      label: "СУВЕНИРЫ",
      sub: "ПАМЯТЬ С ОСТРОВА",
      body: 0x8e79e8,
      accent: 0xffd15c,
      awnA: "#8c76e6",
      awnB: "#fff4de",
      signBg: "#473489",
      shirt: 0xffe8a0,
      hatColor: 0xff7b9f,
      skin: 0xdba47e,
      hair: 0x3f2a20,
      prop: propBeachBall
    }
  ];
  for (const def of defs) buildKiosk(def, scene, obstacles, spinners);

  function update(time) {
    for (const s of spinners) {
      s.object.rotation.y = time * s.speed + (s.phase || 0);
      s.object.rotation.x = Math.sin(time * 0.4 + (s.phase || 0)) * 0.12;
    }
  }
  update(0);
  return { update };
}

/* ============================================================
   Полосатые шатры
   ============================================================ */

export function createTents(scene, obstacles) {
  const flags = [];
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf2b742, roughness: 0.36, metalness: 0.34 });
  const goldDark = new THREE.MeshStandardMaterial({ color: 0xb97a2a, roughness: 0.46, metalness: 0.4 });
  const curtainMat = std(0xffd36d, { roughness: 0.61 });
  const stepMat = std(0xe7cfa3, { roughness: 0.86 });
  const doorMat = new THREE.MeshStandardMaterial({
    color: 0x0b3b48,
    roughness: 0.78,
    emissive: 0xcb7a36,
    emissiveIntensity: 0.28
  });

  const defs = [
    {
      x: -16.2,
      z: 10.0,
      r: 3.2,
      yaw: 0.73,
      wallH: 1.5,
      roofH: 3.05,
      color: "#ee6b88",
      valanceColor: "#ffcb52",
      flagColor: 0xff6d8d,
      signBg: "#a53555",
      label: "БОЛЬШОЙ ШАТЁР",
      sub: "ПРЕДСТАВЛЕНИЯ КАЖДЫЙ ЧАС",
      phase: 0.4
    },
    {
      x: 21.2,
      z: 8.0,
      r: 2.8,
      yaw: -0.44,
      wallH: 1.42,
      roofH: 2.92,
      color: "#11b5ad",
      valanceColor: "#ffd363",
      flagColor: 0x16b7b0,
      signBg: "#0a6a74",
      label: "ТИКИ-БАР",
      sub: "СОКИ · КОКТЕЙЛИ · ЛЁД",
      phase: 2.1
    },
    {
      x: -20.6,
      z: 16.8,
      r: 2.6,
      yaw: 0.54,
      wallH: 1.36,
      roofH: 2.72,
      color: "#ffa04b",
      valanceColor: "#fff0cd",
      flagColor: 0xffa24e,
      signBg: "#ad4d2c",
      label: "ЛАГУНА",
      sub: "МУЗЫКА И ТАНЦЫ",
      phase: 4.3
    }
  ];

  const bulbGeo = new THREE.SphereGeometry(0.085, 10, 8);
  const bulbColors = [0xfff1b4, 0xffc962, 0xff8c7d, 0xa7f0df];
  const tentBulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  registerBasicBulbMaterial(tentBulbMat, { day: 0.82, evening: 1.0, night: 1.0 });

  for (const cfg of defs) {
    const { r, wallH, roofH } = cfg;
    const group = new THREE.Group();
    group.name = `Шатёр «${cfg.label}»`;
    group.position.set(cfg.x, terrainHeight(cfg.x, cfg.z), cfg.z);
    group.rotation.y = cfg.yaw;
    scene.add(group);

    const baseH = 0.2;
    const wallTop = baseH + wallH;

    // площадка и полосатые стены
    addCylinder(group, stepMat, r * 1.14, r * 1.19, 0.18, 56, 0, 0.09, 0);
    addMesh(
      group,
      new THREE.CylinderGeometry(r * 0.92, r * 0.95, wallH, 48, 1, true),
      new THREE.MeshStandardMaterial({
        map: stripeTexture(cfg.color, "#fff3dc", 16),
        roughness: 0.78
      }),
      0,
      baseH + wallH / 2,
      0
    );

    // вход с тёплым светом внутри
    const zDoor = r * 0.94;
    const doorW = Math.min(1.52, r * 0.52);
    const doorH = Math.min(1.34, wallH * 0.88);
    addRounded(group, doorMat, doorW, doorH, 0.12, 0.32, 0, baseH + doorH / 2 + 0.02, zDoor);
    for (const side of [-1, 1]) {
      addRounded(group, curtainMat, doorW * 0.165, doorH * 0.94, 0.06, 0.03, side * (doorW / 2 - doorW * 0.085), baseH + doorH / 2 + 0.02, zDoor + 0.075);
    }
    addRounded(group, curtainMat, doorW + 0.08, 0.115, 0.095, 0.045, 0, baseH + doorH + 0.04, zDoor + 0.07);
    // «язычок» тёплого света в проёме
    addRounded(
      group,
      new THREE.MeshBasicMaterial({ color: 0xffc778, transparent: true, opacity: 0.24, toneMapped: false, depthWrite: false }),
      doorW * 0.5,
      doorH * 0.76,
      0.015,
      0.1,
      0,
      baseH + doorH * 0.46,
      zDoor + 0.065
    );
    addRounded(group, stepMat, doorW + 0.65, 0.12, 0.75, 0.06, 0, 0.055, zDoor + 0.55);

    // остроконечная крыша в полоску
    addMesh(
      group,
      new THREE.CylinderGeometry(0.14, r * 1.19, roofH, 48, 1, true),
      new THREE.MeshStandardMaterial({
        map: stripeTexture(cfg.color, "#fff2d8", 18),
        roughness: 0.68,
        side: THREE.FrontSide
      }),
      0,
      wallTop + roofH / 2,
      0
    );
    // внутренняя крыша-конус (закрывает просвет снизу)
    addMesh(
      group,
      new THREE.CylinderGeometry(0.14, r * 1.185, roofH, 32, 1, true),
      new THREE.MeshStandardMaterial({ color: 0x9b5a3e, roughness: 0.88, side: THREE.BackSide }),
      0,
      wallTop + roofH / 2 - 0.02,
      0,
      false,
      false
    );
    addMesh(
      group,
      new THREE.CylinderGeometry(r * 1.19, r * 1.228, 0.34, 48, 1, true),
      new THREE.MeshStandardMaterial({
        map: stripeTexture(cfg.valanceColor, "#fff5df", 24),
        roughness: 0.72,
        side: THREE.DoubleSide
      }),
      0,
      wallTop - 0.1,
      0
    );
    const rim = addMesh(group, new THREE.TorusGeometry(r * 1.19, 0.075, 12, 96), goldMat, 0, wallTop + 0.015, 0);
    rim.rotation.x = Math.PI / 2;

    // верхушка, флагшток и флаг
    const topY = wallTop + roofH;
    addSphere(group, goldMat, 0.27, 0, topY + 0.08, 0, true, true, 14);
    addCylinder(group, goldDark, 0.04, 0.058, 1.34, 10, 0, topY + 0.74, 0);
    addSphere(group, goldMat, 0.085, 0, topY + 1.43, 0, false, false, 10);
    addWavingFlag(group, new THREE.Vector3(0, topY + 1.16, 0), cfg.flagColor, 1.08, 0.58, cfg.phase, flags, 0.08);

    // большая табличка на передней части шатра
    const signTex = signTexture(cfg.label, {
      bg: cfg.signBg,
      fg: "#fff4d0",
      accent: "#ffd267",
      sub: cfg.sub,
      width: 700,
      height: 178
    });
    const signW = Math.min(2.7, r * 0.82);
    addSignPlane(group, signTex, signW, signW * (178 / 700), 0, wallTop + 0.2, r * 1.228 + 0.04, true);

    // гирлянда лампочек по карнизу
    const bulbItems = [];
    const bulbCount = 30;
    for (let i = 0; i < bulbCount; i++) {
      const a = (i / bulbCount) * TAU;
      bulbItems.push({
        position: new THREE.Vector3(Math.cos(a) * r * 1.228, wallTop - 0.32, Math.sin(a) * r * 1.228),
        quaternion: new THREE.Quaternion(),
        scale: new THREE.Vector3(1, 1, 1),
        color: new THREE.Color(bulbColors[i % bulbColors.length])
      });
    }
    addBoxInstances(
      group,
      bulbItems,
      tentBulbMat,
      bulbGeo,
      false,
      false
    );

    obstacles.push({ x: cfg.x, z: cfg.z, r: r * 1.31 + 0.45 });
    batchStaticGroup(group);
  }

  function update(time) {
    updateWavingFlags(flags, time);
  }
  return { update };
}

/* ============================================================
   Входная арка и деревянный пирс
   ============================================================ */

export function createEntranceAndDock(scene, obstacles, corridors) {
  const flags = [];
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf2b842, roughness: 0.34, metalness: 0.36 });
  const goldDark = new THREE.MeshStandardMaterial({ color: 0xb87b2c, roughness: 0.45, metalness: 0.4 });
  const creamMat = std(0xfff2d9, { roughness: 0.66 });
  const tealDeep = std(0x0d6372, { roughness: 0.48, metalness: 0.12 });
  const woodDeckMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.83 });

  /* ---------- пирс ---------- */

  const dock = new THREE.Group();
  dock.name = "Пирс";
  scene.add(dock);
  const dockX = 0.15;
  const deckY = 0.62;
  const startZ = 34.0;
  const plankDepth = 0.52;
  const gap = 0.024;
  const plankCount = 19;
  const dockLength = plankCount * (plankDepth + gap);
  const plankGeo = rounded(3.45, 0.14, plankDepth - 0.018, 0.022, 2);
  const plankPalette = [0xb87f4b, 0xaa7140, 0xc38a53, 0xa0683b, 0xb9804c];
  const rand = mulberry32(37);
  const plankItems = [];
  for (let i = 0; i < plankCount; i++) {
    plankItems.push({
      position: new THREE.Vector3(dockX + (rand() - 0.5) * 0.06, deckY - 0.07, startZ + plankDepth / 2 + i * (plankDepth + gap)),
      quaternion: new THREE.Quaternion().setFromAxisAngle(UP, (rand() - 0.5) * 0.025),
      scale: new THREE.Vector3(1, 1, 1),
      color: new THREE.Color(plankPalette[i % plankPalette.length])
    });
  }
  addBoxInstances(dock, plankItems, woodDeckMat, plankGeo, true, true);

  for (const side of [-1, 1]) {
    addRounded(dock, materials.woodDark, 0.2, 0.23, dockLength + 0.2, 0.06, dockX + side * 1.54, deckY - 0.22, startZ + dockLength / 2);
  }

  const postZ = [34.18, 36.35, 38.55, 40.75, 42.95, 44.3];
  const postItems = [];
  const ropeMat = std(0xf0d5a3, { roughness: 0.88 });
  for (const side of [-1, 1]) {
    const tops = [];
    for (const z of postZ) {
      const px = dockX + side * 1.69;
      postItems.push({
        a: new THREE.Vector3(px, -1.0, z),
        b: new THREE.Vector3(px, deckY + 1.18, z),
        r: 0.13
      });
      tops.push(new THREE.Vector3(px, deckY + 1.03, z));
    }
    addBeamInstances(dock, postItems.splice(0, postZ.length), materials.woodDark, 8);
    const ropeCurve = new THREE.CatmullRomCurve3(tops, false, "centripetal");
    addMesh(dock, new THREE.TubeGeometry(ropeCurve, 92, 0.036, 5, false), ropeMat, 0, 0, 0, false, false);
    for (const top of tops) {
      addSphere(dock, std(0xeacf9b, { roughness: 0.7 }), 0.165, top.x, deckY + 1.18, top.z, true, true, 10).scale.set(0.165, 0.102, 0.165);
    }
  }

  // ступеньки с пляжа на пирс
  const steps = [
    [33.83, deckY - 0.075],
    [33.54, deckY - 0.17],
    [33.25, deckY - 0.265]
  ];
  steps.forEach(([z, top]) => {
    addRounded(dock, std(0xd6a56b, { roughness: 0.84 }), 2.65, 0.14, 0.34, 0.04, dockX, top - 0.07, z);
  });
  // маленький флажок на конце пирса
  addCylinder(dock, goldDark, 0.04, 0.06, 2.3, 10, dockX - 1.69, deckY + 1.85, 44.3);
  addWavingFlag(dock, new THREE.Vector3(dockX - 1.69, deckY + 2.8, 44.3), 0xff7460, 0.9, 0.5, 1.3, flags, 0.3);

  for (let z = 32.7; z <= 44.9; z += 1.15) corridors.push({ x: dockX, z, r: 2.45 });
  batchStaticGroup(dock);

  /* ---------- входная арка ---------- */

  const gateX = 0.25;
  const gateZ = 30.15;
  const gate = new THREE.Group();
  gate.name = "Входная арка «Солнечный остров»";
  gate.position.set(gateX, terrainHeight(gateX, gateZ), gateZ);
  scene.add(gate);

  for (const [idx, s] of [-1, 1].entries()) {
    const px = s * 3.15;
    addCylinder(gate, materials.stone, 0.47, 0.52, 0.38, 22, px, 0.17, 0);
    addCylinder(gate, tealDeep, 0.18, 0.245, 6.75, 22, px, 3.22, 0);
    for (const by of [1.28, 3.0, 4.16]) {
      addCylinder(gate, creamMat, 0.232, 0.252, 0.18, 22, px, by, 0);
    }
    addSphere(gate, goldMat, 0.29, px, 6.61, 0, true, true, 14);
    addCylinder(gate, goldDark, 0.035, 0.056, 1.22, 10, px, 7.15, 0);
    addSphere(gate, goldMat, 0.085, px, 7.77, 0, true, true, 10);
    addWavingFlag(gate, new THREE.Vector3(px, 7.55, 0), idx === 0 ? 0xff735f : 0x17b7b0, 1.06, 0.59, 0.7 + idx * 1.9, flags, idx === 0 ? 0.12 : -0.12);
    obstacles.push({ x: gateX + px, z: gateZ, r: 0.85 });
  }

  const archCurve = new THREE.CatmullRomCurve3(
    [
      new THREE.Vector3(-3.45, 6.52, 0),
      new THREE.Vector3(-1.9, 6.96, 0),
      new THREE.Vector3(0, 7.08, 0),
      new THREE.Vector3(1.9, 6.96, 0),
      new THREE.Vector3(3.45, 6.52, 0)
    ],
    false,
    "centripetal"
  );
  addMesh(gate, new THREE.TubeGeometry(archCurve, 56, 0.15, 8, false), goldMat);

  const entranceTex = entranceSignTexture();
  const signW = 6.58;
  addSignPlane(gate, entranceTex, signW, signW * (260 / 1200), 0, 5.55, 0.2, true);

  // тёплые лампочки под вывеской
  const bulbGeo = new THREE.SphereGeometry(0.105, 10, 8);
  const bulbItems = [];
  const bulbColors = [0xfff2b5, 0xffcd64, 0xff917f, 0xa8f2e1, 0xffe4a0];
  const gateBulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  registerBasicBulbMaterial(gateBulbMat, { day: 0.83, evening: 1.0, night: 1.0 });
  for (let i = 0; i < 12; i++) {
    bulbItems.push({
      position: new THREE.Vector3(-2.75 + (i / 11) * 5.5, 4.77, 0.32),
      quaternion: new THREE.Quaternion(),
      scale: new THREE.Vector3(1, 1, 1),
      color: new THREE.Color(bulbColors[i % bulbColors.length])
    });
  }
  addBoxInstances(
    gate,
    bulbItems,
    gateBulbMat,
    bulbGeo,
    false,
    false
  );

  // доски для сёрфинга у входа
  const boardGeo = new THREE.SphereGeometry(1, 24, 16);
  const boards = [
    [-2.38, -0.1, 0xff725d, 0xffefc8],
    [2.38, 0.1, 0x14aeb0, 0xfff1cf]
  ];
  for (const [bx, tilt, mainColor, stripeColor] of boards) {
    const board = new THREE.Group();
    board.position.set(bx, 1.66, 0.5);
    board.rotation.z = tilt;
    board.rotation.y = Math.sign(bx) * 0.12;
    gate.add(board);
    const shell = addMesh(board, boardGeo, std(mainColor, { roughness: 0.42, metalness: 0.04 }), 0, 0, 0);
    shell.scale.set(0.44, 1.57, 0.085);
    const stripe = addMesh(board, boardGeo, std(stripeColor, { roughness: 0.5 }), 0, 0.03, 0.06);
    stripe.scale.set(0.135, 1.27, 0.035);
  }

  obstacles.push({ x: gateX, z: gateZ, r: 5.3 });
  batchStaticGroup(gate);

  function update(time) {
    updateWavingFlags(flags, time);
  }
  update(0);
  return { update };
}
