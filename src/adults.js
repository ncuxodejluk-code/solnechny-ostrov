import * as THREE from "three";
import {
  damp,
  mulberry32,
  std,
  addMesh,
  addRounded,
  addSphere,
  addCylinder
} from "./lib.js";
import { mergeGroupToSingleMesh } from "./kids.js";

/* ============================================================
   Взрослые: спокойные прогулки по дорожкам вечером и ночью
   ============================================================ */

const ADULT_CONFIGS = [
  {
    shirt: 0xff7466, bottom: 0xf1ddb3, bottomType: "shorts", shoes: 0x9a633f,
    skin: 0xf0bb96, hair: 0x5a3724, hairStyle: "sunhat", hatColor: 0xffdf9d,
    accent: 0xfff0c9, speed: 1.08, seed: 101, bag: 0xffd05a
  },
  {
    shirt: 0x2ca6a1, bottom: 0x2c5073, bottomType: "shorts", shoes: 0xfff2da,
    skin: 0xb17a55, hair: 0x2a211b, hairStyle: "cap", hatColor: 0xf4d26c,
    accent: 0xfff1d0, speed: 1.2, seed: 113
  },
  {
    shirt: 0xffd052, bottom: 0x1eb2ac, bottomType: "dress", shoes: 0xf4e0b8,
    skin: 0x8d5c42, hair: 0x211816, hairStyle: "bun",
    accent: 0xfff3d5, speed: 1.0, seed: 127, bag: 0xff806f
  },
  {
    shirt: 0x69b9eb, bottom: 0xd7b782, bottomType: "pants", shoes: 0xfff3dd,
    skin: 0xf5cda9, hair: 0xc58d4e, hairStyle: "sunhat", hatColor: 0xfff0cc,
    accent: 0xffd161, speed: 1.25, seed: 131, bag: 0xff977a
  },
  {
    shirt: 0x9a7ce0, bottom: 0x2b3548, bottomType: "shorts", shoes: 0xf0c28c,
    skin: 0xd99e73, hair: 0x3e281e, hairStyle: "ponytail",
    accent: 0xffe098, speed: 1.05, seed: 149, bag: 0x29b7b0
  },
  {
    shirt: 0x7cc660, bottom: 0xf0dfb6, bottomType: "shorts", shoes: 0x292929,
    skin: 0x7e523e, hair: 0x1c1512, hairStyle: "cap", hatColor: 0x1da6a8,
    accent: 0xfff2d4, speed: 1.16, seed: 157
  },
  {
    shirt: 0xff8fb4, bottom: 0xf3ead8, bottomType: "pants", shoes: 0xffb54a,
    skin: 0xf3c9a3, hair: 0x9f5d3d, hairStyle: "bun",
    accent: 0xfff1cd, speed: 1.02, seed: 163, bag: 0xffcb5b
  },
  {
    shirt: 0xffa34b, bottom: 0x3d6b90, bottomType: "shorts", shoes: 0xfff1d8,
    skin: 0xb57c5a, hair: 0x33231b, hairStyle: "short",
    accent: 0xfff2d7, speed: 1.28, seed: 179, bag: 0x16aaa5
  }
];

// Вечером на дорожках семь взрослых, ночью — только трое; днём их нет.
const ADULT_ACTIVE_MODES = {
  day: [],
  evening: [0, 1, 2, 3, 4, 5, 6],
  night: [0, 2, 5]
};

function makeAdultRig(spec, index, sharedMaterial) {
  const root = new THREE.Group();
  root.name = `Взрослый ${index + 1}`;
  const rig = new THREE.Group();
  root.add(rig);

  const skin = std(spec.skin, { roughness: 0.76 });
  const hair = std(spec.hair, { roughness: 0.84 });
  const shirt = std(spec.shirt, { roughness: 0.7 });
  const bottom = std(spec.bottom, { roughness: 0.72 });
  const shoes = std(spec.shoes, { roughness: 0.62 });
  const accent = std(spec.accent, { roughness: 0.68 });
  const dark = std(0x2b211c, { roughness: 0.72 });
  const white = std(0xfff7e9, { roughness: 0.7 });
  const blush = std(0xf48c82, { roughness: 0.82 });

  // Корпус, голова и причёска
  const bodyGroup = new THREE.Group();
  rig.add(bodyGroup);
  addRounded(bodyGroup, shirt, 0.42, 0.46, 0.25, 0.12, 0, 1.16, 0);
  addRounded(bodyGroup, accent, 0.428, 0.065, 0.258, 0.03, 0, 0.955, 0);
  if (spec.bottomType === "dress") {
    addMesh(bodyGroup, new THREE.CylinderGeometry(0.205, 0.33, 0.5, 20, 1, false), bottom, 0, 0.78, 0);
    addRounded(bodyGroup, accent, 0.36, 0.055, 0.28, 0.03, 0, 0.965, 0);
  } else {
    addRounded(bodyGroup, bottom, 0.36, 0.25, 0.24, 0.085, 0, 0.86, 0);
  }
  addCylinder(bodyGroup, skin, 0.058, 0.066, 0.1, 12, 0, 1.43, 0);
  addSphere(bodyGroup, skin, 0.16, 0, 1.575, 0.012, true, true, 18);
  for (const side of [-1, 1]) {
    addSphere(bodyGroup, skin, 0.033, side * 0.157, 1.57, 0.002, false, false, 10);
    addSphere(bodyGroup, dark, 0.018, side * 0.06, 1.592, 0.16, false, false, 8);
    const cheek = addSphere(bodyGroup, blush, 0.024, side * 0.1, 1.537, 0.14, false, false, 8);
    cheek.scale.set(0.024, 0.013, 0.008);
  }
  const smile = addMesh(bodyGroup, new THREE.TorusGeometry(0.037, 0.0085, 5, 14, Math.PI), dark, 0, 1.524, 0.166, false, false);
  smile.rotation.z = Math.PI;

  // волосы и головные уборы
  addSphere(bodyGroup, hair, 0.166, 0, 1.606, -0.012, false, false, 16);
  addSphere(bodyGroup, hair, 0.085, -0.085, 1.66, 0.078, false, false, 12);
  addSphere(bodyGroup, hair, 0.072, 0.07, 1.67, 0.066, false, false, 12);
  switch (spec.hairStyle) {
    case "bun": {
      addSphere(bodyGroup, hair, 0.086, 0, 1.735, -0.085, false, false, 12);
      addSphere(bodyGroup, accent, 0.038, 0, 1.705, -0.055, false, false, 10);
      break;
    }
    case "ponytail": {
      addSphere(bodyGroup, hair, 0.07, 0, 1.68, -0.17, false, false, 12);
      addSphere(bodyGroup, hair, 0.08, 0, 1.55, -0.215, false, false, 12);
      addSphere(bodyGroup, accent, 0.04, 0, 1.655, -0.15, false, false, 10);
      break;
    }
    case "cap": {
      const capMat = std(spec.hatColor || spec.accent, { roughness: 0.58 });
      addCylinder(bodyGroup, capMat, 0.168, 0.177, 0.1, 24, 0, 1.7, 0.0, true, true);
      const brim = addRounded(bodyGroup, capMat, 0.29, 0.03, 0.21, 0.014, 0, 1.66, 0.132);
      brim.rotation.x = 0.06;
      addSphere(bodyGroup, white, 0.032, 0, 1.7, 0.17, false, false, 10);
      break;
    }
    case "sunhat": {
      const hatMat = std(spec.hatColor || 0xfff0c8, { roughness: 0.7 });
      addCylinder(bodyGroup, hatMat, 0.235, 0.255, 0.038, 24, 0, 1.69, 0.005, true, true);
      addCylinder(bodyGroup, hatMat, 0.155, 0.178, 0.105, 24, 0, 1.745, 0.0, true, true);
      addCylinder(bodyGroup, std(spec.shirt, { roughness: 0.62 }), 0.181, 0.184, 0.034, 24, 0, 1.717, 0.0, false, false);
      break;
    }
    default:
      break;
  }

  if (spec.bag) {
    const packMat = std(spec.bag, { roughness: 0.62 });
    addRounded(bodyGroup, packMat, 0.29, 0.32, 0.15, 0.075, 0, 1.16, -0.18);
    addRounded(bodyGroup, accent, 0.19, 0.085, 0.034, 0.025, 0, 1.11, -0.262);
    for (const side of [-1, 1]) {
      addRounded(bodyGroup, packMat, 0.046, 0.4, 0.048, 0.02, side * 0.165, 1.18, -0.035);
    }
  }
  mergeGroupToSingleMesh(bodyGroup, sharedMaterial, true, true);

  // Руки: плечи на уровне 1.33, кисти — на уровне бёдер.
  function makeArm(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.258, 1.325, 0);
    const part = new THREE.Group();
    pivot.add(part);
    addRounded(part, shirt, 0.105, 0.23, 0.12, 0.05, 0, -0.08, 0);
    addRounded(part, skin, 0.085, 0.23, 0.095, 0.042, 0, -0.28, 0);
    addSphere(part, skin, 0.062, 0, -0.4, 0, false, false, 10);
    mergeGroupToSingleMesh(part, sharedMaterial, false, true);
    rig.add(pivot);
    return pivot;
  }
  const armL = makeArm(-1);
  const armR = makeArm(1);
  armL.rotation.z = -0.075;
  armR.rotation.z = 0.075;

  // Ноги: бедро на уровне 0.84, подошва — чуть выше нуля.
  function makeLeg(side) {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.107, 0.84, 0);
    const part = new THREE.Group();
    pivot.add(part);
    addRounded(part, bottom, 0.132, 0.28, 0.155, 0.055, 0, -0.12, 0);
    if (spec.bottomType === "pants") {
      addRounded(part, bottom, 0.112, 0.39, 0.12, 0.045, 0, -0.43, 0.008);
      addRounded(part, shoes, 0.13, 0.09, 0.215, 0.045, 0, -0.72, 0.048);
    } else {
      addRounded(part, skin, 0.096, 0.38, 0.108, 0.042, 0, -0.43, 0.008);
      addRounded(part, white, 0.101, 0.065, 0.112, 0.027, 0, -0.59, 0.008);
      addRounded(part, shoes, 0.13, 0.09, 0.215, 0.045, 0, -0.72, 0.048);
    }
    addRounded(part, spec.bottomType === "pants" ? white : shoes, 0.132, 0.03, 0.22, 0.014, 0, -0.795, 0.048);
    mergeGroupToSingleMesh(part, sharedMaterial, true, true);
    rig.add(pivot);
    return pivot;
  }
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  return { root, rig, armL, armR, legL, legR };
}

function shortestAngle(from, to) {
  return Math.atan2(Math.sin(to - from), Math.cos(to - from));
}

export function createAdults(scene, environment, graph) {
  const group = new THREE.Group();
  group.name = "Взрослые";
  scene.add(group);

  const { nodes, validNodes, shortestPath } = graph;
  const sharedMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    vertexColors: true,
    roughness: 0.68,
    metalness: 0.02
  });
  const startKinds = ["plaza", "main", "east", "west", "wheel", "carousel", "tentSouth", "tentTeal"];
  const states = [];

  for (let i = 0; i < ADULT_CONFIGS.length; i++) {
    const spec = ADULT_CONFIGS[i];
    const rigParts = makeAdultRig(spec, i, sharedMaterial);
    group.add(rigParts.root);
    const state = {
      index: i,
      spec,
      ...rigParts,
      rand: mulberry32(spec.seed * 6151 + 53),
      node: -1,
      x: 0,
      z: 0,
      y: 0,
      yaw: 0,
      speed: spec.speed,
      phase: spec.seed * 1.37,
      gait: 0,
      weave: 0,
      pause: 0.3 + (i % 4) * 0.6,
      moving: false,
      route: null,
      routeIndex: 0,
      runs: 0,
      distance: 0,
      presence: 0,
      targetPresence: 0
    };
    const wantedKind = startKinds[i % startKinds.length];
    let candidates = validNodes.filter((id) => nodes[id].kind === wantedKind);
    if (!candidates.length) candidates = validNodes.filter((id) => nodes[id].kind === "path");
    if (!candidates.length) candidates = validNodes.slice();
    let startId = candidates[Math.floor(state.rand() * candidates.length)];
    for (let attempt = 0; attempt < 12; attempt++) {
      const tooClose = states.some((other) => Math.hypot(nodes[startId].x - other.x, nodes[startId].z - other.z) < 2.5);
      if (!tooClose) break;
      startId = candidates[Math.floor(state.rand() * candidates.length)];
    }
    state.node = startId;
    state.x = nodes[startId].x;
    state.z = nodes[startId].z;
    state.y = nodes[startId].y;
    states.push(state);
  }

  function pickDestination(state) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const id = validNodes[Math.floor(state.rand() * validNodes.length)];
      const d = Math.hypot(nodes[id].x - state.x, nodes[id].z - state.z);
      if (id !== state.node && d > (attempt < 18 ? 5.0 : 2.0)) return id;
    }
    return validNodes[Math.floor(state.rand() * validNodes.length)];
  }

  function chooseRoute(state) {
    const goal = pickDestination(state);
    const route = shortestPath(state.node, goal);
    if (!route || route.length < 2) {
      state.route = null;
      state.pause = 0.5;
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
        state.moving = false;
      } else {
        if (!state.route || state.routeIndex >= state.route.length) chooseRoute(state);
        if (state.route && state.routeIndex < state.route.length) {
          const target = nodes[state.route[state.routeIndex]];
          const dx = target.x - state.x;
          const dz = target.z - state.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 1e-5) {
            state.x = target.x;
            state.z = target.z;
            state.y = target.y;
            state.node = target.id;
            state.routeIndex++;
            moving = state.routeIndex < state.route.length;
          } else {
            const cruise = state.speed * (1 + 0.045 * Math.sin(state.phase * 0.31 + state.spec.seed));
            const move = cruise * dt;
            if (dist <= move + 0.022) {
              state.distance += dist;
              state.x = target.x;
              state.z = target.z;
              state.y = target.y;
              state.node = target.id;
              state.routeIndex++;
              if (state.routeIndex >= state.route.length) {
                state.runs++;
                state.pause = 0.75 + state.rand() * 2.1;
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
              state.y = damp(state.y, target.y, 8, dt);
              const desiredYaw = Math.atan2(dx, dz);
              state.yaw += shortestAngle(state.yaw, desiredYaw) * Math.min(1, dt * 7.5);
              moving = true;
              state.moving = true;
            }
          }
        }
      }

      const isMoving = moving || state.moving;
      state.gait = damp(state.gait, isMoving ? 1 : 0, 7, dt);
      state.weave = damp(state.weave, isMoving ? 1 : 0, 6, dt);
      if (isMoving) state.phase += dt * (3.25 + state.speed * 2.05);
      else state.phase += dt * 1.05;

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
        lateral = Math.sin(state.phase * 0.33 + state.spec.seed * 0.7) * 0.085 * state.weave;
      }
      const renderX = state.x + perpX * lateral;
      const renderZ = state.z + perpZ * lateral;
      state.root.position.set(renderX, state.y + 0.004, renderZ);
      state.root.rotation.y = state.yaw;

      const presenceK = 1 - Math.exp(-dt * 6.0);
      state.presence += (state.targetPresence - state.presence) * presenceK;
      if (Math.abs(state.presence - state.targetPresence) < 0.002) state.presence = state.targetPresence;
      state.root.visible = state.presence > 0.02;
      state.root.scale.setScalar(Math.max(state.presence, 0.001));

      const swing = Math.sin(state.phase) * state.gait;
      state.legL.rotation.x = swing * 0.42;
      state.legR.rotation.x = -swing * 0.42;
      state.armL.rotation.x = -swing * 0.3;
      state.armR.rotation.x = swing * 0.3;
      state.rig.position.y = Math.abs(Math.sin(state.phase)) * 0.022 * state.gait;
      state.rig.rotation.x = 0.038 * state.gait + Math.sin(state.phase * 2) * 0.006 * state.gait;
      state.rig.rotation.z =
        Math.sin(state.phase * 0.36 + state.spec.seed * 1.7) * 0.014 * state.gait +
        Math.sin(state.phase * 0.5 + state.index) * 0.012 * (1 - state.gait);
    }
  }

  // Взрослые тоже заранее «расходятся» по парку, пока скрыты в дневном режиме.
  for (let i = 0; i < 360; i++) step(1 / 60);

  function setMode(mode, { immediate = false } = {}) {
    const active = new Set(ADULT_ACTIVE_MODES[mode] || []);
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
    setMode,
    update(dt) {
      step(dt);
    },
    debug: { states }
  };
}
