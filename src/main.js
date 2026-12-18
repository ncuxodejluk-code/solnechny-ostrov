import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { createEnvironment } from "./environment.js";
import { createPark } from "./attractions.js";
import { createTimeOfDay } from "./timeOfDay.js";
import { lanternRegistry } from "./lanterns.js";
import { createAtmosphereFX } from "./atmosphereFx.js";

const VIEWS = {
  overview: {
    position: [35.5, 21.5, 61.5],
    target: [0.2, 5.4, 0.0],
    fov: 42
  },
  coaster: {
    position: [7.2, 18.2, 20.5],
    target: [-9.4, 7.1, -10.0],
    fov: 44
  },
  wheel: {
    position: [32.0, 14.8, 19.5],
    target: [15.6, 11.4, -4.2],
    fov: 42
  },
  plaza: {
    position: [17.0, 10.2, 24.5],
    target: [1.0, 4.7, 6.2],
    fov: 43
  }
};

const app = document.getElementById("app");
const canvas = document.getElementById("scene");
const loader = document.getElementById("loader");
const fallback = document.getElementById("fallback");
const autoBtn = document.getElementById("autoBtn");
const viewButtons = Array.from(document.querySelectorAll(".view-btn"));
const timeButtons = Array.from(document.querySelectorAll(".time-btn"));
const lightsBtn = document.getElementById("lightsBtn");
const weather = document.getElementById("weather");
const weatherIcon = document.getElementById("weatherIcon");
const weatherTemp = document.getElementById("weatherTemp");
const weatherNote = document.getElementById("weatherNote");
const autoSpeed = document.getElementById("autoSpeed");
const autoSpeedValue = document.getElementById("autoSpeedValue");
const coasterSelect = document.getElementById("coasterSelect");
const rideBtn = document.getElementById("rideBtn");
const rideHud = document.getElementById("rideHud");
const rideHudName = document.getElementById("rideHudName");
const rideSpeed = document.getElementById("rideSpeed");
const rideSpeedFactor = document.getElementById("rideSpeedFactor");
const rideSpeedFactorValue = document.getElementById("rideSpeedFactorValue");
const rideExitBtn = document.getElementById("rideExitBtn");
const AUTO_ROTATE_BASE_SPEED = 0.58;
const HEAD_YAW_LIMIT = THREE.MathUtils.degToRad(85);
const HEAD_PITCH_UP = THREE.MathUtils.degToRad(60);
const HEAD_PITCH_DOWN = THREE.MathUtils.degToRad(54);
const HEAD_LOOK_SENSITIVITY = 0.003;

const WEATHER_INFO = {
  day: { temp: "+28°", note: "ясно и солнечно", label: "Погода: плюс 28 градусов, ясно и солнечно" },
  evening: { temp: "+23°", note: "тёплый закат", label: "Погода: плюс 23 градуса, тёплый закат" },
  night: { temp: "+19°", note: "звёздная ночь", label: "Погода: плюс 19 градусов, звёздная ночь" }
};
const moodIcons = {};
for (const button of timeButtons) {
  const icon = button.querySelector(".time-btn__icon");
  if (icon) moodIcons[button.dataset.mode] = icon.innerHTML;
}

let renderer;
let scene;
let camera;
let controls;
let environment;
let park;
let mood;
let atmosphereFx;
let ready = false;
let lastTime = 0;
let worldTime = 0;
let cameraTween = null;
let autoRotateRequested = false;
let currentViewKey = "overview";
let autoSpeedFactor = 1;
let riding = false;
let rideSaved = null;
let rideFov = 70;
let rideCar = null;
let rideLookTargetYaw = 0;
let rideLookTargetPitch = 0;
let rideLookYaw = 0;
let rideLookPitch = 0;
let lookPointerId = null;
let lookLastX = 0;
let lookLastY = 0;

const _ridePos = new THREE.Vector3();
const _rideQuat = new THREE.Quaternion();
const _rideBase = new THREE.Vector3();
const _rideOffset = new THREE.Vector3();
const _rideInvQuat = new THREE.Quaternion();
const _rideBaseQuat = new THREE.Quaternion();
const _rideYawQuat = new THREE.Quaternion();
const _ridePitchQuat = new THREE.Quaternion();
const _axisY = new THREE.Vector3(0, 1, 0);
const _axisX = new THREE.Vector3(1, 0, 0);

function showFallback(error) {
  console.error("Не удалось запустить 3D-сцену:", error);
  window.__parkError = String((error && error.stack) || error);
  if (loader) loader.style.display = "none";
  if (fallback) fallback.hidden = false;
  app.classList.add("is-ready");
}

function viewForKey(key) {
  const v = VIEWS[key] || VIEWS.overview;
  const target = new THREE.Vector3().fromArray(v.target);
  const basePos = new THREE.Vector3().fromArray(v.position);
  const aspect = window.innerWidth / Math.max(window.innerHeight, 1);
  // На вертикальных экранах отодвигаем камеру, чтобы остров и аттракционы помещались целиком.
  let factor = 1;
  if (aspect < 1.16) {
    const k = 1.16 / Math.max(aspect, 0.42);
    factor = Math.pow(k, key === "overview" ? 0.64 : 0.54);
    factor = Math.min(factor, key === "overview" ? 1.98 : 1.72);
  }
  const offset = basePos.sub(target).multiplyScalar(factor);
  return {
    position: target.clone().add(offset),
    target,
    fov: v.fov
  };
}

function clearViewButtons() {
  for (const button of viewButtons) {
    button.classList.remove("is-active");
    button.removeAttribute("aria-current");
  }
  currentViewKey = "";
}

function setActiveViewButton(key) {
  for (const button of viewButtons) {
    const active = button.dataset.view === key;
    button.classList.toggle("is-active", active);
    if (active) button.setAttribute("aria-current", "true");
    else button.removeAttribute("aria-current");
  }
  currentViewKey = key;
}

function goToView(key, immediate = false) {
  if (!VIEWS[key]) return;
  const destination = viewForKey(key);
  setActiveViewButton(key);
  if (immediate) {
    cameraTween = null;
    // Сбрасываем накопленную инерцию OrbitControls, чтобы она не сдвигала камеру после установки ракурса.
    const wasDamping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = wasDamping;
    camera.position.copy(destination.position);
    controls.target.copy(destination.target);
    camera.fov = destination.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(controls.target);
    controls.update();
    return;
  }
  const now = performance.now();
  cameraTween = {
    startedAt: now,
    duration: 1650,
    fromPosition: camera.position.clone(),
    fromTarget: controls.target.clone(),
    fromFov: camera.fov,
    toPosition: destination.position,
    toTarget: destination.target,
    toFov: destination.fov
  };
}

function updateCameraTween(now) {
  if (!cameraTween) return;
  const raw = Math.min(1, (now - cameraTween.startedAt) / cameraTween.duration);
  const e =
    raw < 0.5
      ? 4 * raw * raw * raw
      : 1 - Math.pow(-2 * raw + 2, 3) / 2;
  camera.position.lerpVectors(cameraTween.fromPosition, cameraTween.toPosition, e);
  controls.target.lerpVectors(cameraTween.fromTarget, cameraTween.toTarget, e);
  camera.fov = THREE.MathUtils.lerp(cameraTween.fromFov, cameraTween.toFov, e);
  camera.updateProjectionMatrix();
  camera.lookAt(controls.target);
  if (raw >= 1) {
    const endPosition = cameraTween.toPosition.clone();
    const endTarget = cameraTween.toTarget.clone();
    const endFov = cameraTween.toFov;
    cameraTween = null;
    const wasDamping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = wasDamping;
    camera.position.copy(endPosition);
    controls.target.copy(endTarget);
    camera.fov = endFov;
    camera.updateProjectionMatrix();
    camera.lookAt(controls.target);
    controls.update();
  }
}

function cancelCameraTween() {
  if (!cameraTween) return;
  cameraTween = null;
}

function setAutoRotate(enabled) {
  autoRotateRequested = enabled;
  controls.autoRotate = enabled;
  controls.autoRotateSpeed = AUTO_ROTATE_BASE_SPEED * autoSpeedFactor;
  autoBtn.setAttribute("aria-pressed", String(enabled));
  autoBtn.setAttribute(
    "aria-label",
    enabled ? "Выключить автоматический облёт острова" : "Включить автоматический облёт острова"
  );
  autoBtn.title = enabled
    ? "Автоматический облёт включён (A)"
    : "Автоматический облёт (A)";
}

function speedLabel(value) {
  const fixed = value.toFixed(2);
  return `×${fixed.endsWith("0") ? fixed.slice(0, -1) : fixed}`;
}

function setAutoSpeed(value) {
  const numeric = Math.min(2.5, Math.max(0.25, Number(value) || 1));
  autoSpeedFactor = Math.round(numeric * 100) / 100;
  if (autoSpeed) autoSpeed.value = String(autoSpeedFactor);
  if (autoSpeedValue) autoSpeedValue.textContent = speedLabel(autoSpeedFactor);
  if (controls) controls.autoRotateSpeed = AUTO_ROTATE_BASE_SPEED * autoSpeedFactor;
  return autoSpeedFactor;
}

function updateMoodUi(mode) {
  app.dataset.time = mode;
  for (const button of timeButtons) {
    const active = button.dataset.mode === mode;
    button.classList.toggle("is-active", active);
    button.setAttribute("aria-pressed", String(active));
  }
  if (weather && weatherIcon) {
    const info = WEATHER_INFO[mode];
    weatherIcon.dataset.mood = mode;
    if (moodIcons[mode]) weatherIcon.innerHTML = moodIcons[mode];
    weatherTemp.textContent = info.temp;
    weatherNote.textContent = info.note;
    weather.setAttribute("aria-label", info.label);
  }
}

function updateLightsUi(on) {
  app.dataset.lights = on ? "on" : "off";
  lightsBtn.setAttribute("aria-pressed", String(on));
  lightsBtn.setAttribute("aria-label", on ? "Выключить все фонарики" : "Включить все фонарики");
  lightsBtn.title = on ? "Все фонарики включены (L)" : "Все фонарики выключены (L)";
}

function setTimeMode(mode, immediate = false) {
  if (!mood) return;
  mood.setMode(mode, { immediate });
  park.setPopulationMode(mode, immediate);
  updateMoodUi(mode);
  if (atmosphereFx) atmosphereFx.update(0, worldTime, mood.weights, camera);
}

function toggleLights(immediate = false) {
  if (!mood) return;
  const on = !mood.lightsOn;
  mood.setLights(on, { immediate });
  updateLightsUi(on);
}

function populateCoasters() {
  if (!coasterSelect || !park) return;
  coasterSelect.innerHTML = "";
  park.coasters.list.forEach((coaster, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = coaster.name;
    coasterSelect.appendChild(option);
  });
  coasterSelect.value = String(park.coasters.activeIndex);
  if (rideHudName) rideHudName.textContent = park.coasters.name;
}

function setActiveCoaster(index) {
  if (!park) return 0;
  if (riding && rideCar) rideCar.visible = true;
  const selected = park.coasters.select(index);
  if (riding) {
    rideCar = park.coasters.active.trainCars[0];
    rideCar.visible = false;
  }
  if (coasterSelect) coasterSelect.value = String(selected);
  if (rideHudName) rideHudName.textContent = park.coasters.name;
  return selected;
}

function stopRideLookDrag() {
  if (lookPointerId !== null) {
    try {
      if (canvas.hasPointerCapture(lookPointerId)) canvas.releasePointerCapture(lookPointerId);
    } catch {
      // указатель уже отпущен
    }
  }
  lookPointerId = null;
}

function resetRideLook(instant = false) {
  rideLookTargetYaw = 0;
  rideLookTargetPitch = 0;
  if (instant) {
    rideLookYaw = 0;
    rideLookPitch = 0;
  }
  stopRideLookDrag();
}

function addRideLook(deltaYaw, deltaPitch) {
  rideLookTargetYaw = Math.min(HEAD_YAW_LIMIT, Math.max(-HEAD_YAW_LIMIT, rideLookTargetYaw + deltaYaw));
  rideLookTargetPitch = Math.min(
    HEAD_PITCH_UP,
    Math.max(-HEAD_PITCH_DOWN, rideLookTargetPitch + deltaPitch)
  );
}

function setRideSpeedFactor(value) {
  if (!park) return 1;
  const actual = park.coasters.setSpeedFactor(value);
  const percent = Math.round(actual * 100);
  const steps = park.coasters.speedSteps || [actual];
  let nearest = 0;
  let best = Infinity;
  for (let i = 0; i < steps.length; i++) {
    const distance = Math.abs(steps[i] - actual);
    if (distance < best) {
      best = distance;
      nearest = i;
    }
  }
  if (rideSpeedFactor) {
    rideSpeedFactor.value = String(nearest);
    rideSpeedFactor.setAttribute("aria-valuetext", `${percent}%`);
  }
  if (rideSpeedFactorValue) rideSpeedFactorValue.textContent = `${percent}%`;
  return actual;
}

function updateRideCamera(dt, snap = false) {
  if (!park || !riding) return;
  park.coasters.getRidePose(_ridePos, _rideQuat, _rideBase);
  if (snap) {
    _rideBaseQuat.copy(_rideQuat);
    rideLookYaw = rideLookTargetYaw;
    rideLookPitch = rideLookTargetPitch;
  } else {
    // Направление взгляда следует за вагоном мягче, чем сам вагон: резкие перегибы сглаживаются.
    _rideBaseQuat.slerp(_rideQuat, 1 - Math.exp(-5.5 * dt));
    // Поворот головы плавно догоняет движение мыши, пальца или стрелок.
    const lookK = 1 - Math.exp(-18 * dt);
    rideLookYaw += (rideLookTargetYaw - rideLookYaw) * lookK;
    rideLookPitch += (rideLookTargetPitch - rideLookPitch) * lookK;
  }
  _rideYawQuat.setFromAxisAngle(_axisY, rideLookYaw);
  _ridePitchQuat.setFromAxisAngle(_axisX, rideLookPitch);
  camera.quaternion.copy(_rideBaseQuat).multiply(_rideYawQuat).multiply(_ridePitchQuat);
  // Точка сиденья остаётся точно на вагоне; глаза поворачиваются вокруг неё.
  // Наклон головы не смещает камеру — она вращается вокруг шеи, как у человека.
  _rideOffset
    .copy(_ridePos)
    .sub(_rideBase)
    .applyQuaternion(_rideInvQuat.copy(_rideQuat).invert())
    .applyQuaternion(_rideBaseQuat)
    .add(_rideBase);
  camera.position.copy(_rideOffset);
  const speed = park.coasters.currentSpeed;
  const targetFov = 70 + Math.min(1, Math.max(0, (speed - 3) / 18)) * 6;
  if (snap) rideFov = targetFov;
  else rideFov += (targetFov - rideFov) * (1 - Math.exp(-4.5 * dt));
  camera.fov = rideFov;
  camera.updateProjectionMatrix();
  if (rideSpeed) rideSpeed.textContent = String(Math.round(speed * 3.6));
}

function enterRide() {
  if (!park || riding) return;
  if (cameraTween) cameraTween = null;
  if (document.activeElement && typeof document.activeElement.blur === "function") {
    document.activeElement.blur();
  }
  rideSaved = {
    position: camera.position.clone(),
    quaternion: camera.quaternion.clone(),
    target: controls.target.clone(),
    fov: camera.fov,
    near: camera.near
  };
  controls.enabled = false;
  controls.autoRotate = false;
  riding = true;
  rideCar = park.coasters.active.trainCars[0];
  rideCar.visible = false; // вид от первого лица: вагон с пассажирами не должен заслонять камеру
  rideFov = 70;
  resetRideLook(true);
  camera.near = 0.06;
  app.classList.add("is-riding");
  app.dataset.ride = "on";
  if (rideHud) rideHud.setAttribute("aria-hidden", "false");
  if (rideBtn) rideBtn.setAttribute("aria-pressed", "true");
  if (rideHudName) rideHudName.textContent = park.coasters.name;
  updateRideCamera(0, true);
  if (rideExitBtn) rideExitBtn.focus({ preventScroll: true });
}

function exitRide() {
  if (!riding) return;
  riding = false;
  app.classList.remove("is-riding");
  app.dataset.ride = "off";
  if (rideHud) rideHud.setAttribute("aria-hidden", "true");
  if (rideBtn) rideBtn.setAttribute("aria-pressed", "false");
  if (rideCar) {
    rideCar.visible = true;
    rideCar = null;
  }
  resetRideLook(true);
  controls.enabled = true;
  const saved = rideSaved;
  rideSaved = null;
  if (saved) {
    // Погасим возможную инерцию OrbitControls, накопленную до входа в вагон.
    const wasDamping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = wasDamping;
    camera.position.copy(saved.position);
    camera.quaternion.copy(saved.quaternion);
    controls.target.copy(saved.target);
    camera.fov = saved.fov;
    camera.near = saved.near;
    camera.updateProjectionMatrix();
    camera.lookAt(controls.target);
  }
  controls.update();
  rideFov = camera.fov;
  if (rideBtn) rideBtn.focus({ preventScroll: true });
}

function tuneTextures() {
  const maxAnisotropy = Math.min(16, renderer.capabilities.getMaxAnisotropy());
  scene.traverse((object) => {
    if (!object.material) return;
    const materials = Array.isArray(object.material) ? object.material : [object.material];
    for (const material of materials) {
      for (const key of ["map", "alphaMap"]) {
        const texture = material[key];
        if (texture && texture.isTexture) {
          texture.anisotropy = Math.max(texture.anisotropy || 1, maxAnisotropy);
          texture.needsUpdate = true;
        }
      }
    }
  });
}

function handleResize() {
  const width = window.innerWidth;
  const height = Math.max(1, window.innerHeight);
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function setupUi() {
  viewButtons.forEach((button) => {
    button.addEventListener("click", () => goToView(button.dataset.view));
  });
  autoBtn.addEventListener("click", () => {
    setAutoRotate(!autoRotateRequested);
  });
  if (autoSpeed) {
    autoSpeed.addEventListener("input", () => setAutoSpeed(autoSpeed.value));
    setAutoSpeed(autoSpeed.value);
  }
  timeButtons.forEach((button) => {
    button.addEventListener("click", () => setTimeMode(button.dataset.mode));
  });
  lightsBtn.addEventListener("click", () => toggleLights());
  populateCoasters();
  if (coasterSelect) {
    coasterSelect.addEventListener("change", () => setActiveCoaster(Number(coasterSelect.value)));
  }
  if (rideBtn) rideBtn.addEventListener("click", enterRide);
  if (rideExitBtn) rideExitBtn.addEventListener("click", exitRide);
  if (rideSpeedFactor) {
    rideSpeedFactor.addEventListener("input", () =>
      setRideSpeedFactor(park.coasters.speedSteps[Number(rideSpeedFactor.value)])
    );
  }
  setRideSpeedFactor(park.coasters.speedFactor);

  // Осмотреться в вагоне: перетаскивание мышью или пальцем, в пределах поворота шеи.
  canvas.addEventListener(
    "pointerdown",
    (event) => {
      if (!riding || lookPointerId !== null) return;
      if (event.pointerType === "mouse" && event.button !== 0) return;
      if (document.activeElement && document.activeElement !== canvas && typeof document.activeElement.blur === "function") {
        document.activeElement.blur();
      }
      lookPointerId = event.pointerId;
      lookLastX = event.clientX;
      lookLastY = event.clientY;
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        // синтетическое событие без активного указателя
      }
      event.preventDefault();
    },
    { passive: false }
  );
  canvas.addEventListener(
    "pointermove",
    (event) => {
      if (!riding || event.pointerId !== lookPointerId) return;
      const dx = event.clientX - lookLastX;
      const dy = event.clientY - lookLastY;
      lookLastX = event.clientX;
      lookLastY = event.clientY;
      addRideLook(-dx * HEAD_LOOK_SENSITIVITY, -dy * HEAD_LOOK_SENSITIVITY);
      event.preventDefault();
    },
    { passive: false }
  );
  const finishLook = (event) => {
    if (event.pointerId !== lookPointerId) return;
    try {
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    } catch {
      // pointer capture уже снят браузером
    }
    lookPointerId = null;
  };
  canvas.addEventListener("pointerup", finishLook);
  canvas.addEventListener("pointercancel", finishLook);
  window.addEventListener("blur", stopRideLookDrag);

  // Любое ручное управление камерой прерывает плавный перелёт к ракурсу.
  for (const eventName of ["pointerdown", "wheel", "touchstart"]) {
    canvas.addEventListener(eventName, cancelCameraTween, { capture: true, passive: true });
  }
  controls.addEventListener("start", () => clearViewButtons());
  window.addEventListener("resize", handleResize);
  window.addEventListener("keydown", (event) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const target = event.target;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
    if (event.code === "Escape") {
      if (riding) {
        event.preventDefault();
        exitRide();
      }
      return;
    }
    if (riding) {
      if (event.code === "ArrowLeft") addRideLook(0.14, 0);
      else if (event.code === "ArrowRight") addRideLook(-0.14, 0);
      else if (event.code === "ArrowUp") addRideLook(0, 0.12);
      else if (event.code === "ArrowDown") addRideLook(0, -0.12);
      else if (event.code === "KeyR") resetRideLook();
      else return;
      event.preventDefault();
      return;
    }
    if (event.code === "Digit1") goToView("overview");
    else if (event.code === "Digit2") goToView("coaster");
    else if (event.code === "Digit3") goToView("wheel");
    else if (event.code === "Digit4") goToView("plaza");
    else if (event.code === "Digit5") setTimeMode("day");
    else if (event.code === "Digit6") setTimeMode("evening");
    else if (event.code === "Digit7") setTimeMode("night");
    else if (event.code === "KeyR") goToView("overview");
    else if (event.code === "KeyA") setAutoRotate(!autoRotateRequested);
    else if (event.code === "KeyL") toggleLights();
  });
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    showFallback(new Error("Контекст WebGL потерян"));
  });
}

function build() {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "high-performance",
    stencil: false
  });
  const compactScreen = Math.min(window.innerWidth, window.innerHeight) < 700;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, compactScreen ? 1.6 : 2));
  renderer.setSize(window.innerWidth, Math.max(1, window.innerHeight), false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap;
  renderer.setClearColor(0x8bd9f5, 1);

  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8bd9f5);
  camera = new THREE.PerspectiveCamera(42, window.innerWidth / Math.max(1, window.innerHeight), 0.1, 3500);

  environment = createEnvironment(scene, renderer);
  park = createPark(scene, environment);
  atmosphereFx = createAtmosphereFX(scene, renderer);
  mood = createTimeOfDay({ renderer, scene, environment });
  atmosphereFx.update(0, 0, mood.weights, camera);
  updateMoodUi(mood.mode);
  updateLightsUi(mood.lightsOn);

  tuneTextures();

  const startView = viewForKey("overview");
  camera.position.copy(startView.position);
  camera.fov = startView.fov;
  camera.updateProjectionMatrix();

  controls = new OrbitControls(camera, renderer.domElement);
  controls.target.copy(startView.target);
  controls.enableDamping = true;
  controls.dampingFactor = 0.062;
  controls.rotateSpeed = 0.68;
  controls.zoomSpeed = 0.86;
  controls.panSpeed = 0.82;
  controls.screenSpacePanning = false;
  controls.zoomToCursor = false;
  controls.minDistance = 11;
  controls.maxDistance = 200;
  controls.minPolarAngle = 0.15;
  controls.maxPolarAngle = Math.PI * 0.492;
  controls.cursor.set(0, 3.5, 0);
  controls.maxTargetRadius = 43;
  controls.autoRotateSpeed = AUTO_ROTATE_BASE_SPEED * autoSpeedFactor;
  controls.update();

  setupUi();

  // Необязательный отладочный доступ — помогает автотестам и не влияет на сцену.
  window.__park = {
    THREE,
    renderer,
    scene,
    camera,
    controls,
    environment,
    park,
    mood,
    atmosphereFx,
    lanternRegistry,
    views: VIEWS,
    goToView,
    setTimeMode,
    toggleLights,
    setAutoSpeed,
    enterRide,
    exitRide,
    setActiveCoaster,
    setRideSpeedFactor,
    getRideLook() {
      return {
        yaw: rideLookYaw,
        pitch: rideLookPitch,
        targetYaw: rideLookTargetYaw,
        targetPitch: rideLookTargetPitch,
        yawLimit: HEAD_YAW_LIMIT,
        pitchUp: HEAD_PITCH_UP,
        pitchDown: HEAD_PITCH_DOWN
      };
    },
    get riding() {
      return riding;
    },
    get activeCoasterIndex() {
      return park.coasters.activeIndex;
    },
    get autoSpeedFactor() {
      return autoSpeedFactor;
    },
    get time() {
      return worldTime;
    },
    get ready() {
      return ready;
    }
  };
}

function animate(now) {
  requestAnimationFrame(animate);
  if (!lastTime) lastTime = now;
  const dt = Math.min(0.05, Math.max(0, (now - lastTime) / 1000));
  lastTime = now;
  worldTime += dt;

  updateCameraTween(now);
  if (!riding) {
    controls.autoRotate = autoRotateRequested && !cameraTween;
    if (!cameraTween) controls.update();
  }

  environment.update(dt, worldTime);
  park.update(dt, worldTime);
  mood.update(dt, worldTime);
  atmosphereFx.update(dt, worldTime, mood.weights, camera);
  if (riding) updateRideCamera(dt);

  renderer.render(scene, camera);

  if (!ready) {
    ready = true;
    requestAnimationFrame(() => {
      app.classList.add("is-ready");
      window.__parkReady = true;
      window.setTimeout(() => {
        if (loader) loader.setAttribute("aria-hidden", "true");
      }, 1000);
    });
  }
}

try {
  build();
  requestAnimationFrame(animate);
} catch (error) {
  showFallback(error);
}
