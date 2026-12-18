import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import {
  TAU,
  damp,
  mulberry32,
  terrainHeight,
  std,
  addMesh,
  addRounded,
  addSphere,
  addCylinder
} from "./lib.js";
import { PATH_DEFINITIONS } from "./environment.js";

/* ============================================================
   Дети: маленькие процедурные фигурки с беговой анимацией
   ============================================================ */

const KID_CONFIGS = [
  {
    shirt: 0xff5b4d, shorts: 0x267aa6, shoes: 0xffcf48, accent: 0xffe28a,
    skin: 0xf2b78e, hair: 0x6a4128, hairStyle: "pigtails", backpack: 0xffc34c,
    speed: 2.35, seed: 11, shirtNumber: 7
  },
  {
    shirt: 0x16aaa5, shorts: 0xffb83f, shoes: 0xfff1d4, accent: 0xfff0cd,
    skin: 0x9b6647, hair: 0x2b201b, hairStyle: "afro", backpack: 0xff7b70,
    speed: 2.1, seed: 23
  },
  {
    shirt: 0xffd34f, shorts: 0x815fcf, shoes: 0xff7e9e, accent: 0xff8e66,
    skin: 0xf6d1ad, hair: 0xe0b45b, hairStyle: "ponytail", backpack: 0x17aaa6,
    speed: 2.55, seed: 37
  },
  {
    shirt: 0xff7aa3, shorts: 0x12a8a3, shoes: 0xffc247, accent: 0xffe496,
    skin: 0x8f5c43, hair: 0x231a17, hairStyle: "afro", backpack: 0xffde9b,
    speed: 2.25, seed: 41
  },
  {
    shirt: 0x8d74e8, shorts: 0x7bc756, shoes: 0xfff3d8, accent: 0xffd359,
    skin: 0xd99e73, hair: 0x4b2c21, hairStyle: "cap", hatColor: 0xffb840,
    backpack: 0xffd25e, speed: 2.42, seed: 53
  },
  {
    shirt: 0x7fcf58, shorts: 0x2b4a72, shoes: 0x222222, accent: 0xfff1cb,
    skin: 0xf2c39c, hair: 0x5c3a26, hairStyle: "spiky", backpack: 0xff835f,
    speed: 2.68, seed: 67
  },
  {
    shirt: 0xff994d, shorts: 0xf2e2b6, shoes: 0x14a7a9, accent: 0xfff6df,
    skin: 0x7e523e, hair: 0x1e1714, hairStyle: "cap", hatColor: 0x12a6a8,
    backpack: 0x7e65d8, speed: 2.16, seed: 71
  },
  {
    shirt: 0x43b6e8, shorts: 0xb57444, shoes: 0xff6d5d, accent: 0xffd86b,
    skin: 0xf3c9a3, hair: 0xc78343, hairStyle: "sunhat", hatColor: 0xfff0c8,
    backpack: 0xffc44d, speed: 2.5, seed: 83
  }
];

// В будни дети бегают все, вечером — только трое, ночью детей на улице нет.
const KID_ACTIVE_MODES = {
  day: [0, 1, 2, 3, 4, 5, 6, 7],
  evening: [0, 2, 7],
  night: []
};

export function mergeGroupToSingleMesh(group, material, castShadow = true, receiveShadow = true) {
  group.updateWorldMatrix(true, true);
  const inverse = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const geometries = [];
  const oldMeshes = [];
  const relative = new THREE.Matrix4();
  group.traverse((object) => {
    if (!object.isMesh || object.isInstancedMesh) return;
    oldMeshes.push(object);
    let geometry = object.geometry.index ? object.geometry.toNonIndexed() : object.geometry.clone();
    relative.multiplyMatrices(inverse, object.matrixWorld);
    geometry.applyMatrix4(relative);
    for (const name of Object.keys(geometry.attributes)) {
      if (name !== "position" && name !== "normal") geometry.deleteAttribute(name);
    }
    if (!geometry.attributes.normal) geometry.computeVertexNormals();
    const count = geometry.attributes.position.count;
    const colors = new Float32Array(count * 3);
    const color = object.material.color;
    for (let i = 0; i < count; i++) {
      colors[i * 3] = color.r;
      colors[i * 3 + 1] = color.g;
      colors[i * 3 + 2] = color.b;
    }
    geometry.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    geometry.morphAttributes = {};
    geometry.clearGroups();
    geometries.push(geometry);
  });
  for (const object of oldMeshes) if (object.parent) object.parent.remove(object);
  const merged = geometries.length === 1 ? geometries[0] : mergeGeometries(geometries, false);
  const mesh = new THREE.Mesh(merged, material);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  mesh.frustumCulled = false;
  group.add(mesh);
  return mesh;
}

function makeKidRig(spec, index, sharedMaterial) {
  const root = new THREE.Group();
  root.name = `Ребёнок ${index + 1}`;
  const rig = new THREE.Group();
  root.add(rig);

  const skin = std(spec.skin, { roughness: 0.76 });
  const hair = std(spec.hair, { roughness: 0.84 });
  const shirt = std(spec.shirt, { roughness: 0.7 });
  const shorts = std(spec.shorts, { roughness: 0.72 });
  const shoes = std(spec.shoes, { roughness: 0.6 });
  const accent = std(spec.accent, { roughness: 0.68 });
  const dark = std(0x2b211c, { roughness: 0.72 });
  const white = std(0xfff7e9, { roughness: 0.7 });
  const blush = std(0xf48c82, { roughness: 0.82 });

  // ---------- корпус, голова, лицо и причёска ----------
  const bodyGroup = new THREE.Group();
  rig.add(bodyGroup);

  addRounded(bodyGroup, shirt, 0.38, 0.36, 0.24, 0.11, 0, 0.8, 0);
  addRounded(bodyGroup, accent, 0.388, 0.062, 0.248, 0.032, 0, 0.672, 0);
  addRounded(bodyGroup, shorts, 0.32, 0.2, 0.223, 0.078, 0, 0.55, 0);
  addRounded(bodyGroup, accent, 0.325, 0.05, 0.228, 0.028, 0, 0.625, 0);

  // маленький номер на футболке — как у юного спортсмена
  if (spec.shirtNumber) {
    addRounded(bodyGroup, white, 0.105, 0.115, 0.018, 0.025, 0, 0.83, 0.123);
    addRounded(bodyGroup, shirt, 0.065, 0.055, 0.02, 0.018, 0, 0.83, 0.134);
  }

  addCylinder(bodyGroup, skin, 0.056, 0.064, 0.09, 12, 0, 1.012, 0);
  addSphere(bodyGroup, skin, 0.168, 0, 1.12, 0.012, true, true, 18);
  for (const side of [-1, 1]) {
    addSphere(bodyGroup, skin, 0.034, side * 0.164, 1.115, 0.004, false, false, 10);
    addSphere(bodyGroup, dark, 0.019, side * 0.062, 1.14, 0.169, false, false, 8);
    const cheek = addSphere(bodyGroup, blush, 0.025, side * 0.105, 1.082, 0.145, false, false, 8);
    cheek.scale.set(0.025, 0.014, 0.008);
  }
  // улыбка
  const smile = addMesh(
    bodyGroup,
    new THREE.TorusGeometry(0.037, 0.009, 5, 14, Math.PI),
    dark,
    0,
    1.067,
    0.176,
    false,
    false
  );
  smile.rotation.z = Math.PI;

  // базовая «шапочка» волос
  addSphere(bodyGroup, hair, 0.174, 0, 1.163, -0.013, false, false, 16);
  addSphere(bodyGroup, hair, 0.094, -0.09, 1.233, 0.085, false, false, 12);
  addSphere(bodyGroup, hair, 0.078, 0.075, 1.245, 0.07, false, false, 12);

  switch (spec.hairStyle) {
    case "pigtails": {
      for (const side of [-1, 1]) {
        addSphere(bodyGroup, hair, 0.076, side * 0.188, 1.25, -0.012, false, false, 12);
        addSphere(bodyGroup, accent, 0.037, side * 0.17, 1.205, -0.012, false, false, 10);
      }
      break;
    }
    case "afro": {
      for (const side of [-1, 1]) {
        addSphere(bodyGroup, hair, 0.098, side * 0.185, 1.25, -0.02, false, false, 12);
      }
      addSphere(bodyGroup, hair, 0.078, 0, 1.33, -0.035, false, false, 12);
      break;
    }
    case "ponytail": {
      addSphere(bodyGroup, hair, 0.067, 0, 1.225, -0.174, false, false, 12);
      addSphere(bodyGroup, hair, 0.082, 0, 1.085, -0.215, false, false, 12);
      addSphere(bodyGroup, accent, 0.042, 0, 1.198, -0.158, false, false, 10);
      break;
    }
    case "spiky": {
      const spikes = [
        [0, 1.33, 0.005, 0.12, 0],
        [-0.085, 1.31, -0.035, 0.19, 0],
        [0.085, 1.31, -0.035, -0.2, 0],
        [0, 1.305, -0.09, 0, -0.28],
        [-0.045, 1.31, 0.075, -0.1, 0.27]
      ];
      for (const [x, y, z, rz, rx] of spikes) {
        const spike = addMesh(bodyGroup, new THREE.ConeGeometry(0.06, 0.18, 6), hair, x, y, z, false, false);
        spike.rotation.z = rz;
        spike.rotation.x = rx;
      }
      break;
    }
    case "cap": {
      const capMat = std(spec.hatColor || spec.accent, { roughness: 0.58 });
      addCylinder(bodyGroup, capMat, 0.172, 0.181, 0.105, 24, 0, 1.27, 0.0, true, true);
      const brim = addRounded(bodyGroup, capMat, 0.295, 0.032, 0.21, 0.015, 0, 1.229, 0.135);
      brim.rotation.x = 0.06;
      addSphere(bodyGroup, white, 0.034, 0, 1.273, 0.17, false, false, 10);
      break;
    }
    case "sunhat": {
      const hatMat = std(spec.hatColor || 0xfff0c8, { roughness: 0.7 });
      addCylinder(bodyGroup, hatMat, 0.215, 0.235, 0.04, 24, 0, 1.25, 0.005, true, true);
      addCylinder(bodyGroup, hatMat, 0.15, 0.172, 0.105, 24, 0, 1.3, 0.0, true, true);
      addCylinder(bodyGroup, std(0xff7e75, { roughness: 0.62 }), 0.174, 0.177, 0.036, 24, 0, 1.272, 0.0, false, false);
      break;
    }
    default:
      break;
  }

  if (spec.backpack) {
    const packMat = std(spec.backpack, { roughness: 0.62 });
    addRounded(bodyGroup, packMat, 0.28, 0.29, 0.145, 0.075, 0, 0.82, -0.178);
    addRounded(bodyGroup, accent, 0.18, 0.08, 0.033, 0.025, 0, 0.78, -0.257);
    for (const side of [-1, 1]) {
      addRounded(bodyGroup, packMat, 0.045, 0.34, 0.048, 0.02, side * 0.16, 0.85, -0.035);
    }
  }

  mergeGroupToSingleMesh(bodyGroup, sharedMaterial, true, true);

  // ---------- руки (вращаются в плечах) ----------
  function makeArm(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.236, 0.885, 0);
    const part = new THREE.Group();
    pivot.add(part);
    addRounded(part, shirt, 0.1, 0.21, 0.112, 0.046, 0, -0.075, 0);
    addRounded(part, skin, 0.078, 0.19, 0.087, 0.038, 0, -0.235, 0);
    addSphere(part, skin, 0.06, 0, -0.352, 0, false, false, 10);
    mergeGroupToSingleMesh(part, sharedMaterial, false, true);
    rig.add(pivot);
    return pivot;
  }
  const armL = makeArm(-1);
  const armR = makeArm(1);
  armL.rotation.z = -0.09;
  armR.rotation.z = 0.09;

  // ---------- ноги (вращаются в бедре) ----------
  function makeLeg(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.095, 0.53, 0);
    const part = new THREE.Group();
    pivot.add(part);
    addRounded(part, shorts, 0.118, 0.215, 0.15, 0.052, 0, -0.08, 0);
    addRounded(part, skin, 0.09, 0.25, 0.105, 0.043, 0, -0.285, 0.012);
    addRounded(part, white, 0.099, 0.06, 0.11, 0.028, 0, -0.405, 0.012);
    addRounded(part, shoes, 0.125, 0.085, 0.21, 0.043, 0, -0.48, 0.042);
    addRounded(part, white, 0.128, 0.028, 0.213, 0.014, 0, -0.522, 0.042);
    mergeGroupToSingleMesh(part, sharedMaterial, true, true);
    rig.add(pivot);
    return pivot;
  }
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  return { root, rig, armL, armR, legL, legR };
}

/* ============================================================
   Граф прогулочных дорожек, площади и ответвлений
   ============================================================ */

const PLAZA = { x: 2.8, z: 6.1, ring: 3.55, topOffset: 0.15 };
const CAROUSEL_GUARD = { x: -6.6, z: 11.2, r: 4.08 };
const WHEEL_GUARD = { x: 15.6, z: -4.6, r: 5.46 };

function insideExclusion(x, z) {
  if (Math.hypot(x - PLAZA.x, z - PLAZA.z) < 3.32) return true;
  if (Math.hypot(x - CAROUSEL_GUARD.x, z - CAROUSEL_GUARD.z) < CAROUSEL_GUARD.r) return true;
  if (Math.hypot(x - WHEEL_GUARD.x, z - WHEEL_GUARD.z) < WHEEL_GUARD.r) return true;
  return false;
}

function buildWalkGraph(environment) {
  const nodes = [];
  const addNode = (x, z, y, kind, pathName = "") => {
    const id = nodes.length;
    nodes.push({ id, x, z, y, kind, pathName, neighbors: new Set() });
    return id;
  };
  const addEdge = (a, b) => {
    if (a === b) return;
    nodes[a].neighbors.add(b);
    nodes[b].neighbors.add(a);
  };

  // Кольцо вокруг фонтана — центральная «сцена», по которой дети бегают по кругу.
  const plazaY = terrainHeight(PLAZA.x, PLAZA.z) + PLAZA.topOffset;
  const ringCount = 24;
  const ringNodes = [];
  for (let i = 0; i < ringCount; i++) {
    const a = (i / ringCount) * TAU;
    const id = addNode(PLAZA.x + Math.cos(a) * PLAZA.ring, PLAZA.z + Math.sin(a) * PLAZA.ring, plazaY, "plaza");
    ringNodes.push(id);
  }
  for (let i = 0; i < ringCount; i++) addEdge(ringNodes[i], ringNodes[(i + 1) % ringCount]);

  const pathNodes = {};
  for (const [name, def] of Object.entries(PATH_DEFINITIONS)) {
    const curve = environment.paths[name].curve;
    const length = curve.getLength();
    const count = Math.max(4, Math.round(length / 1.4));
    let prevId = null;
    const ids = [];
    for (let i = 0; i <= count; i++) {
      const p = curve.getPointAt(i / count);
      if (insideExclusion(p.x, p.z)) {
        prevId = null;
        continue;
      }
      const y = terrainHeight(p.x, p.z) + 0.098;
      const id = addNode(p.x, p.z, y, "path", name);
      ids.push(id);
      if (prevId !== null) addEdge(prevId, id);
      prevId = id;
    }
    pathNodes[name] = ids;
  }

  // Примыкания дорожек к кольцу площади.
  for (const node of nodes) {
    if (node.kind === "plaza") continue;
    let best = -1;
    let bestDist = Infinity;
    for (const rid of ringNodes) {
      const rn = nodes[rid];
      const d = Math.hypot(node.x - rn.x, node.z - rn.z);
      if (d < bestDist) {
        bestDist = d;
        best = rid;
      }
    }
    if (bestDist < 2.55) addEdge(node.id, best);
  }

  // Стыки дорожек и ответвлений (узлы разных дорожек, стоящие рядом).
  for (let i = 0; i < nodes.length; i++) {
    const a = nodes[i];
    if (a.kind !== "path") continue;
    for (let j = i + 1; j < nodes.length; j++) {
      const b = nodes[j];
      if (b.kind !== "path" || a.pathName === b.pathName) continue;
      if (Math.hypot(a.x - b.x, a.z - b.z) < 1.85) addEdge(i, j);
    }
  }

  // Оставляем только связную компоненту, достижимую из центра площади.
  const seen = new Set();
  const queue = [ringNodes[0]];
  seen.add(ringNodes[0]);
  for (let qi = 0; qi < queue.length; qi++) {
    const id = queue[qi];
    for (const nb of nodes[id].neighbors) {
      if (!seen.has(nb)) {
        seen.add(nb);
        queue.push(nb);
      }
    }
  }
  const validNodes = [...seen];

  function shortestPath(start, goal) {
    if (start === goal) return [start];
    const n = nodes.length;
    const prev = new Int32Array(n);
    prev.fill(-1);
    prev[start] = start;
    const q = [start];
    for (let qi = 0; qi < q.length; qi++) {
      const id = q[qi];
      for (const nb of nodes[id].neighbors) {
        if (prev[nb] !== -1 || !seen.has(nb)) continue;
        prev[nb] = id;
        if (nb === goal) {
          qi = q.length;
          break;
        }
        q.push(nb);
      }
    }
    if (prev[goal] === -1) return null;
    const route = [];
    let cur = goal;
    while (cur !== start) {
      route.push(cur);
      cur = prev[cur];
    }
    route.push(start);
    route.reverse();
    return route;
  }

  return {
    nodes,
    ringNodes,
    pathNodes,
    validNodes,
    shortestPath
  };
}

/* ============================================================
   Случайные прогулки-пробежки по графу
   ============================================================ */

function shortestAngle(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function createKids(scene, environment) {
  const group = new THREE.Group();
  group.name = "Дети";
  scene.add(group);

  const graph = buildWalkGraph(environment);
  const { nodes, validNodes, shortestPath } = graph;
  const sharedMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.69,
    metalness: 0.02
  });

  const startKinds = ["plaza", "main", "east", "west", "wheel", "carousel", "tentSouth", "tentTeal"];
  const states = [];
  const globalRand = mulberry32(80123);

  for (let i = 0; i < KID_CONFIGS.length; i++) {
    const spec = KID_CONFIGS[i];
    const rigParts = makeKidRig(spec, i, sharedMaterial);
    group.add(rigParts.root);
    const state = {
      index: i,
      spec,
      ...rigParts,
      rand: mulberry32(spec.seed * 7919 + 17),
      node: -1,
      x: 0,
      z: 0,
      y: 0,
      yaw: 0,
      speed: spec.speed,
      phase: spec.seed * 1.731,
      gait: 0,
      weave: 0,
      pause: 0,
      moving: false,
      route: null,
      routeIndex: 0,
      progress: 0,
      runs: 0,
      distance: 0,
      movingTime: 0,
      pausedTime: 0,
      presence: 1,
      targetPresence: 1
    };
    // стартовые узлы распределены по разным зонам парка
    const wantedKind = startKinds[i % startKinds.length];
    let candidates = validNodes.filter((id) => nodes[id].kind === wantedKind);
    if (!candidates.length) candidates = validNodes.filter((id) => nodes[id].kind === "path");
    if (!candidates.length) candidates = validNodes.slice();
    let startId = candidates[Math.floor(state.rand() * candidates.length)];
    for (let attempt = 0; attempt < 12; attempt++) {
      const tooClose = states.some((other) => Math.hypot(nodes[startId].x - other.x, nodes[startId].z - other.z) < 3.2);
      if (!tooClose) break;
      startId = candidates[Math.floor(state.rand() * candidates.length)];
    }
    state.node = startId;
    state.x = nodes[startId].x;
    state.z = nodes[startId].z;
    state.y = nodes[startId].y;
    state.pause = 0;
    states.push(state);
  }

  function pickDestination(state) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const id = validNodes[Math.floor(state.rand() * validNodes.length)];
      const d = Math.hypot(nodes[id].x - state.x, nodes[id].z - state.z);
      const minDistance = attempt < 18 ? 6.0 : 2.0;
      if (id !== state.node && d > minDistance) return id;
    }
    return validNodes[Math.floor(state.rand() * validNodes.length)];
  }

  function chooseRoute(state) {
    const goal = pickDestination(state);
    const route = shortestPath(state.node, goal);
    if (!route || route.length < 2) {
      state.route = null;
      state.pause = 0.45;
      return false;
    }
    state.route = route;
    state.routeIndex = 1;
    state.moving = true;
    return true;
  }

  function step(dt) {
    if (dt <= 0) return;
    for (const state of states) {
      let moving = false;
      if (state.pause > 0) {
        state.pause -= dt;
        state.pausedTime += dt;
        state.moving = false;
      } else {
        if (!state.route || state.routeIndex >= state.route.length) {
          if (!chooseRoute(state)) {
            state.gait = damp(state.gait, 0, 10, dt);
          }
        }
        if (state.route && state.routeIndex < state.route.length) {
          const target = nodes[state.route[state.routeIndex]];
          let dx = target.x - state.x;
          let dz = target.z - state.z;
          let dist = Math.hypot(dx, dz);
          if (dist < 1e-5) {
            state.x = target.x;
            state.z = target.z;
            state.y = target.y;
            state.node = target.id;
            state.routeIndex++;
          } else {
            const cruise = state.speed * (1 + 0.085 * Math.sin(state.phase * 0.47 + state.spec.seed));
            const move = cruise * dt;
            if (dist <= move + 0.025) {
              state.distance += dist;
              state.progress += dist;
              state.x = target.x;
              state.z = target.z;
              state.y = target.y;
              state.node = target.id;
              state.routeIndex++;
              if (state.routeIndex >= state.route.length) {
                state.runs++;
                state.pause = 0.32 + state.rand() * 1.15;
                state.route = null;
                state.moving = false;
                moving = false;
              } else {
                moving = true;
                state.moving = true;
              }
            } else {
              const stepLen = Math.min(move, dist);
              state.x += (dx / dist) * stepLen;
              state.z += (dz / dist) * stepLen;
              state.distance += stepLen;
              state.progress += stepLen;
              state.y = damp(state.y, target.y, 9, dt);
              const desiredYaw = Math.atan2(dx, dz);
              state.yaw += shortestAngle(state.yaw, desiredYaw) * Math.min(1, dt * 9.5);
              moving = true;
              state.moving = true;
            }
          }
        }
      }

      // Если маршрут только что закончился на последнем шаге, не дёргаем позу.
      const isMoving = moving || state.moving;
      state.gait = damp(state.gait, isMoving ? 1 : 0, 9, dt);
      state.weave = damp(state.weave, isMoving ? 1 : 0, 7, dt);
      if (isMoving) {
        state.phase += dt * (5.15 + state.speed * 1.95);
        state.movingTime += dt;
      } else {
        state.phase += dt * 1.35;
      }

      // Небольшое «виляние» по ширине дорожки, чтобы бег не был механически прямым.
      let lateral = 0;
      let perpX = 0;
      let perpZ = 0;
      if (state.route && state.routeIndex < state.route.length) {
        const target = nodes[state.route[state.routeIndex]];
        const vx = target.x - state.x;
        const vz = target.z - state.z;
        const vl = Math.hypot(vx, vz) || 1;
        perpX = -vz / vl;
        perpZ = vx / vl;
        lateral = Math.sin(state.phase * 0.52 + state.spec.seed * 0.61) * 0.105 * state.weave;
      }
      const renderX = state.x + perpX * lateral;
      const renderZ = state.z + perpZ * lateral;
      state.root.position.set(renderX, state.y + 0.004, renderZ);
      state.root.rotation.y = state.yaw;
      const presenceK = 1 - Math.exp(-dt * 7.0);
      state.presence += (state.targetPresence - state.presence) * presenceK;
      if (Math.abs(state.presence - state.targetPresence) < 0.002) state.presence = state.targetPresence;
      state.root.visible = state.presence > 0.02;
      state.root.scale.setScalar(Math.max(state.presence, 0.001));

      const swing = Math.sin(state.phase) * state.gait;
      const stride = Math.sin(state.phase * 1.9 + state.spec.seed) * 0.012 * state.gait;
      state.legL.rotation.x = swing * 0.74;
      state.legR.rotation.x = -swing * 0.74;
      state.armL.rotation.x = -swing * 0.58 + stride;
      state.armR.rotation.x = swing * 0.58 - stride;
      state.rig.position.y = Math.abs(Math.sin(state.phase)) * 0.058 * state.gait;
      state.rig.rotation.x = 0.115 * state.gait + Math.sin(state.phase * 2) * 0.012 * state.gait;
      state.rig.rotation.z =
        Math.sin(state.phase * 0.5 + state.spec.seed * 2.1) * 0.02 * state.gait +
        Math.sin(state.phase * 0.6 + state.index) * 0.012 * (1 - state.gait);
    }
  }

  // Небольшая «разминка» до первого кадра: дети уже бегут в разных местах парка,
  // а не стоят рядком на стартовых узлах.
  for (let i = 0; i < 330; i++) step(1 / 60);

  function setMode(mode, { immediate = false } = {}) {
    const active = new Set(KID_ACTIVE_MODES[mode] || []);
    for (const state of states) {
      const on = active.has(state.index);
      state.targetPresence = on ? 1 : 0;
      if (immediate) {
        state.presence = state.targetPresence;
        state.root.visible = on;
        state.root.scale.setScalar(on ? 1 : 0.001);
      }
    }
  }
  setMode("day", { immediate: true });

  return {
    group,
    count: states.length,
    graph,
    setMode,
    update(dt) {
      step(dt);
    },
    debug: {
      states,
      graph
    }
  };
}
