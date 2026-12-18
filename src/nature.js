import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  TAU,
  UP,
  clamp,
  lerp,
  mulberry32,
  shoreRadius,
  terrainHeight,
  geom,
  std,
  addMesh,
  addRounded,
  addSphere,
  addBeam,
  addBeamInstances,
  addBoxInstances,
  batchStaticGroup,
  createFrondGeometry,
  stripeTexture
} from "./lib.js";

const Z_AXIS = new THREE.Vector3(0, 0, 1);

function waterHeight(x, z, t) {
  return (
    Math.sin(x * 0.055 + z * 0.03 + t * 0.9) * 0.38 +
    Math.sin(-x * 0.08 + z * 0.065 + t * 1.25 + 1.1) * 0.2 +
    Math.sin(x * 0.14 - z * 0.09 + t * 1.65 + 0.4) * 0.075 +
    Math.sin(-x * 0.23 + z * 0.19 + t * 2.1 + 2.2) * 0.04
  );
}

function blockedAt(x, z, margin, circles) {
  for (const c of circles) {
    const rr = c.r + margin;
    const dx = x - c.x;
    const dz = z - c.z;
    if (dx * dx + dz * dz < rr * rr) return true;
  }
  return false;
}

function distanceToSegment2D(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const lenSq = dx * dx + dz * dz;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / lenSq, 0, 1);
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

function addTaperedTrunk(parent, a, b, radiusA, radiusB, material) {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radiusB, radiusA, len, 12, 1, false);
  const mesh = new THREE.Mesh(geo, material);
  mesh.position.addVectors(a, b).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

function makePanelBall(radius, palette) {
  const geometry = new THREE.SphereGeometry(radius, 16, 11).toNonIndexed();
  const pos = geometry.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const color = new THREE.Color();
  const panels = palette.length;
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3;
    const cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3;
    const cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    let panel = Math.floor(((Math.atan2(cz, cx) + Math.PI) / TAU) * panels) % panels;
    if (Math.abs(cy) > radius * 0.82) panel = panels - 1;
    color.setHex(palette[panel]);
    for (let k = 0; k < 3; k++) {
      colors[(i + k) * 3] = color.r;
      colors[(i + k) * 3 + 1] = color.g;
      colors[(i + k) * 3 + 2] = color.b;
    }
  }
  geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(
    geometry,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.04 })
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function makeGrassTuftGeometry() {
  const parts = [];
  for (const [dx, dz, tilt, width, height] of [
    [0, 0, 0.03, 0.075, 0.42],
    [0.075, 0.035, 0.28, 0.06, 0.35],
    [-0.06, 0.045, -0.24, 0.06, 0.32],
    [0.01, -0.06, 0.18, 0.055, 0.3]
  ]) {
    const blade = new THREE.ConeGeometry(width, height, 5, 1, false);
    blade.translate(0, height * 0.5, 0);
    blade.rotateZ(tilt);
    blade.translate(dx, 0, dz);
    parts.push(blade);
  }
  return mergeGeometries(parts, false);
}

function makeStarfishGeometry() {
  const shape = new THREE.Shape();
  const tips = 5;
  for (let i = 0; i < tips * 2; i++) {
    const a = (i / (tips * 2)) * TAU - Math.PI / 2;
    const r = i % 2 === 0 ? 0.19 : 0.074;
    if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  shape.closePath();
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 0.032,
    bevelEnabled: false,
    curveSegments: 1
  });
  geometry.rotateX(-Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}

/* ============================================================
   Пляжные зонтики и полотенца
   ============================================================ */

const BEACH_SPOTS = [
  { x: 25.0, z: 19.0, umbrella: "#ff7a69", stripe: "#fff4d6", towel: "#1cb2b1", rot: 0.25 },
  { x: -9.7, z: 28.8, umbrella: "#15b1b1", stripe: "#fff4d6", towel: "#ff9a52", rot: -0.55 },
  { x: 22.8, z: 22.6, umbrella: "#ffc146", stripe: "#fff7e3", towel: "#ff7188", rot: 0.9 }
];

function buildBeachSpot(scene, spot) {
  const group = new THREE.Group();
  group.name = "Пляжный зонтик";
  const gy = terrainHeight(spot.x, spot.z);
  group.position.set(spot.x, gy, spot.z);
  group.rotation.y = spot.rot;
  scene.add(group);

  const poleMat = std(0xfff1d4, { roughness: 0.55 });
  const top = new THREE.Vector3(0.22, 3.22, 0.14);
  addBeam(group, new THREE.Vector3(0, -0.25, 0), top, 0.065, poleMat, 8);
  const canopyMat = new THREE.MeshStandardMaterial({
    map: stripeTexture(spot.umbrella, spot.stripe, 14),
    roughness: 0.75,
    side: THREE.DoubleSide
  });
  addMesh(group, new THREE.ConeGeometry(1.76, 0.6, 18, 1, true), canopyMat, top.x, 3.16, top.z, true, false);
  addSphere(group, std(0xffcb51, { roughness: 0.35, metalness: 0.25 }), 0.1, top.x, 3.49, top.z, false, false, 10);
  addSphere(group, std(0xffcb51, { roughness: 0.35, metalness: 0.25 }), 0.1, top.x, 3.43, top.z, true, true, 10);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    addBeam(
      group,
      new THREE.Vector3(top.x, 3.36, top.z),
      new THREE.Vector3(top.x + Math.cos(a) * 1.62, 2.87, top.z + Math.sin(a) * 1.62),
      0.025,
      poleMat,
      8,
      false,
      false
    );
  }

  // полотенце, повторяющее наклон песка
  const tw = 1.0;
  const tl = 1.9;
  const tg = new THREE.PlaneGeometry(tw, tl, 4, 10);
  tg.rotateX(-Math.PI / 2);
  const tp = tg.attributes.position;
  const offX = 1.2;
  const offZ = 0.45;
  const c = Math.cos(spot.rot);
  const s = Math.sin(spot.rot);
  for (let i = 0; i < tp.count; i++) {
    const lx = tp.getX(i);
    const lz = tp.getZ(i);
    const wx = spot.x + lx * c + lz * s + offX * c + offZ * s;
    const wz = spot.z - lx * s + lz * c - offX * s + offZ * c;
    tp.setY(i, terrainHeight(wx, wz) - gy + 0.06);
  }
  tg.computeVertexNormals();
  const towelMat = new THREE.MeshStandardMaterial({
    map: stripeTexture(spot.towel, "#fff3d8", 5),
    roughness: 0.93,
    side: THREE.DoubleSide
  });
  const towel = new THREE.Mesh(tg, towelMat);
  towel.position.set(offX, 0.02, offZ);
  towel.receiveShadow = true;
  towel.castShadow = false;
  group.add(towel);

  // маленький разноцветный пляжный мяч
  const bx = 1.35;
  const bz = 1.25;
  const cR = Math.cos(spot.rot);
  const sR = Math.sin(spot.rot);
  const ballWorldX = spot.x + bx * cR + bz * sR;
  const ballWorldZ = spot.z - bx * sR + bz * cR;
  const ball = makePanelBall(0.22, [0xffd45e, 0xff725f, 0x18b8b2, 0xfff3d8, 0x8d75e8]);
  ball.position.set(bx, terrainHeight(ballWorldX, ballWorldZ) - gy + 0.225, bz);
  group.add(ball);
  batchStaticGroup(group);
  return { x: spot.x, z: spot.z, r: 2.6 };
}

/* ============================================================
   Деревья, пальмы, кусты и цветы
   ============================================================ */

function buildVegetation(scene, env, obstacles, corridors) {
  const group = new THREE.Group();
  group.name = "Тропическая растительность";
  scene.add(group);

  const beachObstacles = BEACH_SPOTS.map((s, i) => ({ x: s.x, z: s.z, r: 2.65 }));
  const siteCircles = [...obstacles, ...env.pathSamples, ...corridors, ...beachObstacles];
  const rand = mulberry32(20261217);
  // Свободные лучи обзора от стартовой камеры к главным достопримечательностям:
  // так высокие деревья не заслоняют площадь, горку и колесо обозрения.
  const sightLines = [
    [35.5, 61.5, 2.8, 6.1],
    [35.5, 61.5, 15.6, -4.6],
    [35.5, 61.5, -6.6, 11.2],
    [35.5, 61.5, -9.4, -10.0]
  ];
  // Отдельно охраняем лучи к вывескам киосков, шатров и карусели.
  const signTargets = [
    [11.2, 10.1], [14.15, 13.0], [-11.7, 16.0], [6.4, 17.3],
    [-16.2, 10.0], [21.2, 8.0], [-20.6, 16.8], [-6.6, 11.2], [2.8, 6.1]
  ];
  const signLines = signTargets.map(([tx, tz]) => [35.5, 61.5, tx, tz]);
  const blocksView = (x, z, strongRadius, softRadius) =>
    sightLines.some((line) => distanceToSegment2D(x, z, line[0], line[1], line[2], line[3]) < strongRadius) ||
    signLines.some((line) => distanceToSegment2D(x, z, line[0], line[1], line[2], line[3]) < softRadius);

  // ---------- лиственные деревья ----------
  const canopyColors = [0x379653, 0x47a755, 0x5ab45c, 0x6ec262, 0x2f8a50, 0x86cc65, 0x3c9f66];
  const treePalette = [0x3a9d53, 0x51b15a, 0x66bf61, 0x2f8d51, 0x7ac966, 0x3e9e60];
  const trees = [];
  const treeCount = 28;
  for (let i = 0; i < treeCount; i++) {
    const baseTheta = (i / treeCount) * TAU + 0.13;
    for (let attempt = 0; attempt < 16; attempt++) {
      const theta = baseTheta + (rand() - 0.5) * 0.26;
      const t = 0.665 + rand() * 0.225;
      const r = t * shoreRadius(theta);
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      if (terrainHeight(x, z) < 1.1) continue;
      if (blocksView(x, z, 3.6, 3.0)) continue;
      if (blockedAt(x, z, 1.45, siteCircles)) continue;
      if (trees.some((tr) => Math.hypot(tr.x - x, tr.z - z) < 3.7)) continue;
      const trunkH = 2.8 + rand() * 1.9;
      const rad = 1.35 + rand() * 0.68;
      const angle = rand() * TAU;
      const lean = 0.18 + rand() * 0.35;
      trees.push({
        x,
        z,
        trunkH,
        rad,
        leanX: Math.cos(angle) * lean,
        leanZ: Math.sin(angle) * lean,
        trunkR: 0.18 + rad * 0.055,
        mainColor: treePalette[Math.floor(rand() * treePalette.length)],
        seed: rand()
      });
      break;
    }
  }

  const canopyItems = [];
  const trunkItems = [];
  for (const tree of trees) {
    const gy = terrainHeight(tree.x, tree.z);
    const top = new THREE.Vector3(tree.x + tree.leanX, gy + tree.trunkH, tree.z + tree.leanZ);
    trunkItems.push({
      a: new THREE.Vector3(tree.x, gy - 0.2, tree.z),
      b: top.clone(),
      r: tree.trunkR
    });
    // развилка из двух коротких ветвей
    for (const side of [-1, 1]) {
      trunkItems.push({
        a: top.clone().add(new THREE.Vector3(0, -tree.trunkH * 0.25, 0)),
        b: top.clone().add(new THREE.Vector3(side * tree.rad * 0.45, tree.rad * 0.36, (side * tree.rad) * 0.18)),
        r: tree.trunkR * 0.52
      });
    }
    const cy = gy + tree.trunkH + tree.rad * 0.46;
    const cx = top.x;
    const cz = top.z;
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand() * 0.25, rand() * TAU, rand() * 0.2));
    canopyItems.push({
      position: new THREE.Vector3(cx, cy, cz),
      quaternion: q,
      scale: new THREE.Vector3(tree.rad * 1.02, tree.rad * 0.92, tree.rad * 1.0),
      color: new THREE.Color(tree.mainColor)
    });
    for (let l = 0; l < 4; l++) {
      const la = tree.seed * TAU + (l / 4) * TAU + rand() * 0.35;
      const rr = tree.rad * (0.48 + rand() * 0.15);
      const color = new THREE.Color(canopyColors[Math.floor(rand() * canopyColors.length)]);
      color.lerp(new THREE.Color(tree.mainColor), 0.25);
      const lobe = new THREE.Vector3(
        cx + Math.cos(la) * tree.rad * 0.62,
        cy - tree.rad * (0.18 + rand() * 0.24) + rand() * tree.rad * 0.15,
        cz + Math.sin(la) * tree.rad * 0.62
      );
      canopyItems.push({
        position: lobe,
        quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand() * 0.3, rand() * TAU, rand() * 0.3)),
        scale: new THREE.Vector3(rr * 1.12, rr * 0.88, rr),
        color
      });
    }
  }

  // ---------- пальмы ----------
  const palms = [];
  const palmCount = 12;
  for (let i = 0; i < palmCount; i++) {
    const baseTheta = (i / palmCount) * TAU + 0.27;
    for (let attempt = 0; attempt < 18; attempt++) {
      const theta = baseTheta + (rand() - 0.5) * 0.32;
      const t = 0.79 + rand() * 0.135;
      const r = t * shoreRadius(theta);
      const x = Math.cos(theta) * r;
      const z = Math.sin(theta) * r;
      if (blocksView(x, z, 3.0, 2.25)) continue;
      if (blockedAt(x, z, 1.0, siteCircles)) continue;
      if (palms.some((p) => Math.hypot(p.x - x, p.z - z) < 4.0)) continue;
      if (trees.some((tr) => Math.hypot(tr.x - x, tr.z - z) < 2.2)) continue;
      const height = 7.0 + rand() * 2.8;
      const leanAngle = theta + (rand() - 0.5) * 1.1;
      const leanAmt = 0.55 + rand() * 1.15;
      palms.push({
        x,
        z,
        height,
        leanX: Math.cos(leanAngle) * leanAmt,
        leanZ: Math.sin(leanAngle) * leanAmt,
        seed: rand(),
        phase: rand() * TAU
      });
      break;
    }
  }

  const trunkMat = std(0x8e6b4d, { roughness: 0.94, flatShading: true });
  const trunkMatLight = std(0xa6815b, { roughness: 0.94, flatShading: true });
  const frondItems = [];
  const frondPalette = [0x3f9f50, 0x50b458, 0x2f8c4b, 0x6bc266, 0x388f4d, 0x7ecb68];
  const crownObjects = new THREE.Group();
  crownObjects.name = "Кроны пальм";
  group.add(crownObjects);

  for (const palm of palms) {
    const gy = terrainHeight(palm.x, palm.z);
    const p0 = new THREE.Vector3(palm.x, gy - 0.25, palm.z);
    const p1 = new THREE.Vector3(
      palm.x + palm.leanX * 0.26,
      gy + palm.height * 0.42,
      palm.z + palm.leanZ * 0.26
    );
    const p2 = new THREE.Vector3(
      palm.x + palm.leanX * 0.68,
      gy + palm.height * 0.76,
      palm.z + palm.leanZ * 0.68
    );
    const top = new THREE.Vector3(palm.x + palm.leanX, gy + palm.height, palm.z + palm.leanZ);
    addTaperedTrunk(crownObjects, p0, p1, 0.31, 0.24, trunkMat);
    addTaperedTrunk(crownObjects, p1, p2, 0.245, 0.18, trunkMatLight);
    addTaperedTrunk(crownObjects, p2, top, 0.185, 0.12, trunkMat);
    // кольца-«чешуйки» на стволе
    for (let k = 1; k <= 4; k++) {
      const tt = k / 5;
      const center = new THREE.Vector3().lerpVectors(p0, top, tt);
      center.x += Math.sin(tt * Math.PI) * 0.08;
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.3 - tt * 0.18, 0.035, 6, 18),
        trunkMat
      );
      ring.position.copy(center);
      ring.quaternion.setFromUnitVectors(Z_AXIS, new THREE.Vector3().subVectors(top, p0).normalize());
      ring.castShadow = false;
      ring.receiveShadow = false;
      crownObjects.add(ring);
    }
    // маленькая «голова» пальмы в центре кроны
    canopyItems.push({
      position: top.clone().add(new THREE.Vector3(0, -0.08, 0)),
      quaternion: new THREE.Quaternion(),
      scale: new THREE.Vector3(0.37, 0.3, 0.37),
      color: new THREE.Color(0x8d8443)
    });
    const frondCount = 9 + Math.floor(palm.seed * 4);
    for (let k = 0; k < frondCount; k++) {
      const yaw = (k / frondCount) * TAU + palm.seed * 1.7 + (rand() - 0.5) * 0.28;
      const tilt = 0.12 + (k % 3) * 0.15 + rand() * 0.2;
      const len = 3.05 + rand() * 0.95;
      const qYaw = new THREE.Quaternion().setFromAxisAngle(UP, yaw);
      const qTilt = new THREE.Quaternion().setFromAxisAngle(Z_AXIS, tilt);
      const q = qYaw.multiply(qTilt);
      const color = new THREE.Color(frondPalette[Math.floor(rand() * frondPalette.length)]);
      frondItems.push({
        position: top.clone().add(new THREE.Vector3(Math.cos(yaw) * 0.08, 0.02, -Math.sin(yaw) * 0.08)),
        quaternion: q,
        scale: new THREE.Vector3(len, len, len),
        color
      });
    }
  }
  batchStaticGroup(crownObjects);

  addBeamInstances(group, trunkItems, std(0x866447, { roughness: 0.92, flatShading: true }), 8, true, true);

  const canopyMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.84,
    flatShading: true
  });
  addBoxInstances(group, canopyItems, canopyMat, geom.sphereLow, true, true);

  const frondGeo = createFrondGeometry();
  const frondMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    side: THREE.DoubleSide
  });
  frondMat.shadowSide = THREE.DoubleSide;
  addBoxInstances(group, frondItems, frondMat, frondGeo, true, true);

  // ---------- кустарники у дорожек и построек ----------
  const shrubItems = [];
  const shrubPalette = [0x4ca657, 0x5cb65c, 0x3c9655, 0x72c069, 0x389363];
  const shrubRand = mulberry32(9137);
  let shrubCount = 0;
  for (let attempt = 0; attempt < 900 && shrubCount < 30; attempt++) {
    const theta = shrubRand() * TAU;
    const t = 0.3 + shrubRand() * 0.52;
    const r = t * shoreRadius(theta);
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    if (blockedAt(x, z, 0.8, siteCircles)) continue;
    if (trees.some((tr) => Math.hypot(tr.x - x, tr.z - z) < tr.rad * 0.75 + 0.4)) continue;
    const s = 0.55 + shrubRand() * 0.55;
    const color = new THREE.Color(shrubPalette[Math.floor(shrubRand() * shrubPalette.length)]);
    shrubItems.push({
      position: new THREE.Vector3(x, terrainHeight(x, z) + s * 0.34, z),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(shrubRand() * 0.3, shrubRand() * TAU, shrubRand() * 0.3)),
      scale: new THREE.Vector3(s * 1.12, s * 0.75, s),
      color
    });
    if (shrubRand() > 0.55) {
      shrubItems.push({
        position: new THREE.Vector3(x + (shrubRand() - 0.5) * s * 1.3, terrainHeight(x, z) + s * 0.26, z + (shrubRand() - 0.5) * s * 1.3),
        quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, shrubRand() * TAU, 0)),
        scale: new THREE.Vector3(s * 0.72, s * 0.54, s * 0.72),
        color: new THREE.Color(shrubPalette[Math.floor(shrubRand() * shrubPalette.length)])
      });
    }
    shrubCount++;
  }
  addBoxInstances(group, shrubItems, canopyMat, geom.sphereLow, true, true);

  // ---------- цветы ----------
  const flowerItems = [];
  const flowerStems = [];
  const flowerColors = [0xff6e84, 0xffce52, 0xff8e49, 0xfff0d1, 0xc67de9, 0x5dd8dc, 0xff5b5b];
  const fRand = mulberry32(55418);
  let count = 0;
  for (let attempt = 0; attempt < 2400 && count < 170; attempt++) {
    const theta = fRand() * TAU;
    const t = 0.3 + fRand() * 0.53;
    const r = t * shoreRadius(theta);
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    if (blockedAt(x, z, 0.28, siteCircles)) continue;
    const gy = terrainHeight(x, z);
    const s = 0.13 + fRand() * 0.075;
    const col = new THREE.Color(flowerColors[Math.floor(fRand() * flowerColors.length)]);
    flowerStems.push({
      a: new THREE.Vector3(x, gy + 0.015, z),
      b: new THREE.Vector3(x, gy + 0.24 + fRand() * 0.14, z),
      r: 0.016
    });
    flowerItems.push({
      position: new THREE.Vector3(x, gy + 0.27 + fRand() * 0.1, z),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(fRand() * 0.4, fRand() * TAU, fRand() * 0.4)),
      scale: new THREE.Vector3(s, s * 0.78, s),
      color: col
    });
    // маленькие «соседи» в той же куртинке
    for (let j = 0; j < 2; j++) {
      const fx = x + (fRand() - 0.5) * 0.55;
      const fz = z + (fRand() - 0.5) * 0.55;
      const fy = terrainHeight(fx, fz);
      const ff = 0.1 + fRand() * 0.06;
      flowerStems.push({ a: new THREE.Vector3(fx, fy + 0.015, fz), b: new THREE.Vector3(fx, fy + 0.19 + fRand() * 0.1, fz), r: 0.013 });
      flowerItems.push({
        position: new THREE.Vector3(fx, fy + 0.22 + fRand() * 0.08, fz),
        quaternion: new THREE.Quaternion(),
        scale: new THREE.Vector3(ff, ff * 0.8, ff),
        color: new THREE.Color(flowerColors[Math.floor(fRand() * flowerColors.length)])
      });
    }
    count++;
  }
  addBeamInstances(group, flowerStems, std(0x3f9650, { roughness: 0.9 }), 8, false, false);
  addBoxInstances(
    group,
    flowerItems,
    new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65, flatShading: true }),
    new THREE.IcosahedronGeometry(1, 0),
    false,
    false
  );

  // ---------- мелкие детали земли: трава, галька и морские звёзды ----------
  // Они не меняют проходимость парка, а добавляют масштаб и обжитость пляжу и газонам.
  const detailRand = mulberry32(30591);
  const grassPalette = [0x4c9d54, 0x62b45c, 0x3d8f51, 0x7cc264, 0x58a95c];
  const grassItems = [];
  for (let attempt = 0; attempt < 1400 && grassItems.length < 150; attempt++) {
    const theta = detailRand() * TAU;
    const t = 0.27 + detailRand() * 0.43;
    const r = t * shoreRadius(theta);
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const gy = terrainHeight(x, z);
    if (gy < 1.55) continue;
    if (blockedAt(x, z, 0.36, siteCircles)) continue;
    if (trees.some((tr) => Math.hypot(tr.x - x, tr.z - z) < 0.62)) continue;
    if (palms.some((p) => Math.hypot(p.x - x, p.z - z) < 0.58)) continue;
    const s = 0.62 + detailRand() * 0.78;
    grassItems.push({
      position: new THREE.Vector3(x, gy + 0.012, z),
      quaternion: new THREE.Quaternion().setFromAxisAngle(UP, detailRand() * TAU),
      scale: new THREE.Vector3(s, s * (0.82 + detailRand() * 0.3), s),
      color: new THREE.Color(grassPalette[Math.floor(detailRand() * grassPalette.length)])
    });
  }
  if (grassItems.length) {
    addBoxInstances(
      group,
      grassItems,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, flatShading: true }),
      makeGrassTuftGeometry(),
      false,
      true
    );
  }

  const pebbleItems = [];
  const pebblePalette = [0x9ca7a3, 0xc2b3a0, 0xe6d4b8, 0xb7c3b8, 0xd8b99b, 0x8f9c9b];
  for (let attempt = 0; attempt < 900 && pebbleItems.length < 64; attempt++) {
    const theta = detailRand() * TAU;
    const t = 0.805 + detailRand() * 0.168;
    const r = t * shoreRadius(theta);
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const gy = terrainHeight(x, z);
    if (gy < 0.18) continue;
    if (Math.abs(x) < 3.9 && z > 29.5) continue;
    if (blockedAt(x, z, 0.32, siteCircles)) continue;
    const s = 0.055 + detailRand() * 0.105;
    pebbleItems.push({
      position: new THREE.Vector3(x, gy + s * 0.47, z),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(detailRand() * 0.9, detailRand() * TAU, detailRand() * 0.9)),
      scale: new THREE.Vector3(s * (0.9 + detailRand() * 0.5), s * (0.55 + detailRand() * 0.32), s * (0.82 + detailRand() * 0.45)),
      color: new THREE.Color(pebblePalette[Math.floor(detailRand() * pebblePalette.length)])
    });
  }
  if (pebbleItems.length) {
    addBoxInstances(
      group,
      pebbleItems,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true }),
      new THREE.DodecahedronGeometry(1, 0),
      false,
      true
    );
  }

  const starfishItems = [];
  const starfishPalette = [0xff8a62, 0xffb15e, 0xf46d78, 0xff9571, 0xf7c46c];
  for (let attempt = 0; attempt < 480 && starfishItems.length < 14; attempt++) {
    const theta = detailRand() * TAU;
    const t = 0.86 + detailRand() * 0.105;
    const r = t * shoreRadius(theta);
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    const gy = terrainHeight(x, z);
    if (gy < 0.3) continue;
    if (Math.abs(x) < 4.1 && z > 29) continue;
    if (blockedAt(x, z, 0.45, siteCircles)) continue;
    const s = 0.7 + detailRand() * 0.75;
    starfishItems.push({
      position: new THREE.Vector3(x, gy + 0.015, z),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, detailRand() * TAU, 0)),
      scale: new THREE.Vector3(s, s, s),
      color: new THREE.Color(starfishPalette[Math.floor(detailRand() * starfishPalette.length)])
    });
  }
  if (starfishItems.length) {
    addBoxInstances(
      group,
      starfishItems,
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7, flatShading: true }),
      makeStarfishGeometry(),
      false,
      true
    );
  }

  return {
    group,
    treeCount: trees.length,
    palmCount: palms.length,
    treeCountTotal: trees.length,
    trees,
    palms,
    details: {
      grassTufts: grassItems.length,
      pebbles: pebbleItems.length,
      starfish: starfishItems.length
    }
  };
}

/* ============================================================
   Прибрежные камни
   ============================================================ */

function buildRocks(scene) {
  const group = new THREE.Group();
  group.name = "Прибрежные камни";
  scene.add(group);
  const rand = mulberry32(77123);
  const rockColors = [0x7c8d8e, 0x93a09b, 0xa08f82, 0x6f8587, 0xb3a18e];
  const geo = new THREE.DodecahedronGeometry(1, 0);
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, flatShading: true });
  const items = [];
  let count = 0;
  for (let attempt = 0; attempt < 400 && count < 32; attempt++) {
    const theta = rand() * TAU;
    // не ставить валуны у пирса
    if (Math.abs(theta - Math.PI / 2) < 0.13) continue;
    const t = 0.974 + rand() * 0.045;
    const R = shoreRadius(theta);
    const r = t * R;
    const x = Math.cos(theta) * r;
    const z = Math.sin(theta) * r;
    if (Math.abs(x) < 3.6 && z > 32) continue;
    const s = 0.34 + rand() * 0.85;
    const y = Math.max(terrainHeight(x, z) + s * 0.2, s * 0.2);
    items.push({
      position: new THREE.Vector3(x, y, z),
      quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(rand() * TAU, rand() * TAU, rand() * TAU)),
      scale: new THREE.Vector3(s * (0.8 + rand() * 0.55), s * (0.55 + rand() * 0.45), s * (0.8 + rand() * 0.5)),
      color: new THREE.Color(rockColors[Math.floor(rand() * rockColors.length)])
    });
    count++;
  }
  addBoxInstances(group, items, mat, geo, true, true);
  return group;
}

/* ============================================================
   Парусники, чайки и дальние островки
   ============================================================ */

function makeSailboat({ sailColor, hullColor, stripeColor, scale = 1 }) {
  const g = new THREE.Group();
  const hullMat = std(0xfff7e6, { roughness: 0.55 });
  const hull = addSphere(g, hullMat, 1, 0, 0.06, 0, true, true, 20);
  hull.scale.set(1.23, 0.58, 2.45);
  const band = addSphere(g, std(hullColor, { roughness: 0.55 }), 1, 0, -0.1, 0, false, false, 18);
  band.scale.set(1.25, 0.35, 2.46);
  const deck = addRounded(g, std(0xd9aa70, { roughness: 0.8 }), 1.0, 0.14, 2.2, 0.07, 0, 0.43, -0.05);
  addRounded(g, std(0xfff0d5, { roughness: 0.65 }), 0.62, 0.36, 0.72, 0.12, 0, 0.66, -0.48);
  const mastMat = std(0xca9760, { roughness: 0.7 });
  addBeam(g, new THREE.Vector3(0, 0.45, 0.1), new THREE.Vector3(0, 4.95, 0.1), 0.075, mastMat, 8, false, false);
  addBeam(g, new THREE.Vector3(0, 1.34, 0.1), new THREE.Vector3(0, 1.45, -1.74), 0.05, mastMat, 8, false, false);
  // основной парус
  const sailShape = new THREE.Shape();
  sailShape.moveTo(0, 1.28);
  sailShape.lineTo(0.05, 4.68);
  sailShape.quadraticCurveTo(1.45, 3.05, 2.32, 1.46);
  sailShape.lineTo(0, 1.28);
  const sailGeo = new THREE.ShapeGeometry(sailShape, 14);
  const sail = new THREE.Mesh(
    sailGeo,
    new THREE.MeshStandardMaterial({ color: sailColor, roughness: 0.82, side: THREE.DoubleSide })
  );
  sail.position.set(0.045, 0, 0.10);
  sail.castShadow = false;
  g.add(sail);
  // цветная полоса на парусе
  const trimShape = new THREE.Shape();
  trimShape.moveTo(0, 2.06);
  trimShape.lineTo(0.05, 2.35);
  trimShape.lineTo(1.79, 1.72);
  trimShape.lineTo(1.7, 1.48);
  trimShape.closePath();
  const trim = new THREE.Mesh(new THREE.ShapeGeometry(trimShape), new THREE.MeshStandardMaterial({ color: stripeColor, roughness: 0.82, side: THREE.DoubleSide }));
  trim.position.set(0.07, 0, 0.115);
  g.add(trim);
  // носовой кливер
  const jibShape = new THREE.Shape();
  jibShape.moveTo(0.03, 4.47);
  jibShape.lineTo(-0.04, 1.04);
  jibShape.lineTo(-1.55, 0.8);
  jibShape.closePath();
  const jib = new THREE.Mesh(
    new THREE.ShapeGeometry(jibShape),
    new THREE.MeshStandardMaterial({ color: 0xfff5df, roughness: 0.84, side: THREE.DoubleSide })
  );
  jib.position.set(0, 0, 0.095);
  g.add(jib);
  const pennant = new THREE.Mesh(
    new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([0, 4.9, 0.12, 0, 4.7, 0.12, 0.72, 4.81, 0.12], 3)),
    new THREE.MeshStandardMaterial({ color: stripeColor, roughness: 0.75, side: THREE.DoubleSide })
  );
  g.add(pennant);
  g.scale.setScalar(scale);
  batchStaticGroup(g);
  return g;
}

function buildBoats(scene) {
  const boats = [];
  const defs = [
    { x: 40.5, z: 20.0, yaw: 0.02, sail: 0xffc85a, hull: 0x0e8a97, stripe: 0xf26d5c, scale: 0.95, phase: 0.4 },
    { x: -36.5, z: 25.5, yaw: 1.05, sail: 0xfff2d8, hull: 0xf0715c, stripe: 0x17a9a8, scale: 0.9, phase: 2.1 },
    { x: 13.5, z: 50.0, yaw: 1.0, sail: 0x16b4b0, hull: 0xf2b94d, stripe: 0xfff0d3, scale: 0.86, phase: 4.2 }
  ];
  for (const d of defs) {
    const boat = makeSailboat({ sailColor: d.sail, hullColor: d.hull, stripeColor: d.stripe, scale: d.scale });
    boat.position.set(d.x, 0.1, d.z);
    boat.rotation.y = d.yaw;
    scene.add(boat);
    boats.push({ group: boat, x: d.x, z: d.z, yaw: d.yaw, phase: d.phase });
  }
  return boats;
}

function makeGull() {
  const group = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: 0xfffdf6, roughness: 0.72 });
  const pale = new THREE.MeshStandardMaterial({ color: 0xe8f2f7, roughness: 0.72, side: THREE.DoubleSide });
  const body = addSphere(group, white, 1, 0, 0, 0, false, false, 12);
  body.scale.set(0.19, 0.135, 0.46);
  const beak = addMesh(group, new THREE.ConeGeometry(0.055, 0.2, 6), std(0xffb53c, { roughness: 0.55 }), 0, -0.02, 0.54, false, false);
  beak.rotation.x = Math.PI / 2;
  const tailShape = new THREE.BufferGeometry();
  tailShape.setAttribute("position", new THREE.Float32BufferAttribute([-0.17, 0, -0.32, 0.17, 0, -0.32, 0, 0.03, -0.72], 3));
  tailShape.computeVertexNormals();
  const tail = addMesh(group, tailShape, pale, 0, 0, 0, false, false);
  const wingShape = new THREE.BufferGeometry();
  wingShape.setAttribute("position", new THREE.Float32BufferAttribute([0, 0, -0.2, 1.42, 0.06, -0.05, 0.98, 0.015, 0.45, 0.16, 0, 0.42], 3));
  wingShape.setIndex([0, 1, 2, 0, 2, 3]);
  wingShape.computeVertexNormals();
  const wings = [];
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.13, 0.05, 0.0);
    if (side < 0) pivot.rotation.y = Math.PI;
  addMesh(pivot, wingShape, pale, 0, 0, 0, false, false);
    // тёмные кончики крыльев
    const tip = addMesh(pivot, new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute([0.82, 0.045, -0.05, 1.42, 0.06, -0.05, 1.0, 0.015, 0.44], 3)), std(0x48616c, { roughness: 0.75, side: THREE.DoubleSide }), 0, 0, 0, false, false);
    pivot.userData.noBatch = true;
    group.add(pivot);
    wings.push({ pivot, side });
  }
  group.scale.setScalar(1.25);
  batchStaticGroup(group);
  return { group, wings };
}

function buildGulls(scene) {
  const gulls = [];
  const defs = [
    { ox: 0, oz: 0, radius: 16.5, y: 21, phase: 0.4, speed: 0.2, flap: 5.4 },
    { ox: -5, oz: 4, radius: 23, y: 26, phase: 2.2, speed: 0.16, flap: 4.6 },
    { ox: 6, oz: -5, radius: 29, y: 23.5, phase: 4.0, speed: 0.135, flap: 4.9 },
    { ox: 12, oz: 1, radius: 12.5, y: 17.8, phase: 1.3, speed: 0.24, flap: 5.1 },
    { ox: -10, oz: -2, radius: 18.5, y: 28.2, phase: 5.0, speed: 0.15, flap: 4.4 },
    { ox: 1, oz: 8, radius: 22.5, y: 19.5, phase: 3.1, speed: 0.17, flap: 5.0 }
  ];
  for (const d of defs) {
    const built = makeGull();
    built.group.position.set(d.ox + d.radius, d.y, d.oz);
    scene.add(built.group);
    gulls.push({ ...built, ...d });
  }
  return gulls;
}

function buildIslets(scene) {
  const group = new THREE.Group();
  group.name = "Дальние островки";
  scene.add(group);
  const defs = [
    { x: -59, z: -27, sx: 8.5, sz: 5.4, color: 0x3c9750, phase: 0.3 },
    { x: 57, z: -29, sx: 7.2, sz: 4.6, color: 0x49a65a, phase: 1.8 },
    { x: 2, z: -59, sx: 5.5, sz: 3.6, color: 0x3d9851, phase: 3.2 }
  ];
  const sandMat = new THREE.MeshStandardMaterial({ color: 0xf1d699, roughness: 0.94 });
  const greenMatBase = new THREE.MeshStandardMaterial({ color: 0x4fa358, roughness: 0.92, flatShading: true });
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x8d8679, roughness: 0.95, flatShading: true });
  const trunkMat = new THREE.MeshStandardMaterial({ color: 0x896b4c, roughness: 0.95 });
  for (const d of defs) {
    const isle = new THREE.Group();
    isle.position.set(d.x, 0, d.z);
    group.add(isle);
    const sand = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 12), sandMat);
    sand.scale.set(d.sx, 1.45, d.sz);
    sand.position.y = -0.55;
    isle.add(sand);
    const green = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 10), new THREE.MeshStandardMaterial({ color: d.color, roughness: 0.9, flatShading: true }));
    green.scale.set(d.sx * 0.72, 1.0, d.sz * 0.68);
    green.position.y = 0.03;
    isle.add(green);
    // каменные бока
    const rand = mulberry32(Math.floor(Math.abs(d.x) * 17 + d.phase * 100));
    for (let i = 0; i < 4; i++) {
      const a = rand() * TAU;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(1, 0), rockMat);
      const s = 0.7 + rand() * 0.9;
      rock.position.set(Math.cos(a) * d.sx * 0.8, 0.22 + rand() * 0.15, Math.sin(a) * d.sz * 0.72);
      rock.scale.set(s, s * 0.75, s);
      rock.rotation.set(rand() * TAU, rand() * TAU, rand() * TAU);
      isle.add(rock);
    }
    // три декоративных деревца
    for (let i = 0; i < 3; i++) {
      const tx = (rand() - 0.5) * d.sx * 0.88;
      const tz = (rand() - 0.5) * d.sz * 0.72;
      const th = 2.7 + rand() * 1.4;
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, th, 6), trunkMat);
      trunk.position.set(tx, 0.72 + th / 2, tz);
      isle.add(trunk);
      const crownMat = new THREE.MeshStandardMaterial({ color: i % 2 ? 0x56ad59 : d.color, roughness: 0.9, flatShading: true });
      for (let j = 0; j < 3; j++) {
        const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), crownMat);
        const bs = 1.1 + rand() * 0.55;
        blob.position.set(tx + (rand() - 0.5) * 1.4, 0.72 + th + (rand() - 0.2) * 0.9, tz + (rand() - 0.5) * 1.3);
        blob.scale.set(bs * 1.1, bs * 0.85, bs);
        isle.add(blob);
      }
    }
    // светлая пенистая каёмка
    const foam = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.034, 6, 80),
      new THREE.MeshBasicMaterial({ color: 0xd6f7fb, transparent: true, opacity: 0.35, depthWrite: false, toneMapped: false })
    );
    foam.rotation.x = Math.PI / 2;
    foam.scale.set(d.sx * 1.12, d.sz * 1.18, 1);
    foam.position.y = 0.055;
    isle.add(foam);
    batchStaticGroup(isle);
  }
  return group;
}

/* ============================================================
   Сборка всей природы и «живых» деталей
   ============================================================ */

export function createNature(scene, env, obstacles, corridors) {
  for (const spot of BEACH_SPOTS) buildBeachSpot(scene, spot);
  const vegetation = buildVegetation(scene, env, obstacles, corridors);
  buildRocks(scene);
  const boats = buildBoats(scene);
  const gulls = buildGulls(scene);
  buildIslets(scene);

  function update(dt, time) {
    for (const b of boats) {
      b.group.position.y = 0.06 + waterHeight(b.x, b.z, time) * 0.72;
      b.group.rotation.z = Math.sin(time * 0.82 + b.phase) * 0.055;
      b.group.rotation.x = Math.sin(time * 0.61 + b.phase * 1.4) * 0.032;
      b.group.rotation.y = b.yaw + Math.sin(time * 0.14 + b.phase) * 0.075;
    }
    for (const g of gulls) {
      const a = g.phase + time * g.speed;
      g.group.position.set(g.ox + Math.cos(a) * g.radius, g.y + Math.sin(time * 0.75 + g.phase) * 0.65, g.oz + Math.sin(a) * g.radius);
      g.group.rotation.set(0, -a, Math.sin(time * 0.7 + g.phase) * 0.16);
      const flap = Math.sin(time * g.flap + g.phase) * 0.46;
      for (const w of g.wings) w.pivot.rotation.z = flap;
    }
  }
  update(0, 0);

  return {
    update,
    counts: { trees: vegetation.treeCount, palms: vegetation.palmCount, groundDetails: vegetation.details }
  };
}
