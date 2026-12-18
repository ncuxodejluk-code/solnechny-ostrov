import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { chromium } from "playwright-core";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
mkdirSync(join(root, "shots"), { recursive: true });
const url = pathToFileURL(join(root, "index.html")).href;
const edge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const browser = await chromium.launch({
  executablePath: edge,
  headless: true,
  args: [
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--disable-gpu-sandbox",
    "--hide-scrollbars",
    "--force-color-profile=srgb"
  ]
});

const results = [];
const errors = [];

async function openPage(contextOptions, label) {
  const context = await browser.newContext(contextOptions);
  const page = await context.newPage();
  page.on("pageerror", (error) => errors.push(`[${label}] ${error.stack || error}`));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(`[${label}] console.error: ${message.text()}`);
  });
  await page.goto(url, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => window.__parkReady === true || Boolean(window.__parkError), null, { timeout: 120000 });
  const err = await page.evaluate(() => window.__parkError || null);
  assert.equal(err, null, `scene should start without errors: ${err}`);
  return { context, page };
}

try {
  /* ---------- Десктоп: управление камерой и кнопки ---------- */
  const { context, page } = await openPage({ viewport: { width: 1100, height: 700 }, deviceScaleFactor: 1 }, "desktop");
  await page.waitForTimeout(1600);

  const getState = () =>
    page.evaluate(() => {
      const p = window.__park;
      return {
        cam: p.camera.position.toArray(),
        target: p.controls.target.toArray(),
        dist: p.camera.position.distanceTo(p.controls.target),
        active: Array.from(document.querySelectorAll(".view-btn.is-active")).map((b) => b.dataset.view),
        pressed: document.getElementById("autoBtn").getAttribute("aria-pressed"),
        autoRotate: p.controls.autoRotate,
        render: p.renderer.info.render,
        counts: p.park.counts
      };
    });

  const initial = await getState();
  assert.deepEqual(initial.active, ["overview"], "overview tab should be active initially");
  assert.equal(initial.pressed, "false", "auto orbit should be off initially");
  assert.deepEqual(initial.cam.map((v) => +v.toFixed(2)), [35.5, 21.5, 61.5], "initial camera is overview");
  results.push(["initial state", `active=${initial.active[0]}, calls=${initial.render.calls}, triangles=${initial.render.triangles}`]);

  const canvasBox = await page.locator("#scene").boundingBox();
  const cx = canvasBox.x + canvasBox.width * 0.6;
  const cy = canvasBox.y + canvasBox.height * 0.46;

  // Вращение левой кнопкой
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: "left" });
  await page.mouse.move(cx + 130, cy + 28, { steps: 8 });
  await page.mouse.up({ button: "left" });
  await page.waitForTimeout(750);
  const rotated = await getState();
  assert.ok(Math.hypot(...rotated.cam.map((v, i) => v - initial.cam[i])) > 0.25, "dragging should rotate camera");
  assert.deepEqual(rotated.active, [], "manual camera control should clear active preset");
  results.push(["orbit drag", `camera moved ${Math.hypot(...rotated.cam.map((v, i) => v - initial.cam[i])).toFixed(2)}`]);

  // Приближение колесом мыши
  const distBeforeZoom = rotated.dist;
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, -600);
  await page.waitForTimeout(750);
  const zoomed = await getState();
  assert.ok(zoomed.dist < distBeforeZoom - 0.5, `wheel should zoom in (was ${distBeforeZoom}, now ${zoomed.dist})`);
  results.push(["wheel zoom", `${distBeforeZoom.toFixed(2)} → ${zoomed.dist.toFixed(2)}`]);

  // Перемещение правой кнопкой
  const targetBeforePan = zoomed.target;
  await page.mouse.move(cx, cy);
  await page.mouse.down({ button: "right" });
  await page.mouse.move(cx + 75, cy + 38, { steps: 6 });
  await page.mouse.up({ button: "right" });
  await page.waitForTimeout(750);
  const panned = await getState();
  const panDelta = Math.hypot(...panned.target.map((v, i) => v - targetBeforePan[i]));
  assert.ok(panDelta > 0.15, "right drag should pan target");
  results.push(["pan", `target moved ${panDelta.toFixed(2)}`]);

  // Сброс на обзор кнопкой + плавный перелёт
  await page.locator('.view-btn[data-view="overview"]').click();
  await page.waitForFunction(
    () => {
      const p = window.__park;
      return p.camera.position.distanceTo(new p.THREE.Vector3(35.5, 21.5, 61.5)) < 0.08;
    },
    null,
    { timeout: 30000 }
  );
  const reset = await getState();
  assert.deepEqual(reset.active, ["overview"], "overview tab should be active after reset");
  results.push(["preset overview", "camera returned to overview"]);

  // Клавиатурный выбор ракурса
  await page.keyboard.press("3");
  await page.waitForFunction(
    () => {
      const p = window.__park;
      return p.camera.position.distanceTo(new p.THREE.Vector3(32, 14.8, 19.5)) < 0.08;
    },
    null,
    { timeout: 30000 }
  );
  const keyboardView = await getState();
  assert.deepEqual(keyboardView.active, ["wheel"], "key 3 should switch to wheel view");
  results.push(["keyboard view 3", `active=${keyboardView.active[0]}, cam=${keyboardView.cam.map((n) => n.toFixed(1)).join(",")}`]);

  // Автооблёт: включаем и прокручиваем несколько шагов OrbitControls
  await page.locator("#autoBtn").click();
  const autoOn = await getState();
  assert.equal(autoOn.pressed, "true", "auto button should be pressed");
  assert.equal(autoOn.autoRotate, true, "controls.autoRotate should turn on");
  const azBefore = await page.evaluate(() => {
    const p = window.__park;
    return Math.atan2(p.camera.position.x - p.controls.target.x, p.camera.position.z - p.controls.target.z);
  });
  await page.evaluate(() => {
    for (let i = 0; i < 90; i++) window.__park.controls.update();
  });
  const azAfter = await page.evaluate(() => {
    const p = window.__park;
    return Math.atan2(p.camera.position.x - p.controls.target.x, p.camera.position.z - p.controls.target.z);
  });
  assert.ok(Math.abs(azAfter - azBefore) > 0.01, "auto-rotate should change azimuth");
  await page.locator("#autoBtn").click();
  const autoOff = await getState();
  assert.equal(autoOff.pressed, "false", "auto button should toggle off");
  assert.equal(autoOff.autoRotate, false, "controls.autoRotate should turn off");
  results.push(["auto orbit", `azimuth changed ${(((azAfter - azBefore + Math.PI * 3) % (Math.PI * 2)) - Math.PI).toFixed(3)} rad`]);

  // Проверка анимаций: принудительно продвигаем симуляцию и сравниваем узлы
  const motion = await page.evaluate(() => {
    const p = window.__park;
    const d = p.park.debug;
    const car = d.coaster.trainCars[0];
    const before = {
      car: car.position.toArray(),
      wheel: d.wheel.rotor.rotation.z,
      gondola: d.wheel.gondolas[0].position.toArray(),
      carousel: d.carousel.rotor.rotation.y,
      horse: d.carousel.horses[0].horse.position.y,
      ocean: p.environment.oceanUniforms.uTime.value
    };
    p.park.update(0.8, 9.5);
    p.environment.update(0.8);
    p.renderer.render(p.scene, p.camera);
    const after = {
      car: car.position.toArray(),
      wheel: d.wheel.rotor.rotation.z,
      gondola: d.wheel.gondolas[0].position.toArray(),
      carousel: d.carousel.rotor.rotation.y,
      horse: d.carousel.horses[0].horse.position.y,
      ocean: p.environment.oceanUniforms.uTime.value
    };
    return { before, after };
  });
  const moved = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  assert.ok(moved(motion.before.car, motion.after.car) > 0.2, "train must move along track");
  assert.ok(Math.abs(motion.after.wheel - motion.before.wheel) > 0.1, "wheel must rotate");
  assert.ok(moved(motion.before.gondola, motion.after.gondola) > 0.1, "gondolas must move with wheel");
  assert.ok(Math.abs(motion.after.carousel - motion.before.carousel) > 0.1, "carousel must rotate");
  assert.ok(Math.abs(motion.after.horse - motion.before.horse) > 0.02, "horses must bob");
  assert.ok(motion.after.ocean > motion.before.ocean + 0.5, "ocean time uniform must advance");
  results.push([
    "animations",
    `train Δ=${moved(motion.before.car, motion.after.car).toFixed(2)}, wheel Δ=${(motion.after.wheel - motion.before.wheel).toFixed(2)}, carousel Δ=${(motion.after.carousel - motion.before.carousel).toFixed(2)}`
  ]);

  await page.screenshot({ path: join(root, "shots", "interaction.png") });
  await context.close();

  /* ---------- Мобильная раскладка ---------- */
  const mobile = await openPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true }, "mobile");
  await mobile.page.waitForTimeout(2000);
  const layout = await mobile.page.evaluate(() => {
    const box = (el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height), right: Math.round(r.right), bottom: Math.round(r.bottom) };
    };
    const sw = document.querySelector(".view-switcher");
    return {
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
      scrollWidth: document.documentElement.scrollWidth,
      brand: box(document.querySelector(".brand")),
      title: box(document.querySelector(".brand h1")),
      auto: box(document.getElementById("autoBtn")),
      autoLabelDisplay: getComputedStyle(document.querySelector(".auto-btn__label")).display,
      atmosphere: box(document.querySelector(".atmosphere-actions")),
      timeSwitcher: box(document.querySelector(".time-switcher")),
      lightsButton: box(document.getElementById("lightsBtn")),
      speedControl: box(document.querySelector(".speed-control")),
      coasterPanel: box(document.querySelector(".coaster-panel")),
      coasterSelectText: document.getElementById("coasterSelect").selectedOptions[0]?.textContent || "",
      switcher: box(sw),
      switcherOverflows: sw.scrollWidth > sw.clientWidth + 1,
      hintDisplay: getComputedStyle(document.querySelector(".hints")).display,
      ready: Boolean(window.__parkReady),
      calls: window.__park?.renderer.info.render.calls ?? null,
      camera: window.__park?.camera.position.toArray().map((n) => +n.toFixed(1)) ?? null
    };
  });
  assert.equal(layout.ready, true, "mobile scene should be ready");
  assert.ok(layout.scrollWidth <= layout.innerWidth, "no horizontal page overflow on mobile");
  assert.ok(layout.auto.w <= 48, "auto button should be icon-only on mobile");
  assert.equal(layout.autoLabelDisplay, "none", "auto label hidden on mobile");
  assert.equal(layout.hintDisplay, "none", "desktop hints hidden on mobile");
  assert.ok(layout.switcher.x >= 0 && layout.switcher.right <= layout.innerWidth, "view switcher fits mobile viewport");
  assert.equal(layout.switcherOverflows, false, "all view tabs fit at 390px without horizontal scrolling");
  assert.ok(layout.brand.right <= layout.auto.x, "brand does not overlap the auto button");
  assert.ok(layout.atmosphere.x >= 0 && layout.atmosphere.right <= layout.innerWidth, "time and lantern controls fit mobile viewport");
  assert.ok(layout.atmosphere.y >= layout.brand.bottom, "time controls do not overlap the brand");
  assert.ok(layout.timeSwitcher.right <= layout.lightsButton.x, "time switcher and lantern button do not overlap");
  assert.ok(layout.lightsButton.w <= 45, "lantern toggle is a compact icon button on mobile");
  assert.ok(layout.speedControl.x >= 0 && layout.speedControl.right <= layout.innerWidth, "orbit speed slider fits mobile viewport");
  assert.ok(layout.speedControl.y >= layout.atmosphere.bottom, "speed slider sits below the atmosphere row");
  assert.ok(layout.speedControl.bottom < layout.switcher.y, "speed slider does not overlap the bottom view tabs");
  assert.ok(layout.coasterPanel.x >= 0 && layout.coasterPanel.right <= layout.innerWidth, "coaster picker fits mobile viewport");
  assert.ok(layout.coasterPanel.y >= layout.speedControl.bottom, "coaster picker sits below the speed slider");
  assert.ok(layout.coasterPanel.bottom < layout.switcher.y, "coaster picker does not overlap the bottom view tabs");
  assert.equal(layout.coasterSelectText, "Гром-птица", "coaster selector shows the active ride name");
  assert.ok(layout.switcher.y > layout.atmosphere.bottom, "view switcher sits below the atmosphere controls");
  assert.ok(layout.camera[1] > initial.cam[1] + 8, "portrait camera is pulled back/up to fit the island");
  results.push(["mobile layout", JSON.stringify(layout)]);
  await mobile.page.screenshot({ path: join(root, "shots", "mobile.png") });
  await mobile.page.tap('.view-btn[data-view="plaza"]');
  await mobile.page.waitForTimeout(900);
  assert.deepEqual(
    await mobile.page.evaluate(() => Array.from(document.querySelectorAll(".view-btn.is-active")).map((b) => b.dataset.view)),
    ["plaza"],
    "mobile tab tap should switch active view"
  );
  await mobile.context.close();

  assert.deepEqual(errors, [], "no page errors or console errors");
  console.log(JSON.stringify({ ok: true, results, errors }, null, 2));
} finally {
  await browser.close();
}
