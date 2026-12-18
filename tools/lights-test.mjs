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

async function snapshot(page) {
  return page.evaluate(() => {
    const p = window.__park;
    const reg = p.lanternRegistry;
    const lights = [...reg.pointLights].filter((r) => r.configured);
    const halos = [...reg.halos];
    const bulbs = [...reg.basicMaterials.values()];
    const weather = document.getElementById("weather");
    return {
      mode: p.mood.mode,
      targetMode: p.mood.targetMode,
      weights: p.mood.weights,
      lightsOn: p.mood.lightsOn,
      lightsAmount: p.mood.lightsAmount,
      settled: p.mood.settled,
      activeButtons: Array.from(document.querySelectorAll(".time-btn.is-active")).map((b) => b.dataset.mode),
      timePressed: Array.from(document.querySelectorAll(".time-btn")).map((b) => [b.dataset.mode, b.getAttribute("aria-pressed")]),
      lightsPressed: document.getElementById("lightsBtn").getAttribute("aria-pressed"),
      lightsLabel: document.getElementById("lightsBtn").getAttribute("aria-label"),
      appTime: document.getElementById("app").dataset.time,
      appLights: document.getElementById("app").dataset.lights,
      weatherTemp: document.getElementById("weatherTemp").textContent,
      weatherNote: document.getElementById("weatherNote").textContent,
      weatherMood: document.getElementById("weatherIcon").dataset.mood,
      weatherLabel: weather.getAttribute("aria-label"),
      sunIntensity: p.environment.sun.intensity,
      sunColor: p.environment.sun.color.getHexString(),
      sunPos: p.environment.sun.position.toArray(),
      hemiIntensity: p.environment.hemisphere.intensity,
      exposure: p.renderer.toneMappingExposure,
      stars: p.environment.skyUniforms.uStars.value,
      skyHorizon: p.environment.skyUniforms.uHorizon.value.getHexString(),
      oceanMid: p.environment.oceanUniforms.uMid.value.getHexString(),
      fogColor: p.scene.fog.color.getHexString(),
      cloudOpacity: p.environment.clouds.children[0].material.opacity,
      counts: p.park.counts.lanterns,
      registry: {
        bulbs: bulbs.length,
        emissive: reg.emissiveMaterials.size,
        halos: halos.length,
        pointLights: lights.length,
        activeLights: lights.filter((r) => r.light.intensity > 0.001).length,
        litBulbs: bulbs.filter((r) => r.material.color.r > 0.25).length,
        darkBulbs: bulbs.filter((r) => r.material.color.r <= 0.25).length,
        visibleHalos: halos.filter((r) => r.material.visible).length,
        haloOpacity: halos.reduce((s, r) => s + r.material.opacity, 0),
        emissiveSum: [...reg.emissiveMaterials].reduce((s, r) => s + r.material.emissiveIntensity, 0),
        lightSum: lights.reduce((s, r) => s + r.light.intensity, 0)
      }
    };
  });
}

try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (error) => errors.push(String(error.stack || error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(pathToFileURL(join(root, "index.html")).href, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => window.__parkReady === true || Boolean(window.__parkError), null, { timeout: 90000 });
  assert.equal(await page.evaluate(() => window.__parkError || null), null);

  const dayOn = await snapshot(page);
  assert.equal(dayOn.mode, "day");
  assert.equal(dayOn.lightsOn, true);
  assert.deepEqual(dayOn.activeButtons, ["day"]);
  assert.equal(dayOn.weatherTemp, "+28°");
  assert.equal(dayOn.weatherNote, "ясно и солнечно");
  assert.equal(dayOn.lightsPressed, "true");
  assert.equal(dayOn.counts.paper, 12);
  assert.equal(dayOn.counts.festoonStrings, 4);
  assert.equal(dayOn.counts.festoonBulbs, 42);
  assert.equal(dayOn.counts.garden, 17);
  assert.equal(dayOn.counts.orbs, 8);
  assert.equal(dayOn.counts.tiki, 11);
  assert.ok(dayOn.registry.bulbs >= 7, "existing and new bulb materials should be registered");
  assert.ok(dayOn.registry.pointLights >= 9, "warm point lights should be registered");
  assert.ok(dayOn.registry.activeLights === dayOn.registry.pointLights, "all lantern lights should be active in day mode");
  assert.ok(dayOn.registry.litBulbs === dayOn.registry.bulbs, "all bulbs lit in day mode");
  assert.ok(dayOn.registry.visibleHalos === dayOn.registry.halos, "halos visible with lights on");

  // Плавный переход в вечерний режим по клику.
  await page.locator('.time-btn[data-mode="evening"]').click();
  const justAfterClick = await snapshot(page);
  assert.equal(justAfterClick.targetMode, "evening");
  assert.ok(justAfterClick.weights.day > 0.5, "evening transition must be smooth, not an instant jump");
  await page.waitForFunction(() => window.__park.mood.settled === true, null, { timeout: 15000 });
  const eveningOn = await snapshot(page);
  assert.equal(eveningOn.mode, "evening");
  assert.equal(eveningOn.lightsOn, true, "switching time must not toggle lanterns");
  assert.deepEqual(eveningOn.activeButtons, ["evening"]);
  assert.equal(eveningOn.timePressed.find(([m]) => m === "evening")[1], "true");
  assert.equal(eveningOn.weatherTemp, "+23°");
  assert.equal(eveningOn.weatherNote, "тёплый закат");
  assert.equal(eveningOn.appTime, "evening");
  assert.ok(eveningOn.weights.evening > 0.985);
  assert.ok(eveningOn.sunIntensity < dayOn.sunIntensity && eveningOn.sunIntensity > 2, "evening sun is warm and low but still bright");
  assert.ok(eveningOn.stars > 0 && eveningOn.stars < 0.3, "only a hint of stars in the evening");
  assert.notEqual(eveningOn.skyHorizon, dayOn.skyHorizon);
  assert.notEqual(eveningOn.oceanMid, dayOn.oceanMid);
  assert.ok(eveningOn.exposure !== dayOn.exposure);
  assert.ok(eveningOn.registry.lightSum > dayOn.registry.lightSum * 2, "lantern lights must glow stronger in the evening");

  // Ночной режим.
  await page.locator('.time-btn[data-mode="night"]').click();
  await page.waitForFunction(() => window.__park.mood.settled === true, null, { timeout: 15000 });
  const nightOn = await snapshot(page);
  assert.equal(nightOn.mode, "night");
  assert.equal(nightOn.lightsOn, true);
  assert.deepEqual(nightOn.activeButtons, ["night"]);
  assert.equal(nightOn.weatherTemp, "+19°");
  assert.equal(nightOn.weatherNote, "звёздная ночь");
  assert.ok(nightOn.stars > 1, "night sky must show stars");
  assert.ok(nightOn.sunIntensity < eveningOn.sunIntensity, "night moon light is cooler and dimmer");
  assert.ok(nightOn.hemiIntensity < eveningOn.hemiIntensity);
  assert.notEqual(nightOn.skyHorizon, eveningOn.skyHorizon);
  assert.ok(nightOn.registry.lightSum > eveningOn.registry.lightSum, "lanterns shine at full strength at night");

  // Отдельное выключение фонарей: режим ночи при этом сохраняется.
  await page.locator("#lightsBtn").click();
  const justAfterLightsClick = await snapshot(page);
  assert.equal(justAfterLightsClick.lightsOn, false, "lights toggle must react immediately at state level");
  await page.waitForFunction(() => window.__park.mood.settled === true, null, { timeout: 15000 });
  const nightOff = await snapshot(page);
  assert.equal(nightOff.mode, "night");
  assert.equal(nightOff.appTime, "night");
  assert.equal(nightOff.lightsOn, false);
  assert.equal(nightOff.lightsPressed, "false");
  assert.equal(nightOff.appLights, "off");
  assert.match(nightOff.lightsLabel, /Включить/);
  assert.ok(nightOff.weights.night > 0.985, "toggling lanterns must not change the time of day");
  assert.equal(nightOff.registry.activeLights, 0, "all point lights must go dark");
  assert.equal(nightOff.registry.litBulbs, 0, "all bulbs must go dark");
  assert.equal(nightOff.registry.visibleHalos, 0, "all glow halos must disappear");
  assert.ok(nightOff.registry.haloOpacity < 0.001);
  assert.ok(nightOff.registry.lightSum < 0.001);
  assert.ok(nightOff.registry.emissiveSum < dayOn.registry.emissiveSum * 0.3, "lantern shades should lose their glow");
  assert.ok(nightOff.stars > 1, "night sky remains unchanged when lanterns are switched off");

  // Возврат на день: фонарики остаются выключенными (состояния независимы).
  await page.locator('.time-btn[data-mode="day"]').click();
  await page.waitForFunction(() => window.__park.mood.settled === true, null, { timeout: 15000 });
  const dayOff = await snapshot(page);
  assert.equal(dayOff.mode, "day");
  assert.equal(dayOff.lightsOn, false, "day switch must not re-enable lanterns");
  assert.equal(dayOff.activeButtons.length, 1);
  assert.equal(dayOff.activeButtons[0], "day");
  assert.equal(dayOff.weatherTemp, "+28°");
  assert.equal(dayOff.registry.lightSum, 0);
  assert.equal(dayOff.registry.activeLights, 0);

  // Включаем фонарики днём и проверяем все шесть сочетаний «режим × свет».
  await page.locator("#lightsBtn").click();
  await page.waitForFunction(() => window.__park.mood.settled === true, null, { timeout: 15000 });
  const matrix = {};
  for (const mode of ["day", "evening", "night"]) {
    for (const lights of [true, false]) {
      await page.evaluate(
        ({ selectedMode, lightsOn }) => {
          const p = window.__park;
          p.setTimeMode(selectedMode, true);
          if (p.mood.lightsOn !== lightsOn) p.toggleLights(true);
        },
        { selectedMode: mode, lightsOn: lights }
      );
      await page.waitForTimeout(160);
      const s = await snapshot(page);
      matrix[`${mode}-${lights ? "on" : "off"}`] = s.registry;
      assert.equal(s.mode, mode);
      assert.equal(s.lightsOn, lights);
      if (lights) {
        assert.ok(s.registry.activeLights === s.registry.pointLights, `${mode}: all lights on`);
        assert.ok(s.registry.litBulbs === s.registry.bulbs, `${mode}: all bulbs lit`);
        assert.equal(s.registry.visibleHalos, s.registry.halos, `${mode}: halos visible`);
        assert.ok(s.registry.lightSum > 0.5, `${mode}: warm point lights active`);
      } else {
        assert.equal(s.registry.activeLights, 0, `${mode}: all point lights off`);
        assert.equal(s.registry.litBulbs, 0, `${mode}: all bulbs dark`);
        assert.equal(s.registry.visibleHalos, 0, `${mode}: halos hidden`);
        assert.ok(s.registry.lightSum < 0.0001, `${mode}: no point light contribution`);
      }
    }
  }

  // Клавиатурные переключатели 5/6/7 и L.
  await page.evaluate(() => {
    window.__park.setTimeMode("day", true);
    if (!window.__park.mood.lightsOn) window.__park.toggleLights(true);
  });
  await page.keyboard.press("6");
  await page.waitForFunction(() => window.__park.mood.settled === true, null, { timeout: 15000 });
  assert.equal((await snapshot(page)).mode, "evening");
  await page.keyboard.press("7");
  await page.waitForFunction(() => window.__park.mood.settled === true, null, { timeout: 15000 });
  assert.equal((await snapshot(page)).mode, "night");
  await page.keyboard.press("L");
  assert.equal((await snapshot(page)).lightsOn, false);
  await page.keyboard.press("5");
  await page.waitForFunction(() => window.__park.mood.settled === true, null, { timeout: 15000 });
  const afterKeys = await snapshot(page);
  assert.equal(afterKeys.mode, "day");
  assert.equal(afterKeys.lightsOn, false);

  // Контрольный замер FPS в ночном режиме с включёнными фонарями.
  await page.evaluate(() => {
    window.__park.setTimeMode("night", true);
    if (!window.__park.mood.lightsOn) window.__park.toggleLights(true);
  });
  await page.waitForTimeout(500);
  const fps = await page.evaluate(async () => {
    const p = window.__park;
    const start = p.renderer.info.render.frame;
    const t0 = performance.now();
    await new Promise((resolve) => {
      let n = 0;
      const tick = () => (++n >= 60 ? resolve() : requestAnimationFrame(tick));
      requestAnimationFrame(tick);
    });
    return +(((p.renderer.info.render.frame - start) / (performance.now() - t0)) * 1000).toFixed(1);
  });
  assert.ok(fps > 30, `night scene should stay interactive, got ${fps} fps`);

  assert.deepEqual(errors, [], "no page errors or console errors");
  console.log(
    JSON.stringify(
      {
        ok: true,
        fps,
        modes: {
          day: { sun: dayOn.sunIntensity, lights: dayOn.registry.lightSum },
          evening: { sun: eveningOn.sunIntensity, lights: eveningOn.registry.lightSum },
          night: { sun: nightOn.sunIntensity, lights: nightOn.registry.lightSum }
        },
        nightOff: nightOff.registry,
        counts: nightOn.counts,
        matrix
      },
      null,
      2
    )
  );
} finally {
  await browser.close();
}
