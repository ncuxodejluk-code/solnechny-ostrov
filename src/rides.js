import * as THREE from "three";
import {
  TAU,
  UP,
  clamp,
  lerp,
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
  carouselFloorTexture
} from "./lib.js";
import { registerBasicBulbMaterial } from "./lanterns.js";

const _tmpA = new THREE.Vector3();
const _tmpQ = new THREE.Quaternion();
const _tmpM = new THREE.Matrix4();

function frame() {
  return {
    pos: new THREE.Vector3(),
    right: new THREE.Vector3(),
    up: new THREE.Vector3(),
    tangent: new THREE.Vector3()
  };
}

/* ============================================================
   Пять американских горок: маршруты, палитры и поезда
   ============================================================ */

export const COASTER_DEFS = [
  {
    id: "thunderbird",
    name: "Гром-птица",
    signName: "ГРОМ-ПТИЦА",
    signSub: "АМЕРИКАНСКИЕ ГОРКИ",
    signBg: "#a82f35",
    signAccent: "#ffd35f",
    railColor: 0xf0443f,
    tieColor: 0xffe4ae,
    postColor: 0xf1d4a0,
    braceColor: 0xd3a36c,
    spineColor: 0xbd8b5c,
    stationWood: 0xd8aa70,
    stationDark: 0x9b6f4b,
    roofA: "#e7514b",
    roofB: "#fff0cf",
    speedMin: 6.7,
    speedMax: 15.2,
    maxHeight: 16.4,
    initialProgress: 0.277,
    train: [
      { body: 0xef5448, accent: 0xffcf4c },
      { body: 0xffb930, accent: 0x12a6a0 },
      { body: 0x14a6a4, accent: 0xffe1a1 },
      { body: 0xf2748f, accent: 0xffcf4c }
    ],
    points: [
      [0.2, 3.05, -1.0], [-4.8, 3.3, -1.08], [-9.5, 7.8, -3.6], [-14.8, 14.2, -7.0],
      [-19.5, 16.4, -12.2], [-22.0, 15.0, -17.6], [-25.2, 12.0, -17.6], [-27.6, 7.8, -12.0],
      [-28.0, 6.2, -5.5], [-28.2, 7.6, 1.5], [-27.2, 10.8, 8.5], [-27.4, 7.4, 15.0],
      [-27.0, 9.0, 21.2], [-21.5, 7.2, 24.3], [-14.0, 9.5, 24.4], [-8.0, 6.5, 24.2],
      [-2.5, 8.5, 23.4], [3.0, 6.8, 23.8], [9.5, 9.2, 23.8], [15.0, 7.0, 21.5],
      [20.5, 9.0, 17.5], [24.8, 7.2, 12.5], [27.8, 9.8, 7.5], [29.2, 11.0, 2.0],
      [29.4, 7.5, -3.0], [28.6, 12.2, -8.5], [26.0, 8.0, -14.0], [22.0, 11.5, -19.0],
      [16.5, 7.2, -22.0], [10.5, 7.0, -21.5], [6.0, 8.2, -17.0], [4.0, 6.0, -11.5],
      [3.5, 5.0, -7.0], [2.8, 3.8, -3.2]
    ]
  },
  {
    id: "emerald-dragon",
    name: "Изумрудный дракон",
    signName: "ИЗУМРУДНЫЙ ДРАКОН",
    signSub: "ЗЕЛЁНЫЙ СКОРОСТНОЙ ПОЕЗД",
    signBg: "#0b5a4b",
    signAccent: "#ffd46c",
    railColor: 0x17b888,
    tieColor: 0xd9efd6,
    postColor: 0xdfe9cc,
    braceColor: 0x79aa8c,
    spineColor: 0x176c59,
    stationWood: 0xc9a878,
    stationDark: 0x6b5940,
    roofA: "#138d70",
    roofB: "#fff3d5",
    speedMin: 7.2,
    speedMax: 16.3,
    maxHeight: 17.8,
    initialProgress: 0.245,
    train: [
      { body: 0x13a87d, accent: 0xffd15a },
      { body: 0xffc33e, accent: 0x0f6d57 },
      { body: 0xf8eccb, accent: 0x16a67e },
      { body: 0xff7567, accent: 0xffd15a }
    ],
    points: [
      [0.2, 3.05, -1.0], [-4.8, 3.3, -1.08], [-9.2, 7.2, -1.8], [-14.0, 13.5, -2.8],
      [-19.5, 17.8, -5.2], [-24.5, 16.5, -9.5], [-25.0, 15.5, -15.5], [-20.8, 12.0, -19.8],
      [-15.0, 7.0, -21.8], [-9.5, 11.8, -23.5], [-3.5, 7.2, -22.6], [2.5, 10.4, -21.2],
      [9.0, 7.0, -23.8], [15.0, 12.0, -23.0], [20.5, 9.0, -20.0], [24.8, 12.2, -15.5],
      [27.6, 9.2, -9.5], [29.0, 6.0, -3.5], [28.0, 8.4, 2.5], [27.2, 11.2, 9.2],
      [21.8, 6.4, 15.5], [16.0, 8.8, 20.5], [10.2, 6.2, 23.2], [4.2, 9.5, 22.7],
      [-1.8, 7.0, 22.8], [-8.0, 9.5, 24.8], [-14.0, 6.4, 24.8], [-20.0, 9.0, 23.0],
      [-25.5, 7.0, 20.5], [-27.5, 8.0, 14.6], [-28.6, 9.5, 8.2], [-27.0, 7.0, 2.5],
      [-23.5, 8.2, 2.2], [-17.5, 8.8, 1.2], [-11.5, 8.2, 1.0], [-6.0, 7.8, 1.2],
      [0.0, 8.0, 2.2], [5.2, 7.0, 1.0], [6.2, 5.2, -2.5], [3.2, 3.9, -3.2]
    ]
  },
  {
    id: "coral-storm",
    name: "Коралловый шторм",
    signName: "КОРАЛЛОВЫЙ ШТОРМ",
    signSub: "ВОЛНЫ, ВЕТЕР И БРЫЗГИ",
    signBg: "#0b6672",
    signAccent: "#ffd56a",
    railColor: 0xff6b59,
    tieColor: 0xe6f3e9,
    postColor: 0xccebe2,
    braceColor: 0x72b6ad,
    spineColor: 0x145e69,
    stationWood: 0xd3aa73,
    stationDark: 0x8e6a4d,
    roofA: "#f06858",
    roofB: "#f2fbf4",
    speedMin: 6.9,
    speedMax: 16.0,
    maxHeight: 17.0,
    initialProgress: 0.26,
    train: [
      { body: 0xff6a5c, accent: 0x2ac1bb },
      { body: 0x20b7b1, accent: 0xffe7a4 },
      { body: 0xffc34c, accent: 0x176c7b },
      { body: 0xff8faf, accent: 0x20b7b1 }
    ],
    points: [
      [0.2, 3.05, -1.0], [-4.8, 3.3, -1.08], [-9.0, 6.8, -3.2], [-13.5, 11.0, -5.8],
      [-18.2, 17.0, -8.0], [-22.8, 11.8, -11.0], [-25.8, 9.0, -13.8], [-25.2, 6.8, -17.2],
      [-22.0, 6.0, -19.8], [-18.0, 10.5, -21.0], [-14.0, 7.0, -23.4], [-9.0, 12.5, -24.6],
      [-3.0, 6.5, -24.0], [3.0, 9.5, -22.2], [9.0, 6.0, -23.8], [15.0, 17.0, -23.2],
      [21.0, 8.0, -20.5], [25.8, 14.0, -15.0], [27.6, 7.0, -9.0], [29.0, 6.0, -3.0],
      [28.0, 11.0, 3.0], [27.6, 8.0, 9.0], [24.0, 6.5, 15.0], [18.5, 11.5, 20.0],
      [12.5, 6.5, 23.3], [6.0, 12.5, 23.6], [0.3, 6.5, 23.2], [-6.0, 12.5, 24.0],
      [-12.5, 6.5, 24.5], [-19.0, 12.0, 23.5], [-25.0, 6.8, 20.0], [-27.8, 11.5, 14.5],
      [-27.8, 6.8, 7.5], [-24.8, 8.2, 1.5], [-20.0, 9.0, 3.0], [-14.0, 10.0, 4.5],
      [-8.0, 7.0, 3.0], [-3.0, 6.8, 1.5], [2.0, 7.5, 1.8], [6.8, 6.5, 0.0],
      [6.5, 5.0, -3.8], [3.0, 3.8, -3.0]
    ]
  },
  {
    id: "gold-rush",
    name: "Золотая лихорадка",
    signName: "ЗОЛОТАЯ ЛИХОРАДКА",
    signSub: "ШАХТЁРСКИЙ ПОЕЗД",
    signBg: "#6a381f",
    signAccent: "#ffd16a",
    railColor: 0xffb632,
    tieColor: 0xf5d794,
    postColor: 0xbb8554,
    braceColor: 0x805537,
    spineColor: 0x6a4328,
    stationWood: 0xc58e5a,
    stationDark: 0x6e4327,
    roofA: "#cf8935",
    roofB: "#f8e5bb",
    speedMin: 6.4,
    speedMax: 14.6,
    maxHeight: 11.8,
    initialProgress: 0.255,
    train: [
      { body: 0xf5b335, accent: 0x7a472b },
      { body: 0x8a5535, accent: 0xffe2a3 },
      { body: 0xff8a43, accent: 0x6a3e25 },
      { body: 0xe8ddc1, accent: 0xf5b335 }
    ],
    points: [
      [0.2, 3.05, -1.0], [-4.8, 3.3, -1.08], [-9.5, 5.2, -4.2], [-15.0, 9.5, -6.8],
      [-21.0, 11.8, -8.5], [-26.0, 9.6, -6.0], [-28.5, 7.0, -2.0], [-28.0, 5.2, 4.5],
      [-27.2, 6.8, 10.8], [-26.8, 9.2, 16.5], [-26.0, 6.5, 21.8], [-21.0, 5.8, 24.5],
      [-14.5, 8.4, 25.0], [-8.0, 5.6, 24.4], [-1.5, 7.8, 23.2], [4.8, 5.8, 23.7],
      [11.0, 8.2, 23.4], [16.5, 6.2, 20.2], [22.0, 8.0, 16.0], [26.6, 6.0, 11.6],
      [28.0, 8.4, 5.5], [28.5, 10.2, -0.5], [27.2, 6.8, -6.5], [24.0, 8.4, -12.2],
      [19.2, 6.4, -16.8], [14.2, 8.8, -20.5], [8.2, 6.0, -19.5], [4.8, 7.6, -14.3],
      [3.8, 5.5, -9.0], [3.2, 4.6, -6.0], [2.8, 3.8, -3.2]
    ]
  },
  {
    id: "lagoon-comet",
    name: "Лазурная комета",
    signName: "ЛАЗУРНАЯ КОМЕТА",
    signSub: "САМАЯ ВЫСОКАЯ И БЫСТРАЯ",
    signBg: "#0a4c82",
    signAccent: "#8cecff",
    railColor: 0x2fa8ff,
    tieColor: 0xe1f2ff,
    postColor: 0xe3edf2,
    braceColor: 0x98b9ca,
    spineColor: 0x1a5783,
    stationWood: 0xcdd9df,
    stationDark: 0x55788a,
    roofA: "#1d86d1",
    roofB: "#fff6dc",
    speedMin: 7.6,
    speedMax: 17.2,
    maxHeight: 21.5,
    initialProgress: 0.24,
    train: [
      { body: 0x299eff, accent: 0xc3eb5a },
      { body: 0xb9e164, accent: 0x163c66 },
      { body: 0xff88ad, accent: 0xd7eefb },
      { body: 0xfff0d3, accent: 0x2da5ff }
    ],
    // Вертикальная петля на западной стороне. Это винтовая окружность:
    // за один оборот она смещается на 2,2 м по X, поэтому вход и выход идут
    // по соседним полосам и рельсы не пересекают сами себя.
    loop: {
      start: [-27.5, 5.2, 7.3],
      end: [-25.3, 5.2, 7.3]
    },
    points: [
      [0.2, 3.05, -1.0], [-4.8, 3.3, -1.08], [-9.4, 8.2, -3.4], [-14.0, 15.0, -6.4],
      [-18.5, 21.5, -10.0], [-22.8, 20.0, -15.0], [-26.5, 17.2, -15.6], [-28.4, 13.0, -12.2],
      [-28.6, 8.8, -6.0], [-28.2, 6.0, 0.5],
      [-27.5, 5.2, 7.3], [-27.36, 5.49, 8.75], [-27.23, 6.31, 9.99], [-27.09, 7.55, 10.81],
      [-26.95, 9.0, 11.1], [-26.81, 10.45, 10.81], [-26.68, 11.69, 9.99], [-26.54, 12.51, 8.75],
      [-26.4, 12.8, 7.3], [-26.26, 12.51, 5.85], [-26.12, 11.69, 4.61], [-25.99, 10.45, 3.79],
      [-25.85, 9.0, 3.5], [-25.71, 7.55, 3.79], [-25.57, 6.31, 4.61], [-25.44, 5.49, 5.85],
      [-25.3, 5.2, 7.3], [-24.9, 5.25, 11.4], [-25.0, 5.5, 15.4], [-25.8, 6.1, 19.3],
      [-21.8, 7.4, 24.3], [-15.5, 12.2, 24.8], [-9.0, 6.8, 24.2],
      [-2.8, 11.5, 23.0], [3.2, 6.6, 23.2], [9.2, 10.2, 23.6], [15.2, 7.0, 21.4],
      [20.8, 10.0, 17.2], [26.2, 7.5, 13.0], [28.5, 11.0, 8.0], [29.0, 9.0, 2.5],
      [29.2, 6.0, -3.0], [27.8, 11.5, -9.5], [24.5, 8.0, -15.0], [19.0, 10.5, -19.5],
      [13.0, 7.0, -22.5], [7.0, 8.5, -19.5], [4.8, 6.5, -13.5], [3.7, 5.0, -8.0],
      [3.0, 4.0, -3.3]
    ]
  }
];

const _beamDir = new THREE.Vector3();

function boxBeamItem(a, b, thickness, depth = thickness) {
  _beamDir.subVectors(b, a);
  const length = _beamDir.length();
  return {
    position: new THREE.Vector3().addVectors(a, b).multiplyScalar(0.5),
    quaternion: new THREE.Quaternion().setFromUnitVectors(UP, _beamDir.multiplyScalar(1 / length)),
    scale: new THREE.Vector3(thickness, length, depth)
  };
}

function makeCar(index, spec, shirtColors, skinColors, hairMat) {
  const car = new THREE.Group();
  car.name = `Вагончик ${index + 1}`;
  const bodyMat = new THREE.MeshPhysicalMaterial({
    color: spec.body,
    roughness: 0.28,
    metalness: 0.32,
    clearcoat: 0.62,
    clearcoatRoughness: 0.17,
    envMapIntensity: 2.4
  });
  const accentMat = std(spec.accent, { roughness: 0.42, metalness: 0.12 });
  const darkMat = std(0x1a4650, { roughness: 0.55, metalness: 0.18 });
  const seatMat = std(0x0f5867, { roughness: 0.72 });
  const stripeMat = std(0xffe8bb, { roughness: 0.65 });

  // тележка и корпус
  addRounded(car, darkMat, 1.12, 0.23, 1.86, 0.09, 0, 0.2, 0);
  addRounded(car, bodyMat, 1.22, 0.58, 1.72, 0.17, 0, 0.51, 0);
  addRounded(car, stripeMat, 1.248, 0.105, 1.725, 0.048, 0, 0.595, 0);
  addRounded(car, accentMat, 1.13, 0.16, 1.55, 0.07, 0, 0.795, 0.03);
  addRounded(car, darkMat, 1.15, 0.16, 0.18, 0.06, 0, 0.23, 0.94);

  // колёса
  const wheelGeo = new THREE.CylinderGeometry(0.155, 0.155, 0.12, 14);
  for (const sx of [-1, 1]) {
    for (const sz of [-0.54, 0.54]) {
      const wheel = addMesh(car, wheelGeo, darkMat, sx * 0.57, 0.115, sz);
      wheel.rotation.z = Math.PI / 2;
    }
  }

  // сиденья, пассажиры и поднятые руки
  const rows = [-0.35, 0.35];
  rows.forEach((rowZ, rowIndex) => {
    for (const side of [-1, 1]) {
      const x = side * 0.3;
      const seatBack = addRounded(car, seatMat, 0.49, 0.4, 0.11, 0.05, x, 0.95, rowZ + 0.19);
      seatBack.rotation.x = -0.1;

      const riderIndex = index * 4 + rowIndex * 2 + (side > 0 ? 1 : 0);
      const shirtMat = std(shirtColors[(riderIndex * 5 + index) % shirtColors.length], { roughness: 0.76 });
      const skinMat = std(skinColors[(riderIndex * 3 + 1) % skinColors.length], { roughness: 0.74 });
      addRounded(car, shirtMat, 0.34, 0.43, 0.26, 0.12, x, 1.05, rowZ);
      const head = addSphere(car, skinMat, 0.145, x, 1.37, rowZ - 0.02, true, true, 14);
      const hair = addSphere(car, hairMat, 0.153, x, 1.43, rowZ - 0.006, false, false, 12);
      hair.scale.set(0.158, 0.087, 0.156);

      if (rowIndex === 0 || (index === 0 && rowIndex === 1 && side < 0)) {
        const handLift = index === 0 && rowIndex === 0 ? 0.13 : 0;
        for (const armSide of [-1, 1]) {
          const shoulder = new THREE.Vector3(x + armSide * 0.13, 1.18, rowZ - 0.01);
          const hand = new THREE.Vector3(x + armSide * (0.26 + handLift * 0.3), 1.48 + handLift, rowZ - 0.08);
          addBeam(car, shoulder, hand, 0.047, skinMat, 8, false, false);
          addSphere(car, skinMat, 0.06, hand.x, hand.y, hand.z, false, false, 8);
        }
      }
    }
  });

  // передний локомотив с «глазами»-фарами
  if (index === 0) {
    addRounded(car, bodyMat, 1.16, 0.3, 0.36, 0.12, 0, 0.46, -0.98);
    addRounded(car, stripeMat, 1.16, 0.12, 0.39, 0.055, 0, 0.38, -1.0);
    const lampMat = new THREE.MeshBasicMaterial({ color: 0xfff0b2, toneMapped: false });
    for (const side of [-1, 1]) {
      addSphere(car, lampMat, 0.078, side * 0.36, 0.54, -1.155, false, false, 10);
    }
    addRounded(car, accentMat, 0.18, 0.2, 0.2, 0.05, 0, 0.72, -1.03);
    addSphere(car, lampMat, 0.065, 0, 0.78, -1.11, false, false, 8);
  }
  car.scale.setScalar(1.08);
  batchStaticGroup(car);
  car.userData.noBatch = true;
  return car;
}

function buildCoaster(scene, def, environment = null) {
  const group = new THREE.Group();
  group.name = `Американская горка «${def.name}»`;
  group.visible = false;
  scene.add(group);

  const curve = new THREE.CatmullRomCurve3(
    def.points.map(([x, y, z]) => new THREE.Vector3(x, y, z)),
    true,
    "centripetal"
  );
  curve.arcLengthDivisions = 2800;
  curve.updateArcLengths();
  const totalLength = curve.getLength();
  const N = 1200;

  const points = [];
  const tangents = [];
  const rights = [];
  const ups = [];
  for (let i = 0; i < N; i++) {
    const t = i / N;
    const p = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t).normalize();
    const right = new THREE.Vector3().crossVectors(tangent, UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, tangent).normalize();
    points.push(p);
    tangents.push(tangent);
    rights.push(right);
    ups.push(up);
  }

  // Вертикальная петля: обычный «верх» здесь переворачивается, поэтому внутри
  // неё кадры переносятся параллельно (без скачков), а после выхода плавно
  // возвращаются к обычной ориентации «вверх».
  let loopStartT = 0;
  let loopEndT = 0;
  if (def.loop) {
    const nearestIndex = (marker) => {
      let best = 0;
      let bestDistance = Infinity;
      for (let i = 0; i < N; i++) {
        const dx = points[i].x - marker[0];
        const dy = points[i].y - marker[1];
        const dz = points[i].z - marker[2];
        const distance = dx * dx + dy * dy + dz * dz;
        if (distance < bestDistance) {
          bestDistance = distance;
          best = i;
        }
      }
      return best;
    };
    const startIndex = nearestIndex(def.loop.start);
    let endIndex = nearestIndex(def.loop.end);
    if (endIndex < startIndex) endIndex += N;
    loopStartT = startIndex / N;
    loopEndT = Math.min(0.999, endIndex / N);
    const blendLength = 38;
    const transported = rights[(startIndex - 1 + N) % N].clone();
    for (let step = 0; step <= endIndex - startIndex + blendLength; step++) {
      const i = (startIndex + step) % N;
      transported.addScaledVector(tangents[i], -transported.dot(tangents[i]));
      if (transported.lengthSq() < 1e-9) break;
      transported.normalize();
      if (step <= endIndex - startIndex) {
        rights[i].copy(transported);
        ups[i].crossVectors(rights[i], tangents[i]).normalize();
      } else {
        const k = (step - (endIndex - startIndex)) / blendLength;
        const blend = k * k * (3 - 2 * k);
        rights[i].multiplyScalar(blend).addScaledVector(transported, 1 - blend).normalize();
        ups[i].crossVectors(rights[i], tangents[i]).normalize();
      }
    }
  }

  // изгиб полотна на поворотах (банкинг)
  const rawBank = [];
  for (let i = 0; i < N; i++) {
    const prev = tangents[(i - 4 + N) % N];
    const next = tangents[(i + 4) % N];
    const curvature = _tmpA.subVectors(next, prev).dot(rights[i]) / (((8 / N) * totalLength) || 1);
    rawBank.push(clamp(curvature * 2.05, -0.52, 0.52));
  }
  let bank = rawBank;
  for (let pass = 0; pass < 4; pass++) {
    const nextBank = new Array(N);
    for (let i = 0; i < N; i++) {
      nextBank[i] = (bank[(i - 1 + N) % N] + bank[i] * 2 + bank[(i + 1) % N]) / 4;
    }
    bank = nextBank;
  }
  const finalRights = [];
  const finalUps = [];
  for (let i = 0; i < N; i++) {
    _tmpQ.setFromAxisAngle(tangents[i], bank[i]);
    finalRights.push(rights[i].clone().applyQuaternion(_tmpQ).normalize());
    finalUps.push(ups[i].clone().applyQuaternion(_tmpQ).normalize());
  }

  function frameAt(t, target = frame()) {
    const wrapped = ((t % 1) + 1) % 1;
    const f = wrapped * N;
    const i0 = Math.floor(f) % N;
    const i1 = (i0 + 1) % N;
    const a = f - Math.floor(f);
    target.pos.lerpVectors(points[i0], points[i1], a);
    target.tangent.lerpVectors(tangents[i0], tangents[i1], a).normalize();
    target.right.lerpVectors(finalRights[i0], finalRights[i1], a).normalize();
    target.up.lerpVectors(finalUps[i0], finalUps[i1], a).normalize();
    return target;
  }

  /* ---------- рельсы ---------- */

  const gauge = 0.62;
  const railLift = 0.075;
  const railMat = new THREE.MeshPhysicalMaterial({
    color: def.railColor,
    roughness: 0.25,
    metalness: 0.3,
    clearcoat: 0.68,
    clearcoatRoughness: 0.15,
    envMapIntensity: 2.6
  });
  for (const side of [-1, 1]) {
    const railPoints = [];
    for (let i = 0; i < N; i++) {
      railPoints.push(
        points[i]
          .clone()
          .addScaledVector(finalRights[i], side * gauge)
          .addScaledVector(finalUps[i], railLift)
      );
    }
    const railCurve = new THREE.CatmullRomCurve3(railPoints, true, "centripetal");
    railCurve.arcLengthDivisions = 1000;
    const tube = new THREE.TubeGeometry(railCurve, 1100, 0.115, 10, true);
    addMesh(group, tube, railMat);
  }
  // продольная деревянная балка под полотном
  {
    const spinePoints = [];
    for (let i = 0; i < N; i += 2) {
      spinePoints.push(points[i].clone().addScaledVector(finalUps[i], -0.25));
    }
    const spineCurve = new THREE.CatmullRomCurve3(spinePoints, true, "centripetal");
    addMesh(group, new THREE.TubeGeometry(spineCurve, 880, 0.18, 8, true), std(def.spineColor, { roughness: 0.86 }));
  }

  /* ---------- шпалы ---------- */

  const tieItems = [];
  const tieCount = Math.floor(totalLength / 0.58);
  const tieFrame = frame();
  for (let i = 0; i < tieCount; i++) {
    frameAt((i + 0.5) / tieCount, tieFrame);
    _tmpA.copy(tieFrame.tangent).negate();
    const q = new THREE.Quaternion().setFromRotationMatrix(
      _tmpM.makeBasis(tieFrame.right, tieFrame.up, _tmpA)
    );
    tieItems.push({
      position: tieFrame.pos.clone().addScaledVector(tieFrame.up, -0.012),
      quaternion: q,
      scale: new THREE.Vector3(gauge * 2 + 0.45, 0.105, 0.235)
    });
  }
  addBoxInstances(group, tieItems, std(def.tieColor, { roughness: 0.72 }));

  /* ---------- деревянные опоры-эстакада ---------- */

  const postItems = [];
  const braceItems = [];
  const footerItems = [];
  const supportFrame = frame();
  const supportCount = Math.round(totalLength / 2.55);
  const postThick = 0.17;
  const pointOnPost = (post, f) =>
    new THREE.Vector3().lerpVectors(post.bottom, post.top, f);

  for (let k = 0; k < supportCount; k++) {
    frameAt(k / supportCount, supportFrame);
    const p = supportFrame.pos;
    const isStation =
      p.x > -5.05 && p.x < 2.9 && p.z > -2.45 && p.z < 0.25;
    if (isStation) continue;
    const supportT = ((k / supportCount) % 1 + 1) % 1;
    if (loopEndT > loopStartT && supportT > loopStartT && supportT < loopEndT) continue;
    if (environment?.pathSamples?.length) {
      const onPath = environment.pathSamples.some((sample) => {
        const dx = p.x - sample.x;
        const dz = p.z - sample.z;
        const radius = sample.r + 0.4;
        return dx * dx + dz * dz < radius * radius;
      });
      if (onPath) continue; // не ставим опоры посреди дорожек
    }
    const ground = terrainHeight(p.x, p.z);
    if (p.y - ground < 0.85) continue;

    const posts = [];
    for (const side of [-1, 1]) {
      const top = p
        .clone()
        .addScaledVector(supportFrame.right, side * 0.63)
        .addScaledVector(supportFrame.up, -0.25);
      const gy = terrainHeight(top.x, top.z);
      const bottom = new THREE.Vector3(top.x, gy - 0.2, top.z);
      if (top.y - bottom.y < 0.65) continue;
      postItems.push(boxBeamItem(bottom, top, postThick, postThick));
      footerItems.push({
        position: new THREE.Vector3(top.x, gy + 0.02, top.z),
        quaternion: new THREE.Quaternion(),
        scale: new THREE.Vector3(0.52, 0.24, 0.52)
      });
      posts.push({ bottom, top });
    }
    if (posts.length < 2) continue;
    const minH = Math.min(posts[0].top.y - posts[0].bottom.y, posts[1].top.y - posts[1].bottom.y);
    const levels =
      minH > 8.2
        ? [0.035, 0.22, 0.41, 0.6, 0.79, 0.945]
        : minH > 4.4
          ? [0.045, 0.3, 0.56, 0.8, 0.945]
          : [0.055, 0.34, 0.64, 0.93];
    for (let li = 1; li < levels.length; li++) {
      const hA = pointOnPost(posts[0], levels[li]);
      const hB = pointOnPost(posts[1], levels[li]);
      braceItems.push(boxBeamItem(hA, hB, 0.095, 0.115));
    }
    for (let bi = 0; bi < levels.length - 1; bi++) {
      const fromLeft = bi % 2 === 0;
      const a = pointOnPost(posts[fromLeft ? 0 : 1], levels[bi] + 0.012);
      const b = pointOnPost(posts[fromLeft ? 1 : 0], levels[bi + 1] - 0.012);
      braceItems.push(boxBeamItem(a, b, 0.08, 0.105));
    }
  }
  addBoxInstances(group, postItems, std(def.postColor, { roughness: 0.84 }));
  addBoxInstances(group, braceItems, std(def.braceColor, { roughness: 0.86 }));
  addBoxInstances(group, footerItems, materials.stone);

  /* ---------- станция с полосатой крышей ---------- */

  const station = new THREE.Group();
  station.name = `Станция «${def.name}»`;
  group.add(station);
  const sx = -1.05;
  const sz = -1.08;
  const deckTop = terrainHeight(sx, sz) + 0.46;
  const stationWood = std(def.stationWood, { roughness: 0.8 });
  const stationDark = std(def.stationDark, { roughness: 0.86 });
  const stationAccentA = std(def.railColor, { roughness: 0.55 });
  const stationAccentB = std(def.tieColor, { roughness: 0.6 });
  addRounded(station, stationWood, 8.0, 0.26, 2.6, 0.1, sx, deckTop - 0.13, sz);
  addRounded(station, materials.cream, 8.06, 0.085, 0.14, 0.03, sx, deckTop - 0.005, sz + 1.25);
  addRounded(station, materials.cream, 8.06, 0.085, 0.14, 0.03, sx, deckTop - 0.005, sz - 1.25);
  addRounded(station, stationDark, 7.2, 0.27, 2.2, 0.06, sx, deckTop - 0.52, sz);

  const postPositions = [];
  for (const px of [sx - 3.65, sx + 3.65]) {
    for (const pz of [sz + 1.36, sz - 1.36]) {
      postPositions.push([px, pz]);
      addRounded(station, materials.cream, 0.16, 3.36, 0.16, 0.04, px, deckTop + 1.65, pz);
      addRounded(station, stationAccentA, 0.26, 0.17, 0.26, 0.055, px, deckTop + 0.2, pz);
      addRounded(station, stationAccentB, 0.23, 0.12, 0.23, 0.05, px, deckTop + 3.17, pz);
    }
  }

  const ridgeY = deckTop + 3.98;
  const eaveDrop = 0.66;
  const roofHalf = 1.92;
  const roofSlope = Math.atan2(eaveDrop, roofHalf);
  const roofMat = new THREE.MeshStandardMaterial({
    map: stripeTexture(def.roofA, def.roofB, 12),
    roughness: 0.77
  });
  const roofFront = addMesh(
    station,
    new THREE.BoxGeometry(8.36, 0.13, 2.15),
    roofMat,
    sx,
    ridgeY - eaveDrop * 0.5,
    sz + roofHalf * 0.5
  );
  roofFront.rotation.x = roofSlope;
  const roofBack = addMesh(
    station,
    new THREE.BoxGeometry(8.36, 0.13, 2.15),
    roofMat,
    sx,
    ridgeY - eaveDrop * 0.5,
    sz - roofHalf * 0.5
  );
  roofBack.rotation.x = -roofSlope;
  addRounded(station, materials.cream, 8.5, 0.15, 0.22, 0.065, sx, ridgeY + 0.03, sz);
  const finialMat = materials.yellow;
  addSphere(station, finialMat, 0.2, sx - 4.2, ridgeY + 0.1, sz, true, true, 12);
  addSphere(station, finialMat, 0.2, sx + 4.2, ridgeY + 0.1, sz, true, true, 12);

  // вывеска и фонарики на станции
  const stationSign = signTexture(def.signName, {
    bg: def.signBg,
    fg: "#fff2cb",
    accent: def.signAccent,
    sub: def.signSub,
    width: 760,
    height: 194
  });
  addSignPlane(station, stationSign, 4.25, 4.25 * (194 / 760), sx, deckTop + 2.86, 0.62, true);
  const eaveBulbGeo = new THREE.SphereGeometry(0.085, 10, 8);
  const eaveBulbItems = [];
  const warmBulbColors = [0xfff1bd, 0xffcf70, 0xff9f7a, 0xffe6a0];
  for (let i = 0; i < 8; i++) {
    const bx = sx - 3.45 + i * 0.985;
    eaveBulbItems.push({
      position: new THREE.Vector3(bx, deckTop + 3.22, sz + roofHalf - 0.04),
      quaternion: new THREE.Quaternion(),
      scale: new THREE.Vector3(1, 1, 1),
      color: new THREE.Color(warmBulbColors[i % warmBulbColors.length])
    });
  }
  const eaveBulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  registerBasicBulbMaterial(eaveBulbMat, { day: 0.83, evening: 1.0, night: 1.0 });
  addBoxInstances(station, eaveBulbItems, eaveBulbMat, eaveBulbGeo, false, false);

  // ступеньки к станции
  const stepData = [
    { z: sz + 1.46, top: deckTop - 0.17 },
    { z: sz + 1.72, top: deckTop - 0.34 },
    { z: sz + 1.98, top: deckTop - 0.5 }
  ];
  stepData.forEach((s) => {
    addRounded(station, stationWood, 1.6, 0.16, 0.32, 0.05, sx - 2.7, s.top - 0.08, s.z);
  });
  for (const side of [-1, 1]) {
    addRounded(station, materials.cream, 0.1, 0.75, 0.1, 0.03, sx - 2.7 + side * 0.77, deckTop + 0.05, sz + 1.38);
  }

  /* ---------- поезд ---------- */

  const carSpecs = def.train;
  const shirtColors = [0xffe1a4, 0x23b6b0, 0xffd054, 0xff7b9e, 0x927be8, 0xf7f2e1, 0xf16f55];
  const skinColors = [0xf1b68f, 0xbf8460, 0xf8d3ae, 0x8f5d47, 0xddb08a, 0xf2c7a0];
  const hairMat = std(0x3a2a21, { roughness: 0.82 });
  const cars = carSpecs.map((spec, i) => {
    const car = makeCar(i, spec, shirtColors, skinColors, hairMat);
    group.add(car);
    return car;
  });
  const carSpacing = 2.26;
  const carLift = 0.185;
  let trainS = totalLength * def.initialProgress;
  const trainFrames = cars.map(() => frame());
  const negT = new THREE.Vector3();

  function speedAt(s) {
    const t = ((s / totalLength) % 1 + 1) % 1;
    const y = points[Math.floor(t * N) % N].y;
    return lerp(def.speedMax, def.speedMin, clamp((y - 3.05) / (def.maxHeight - 3.05), 0, 1));
  }

  let currentSpeed = speedAt(trainS);
  function updateTrain(dt) {
    currentSpeed = speedAt(trainS);
    trainS = (trainS + dt * currentSpeed) % totalLength;
    for (let i = 0; i < cars.length; i++) {
      frameAt(trainS / totalLength - (i * carSpacing) / totalLength, trainFrames[i]);
      const f = trainFrames[i];
      cars[i].position.copy(f.pos).addScaledVector(f.up, carLift);
      negT.copy(f.tangent).negate();
      _tmpM.makeBasis(f.right, f.up, negT);
      cars[i].quaternion.setFromRotationMatrix(_tmpM);
    }
  }
  updateTrain(0);
  batchStaticGroup(group);

  // коридор для расстановки деревьев
  const corridor = [];
  for (let i = 0; i < N; i += 9) {
    corridor.push({ x: points[i].x, z: points[i].z, r: 1.55 });
  }

  // Глаза пассажира переднего ряда — у самого носа вагона, чтобы головы соседей не закрывали обзор.
  const RIDE_EYE = new THREE.Vector3(0, 1.36, -0.52);
  const RIDE_PITCH = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -0.05);
  const _rideQ = new THREE.Quaternion();
  const _rideM = new THREE.Matrix4();
  const _rideVec = new THREE.Vector3();
  const _rideNegT = new THREE.Vector3();

  /** Позиция и ориентация камеры в первом вагоне: взгляд вперёд по ходу поезда. */
  function getRidePose(outPosition, outQuaternion, outBase = null) {
    const f = trainFrames[0];
    if (outBase) outBase.copy(f.pos).addScaledVector(f.up, carLift);
    _rideNegT.copy(f.tangent).negate();
    _rideM.makeBasis(f.right, f.up, _rideNegT);
    _rideQ.setFromRotationMatrix(_rideM);
    outQuaternion.copy(_rideQ).multiply(RIDE_PITCH);
    _rideVec.copy(RIDE_EYE).applyQuaternion(_rideQ).multiplyScalar(1.08);
    outPosition.copy(f.pos).addScaledVector(f.up, carLift).add(_rideVec);
    return outPosition;
  }

  return {
    def,
    get name() {
      return def.name;
    },
    group,
    update: updateTrain,
    corridor,
    totalLength,
    deckTop,
    trainCars: cars,
    getRidePose,
    get currentSpeed() {
      return currentSpeed;
    },
    debug: { points, trainS }
  };
}

/* ============================================================
   Парк из пяти горок с переключением активной
   ============================================================ */

// Ступени скорости вагонеток относительно текущей основной (100%).
// Шаг 10 п.п. вверх и вниз от 100%; границы 35% и 175% — крайние ступени.
const RIDE_SPEED_STEPS = [
  0.35, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0,
  1.1, 1.2, 1.3, 1.4, 1.5, 1.6, 1.7, 1.75
];

export function createCoasters(scene, environment = null) {
  const list = COASTER_DEFS.map((def, index) => {
    const built = buildCoaster(scene, def, environment);
    built.index = index;
    return built;
  });
  let activeIndex = 0;
  // Новая базовая скорость — 40% от исходной: именно она теперь считается обычной (×1.0).
  const BASE_SPEED_FACTOR = 0.4;
  let speedFactor = 1;
  for (let i = 0; i < list.length; i++) list[i].group.visible = i === 0;

  function select(index) {
    const next = Number(index);
    if (!Number.isFinite(next)) return activeIndex;
    const clamped = Math.min(list.length - 1, Math.max(0, Math.round(next)));
    if (clamped === activeIndex) return activeIndex;
    list[activeIndex].group.visible = false;
    activeIndex = clamped;
    list[activeIndex].group.visible = true;
    return activeIndex;
  }

  const corridor = [];
  for (const coaster of list) corridor.push(...coaster.corridor);

  return {
    list,
    defs: COASTER_DEFS,
    speedSteps: RIDE_SPEED_STEPS,
    corridor,
    select,
    get activeIndex() {
      return activeIndex;
    },
    get active() {
      return list[activeIndex];
    },
    get name() {
      return list[activeIndex].name;
    },
    get group() {
      return list[activeIndex].group;
    },
    get trainCars() {
      return list[activeIndex].trainCars;
    },
    get totalLength() {
      return list[activeIndex].totalLength;
    },
    get deckTop() {
      return list[activeIndex].deckTop;
    },
    get currentSpeed() {
      return list[activeIndex].currentSpeed * BASE_SPEED_FACTOR * speedFactor;
    },
    get speedFactor() {
      return speedFactor;
    },
    setSpeedFactor(value) {
      const numeric = Number(value);
      if (!Number.isFinite(numeric)) return speedFactor;
      speedFactor = Math.round(clamp(numeric, 0.35, 1.75) * 100) / 100;
      return speedFactor;
    },
    getRidePose(outPosition, outQuaternion, outBase = null) {
      return list[activeIndex].getRidePose(outPosition, outQuaternion, outBase);
    },
    update(dt) {
      list[activeIndex].update(dt * BASE_SPEED_FACTOR * speedFactor);
    }
  };
}

/* ============================================================
   Колесо обозрения
   ============================================================ */

export function createWheel(scene) {
  const center = { x: 15.6, z: -4.6 };
  const R = 7.2;
  const hubH = 9.65;
  const yaw = 0.42;
  const ground = terrainHeight(center.x, center.z);

  const base = new THREE.Group();
  base.name = "Колесо обозрения";
  base.position.set(center.x, ground, center.z);
  base.rotation.y = yaw;
  scene.add(base);

  const creamMat = std(0xfff1d4, { roughness: 0.5, metalness: 0.04 });
  const goldMat = new THREE.MeshStandardMaterial({ color: 0xffbf3f, roughness: 0.34, metalness: 0.38 });
  const goldDark = new THREE.MeshStandardMaterial({ color: 0xbd7b2c, roughness: 0.45, metalness: 0.46 });
  const coralMat = std(0xf26b5c, { roughness: 0.44, metalness: 0.12 });
  const wheelCream = std(0xfff6df, { roughness: 0.44, metalness: 0.08 });

  // основание-подиум
  addCylinder(base, std(0xf0c986, { roughness: 0.82 }), 5.34, 5.45, 0.3, 64, 0, 0.15, 0);
  const deckTopMesh = addMesh(
    base,
    new THREE.CircleGeometry(5.2, 72),
    new THREE.MeshStandardMaterial({ map: mosaicTexture(), roughness: 0.86 }),
    0,
    0.306,
    0,
    false,
    true
  );
  deckTopMesh.rotation.x = -Math.PI / 2;
  const deckRim = addMesh(base, new THREE.TorusGeometry(5.32, 0.115, 14, 112), coralMat, 0, 0.3, 0);
  deckRim.rotation.x = Math.PI / 2;

  // ступенька у входа
  addRounded(base, std(0xe6b77b, { roughness: 0.82 }), 3.0, 0.17, 0.95, 0.08, 0, 0.085, 5.72);

  // A-образные опоры
  const supportBeams = [];
  const footPositions = [];
  for (const zSide of [-1.28, 1.28]) {
    const hubPoint = new THREE.Vector3(0, hubH, zSide);
    const leftBase = new THREE.Vector3(-5.05, 0.3, zSide);
    const rightBase = new THREE.Vector3(5.05, 0.3, zSide);
    supportBeams.push({ a: hubPoint, b: leftBase, r: 0.23 });
    supportBeams.push({ a: hubPoint, b: rightBase, r: 0.23 });
    footPositions.push(leftBase, rightBase);
    for (const frac of [0.34, 0.63]) {
      const lp = new THREE.Vector3().lerpVectors(leftBase, hubPoint, frac);
      const rp = new THREE.Vector3().lerpVectors(rightBase, hubPoint, frac);
      supportBeams.push({ a: lp, b: rp, r: 0.125 });
    }
    const a1 = new THREE.Vector3().lerpVectors(leftBase, hubPoint, 0.1);
    const a2 = new THREE.Vector3().lerpVectors(rightBase, hubPoint, 0.34);
    const b1 = new THREE.Vector3().lerpVectors(rightBase, hubPoint, 0.1);
    const b2 = new THREE.Vector3().lerpVectors(leftBase, hubPoint, 0.34);
    supportBeams.push({ a: a1, b: a2, r: 0.085 });
    supportBeams.push({ a: b1, b: b2, r: 0.085 });
  }
  addBeamInstances(base, supportBeams, creamMat, 12);
  for (const foot of footPositions) {
    addCylinder(base, goldDark, 0.44, 0.5, 0.34, 16, foot.x, 0.33, foot.z);
    addCylinder(base, goldMat, 0.29, 0.33, 0.18, 16, foot.x, 0.52, foot.z);
  }

  // ось и торцевые диски
  const axle = addCylinder(base, goldDark, 0.42, 0.42, 3.4, 24, 0, hubH, 0);
  axle.rotation.x = Math.PI / 2;
  for (const zSide of [-1.72, 1.72]) {
    const cap = addCylinder(base, coralMat, 0.74, 0.74, 0.24, 32, 0, hubH, zSide);
    cap.rotation.x = Math.PI / 2;
    const ring = addMesh(base, new THREE.TorusGeometry(0.78, 0.09, 10, 40), goldMat, 0, hubH, zSide + Math.sign(zSide) * 0.13);
    ring.castShadow = true;
  }

  // табличка у входа
  const wheelSign = signTexture("КОЛЕСО ОБОЗРЕНИЯ", {
    bg: "#0d6c7b",
    fg: "#fff4cf",
    accent: "#ffd166",
    sub: "ПАНОРАМА ОСТРОВА",
    width: 720,
    height: 188
  });
  const signGroup = new THREE.Group();
  base.add(signGroup);
  for (const sx of [-1.55, 1.55]) {
    addCylinder(signGroup, goldDark, 0.065, 0.075, 2.65, 10, sx, 1.6, 5.42);
    addSphere(signGroup, goldMat, 0.13, sx, 2.98, 5.42, true, true, 10);
  }
  addSignPlane(signGroup, wheelSign, 3.3, 3.3 * (188 / 720), 0, 2.68, 5.44, true);

  /* ---------- вращающееся колесо ---------- */

  const wheel = new THREE.Group();
  wheel.position.y = hubH;
  base.add(wheel);

  const rimFront = addMesh(wheel, new THREE.TorusGeometry(R, 0.16, 12, 160), goldMat, 0, 0, 0.47);
  const rimBack = addMesh(wheel, new THREE.TorusGeometry(R, 0.16, 12, 160), goldMat, 0, 0, -0.47);
  rimFront.castShadow = rimBack.castShadow = true;
  addMesh(wheel, new THREE.TorusGeometry(R - 1.28, 0.065, 8, 144), wheelCream, 0, 0, 0.48);
  addMesh(wheel, new THREE.TorusGeometry(R - 1.28, 0.065, 8, 144), wheelCream, 0, 0, -0.48);
  addMesh(wheel, new THREE.TorusGeometry(4.62, 0.05, 8, 128), goldMat, 0, 0, 0.5);
  addMesh(wheel, new THREE.TorusGeometry(4.62, 0.05, 8, 128), goldMat, 0, 0, -0.5);

  const spokeItems = [];
  const thinItems = [];
  const spokeCount = 16;
  for (let i = 0; i < spokeCount; i++) {
    const a = (i / spokeCount) * TAU;
    const aNext = ((i + 1) / spokeCount) * TAU;
    const aHalf = a + TAU / (spokeCount * 2);
    for (const z of [-0.46, 0.46]) {
      spokeItems.push({
        a: new THREE.Vector3(Math.cos(a) * 0.98, Math.sin(a) * 0.98, z),
        b: new THREE.Vector3(Math.cos(a) * (R - 0.04), Math.sin(a) * (R - 0.04), z),
        r: 0.062
      });
      const inner = R - 1.28;
      thinItems.push({
        a: new THREE.Vector3(Math.cos(a) * inner, Math.sin(a) * inner, z),
        b: new THREE.Vector3(Math.cos(aHalf) * (R - 0.08), Math.sin(aHalf) * (R - 0.08), z),
        r: 0.036
      });
      thinItems.push({
        a: new THREE.Vector3(Math.cos(aNext) * inner, Math.sin(aNext) * inner, z),
        b: new THREE.Vector3(Math.cos(aHalf) * (R - 0.08), Math.sin(aHalf) * (R - 0.08), z),
        r: 0.036
      });
      // внутренние спицы от ступицы к среднему кольцу
      thinItems.push({
        a: new THREE.Vector3(Math.cos(a) * 0.92, Math.sin(a) * 0.92, z),
        b: new THREE.Vector3(Math.cos(a) * 4.62, Math.sin(a) * 4.62, z),
        r: 0.04
      });
    }
  }
  addBeamInstances(wheel, spokeItems, wheelCream, 8);
  addBeamInstances(wheel, thinItems, wheelCream, 8);

  // ступица
  const hubDisc = addCylinder(wheel, coralMat, 1.16, 1.16, 0.92, 36, 0, 0, 0);
  hubDisc.rotation.x = Math.PI / 2;
  for (const z of [0.51, -0.51]) {
    const hubRing = addMesh(wheel, new THREE.TorusGeometry(1.16, 0.11, 14, 64), goldMat, 0, 0, z);
    hubRing.castShadow = true;
  }

  function starGeometry(outer = 0.72, inner = 0.3) {
    const shape = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU - Math.PI / 2;
      const r = i % 2 === 0 ? outer : inner;
      if (i === 0) shape.moveTo(Math.cos(a) * r, Math.sin(a) * r);
      else shape.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    shape.closePath();
    return new THREE.ShapeGeometry(shape);
  }
  const starMat = new THREE.MeshStandardMaterial({
    color: 0xffe55a,
    emissive: 0xffb633,
    emissiveIntensity: 0.5,
    roughness: 0.35,
    metalness: 0.15
  });
  addMesh(wheel, starGeometry(0.6, 0.255), starMat, 0, 0, 1.868, false, false);
  const backStar = addMesh(wheel, starGeometry(0.6, 0.255), starMat, 0, 0, -1.868, false, false);
  backStar.rotation.y = Math.PI;

  // лампочки по ободу
  const bulbGeo = new THREE.SphereGeometry(0.13, 10, 8);
  const bulbItems = [];
  const bulbColors = [0xfff2b4, 0xffcb5b, 0xff8a70, 0xa8f2df];
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * TAU;
    bulbItems.push({
      position: new THREE.Vector3(Math.cos(a) * (R + 0.02), Math.sin(a) * (R + 0.02), 0.61),
      quaternion: new THREE.Quaternion(),
      scale: new THREE.Vector3(1, 1, 1),
      color: new THREE.Color(bulbColors[i % bulbColors.length])
    });
  }
  const wheelBulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  registerBasicBulbMaterial(wheelBulbMat, { day: 0.84, evening: 1.0, night: 1.0 });
  addBoxInstances(wheel, bulbItems, wheelBulbMat, bulbGeo, false, false);

  /* ---------- кабинки ---------- */

  const cabinPalette = [0xff675b, 0xffc348, 0x16b7b0, 0x8c72e8, 0x84cf55, 0xff86ad];
  const cabinCount = 12;
  const gondolas = [];
  const glassMat = new THREE.MeshPhysicalMaterial({
    color: 0x0d4f6a,
    roughness: 0.12,
    metalness: 0.3,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    envMapIntensity: 2.2,
    emissive: 0x083744,
    emissiveIntensity: 0.35
  });
  const cabinParts = {
    roof: rounded(1.58, 0.18, 1.24, 0.09, 3),
    body: rounded(1.4, 1.04, 1.08, 0.23, 3),
    frontWindow: rounded(1.02, 0.44, 0.065, 0.115, 3),
    sideWindow: rounded(0.065, 0.42, 0.7, 0.105, 3),
    bottomTrim: rounded(1.43, 0.13, 1.1, 0.065, 3),
    topTrim: rounded(1.44, 0.1, 1.1, 0.05, 3)
  };
  for (let i = 0; i < cabinCount; i++) {
    const g = new THREE.Group();
    const color = cabinPalette[i % cabinPalette.length];
    const colorMat = std(color, { roughness: 0.43, metalness: 0.08 });
    addSphere(g, goldMat, 0.17, 0, 0, 0, true, true, 10);
    addBeam(g, new THREE.Vector3(0, -0.04, 0), new THREE.Vector3(0, -1.06, 0), 0.058, creamMat, 8);
    addMesh(g, cabinParts.roof, creamMat, 0, -1.14, 0);
    addRounded(g, goldMat, 0.4, 0.12, 0.4, 0.055, 0, -1.05, 0);
    addMesh(g, cabinParts.body, colorMat, 0, -1.76, 0);
    addMesh(g, cabinParts.topTrim, creamMat, 0, -1.3, 0);
    addMesh(g, cabinParts.bottomTrim, creamMat, 0, -2.21, 0);
    addMesh(g, cabinParts.frontWindow, glassMat, 0, -1.67, 0.543, false, false);
    addMesh(g, cabinParts.frontWindow, glassMat, 0, -1.67, -0.543, false, false).rotation.y = Math.PI;
    addMesh(g, cabinParts.sideWindow, glassMat, 0.703, -1.67, 0, false, false);
    addMesh(g, cabinParts.sideWindow, glassMat, -0.703, -1.67, 0, false, false);
    // тёплый блеск в окошке
    const reflectionMat = new THREE.MeshBasicMaterial({
      color: 0xffe8a8,
      transparent: true,
      opacity: 0.34,
      toneMapped: false,
      depthWrite: false
    });
    addRounded(g, reflectionMat, 0.42, 0.09, 0.02, 0.04, -0.17, -1.57, 0.58, false, false);
    g.userData.baseAngle = (i / cabinCount) * TAU;
    base.add(g);
    batchStaticGroup(g);
    g.userData.noBatch = true;
    gondolas.push(g);
  }

  batchStaticGroup(wheel);
  wheel.userData.noBatch = true;
  batchStaticGroup(base);

  const spinSpeed = 0.155;
  function updateGondolas(time) {
    const spin = time * spinSpeed;
    wheel.rotation.z = spin;
    for (let i = 0; i < gondolas.length; i++) {
      const g = gondolas[i];
      const angle = g.userData.baseAngle + spin;
      g.position.set(Math.cos(angle) * R, hubH + Math.sin(angle) * R, 0);
      g.rotation.z = Math.sin(time * 0.95 + i * 0.82) * 0.045;
    }
  }
  updateGondolas(0);

  return { group: base, update: updateGondolas, center, radius: R, rotor: wheel, gondolas };
}

/* ============================================================
   Карусель «Морские коньки»
   ============================================================ */

function makeHorse(saddleMat, maneMat, horseMat) {
  const g = new THREE.Group();
  addRounded(g, horseMat, 0.36, 0.46, 0.98, 0.17, 0, 0.92, 0);

  const neck = addRounded(g, horseMat, 0.28, 0.64, 0.32, 0.12, 0, 1.28, 0.35);
  neck.rotation.x = 0.3;
  const head = addRounded(g, horseMat, 0.27, 0.28, 0.52, 0.115, 0, 1.54, 0.62);
  head.rotation.x = 0.08;
  addRounded(g, horseMat, 0.22, 0.18, 0.2, 0.075, 0, 1.5, 0.88);

  // ушки
  for (const earSide of [-1, 1]) {
    const ear = addMesh(g, new THREE.ConeGeometry(0.06, 0.2, 6), horseMat, earSide * 0.09, 1.73, 0.52);
    ear.rotation.z = -earSide * 0.16;
  }
  // ноги в «галопе»
  const legData = [
    [-0.13, 0.33, 0.32],
    [0.13, 0.33, -0.3],
    [-0.13, -0.32, -0.34],
    [0.13, -0.32, 0.3]
  ];
  for (const [lx, lz, tilt] of legData) {
    const leg = addRounded(g, horseMat, 0.135, 0.6, 0.16, 0.06, lx, 0.5, lz);
    leg.rotation.x = tilt;
    addRounded(g, goldHorseShoe(), 0.15, 0.11, 0.19, 0.04, lx, 0.2, lz + Math.sin(tilt) * 0.2);
  }
  // попона и седло
  addRounded(g, maneMat, 0.43, 0.08, 0.58, 0.035, 0, 1.155, -0.02);
  addRounded(g, saddleMat, 0.42, 0.16, 0.46, 0.085, 0, 1.23, -0.02);
  addRounded(g, saddleMat, 0.14, 0.2, 0.18, 0.05, 0, 1.36, 0.08);
  // грива и хвост
  const mane = addRounded(g, maneMat, 0.13, 0.66, 0.16, 0.06, 0, 1.45, 0.22);
  mane.rotation.x = 0.63;
  const forelock = addSphere(g, maneMat, 0.11, 0, 1.67, 0.57, true, true, 10);
  forelock.scale.set(0.099, 0.088, 0.127);
  const tail = addRounded(g, maneMat, 0.13, 0.48, 0.16, 0.06, 0, 0.93, -0.61);
  tail.rotation.x = -0.64;
  addSphere(g, maneMat, 0.11, 0, 0.72, -0.76, true, true, 10);
  batchStaticGroup(g);
  return g;
}

// маленькая фабрика материала подков (один общий на все фигуры)
let horseShoeMatrial = null;
function goldHorseShoe() {
  if (!horseShoeMatrial) horseShoeMatrial = std(0xd39a35, { roughness: 0.4, metalness: 0.42 });
  return horseShoeMatrial;
}

export function createCarousel(scene) {
  const center = { x: -6.6, z: 11.2 };
  const R = 3.82;
  const ground = terrainHeight(center.x, center.z);
  const base = new THREE.Group();
  base.name = "Карусель «Морские коньки»";
  base.position.set(center.x, ground, center.z);
  scene.add(base);

  const goldMat = new THREE.MeshStandardMaterial({ color: 0xf4b942, roughness: 0.36, metalness: 0.36 });
  const goldDark = new THREE.MeshStandardMaterial({ color: 0xb77b2c, roughness: 0.45, metalness: 0.42 });
  const creamMat = std(0xfff2d6, { roughness: 0.63 });
  const tealMat = std(0x118793, { roughness: 0.42, metalness: 0.12 });
  const coralMat = std(0xf26c5b, { roughness: 0.5 });

  // неподвижный подиум
  addCylinder(base, coralMat, 3.88, 4.02, 0.12, 72, 0, 0.075, 0);
  addCylinder(base, std(0xf1d19d, { roughness: 0.82 }), 3.83, 3.93, 0.24, 72, 0, 0.16, 0);
  const floor = addMesh(
    base,
    new THREE.CircleGeometry(3.8, 96),
    new THREE.MeshStandardMaterial({ map: carouselFloorTexture(), roughness: 0.78 }),
    0,
    0.285,
    0,
    false,
    true
  );
  floor.rotation.x = -Math.PI / 2;
  const rim = addMesh(base, new THREE.TorusGeometry(3.86, 0.115, 14, 96), goldMat, 0, 0.285, 0);
  rim.rotation.x = Math.PI / 2;

  // вывеска перед входом
  const carouselSign = signTexture("КАРУСЕЛЬ", {
    bg: "#0d7380",
    fg: "#fff4ce",
    accent: "#ffd165",
    sub: "МОРСКИЕ КОНЬКИ",
    width: 640,
    height: 184
  });
  for (const sx of [-1.1, 1.1]) {
    addCylinder(base, goldDark, 0.055, 0.07, 1.45, 10, sx, 0.9, 3.96);
    addSphere(base, goldMat, 0.12, sx, 1.64, 3.96, true, true, 10);
  }
  addSignPlane(base, carouselSign, 2.55, 2.55 * (184 / 640), 0, 1.28, 3.99, true);

  const rotor = new THREE.Group();
  rotor.position.y = 0.285;
  base.add(rotor);

  // колонна
  addCylinder(rotor, goldDark, 0.34, 0.43, 4.14, 24, 0, 2.07, 0);
  for (const y of [0.42, 1.55, 3.1, 4.05]) {
    const ring = addMesh(rotor, new THREE.TorusGeometry(y === 4.05 ? 0.46 : 0.42, 0.07, 8, 32), y === 4.05 ? goldMat : creamMat, 0, y, 0);
    ring.rotation.x = Math.PI / 2;
    ring.castShadow = true;
  }
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU;
    const panel = addRounded(rotor, tealMat, 0.185, 0.52, 0.1, 0.04, Math.cos(a) * 0.42, 2.24, Math.sin(a) * 0.42);
    panel.rotation.y = Math.PI / 2 - a;
  }

  // купол
  const canopyHeight = 1.86;
  const canopyBaseY = 4.36;
  const canopyGeo = new THREE.CylinderGeometry(0.22, 3.98, canopyHeight, 64, 1, false);
  const canopyMat = new THREE.MeshStandardMaterial({
    map: stripeTexture("#ef6e5c", "#fff4d9", 14),
    roughness: 0.72
  });
  addMesh(rotor, canopyGeo, canopyMat, 0, canopyBaseY + canopyHeight / 2, 0);

  const valanceMat = new THREE.MeshStandardMaterial({
    map: stripeTexture("#ffcc4f", "#fff3d4", 20),
    roughness: 0.72,
    side: THREE.DoubleSide
  });
  addMesh(rotor, new THREE.CylinderGeometry(3.97, 4.095, 0.38, 64, 1, true), valanceMat, 0, canopyBaseY - 0.12, 0);
  const canopyRim = addMesh(rotor, new THREE.TorusGeometry(3.985, 0.115, 14, 96), creamMat, 0, canopyBaseY + 0.02, 0);
  canopyRim.rotation.x = Math.PI / 2;
  addSphere(rotor, goldMat, 0.3, 0, canopyBaseY + canopyHeight + 0.1, 0, true, true, 14);
  addCylinder(rotor, goldMat, 0.06, 0.08, 0.5, 10, 0, canopyBaseY + canopyHeight + 0.48, 0);
  addCylinder(rotor, creamMat, 0.19, 0.26, 0.18, 14, 0, canopyBaseY + 0.02, 0);

  // огоньки под куполом
  const bulbGeo = new THREE.SphereGeometry(0.092, 10, 8);
  const bulbItems = [];
  const bulbColors = [0xfff1b1, 0xffc85c, 0xff8877, 0xa6f2df];
  for (let i = 0; i < 28; i++) {
    const a = (i / 28) * TAU;
    bulbItems.push({
      position: new THREE.Vector3(Math.cos(a) * 4.02, canopyBaseY - 0.34, Math.sin(a) * 4.02),
      quaternion: new THREE.Quaternion(),
      scale: new THREE.Vector3(1, 1, 1),
      color: new THREE.Color(bulbColors[i % bulbColors.length])
    });
  }
  const carouselBulbMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  registerBasicBulbMaterial(carouselBulbMat, { day: 0.84, evening: 1.0, night: 1.0 });
  addBoxInstances(rotor, bulbItems, carouselBulbMat, bulbGeo, false, false);

  // стойки и лошадки
  const horseRadius = 2.35;
  const horseCount = 8;
  const polesMat = std(0xdca841, { roughness: 0.36, metalness: 0.42 });
  const poleItems = [];
  const horses = [];
  const horseMat = std(0xfff0d5, { roughness: 0.56 });
  const saddlePalette = [0xf25f55, 0x13a9a7, 0xf0b83f, 0x8f72e1, 0xf17ba2, 0x5fbf75];
  const manePalette = [0xf9c84e, 0x0e7e89, 0xffe2a9, 0xf47d70, 0xd7a43a, 0x7e64cd];
  for (let i = 0; i < horseCount; i++) {
    const a = (i / horseCount) * TAU + Math.PI / 8;
    poleItems.push({
      a: new THREE.Vector3(Math.cos(a) * horseRadius, 0.06, Math.sin(a) * horseRadius),
      b: new THREE.Vector3(Math.cos(a) * horseRadius, canopyBaseY - 0.04, Math.sin(a) * horseRadius),
      r: 0.055
    });
    const saddleMat = std(saddlePalette[i % saddlePalette.length], { roughness: 0.56 });
    const maneMat = std(manePalette[i % manePalette.length], { roughness: 0.65 });
    const horse = makeHorse(saddleMat, maneMat, horseMat);
    horse.position.set(Math.cos(a) * horseRadius, 0.36, Math.sin(a) * horseRadius);
    // Лошадка смотрит мордой вперёд — по ходу вращения карусели.
    horse.rotation.y = Math.PI - a;
    horse.userData.noBatch = true;
    rotor.add(horse);
    horses.push({ horse, baseAngle: a, phase: i * 0.83 });
  }
  addBeamInstances(rotor, poleItems, polesMat, 8);

  batchStaticGroup(rotor);
  rotor.userData.noBatch = true;
  batchStaticGroup(base);

  const spinSpeed = 0.31;
  function updateCarousel(time) {
    rotor.rotation.y = time * spinSpeed;
    for (const item of horses) {
      item.horse.position.y = 0.56 + Math.sin(time * 1.75 + item.phase) * 0.29;
    }
  }
  updateCarousel(0);

  return { group: base, update: updateCarousel, center, radius: R, rotor, horses };
}
