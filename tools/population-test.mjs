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

  async function crowd() {
    return page.evaluate(() => {
      const p = window.__park;
      const kids = p.park.debug.kids.debug.states;
      const adults = p.park.debug.adults.debug.states;
      return {
        mode: p.mood.mode,
        targetMode: p.mood.targetMode,
        kidVisible: kids.filter((s) => s.root.visible).map((s) => s.index),
        kidTargets: kids.filter((s) => s.targetPresence > 0.5).map((s) => s.index),
        kidPresence: kids.map((s) => +s.presence.toFixed(2)),
        adultVisible: adults.filter((s) => s.root.visible).map((s) => s.index),
        adultTargets: adults.filter((s) => s.targetPresence > 0.5).map((s) => s.index),
        adultPresence: adults.map((s) => +s.presence.toFixed(2)),
        counts: p.park.counts.people
      };
    });
  }

  const waitCrowdSettled = () =>
    page.waitForFunction(
      () => {
        const p = window.__park;
        const all = [...p.park.debug.kids.debug.states, ...p.park.debug.adults.debug.states];
        return all.every((s) => Math.abs(s.presence - s.targetPresence) < 0.03);
      },
      null,
      { timeout: 15000 }
    );

  const initial = await crowd();
  assert.equal(initial.mode, "day");
  assert.deepEqual(initial.kidVisible, [0, 1, 2, 3, 4, 5, 6, 7], "all eight kids are outside during the day");
  assert.deepEqual(initial.adultVisible, [], "adults stay in the background during the day");
  assert.equal(initial.counts.kids, 8);
  assert.equal(initial.counts.adults, 8);

  // Вечер: семеро взрослых и только трое детей.
  await page.locator('.time-btn[data-mode="evening"]').click();
  const eveningTargets = await crowd();
  assert.deepEqual(eveningTargets.kidTargets, [0, 2, 7], "evening should have only three kids");
  assert.deepEqual(eveningTargets.adultTargets, [0, 1, 2, 3, 4, 5, 6], "evening should have seven adults");
  await waitCrowdSettled();
  const evening = await crowd();
  assert.deepEqual(evening.kidVisible, [0, 2, 7]);
  assert.deepEqual(evening.adultVisible, [0, 1, 2, 3, 4, 5, 6]);

  // Ночь: только трое взрослых, детей нет.
  await page.evaluate(() => window.__park.setTimeMode("night", true));
  const night = await crowd();
  assert.equal(night.mode, "night");
  assert.deepEqual(night.kidVisible, [], "there must be no children outside at night");
  assert.deepEqual(night.adultVisible, [0, 2, 5], "only a few adults remain at night");
  assert.ok(night.adultPresence.filter((p) => p > 0.5).length === 3);

  // День: снова все восемь детей, взрослые уходят.
  await page.evaluate(() => window.__park.setTimeMode("day", true));
  const dayAgain = await crowd();
  assert.deepEqual(dayAgain.kidVisible, [0, 1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(dayAgain.adultVisible, []);

  // Скорость персонажей: взрослые именно идут, дети именно бегут.
  const motion = await page.evaluate(() => {
    const p = window.__park;
    const kids = p.park.debug.kids.debug.states;
    const adults = p.park.debug.adults.debug.states;
    const k0 = kids.map((s) => s.distance);
    const a0 = adults.map((s) => s.distance);
    const kPhase0 = kids.map((s) => s.phase);
    const aPhase0 = adults.map((s) => s.phase);
    const seconds = 60;
    const steps = 1800;
    for (let i = 0; i < steps; i++) {
      p.park.debug.kids.update(1 / 30);
      p.park.debug.adults.update(1 / 30);
    }
    const kSpeed = kids.map((s, i) => (s.distance - k0[i]) / seconds);
    const aSpeed = adults.map((s, i) => (s.distance - a0[i]) / seconds);
    return {
      kidAvg: +(kSpeed.reduce((a, b) => a + b, 0) / kSpeed.length).toFixed(2),
      adultAvg: +(aSpeed.reduce((a, b) => a + b, 0) / aSpeed.length).toFixed(2),
      kidMin: +Math.min(...kSpeed).toFixed(2),
      adultMax: +Math.max(...aSpeed).toFixed(2),
      kidPhaseMoved: kids.every((s, i) => s.phase > kPhase0[i] + 5),
      adultPhaseMoved: adults.every((s, i) => s.phase > aPhase0[i] + 2),
      adultLegSwingSample: Math.max(...adults.map((s) => Math.abs(s.legL.rotation.x))),
      kidLegSwingSample: Math.max(...kids.map((s) => Math.abs(s.legL.rotation.x)))
    };
  });
  assert.ok(motion.adultAvg > 0.65 && motion.adultAvg < 1.5, `adults should walk at a calm pace, got ${motion.adultAvg}`);
  assert.ok(motion.kidAvg > 1.5, `children should run, got ${motion.kidAvg}`);
  assert.ok(motion.kidAvg > motion.adultAvg + 0.5, "children must be clearly faster than adults");
  assert.ok(motion.adultPhaseMoved && motion.kidPhaseMoved, "both gaits must animate");
  assert.ok(motion.adultLegSwingSample > 0.05 && motion.kidLegSwingSample > 0.1, "legs must swing");

  // Направление лошадок: морда (+Z модели) должна совпадать с направлением движения карусели.
  const horseCheck = await page.evaluate(() => {
    const p = window.__park;
    const c = p.park.debug.carousel;
    const rotor = c.rotor;
    rotor.rotation.y = 0.31;
    p.scene.updateMatrixWorld(true);
    const before = c.horses.map((item) => item.horse.getWorldPosition(new p.THREE.Vector3()).clone());
    rotor.rotation.y += 0.01;
    p.scene.updateMatrixWorld(true);
    const dots = c.horses.map((item, i) => {
      const after = item.horse.getWorldPosition(new p.THREE.Vector3());
      const velocity = after.clone().sub(before[i]).normalize();
      const forward = new p.THREE.Vector3(0, 0, 1).transformDirection(item.horse.matrixWorld).normalize();
      return +velocity.dot(forward).toFixed(3);
    });
    return {
      minDot: Math.min(...dots),
      dots,
      carouselName: p.scene.getObjectByName("Карусель «Морские коньки»")?.name || null,
      wheelName: p.scene.getObjectByName("Колесо обозрения")?.name || null
    };
  });
  assert.ok(horseCheck.minDot > 0.95, `all carousel horses must look forward along the rotation: ${horseCheck.dots}`);
  assert.equal(horseCheck.carouselName, "Карусель «Морские коньки»");
  assert.equal(horseCheck.wheelName, "Колесо обозрения");

  // Ползунок скорости автооблёта.
  const speed = await page.evaluate(() => {
    const p = window.__park;
    const slider = document.getElementById("autoSpeed");
    const output = document.getElementById("autoSpeedValue");
    const fire = (v) => {
      slider.value = String(v);
      slider.dispatchEvent(new Event("input", { bubbles: true }));
    };
    p.setAutoRotate?.(false);
    const autoBtn = document.getElementById("autoBtn");
    const wasOn = p.controls.autoRotate;
    if (wasOn) autoBtn.click();
    const base = p.controls.autoRotateSpeed;
    fire(2.0);
    const fast = p.controls.autoRotateSpeed;
    const outFast = output.textContent;
    autoBtn.click();
    const speedWhenOn = p.controls.autoRotateSpeed;
    const isOn = p.controls.autoRotate;
    fire(0.5);
    const slowWhileOn = p.controls.autoRotateSpeed;
    autoBtn.click();
    const offState = p.controls.autoRotate;
    autoBtn.click();
    const backOn = p.controls.autoRotateSpeed;
    autoBtn.click();
    fire(1);
    return {
      base: +base.toFixed(3), fast: +fast.toFixed(3), outFast,
      speedWhenOn: +speedWhenOn.toFixed(3), isOn,
      slowWhileOn: +slowWhileOn.toFixed(3), offState,
      backOn: +backOn.toFixed(3), reset: +p.controls.autoRotateSpeed.toFixed(3),
      outputReset: output.textContent, ariaLabel: document.getElementById("lightsBtn").getAttribute("aria-label")
    };
  });
  assert.ok(speed.fast > speed.base * 1.9, "slider must speed up auto orbit");
  assert.equal(speed.outFast, "×2.0");
  assert.ok(speed.isOn && speed.speedWhenOn === speed.fast, "auto-start must preserve selected speed");
  assert.ok(speed.slowWhileOn < speed.speedWhenOn * 0.3, "slider must slow auto orbit while it is running");
  assert.equal(speed.offState, false, "auto button still toggles off");
  assert.ok(speed.backOn === speed.slowWhileOn, "restarting auto orbit must keep the selected speed");
  assert.equal(speed.reset, speed.base);
  assert.equal(speed.outputReset, "×1.0");

  assert.deepEqual(errors, [], "no page errors or console errors");
  console.log(JSON.stringify({ ok: true, initial, evening, night, dayAgain, motion, horseCheck, speed }, null, 2));
} finally {
  await browser.close();
}
