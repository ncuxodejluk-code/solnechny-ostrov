import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const browser = await chromium.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: true,
  args: [
    "--enable-gpu",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--disable-gpu-sandbox",
    "--hide-scrollbars"
  ]
});
const errors = [];

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (error) => errors.push(String(error.stack || error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(pathToFileURL(join(root, "index.html")).href, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => window.__parkReady === true || Boolean(window.__parkError), null, { timeout: 90000 });
  assert.equal(await page.evaluate(() => window.__parkError || null), null);

  const expectedNames = [
    "Гром-птица",
    "Изумрудный дракон",
    "Коралловый шторм",
    "Золотая лихорадка",
    "Лазурная комета"
  ];

  const coasterInfo = await page.evaluate(() => {
    const p = window.__park;
    const list = p.park.coasters.list;
    return {
      count: list.length,
      names: list.map((c) => c.name),
      ids: list.map((c) => c.def.id),
      lengths: list.map((c) => +c.totalLength.toFixed(2)),
      signs: list.map((c) => c.def.signName),
      rails: list.map((c) => c.def.railColor),
      pointCounts: list.map((c) => c.def.points.length),
      pathSignatures: list.map((c) => c.def.points.map((pt) => pt.join(",")).join(";")),
      bounds: list.map((c) => {
        const xs = c.def.points.map((pt) => pt[0]);
        const zs = c.def.points.map((pt) => pt[2]);
        return { width: Math.max(...xs) - Math.min(...xs), depth: Math.max(...zs) - Math.min(...zs) };
      }),
      maxHeights: list.map((c) => +Math.max(...c.def.points.map((pt) => pt[1])).toFixed(2)),
      defMaxHeights: list.map((c) => c.def.maxHeight),
      speeds: list.map((c) => [c.def.speedMin, c.def.speedMax]),
      visibility: list.map((c) => c.group.visible),
      groupNames: list.map((c) => c.group.name),
      options: [...document.getElementById("coasterSelect").options].map((o) => [o.value, o.textContent]),
      selected: document.getElementById("coasterSelect").value,
      activeIndex: p.park.coasters.activeIndex,
      defaultSpeedFactor: p.park.coasters.speedFactor,
      baseSpeedRatio: +(p.park.coasters.currentSpeed / p.park.coasters.active.currentSpeed).toFixed(3),
      hudName: document.getElementById("rideHudName").textContent,
      activeButtons: [...document.querySelectorAll(".view-btn.is-active")].map((b) => b.dataset.view)
    };
  });
  assert.equal(coasterInfo.count, 5);
  assert.deepEqual(coasterInfo.names, expectedNames);
  assert.deepEqual(coasterInfo.options.map(([, name]) => name), expectedNames);
  assert.deepEqual(coasterInfo.options.map(([value]) => value), ["0", "1", "2", "3", "4"]);
  assert.equal(coasterInfo.selected, "0");
  assert.equal(coasterInfo.activeIndex, 0);
  assert.equal(coasterInfo.defaultSpeedFactor, 1, "the default speed multiplier is 100% of the new base");
  assert.ok(Math.abs(coasterInfo.baseSpeedRatio - 0.4) < 0.005, "the new base speed is 40% of the original train speed");
  assert.deepEqual(coasterInfo.visibility, [true, false, false, false, false], "only the active coaster is shown");
  assert.equal(new Set(coasterInfo.ids).size, 5);
  assert.equal(new Set(coasterInfo.groupNames).size, 5);
  assert.equal(new Set(coasterInfo.signs).size, 5);
  assert.equal(new Set(coasterInfo.rails).size, 5, "all five coasters have their own rail colour");
  assert.equal(new Set(coasterInfo.pathSignatures).size, 5, "all five track layouts are different");
  assert.ok(coasterInfo.pointCounts.every((count) => count >= 15));
  assert.ok(
    coasterInfo.bounds.every((b) => b.width > 48 && b.depth > 40),
    "every coaster now spans around the island instead of staying in the old compact corner"
  );
  assert.equal(new Set(coasterInfo.maxHeights).size, 5, "all five silhouettes have different heights");
  assert.equal(new Set(coasterInfo.lengths).size, 5, "all five tracks have different lengths");
  for (let i = 0; i < 5; i++) {
    assert.ok(Math.abs(coasterInfo.maxHeights[i] - coasterInfo.defMaxHeights[i]) < 0.01);
    assert.ok(coasterInfo.lengths[i] > 180 && coasterInfo.lengths[i] < 350);
    assert.ok(coasterInfo.groupNames[i].includes(expectedNames[i]));
  }

  // Переключение всех пяти горок через выпадающий список.
  const switched = [];
  for (let i = 4; i >= 0; i--) {
    await page.selectOption("#coasterSelect", String(i));
    const state = await page.evaluate(() => {
      const p = window.__park;
      return {
        active: p.park.coasters.activeIndex,
        visible: p.park.coasters.list.map((c) => c.group.visible),
        value: document.getElementById("coasterSelect").value,
        hudName: document.getElementById("rideHudName").textContent,
        name: p.park.coasters.name
      };
    });
    assert.equal(state.active, i);
    assert.equal(state.value, String(i));
    assert.equal(state.hudName, expectedNames[i]);
    assert.equal(state.name, expectedNames[i]);
    assert.deepEqual(state.visible, [0, 1, 2, 3, 4].map((j) => j === i), `only coaster ${i} is visible`);
    switched.push(state.active);
  }
  assert.deepEqual(switched, [4, 3, 2, 1, 0]);

  // Входим в вагон кнопкой (автооблёт пока выключен, чтобы точно проверить возврат камеры).
  const beforeRide = await page.evaluate(() => {
    const p = window.__park;
    return {
      position: p.camera.position.toArray(),
      quaternion: p.camera.quaternion.toArray(),
      target: p.controls.target.toArray(),
      fov: p.camera.fov,
      near: p.camera.near,
      autoRotateRequested: p.controls.autoRotate,
      activeView: [...document.querySelectorAll(".view-btn.is-active")].map((b) => b.dataset.view)
    };
  });
  await page.locator("#rideBtn").click();
  await page.waitForTimeout(500);
  const entered = await page.evaluate(() => {
    const p = window.__park;
    const el = document.getElementById("rideHud");
    const exitBtn = document.getElementById("rideExitBtn");
    const brand = document.querySelector(".brand");
    const badge = document.querySelector(".coaster-panel");
    return {
      riding: p.riding,
      appRide: document.getElementById("app").dataset.ride,
      isRiding: document.getElementById("app").classList.contains("is-riding"),
      hudHidden: el.getAttribute("aria-hidden"),
      hudVisibility: getComputedStyle(el).visibility,
      hudOpacity: getComputedStyle(el).opacity,
      brandVisibility: getComputedStyle(brand).visibility,
      panelVisibility: getComputedStyle(badge).visibility,
      controlsEnabled: p.controls.enabled,
      autoRotate: p.controls.autoRotate,
      near: p.camera.near,
      fov: p.camera.fov,
      focused: document.activeElement && document.activeElement.id,
      ridePressed: document.getElementById("rideBtn").getAttribute("aria-pressed"),
      name: document.getElementById("rideHudName").textContent,
      speedKmh: Number(document.getElementById("rideSpeed").textContent),
      leadCarVisible: p.park.coasters.trainCars[0].visible
    };
  });
  assert.equal(entered.riding, true);
  assert.equal(entered.appRide, "on");
  assert.equal(entered.isRiding, true);
  assert.equal(entered.hudHidden, "false");
  assert.equal(entered.hudVisibility, "visible");
  assert.ok(Number(entered.hudOpacity) > 0.9);
  assert.equal(entered.brandVisibility, "hidden", "main overlay is hidden during the ride");
  assert.equal(entered.panelVisibility, "hidden", "coaster picker is hidden during the ride");
  assert.equal(entered.controlsEnabled, false, "orbit controls are off during the ride");
  assert.equal(entered.autoRotate, false, "auto orbit must pause during the ride");
  assert.ok(entered.near <= 0.08, "near plane should avoid clipping inside the car");
  assert.ok(entered.fov >= 70 && entered.fov <= 76, "first-person field of view");
  assert.equal(entered.focused, "rideExitBtn", "focus goes to the exit button for easy keyboard exit");
  assert.equal(entered.ridePressed, "true");
  assert.equal(entered.name, "Гром-птица");
  assert.equal(entered.leadCarVisible, false, "the lead car and its riders do not obstruct the first-person view");
  assert.ok(entered.speedKmh > 5 && entered.speedKmh < 80, `speed HUD should show km/h, got ${entered.speedKmh}`);

  // Камера действительно привязана к переднему вагону и смотрит вперёд по движению.
  const attached = await page.evaluate(() => {
    const p = window.__park;
    const pos = new p.THREE.Vector3();
    const quat = new p.THREE.Quaternion();
    p.park.coasters.getRidePose(pos, quat);
    const forward = new p.THREE.Vector3(0, 0, -1).applyQuaternion(quat).normalize();
    const poseNow = {
      distance: +p.camera.position.distanceTo(pos).toFixed(4),
      angle: +p.camera.quaternion.angleTo(quat).toFixed(4)
    };
    const posBefore = pos.clone();
    p.park.coasters.update(0.025);
    p.park.coasters.getRidePose(pos, quat);
    const velocity = pos.clone().sub(posBefore).normalize();
    const dot = +forward.dot(velocity).toFixed(3);
    return { ...poseNow, dot, cameraY: p.camera.position.y, leadY: p.park.coasters.trainCars[0].position.y };
  });
  assert.ok(attached.distance < 2.2, `camera must stay at the seat base with a small smoothing lag: ${attached.distance}`);
  assert.ok(attached.angle < 1.1, `camera must follow the lead-car orientation with a small smoothing lag: ${attached.angle}`);
  assert.ok(attached.dot > 0.9, `the ride pose must look forward along travel, dot=${attached.dot}`);
  assert.ok(Math.abs(attached.cameraY - attached.leadY) < 3, "camera stays close to the car");

  const rideStartPos = await page.evaluate(() => window.__park.camera.position.toArray());
  await page.waitForTimeout(700);
  const rideMoved = await page.evaluate((start) => {
    const p = window.__park;
    const d = Math.hypot(p.camera.position.x - start[0], p.camera.position.y - start[1], p.camera.position.z - start[2]);
    return { distance: +d.toFixed(2), fov: +p.camera.fov.toFixed(2), riding: p.riding };
  }, rideStartPos);
  assert.ok(rideMoved.distance > 0.4, "camera travels with the train in real time");
  assert.ok(rideMoved.riding, "still riding");

  // На ходу можно программно сменить горку — камера и HUD перейдут на неё.
  await page.evaluate(() => window.__park.setActiveCoaster(4));
  await page.waitForTimeout(200);
  const switchedWhileRiding = await page.evaluate(() => {
    const p = window.__park;
    const pos = new p.THREE.Vector3();
    const quat = new p.THREE.Quaternion();
    p.park.coasters.getRidePose(pos, quat);
    return {
      riding: p.riding,
      active: p.park.coasters.activeIndex,
      hudName: document.getElementById("rideHudName").textContent,
      distance: +p.camera.position.distanceTo(pos).toFixed(4),
      visible: p.park.coasters.list.map((c) => c.group.visible),
      speedKmh: Number(document.getElementById("rideSpeed").textContent),
      leadCarVisible: p.park.coasters.trainCars[0].visible
    };
  });
  assert.equal(switchedWhileRiding.riding, true);
  assert.equal(switchedWhileRiding.active, 4);
  assert.equal(switchedWhileRiding.hudName, "Лазурная комета");
  assert.ok(switchedWhileRiding.distance < 3.0, "camera moves smoothly to the newly chosen coaster");
  assert.deepEqual(switchedWhileRiding.visible, [false, false, false, false, true]);
  assert.equal(switchedWhileRiding.leadCarVisible, false, "the new coaster's lead car is also hidden while riding");
  assert.ok(switchedWhileRiding.speedKmh > 5);

  // Осмотреться: тянем сцену мышью. Вправо — взгляд направо (отрицательный yaw), вверх — вверх.
  const lookControls = await page.evaluate(() => {
    const p = window.__park;
    const slider = document.getElementById("rideSpeedFactor");
    const hint = document.querySelector(".ride-hud__hint");
    return {
      initial: p.getRideLook(),
      hint: hint && hint.textContent,
      hintVisible: hint && getComputedStyle(hint).visibility,
      slider: { min: slider.min, max: slider.max, step: slider.step, value: slider.value },
      sliderVisible: getComputedStyle(slider).visibility,
      output: document.getElementById("rideSpeedFactorValue").textContent,
      ariaValueText: slider.getAttribute("aria-valuetext")
    };
  });
  assert.ok(Math.abs(lookControls.initial.yaw) < 0.02 && Math.abs(lookControls.initial.pitch) < 0.02);
  assert.match(lookControls.hint, /осмотреться/);
  assert.equal(lookControls.hintVisible, "visible");
  assert.equal(lookControls.slider.min, "0");
  assert.equal(lookControls.slider.max, "15");
  assert.equal(lookControls.slider.step, "1");
  assert.equal(lookControls.slider.value, "7");
  assert.equal(lookControls.sliderVisible, "visible");
  assert.equal(lookControls.output, "100%");
  assert.equal(lookControls.ariaValueText, "100%");

  await page.mouse.move(720, 430);
  await page.mouse.down();
  await page.mouse.move(980, 350, { steps: 16 });
  await page.mouse.up();
  await page.waitForTimeout(380);
  const lookRight = await page.evaluate(() => window.__park.getRideLook());
  assert.ok(lookRight.targetYaw < -0.5, `drag right should turn the head right: ${lookRight.targetYaw}`);
  assert.ok(lookRight.targetPitch > 0.15, `drag up should raise the view: ${lookRight.targetPitch}`);
  assert.ok(lookRight.yaw < -0.3 && lookRight.pitch > 0.1, "head rotation follows the drag smoothly");

  // Большой рывок в угол: шея не должна поворачиваться дальше человеческих пределов.
  await page.mouse.move(700, 420);
  await page.mouse.down();
  await page.mouse.move(1250, 80, { steps: 24 });
  await page.mouse.up();
  await page.waitForTimeout(420);
  const lookLimit = await page.evaluate(() => window.__park.getRideLook());
  assert.ok(Math.abs(lookLimit.yawLimit - (85 * Math.PI) / 180) < 0.001);
  assert.ok(Math.abs(lookLimit.pitchUp - (60 * Math.PI) / 180) < 0.001);
  assert.ok(Math.abs(lookLimit.pitchDown - (54 * Math.PI) / 180) < 0.001);
  assert.ok(lookLimit.targetYaw >= -lookLimit.yawLimit - 1e-4 && lookLimit.targetYaw <= lookLimit.yawLimit + 1e-4);
  assert.ok(lookLimit.targetPitch >= -lookLimit.pitchDown - 1e-4 && lookLimit.targetPitch <= lookLimit.pitchUp + 1e-4);
  assert.ok(Math.abs(lookLimit.targetYaw + lookLimit.yawLimit) < 0.01, `yaw should stop at the -85° limit: ${lookLimit.targetYaw}`);
  assert.ok(Math.abs(lookLimit.targetPitch - lookLimit.pitchUp) < 0.01, `pitch should stop at the +60° limit: ${lookLimit.targetPitch}`);
  assert.ok(Math.abs(lookLimit.yaw) <= lookLimit.yawLimit + 0.01);
  assert.ok(Math.abs(lookLimit.pitch) <= lookLimit.pitchUp + 0.01);

  // Стрелки тоже поворачивают голову, R возвращает взгляд вперёд.
  await page.keyboard.press("KeyR");
  await page.waitForTimeout(350);
  const lookCentered = await page.evaluate(() => window.__park.getRideLook());
  assert.ok(Math.abs(lookCentered.targetYaw) < 0.001 && Math.abs(lookCentered.targetPitch) < 0.001);
  assert.ok(Math.abs(lookCentered.yaw) < 0.03 && Math.abs(lookCentered.pitch) < 0.03, "R smoothly recenters the head");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowUp");
  await page.waitForTimeout(180);
  const lookKeys = await page.evaluate(() => window.__park.getRideLook());
  assert.ok(lookKeys.targetYaw > 0.2 && lookKeys.targetPitch > 0.09, "arrow keys turn the head left/up");
  assert.ok(lookKeys.yaw > 0.1 && lookKeys.pitch > 0.04);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowDown");
  await page.waitForTimeout(140);
  const lookKeysBack = await page.evaluate(() => window.__park.getRideLook());
  assert.ok(lookKeysBack.targetYaw < lookKeys.targetYaw && lookKeysBack.targetPitch < lookKeys.targetPitch);
  await page.keyboard.press("KeyR");
  await page.waitForTimeout(320);

  // Ползунок скорости вагонеток: 35–175% от текущих 100%, шаг 10%, по умолчанию 100%.
  const speedControl = await page.evaluate(() => {
    const p = window.__park;
    const slider = document.getElementById("rideSpeedFactor");
    const output = document.getElementById("rideSpeedFactorValue");
    const apply = (index) => {
      slider.value = String(index);
      slider.dispatchEvent(new Event("input", { bubbles: true }));
      return {
        factor: p.park.coasters.speedFactor,
        speed: p.park.coasters.currentSpeed,
        output: output.textContent,
        ariaValueText: slider.getAttribute("aria-valuetext")
      };
    };
    const before = { factor: p.park.coasters.speedFactor, speed: p.park.coasters.currentSpeed, output: output.textContent };
    const steps = [];
    for (let i = 0; i <= 15; i++) steps.push(apply(i));
    const slow = apply(0);
    const fast = apply(15);
    const c = p.park.coasters;
    c.setSpeedFactor(0.35);
    let start = c.trainCars[0].position.clone();
    c.update(0.2);
    const slowDistance = c.trainCars[0].position.distanceTo(start);
    c.setSpeedFactor(1.75);
    start = c.trainCars[0].position.clone();
    c.update(0.2);
    const fastDistance = c.trainCars[0].position.distanceTo(start);
    const restored = apply(7);
    return {
      before,
      steps,
      slow,
      fast,
      slowDistance,
      fastDistance,
      ratio: fastDistance / Math.max(0.0001, slowDistance),
      restored
    };
  });
  assert.equal(speedControl.before.factor, 1);
  assert.equal(speedControl.before.output, "100%");
  assert.deepEqual(
    speedControl.steps.map((step) => step.output),
    ["35%", "40%", "50%", "60%", "70%", "80%", "90%", "100%", "110%", "120%", "130%", "140%", "150%", "160%", "170%", "175%"]
  );
  assert.ok(speedControl.steps.every((step) => step.ariaValueText === step.output), "accessible value follows the percentage scale");
  assert.ok(speedControl.steps.every((step, i) => i === 0 || speedControl.steps[i - 1].output !== step.output));
  assert.equal(speedControl.slow.factor, 0.35);
  assert.equal(speedControl.slow.output, "35%");
  assert.equal(speedControl.fast.factor, 1.75);
  assert.equal(speedControl.fast.output, "175%");
  assert.ok(Math.abs(speedControl.fast.speed / speedControl.slow.speed - 5) < 0.05, "speed readout scales by 5× (35% to 175%)");
  assert.ok(speedControl.fastDistance > speedControl.slowDistance * 3.5, "faster setting really moves the cars faster");
  assert.equal(speedControl.restored.factor, 1);
  assert.equal(speedControl.restored.output, "100%");
  await page.waitForTimeout(180);
  const speedAfterReset = await page.evaluate(() => ({
    factor: window.__park.park.coasters.speedFactor,
    shown: document.getElementById("rideSpeed").textContent,
    expected: Math.round(window.__park.park.coasters.currentSpeed * 3.6)
  }));
  assert.equal(speedAfterReset.factor, 1);
  assert.ok(Math.abs(Number(speedAfterReset.shown) - speedAfterReset.expected) < 8, "HUD speed follows the adjusted car speed");

  // Выход кнопкой: возвращаются камера, FOV, OrbitControls и автооблёт.
  await page.locator("#rideExitBtn").click();
  await page.waitForTimeout(500);
  const exited = await page.evaluate(() => {
    const p = window.__park;
    return {
      riding: p.riding,
      appRide: document.getElementById("app").dataset.ride,
      isRiding: document.getElementById("app").classList.contains("is-riding"),
      hudHidden: document.getElementById("rideHud").getAttribute("aria-hidden"),
      hudVisibility: getComputedStyle(document.getElementById("rideHud")).visibility,
      brandVisibility: getComputedStyle(document.querySelector(".brand")).visibility,
      controlsEnabled: p.controls.enabled,
      autoRotate: p.controls.autoRotate,
      position: p.camera.position.toArray(),
      quaternion: p.camera.quaternion.toArray(),
      target: p.controls.target.toArray(),
      fov: p.camera.fov,
      near: p.camera.near,
      focused: document.activeElement && document.activeElement.id,
      ridePressed: document.getElementById("rideBtn").getAttribute("aria-pressed"),
      leadCarVisible: p.park.coasters.trainCars[0].visible,
      look: p.getRideLook(),
      speedFactor: p.park.coasters.speedFactor,
      activeView: [...document.querySelectorAll(".view-btn.is-active")].map((b) => b.dataset.view)
    };
  });
  assert.equal(exited.riding, false);
  assert.equal(exited.appRide, "off");
  assert.equal(exited.isRiding, false);
  assert.equal(exited.hudHidden, "true");
  assert.equal(exited.hudVisibility, "hidden");
  assert.equal(exited.brandVisibility, "visible");
  assert.equal(exited.controlsEnabled, true);
  assert.equal(exited.autoRotate, false, "auto orbit was off before the ride and stays off");
  assert.equal(exited.focused, "rideBtn");
  assert.equal(exited.ridePressed, "false");
  assert.equal(exited.leadCarVisible, true, "the train is fully visible again after the ride");
  assert.ok(Math.abs(exited.look.targetYaw) < 0.001 && Math.abs(exited.look.targetPitch) < 0.001);
  assert.ok(Math.abs(exited.look.yaw) < 0.03 && Math.abs(exited.look.pitch) < 0.03, "head look resets after leaving the ride");
  assert.equal(exited.speedFactor, 1);
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(exited.position[i] - beforeRide.position[i]) < 0.05, "camera position restored");
  for (let i = 0; i < 3; i++) assert.ok(Math.abs(exited.target[i] - beforeRide.target[i]) < 0.05, "orbit target restored");
  assert.ok(Math.abs(exited.fov - beforeRide.fov) < 0.01, "field of view restored");
  assert.ok(Math.abs(exited.near - beforeRide.near) < 0.001, "near plane restored");
  assert.deepEqual(exited.activeView, beforeRide.activeView);
  // Автооблёт на паузе в вагоне и возобновляется после выхода.
  await page.locator("#autoBtn").click();
  await page.waitForFunction(() => window.__park.controls.autoRotate === true);
  await page.locator("#rideBtn").click();
  await page.waitForTimeout(180);
  assert.equal(await page.evaluate(() => window.__park.controls.autoRotate), false, "auto orbit pauses in the ride");
  await page.locator("#rideExitBtn").click();
  await page.waitForTimeout(250);
  const autoResumed = await page.evaluate(() => {
    const p = window.__park;
    return { riding: p.riding, autoRotate: p.controls.autoRotate, enabled: p.controls.enabled };
  });
  assert.equal(autoResumed.riding, false);
  assert.equal(autoResumed.autoRotate, true, "requested auto orbit resumes after leaving the car");
  assert.equal(autoResumed.enabled, true);
  await page.locator("#autoBtn").click(); // выключаем автооблёт для следующих проверок
  await page.waitForTimeout(120);

  // Escape выходит из вагона, а остальные горячие клавиши в поездке не срабатывают.
  await page.locator("#rideBtn").click();
  await page.waitForTimeout(120);
  await page.keyboard.press("6");
  await page.keyboard.press("3");
  await page.waitForTimeout(120);
  const duringKeys = await page.evaluate(() => {
    const p = window.__park;
    return {
      riding: p.riding,
      mode: p.mood.mode,
      activeView: [...document.querySelectorAll(".view-btn.is-active")].map((b) => b.dataset.view)
    };
  });
  assert.equal(duringKeys.riding, true);
  assert.equal(duringKeys.mode, "day", "time shortcuts are ignored in the car");
  assert.deepEqual(duringKeys.activeView, ["overview"], "view shortcuts are ignored in the car");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(160);
  assert.equal((await page.evaluate(() => window.__park.riding)), false, "Escape leaves the ride");
  assert.equal((await page.evaluate(() => window.__park.controls.enabled)), true);
  assert.equal((await page.evaluate(() => document.getElementById("app").dataset.ride)), "off");
  assert.equal((await page.evaluate(() => window.__park.mood.mode)), "day");

  // Полный цикл каждой горки: все кадры конечны, высоты и скорости в ожидаемых пределах.
  const loops = await page.evaluate(() => {
    const p = window.__park;
    const results = [];
    for (let i = 0; i < 5; i++) {
      p.setActiveCoaster(i);
      const c = p.park.coasters;
      const seconds = c.totalLength / (c.active.def.speedMin * 0.4 * c.speedFactor) * 1.05;
      const steps = Math.ceil(seconds / 0.06);
      let minY = Infinity;
      let maxY = -Infinity;
      let minSpeed = Infinity;
      let maxSpeed = -Infinity;
      let bad = 0;
      let maxQDelta = 0;
      let minUpY = 1;
      const pos = new p.THREE.Vector3();
      const quat = new p.THREE.Quaternion();
      const prevQ = new p.THREE.Quaternion();
      const localUp = new p.THREE.Vector3();
      for (let k = 0; k < steps; k++) {
        c.update(0.06);
        c.getRidePose(pos, quat);
        if (![pos.x, pos.y, pos.z, quat.x, quat.y, quat.z, quat.w].every(Number.isFinite)) bad++;
        if (k > 0) maxQDelta = Math.max(maxQDelta, prevQ.angleTo(quat));
        prevQ.copy(quat);
        minUpY = Math.min(minUpY, localUp.set(0, 1, 0).applyQuaternion(quat).y);
        minY = Math.min(minY, pos.y);
        maxY = Math.max(maxY, pos.y);
        minSpeed = Math.min(minSpeed, c.currentSpeed);
        maxSpeed = Math.max(maxSpeed, c.currentSpeed);
      }
      results.push({
        index: i,
        name: c.name,
        defMaxHeight: c.active.def.maxHeight,
        steps,
        seconds: +seconds.toFixed(1),
        minY: +minY.toFixed(1),
        maxY: +maxY.toFixed(1),
        minSpeed: +minSpeed.toFixed(1),
        maxSpeed: +maxSpeed.toFixed(1),
        bad,
        minUpY: +minUpY.toFixed(3),
        maxQDelta: +maxQDelta.toFixed(3)
      });
    }
    p.setActiveCoaster(0);
    return results;
  });
  for (let i = 0; i < 5; i++) {
    const r = loops[i];
    assert.equal(r.bad, 0, `${r.name}: no NaN/Infinity during a full lap`);
    assert.ok(r.maxY > r.defMaxHeight + 0.3 && r.maxY < r.defMaxHeight + 4, `${r.name}: highest camera point ${r.maxY}`);
    assert.ok(r.minY > 1, `${r.name}: no camera below ground`);
    assert.ok(r.maxSpeed > 5 && r.maxSpeed < 9, `${r.name}: default base speed is 40% of the original (${r.maxSpeed} m/s)`);
    assert.ok(r.maxQDelta < 3.0, `${r.name}: raw frame orientation changes are finite and bounded, got ${r.maxQDelta}`);
    if (r.name === "Лазурная комета") {
      assert.ok(r.minUpY < -0.65, `vertical loop really turns the cars upside down: up.y=${r.minUpY}`);
    } else {
      assert.ok(r.minUpY > 0.15, `${r.name}: never turns upside down, min up.y=${r.minUpY}`);
    }
  }

  assert.deepEqual(errors, [], "no page errors or console errors");
  console.log(JSON.stringify({ ok: true, coasters: coasterInfo, entered, attached, rideMoved, switchedWhileRiding, lookControls, lookRight, lookLimit, lookKeys, lookKeysBack, speedControl, speedAfterReset, exited, loops }, null, 2));
} finally {
  await browser.close();
}
