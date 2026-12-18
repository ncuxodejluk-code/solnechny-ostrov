import * as THREE from "three";
import { applyLanternState } from "./lanterns.js";

/* ============================================================
   Три настроения острова: день, вечер, ночь
   ============================================================ */

const col = (hex) => new THREE.Color(hex);

const MODES = {
  day: {
    sunPos: new THREE.Vector3(-52, 62, 38),
    sunColor: col(0xffd5a0),
    sunIntensity: 3.3,
    hemiSky: col(0xd7f2ff),
    hemiGround: col(0xffbd7d),
    hemiIntensity: 1.02,
    fillPos: new THREE.Vector3(36, 28, 48),
    fillColor: col(0xa7ddff),
    fillIntensity: 0.34,
    rimPos: new THREE.Vector3(38, 24, -40),
    rimColor: col(0x9fd9ff),
    rimIntensity: 0.3,
    envIntensity: 0.12,
    glitter: 1.0,
    bioluminescence: 0,
    fogColor: col(0xc5ecff),
    fogNear: 115,
    fogFar: 450,
    exposure: 1.01,
    skyHorizon: col(0xc4edff),
    skyMid: col(0x65c9ff),
    skyZenith: col(0x2079dd),
    skyWarm: col(0xffd28e),
    skySun: col(0xfff2c0),
    bodyCos: 0.99976,
    stars: 0,
    oceanDeep: col(0x07538f),
    oceanMid: col(0x0b89b5),
    oceanShallow: col(0x31d8cf),
    oceanSkyHorizon: col(0xc5ecff),
    oceanSkyZenith: col(0x4bb8f8),
    oceanSun: col(0xfff0c7),
    oceanFog: col(0xc5ecff),
    cloudTint: col(0xffffff),
    cloudOpacity: 1
  },
  evening: {
    sunPos: new THREE.Vector3(-37, 8.8, -74),
    sunColor: col(0xffad6a),
    sunIntensity: 2.8,
    hemiSky: col(0xa89bd6),
    hemiGround: col(0xff996a),
    hemiIntensity: 0.86,
    fillPos: new THREE.Vector3(24, 22, 52),
    fillColor: col(0xffb57d),
    fillIntensity: 0.55,
    rimPos: new THREE.Vector3(36, 11, -30),
    rimColor: col(0xffad86),
    rimIntensity: 0.38,
    envIntensity: 0.12,
    glitter: 1.3,
    bioluminescence: 0.04,
    fogColor: col(0xe3a38f),
    fogNear: 100,
    fogFar: 420,
    exposure: 1.02,
    skyHorizon: col(0xffb870),
    skyMid: col(0xeb6f7a),
    skyZenith: col(0x2d246b),
    skyWarm: col(0xff8b52),
    skySun: col(0xffb45c),
    bodyCos: 0.99968,
    stars: 0.08,
    oceanDeep: col(0x25225f),
    oceanMid: col(0x613d79),
    oceanShallow: col(0xf18f79),
    oceanSkyHorizon: col(0xffb870),
    oceanSkyZenith: col(0x594894),
    oceanSun: col(0xffd089),
    oceanFog: col(0xe3a38f),
    cloudTint: col(0xffb8a0),
    cloudOpacity: 0.73
  },
  night: {
    sunPos: new THREE.Vector3(-26, 8.6, -52),
    sunColor: col(0xb6d0ff),
    sunIntensity: 1.25,
    hemiSky: col(0x3b5aa3),
    hemiGround: col(0x152542),
    hemiIntensity: 0.82,
    fillPos: new THREE.Vector3(24, 22, 50),
    fillColor: col(0x4a76c5),
    fillIntensity: 0.34,
    rimPos: new THREE.Vector3(30, 18, -36),
    rimColor: col(0x79a4ff),
    rimIntensity: 0.32,
    envIntensity: 0.1,
    glitter: 0.85,
    bioluminescence: 0.95,
    fogColor: col(0x1b335f),
    fogNear: 85,
    fogFar: 350,
    exposure: 1.02,
    skyHorizon: col(0x1e3e74),
    skyMid: col(0x112755),
    skyZenith: col(0x040922),
    skyWarm: col(0x3e5a94),
    skySun: col(0xe6f0ff),
    bodyCos: 0.9998,
    stars: 1.18,
    oceanDeep: col(0x061735),
    oceanMid: col(0x0a315f),
    oceanShallow: col(0x165b72),
    oceanSkyHorizon: col(0x1e3e74),
    oceanSkyZenith: col(0x0f2554),
    oceanSun: col(0xc7ddff),
    oceanFog: col(0x19335f),
    cloudTint: col(0x8c9cc8),
    cloudOpacity: 0.46
  }
};

const _color = new THREE.Color();

function scalar(weights, a, b, c) {
  return weights.day * a + weights.evening * b + weights.night * c;
}

function mixColor(target, a, b, c, weights) {
  target.setRGB(
    weights.day * a.r + weights.evening * b.r + weights.night * c.r,
    weights.day * a.g + weights.evening * b.g + weights.night * c.g,
    weights.day * a.b + weights.evening * b.b + weights.night * c.b
  );
  return target;
}

function mixVector(target, a, b, c, weights) {
  target.set(
    weights.day * a.x + weights.evening * b.x + weights.night * c.x,
    weights.day * a.y + weights.evening * b.y + weights.night * c.y,
    weights.day * a.z + weights.evening * b.z + weights.night * c.z
  );
  return target;
}

export function createTimeOfDay({ renderer, scene, environment, initialMode = "day", initialLights = true }) {
  const state = {
    mode: initialMode,
    targetMode: initialMode,
    weights: { day: 0, evening: 0, night: 0 },
    targetWeights: { day: 0, evening: 0, night: 0 },
    lightsOn: initialLights,
    lightsTarget: initialLights ? 1 : 0,
    lightsAmount: initialLights ? 1 : 0
  };
  state.targetWeights[initialMode] = 1;
  state.weights[initialMode] = 1;
  // Последние применённые значения: пока режим и яркость не меняются,
  // не пересчитываем цвета, облака и лампочки каждый кадр.
  const applied = { day: NaN, evening: NaN, night: NaN, lights: NaN };

  function applyAtmosphere() {
    const w = state.weights;
    const d = MODES.day, e = MODES.evening, n = MODES.night;

    mixVector(environment.sun.position, d.sunPos, e.sunPos, n.sunPos, w);
    mixColor(environment.sun.color, d.sunColor, e.sunColor, n.sunColor, w);
    environment.sun.intensity = scalar(w, d.sunIntensity, e.sunIntensity, n.sunIntensity);

    mixColor(environment.hemisphere.color, d.hemiSky, e.hemiSky, n.hemiSky, w);
    mixColor(environment.hemisphere.groundColor, d.hemiGround, e.hemiGround, n.hemiGround, w);
    environment.hemisphere.intensity = scalar(w, d.hemiIntensity, e.hemiIntensity, n.hemiIntensity);

    mixVector(environment.fill.position, d.fillPos, e.fillPos, n.fillPos, w);
    mixColor(environment.fill.color, d.fillColor, e.fillColor, n.fillColor, w);
    environment.fill.intensity = scalar(w, d.fillIntensity, e.fillIntensity, n.fillIntensity);

    mixVector(environment.rim.position, d.rimPos, e.rimPos, n.rimPos, w);
    mixColor(environment.rim.color, d.rimColor, e.rimColor, n.rimColor, w);
    environment.rim.intensity = scalar(w, d.rimIntensity, e.rimIntensity, n.rimIntensity);
    scene.environmentIntensity = scalar(w, d.envIntensity, e.envIntensity, n.envIntensity);

    mixColor(scene.fog.color, d.fogColor, e.fogColor, n.fogColor, w);
    scene.fog.near = scalar(w, d.fogNear, e.fogNear, n.fogNear);
    scene.fog.far = scalar(w, d.fogFar, e.fogFar, n.fogFar);
    renderer.toneMappingExposure = scalar(w, d.exposure, e.exposure, n.exposure);

    const sky = environment.skyUniforms;
    mixColor(sky.uHorizon.value, d.skyHorizon, e.skyHorizon, n.skyHorizon, w);
    mixColor(sky.uMid.value, d.skyMid, e.skyMid, n.skyMid, w);
    mixColor(sky.uZenith.value, d.skyZenith, e.skyZenith, n.skyZenith, w);
    mixColor(sky.uWarm.value, d.skyWarm, e.skyWarm, n.skyWarm, w);
    mixColor(sky.uSunColor.value, d.skySun, e.skySun, n.skySun, w);
    sky.uBodyCos.value = scalar(w, d.bodyCos, e.bodyCos, n.bodyCos);
    sky.uStars.value = scalar(w, d.stars, e.stars, n.stars);
    sky.uSunDir.value.subVectors(environment.sun.position, environment.sun.target.position).normalize();

    const ocean = environment.oceanUniforms;
    ocean.uSunDir.value.copy(sky.uSunDir.value);
    mixColor(ocean.uDeep.value, d.oceanDeep, e.oceanDeep, n.oceanDeep, w);
    mixColor(ocean.uMid.value, d.oceanMid, e.oceanMid, n.oceanMid, w);
    mixColor(ocean.uShallow.value, d.oceanShallow, e.oceanShallow, n.oceanShallow, w);
    mixColor(ocean.uSkyHorizon.value, d.oceanSkyHorizon, e.oceanSkyHorizon, n.oceanSkyHorizon, w);
    mixColor(ocean.uSkyZenith.value, d.oceanSkyZenith, e.oceanSkyZenith, n.oceanSkyZenith, w);
    mixColor(ocean.uSunColor.value, d.oceanSun, e.oceanSun, n.oceanSun, w);
    mixColor(ocean.uFog.value, d.oceanFog, e.oceanFog, n.oceanFog, w);
    ocean.uGlitter.value = scalar(w, d.glitter, e.glitter, n.glitter);
    ocean.uBioluminescence.value = scalar(w, d.bioluminescence, e.bioluminescence, n.bioluminescence);

    for (const sprite of environment.clouds.children) {
      if (!sprite.material) continue;
      sprite.material.color.copy(mixColor(_color, d.cloudTint, e.cloudTint, n.cloudTint, w));
      sprite.material.opacity = (sprite.userData.baseOpacity ?? 0.92) * scalar(w, d.cloudOpacity, e.cloudOpacity, n.cloudOpacity);
    }
    applyLanternState(w, state.lightsAmount);
    applied.day = w.day;
    applied.evening = w.evening;
    applied.night = w.night;
    applied.lights = state.lightsAmount;
  }

  function setMode(mode, { immediate = false } = {}) {
    if (!MODES[mode]) return;
    state.mode = mode;
    state.targetMode = mode;
    state.targetWeights.day = mode === "day" ? 1 : 0;
    state.targetWeights.evening = mode === "evening" ? 1 : 0;
    state.targetWeights.night = mode === "night" ? 1 : 0;
    if (immediate) {
      state.weights.day = state.targetWeights.day;
      state.weights.evening = state.targetWeights.evening;
      state.weights.night = state.targetWeights.night;
      applyAtmosphere();
    }
  }

  function setLights(on, { immediate = false } = {}) {
    state.lightsOn = Boolean(on);
    state.lightsTarget = state.lightsOn ? 1 : 0;
    if (immediate) {
      state.lightsAmount = state.lightsTarget;
      applyAtmosphere();
    }
  }

  function update(dt) {
    const k = 1 - Math.exp(-dt * 4.2);
    state.weights.day += (state.targetWeights.day - state.weights.day) * k;
    state.weights.evening += (state.targetWeights.evening - state.weights.evening) * k;
    state.weights.night += (state.targetWeights.night - state.weights.night) * k;
    const sum = state.weights.day + state.weights.evening + state.weights.night || 1;
    state.weights.day /= sum;
    state.weights.evening /= sum;
    state.weights.night /= sum;
    const kl = 1 - Math.exp(-dt * 8.0);
    state.lightsAmount += (state.lightsTarget - state.lightsAmount) * kl;
    const settledNow =
      Math.abs(state.weights.day - state.targetWeights.day) < 0.0006 &&
      Math.abs(state.weights.evening - state.targetWeights.evening) < 0.0006 &&
      Math.abs(state.weights.night - state.targetWeights.night) < 0.0006 &&
      Math.abs(state.lightsAmount - state.lightsTarget) < 0.0005;
    if (settledNow) {
      state.weights.day = state.targetWeights.day;
      state.weights.evening = state.targetWeights.evening;
      state.weights.night = state.targetWeights.night;
      state.lightsAmount = state.lightsTarget;
    }
    if (
      Math.abs(state.weights.day - applied.day) > 1e-6 ||
      Math.abs(state.weights.evening - applied.evening) > 1e-6 ||
      Math.abs(state.weights.night - applied.night) > 1e-6 ||
      Math.abs(state.lightsAmount - applied.lights) > 1e-6
    ) {
      applyAtmosphere();
    }
  }

  applyAtmosphere();
  return {
    get mode() {
      return state.mode;
    },
    get targetMode() {
      return state.targetMode;
    },
    get lightsOn() {
      return state.lightsOn;
    },
    get weights() {
      return { ...state.weights };
    },
    get lightsAmount() {
      return state.lightsAmount;
    },
    get settled() {
      return (
        Math.abs(state.weights.day - state.targetWeights.day) < 0.0006 &&
        Math.abs(state.weights.evening - state.targetWeights.evening) < 0.0006 &&
        Math.abs(state.weights.night - state.targetWeights.night) < 0.0006 &&
        Math.abs(state.lightsAmount - state.lightsTarget) < 0.0005
      );
    },
    setMode,
    setLights,
    update
  };
}
