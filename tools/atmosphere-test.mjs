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
    const fx = p.atmosphereFx.layers;
    const layer = (name) => ({
      visible: fx[name].visible,
      opacity: +fx[name].material.uniforms.uOpacity.value.toFixed(3),
      count: fx[name].geometry.attributes.position.count
    });
    return {
      mode: p.mood.mode,
      weights: p.mood.weights,
      lightsOn: p.mood.lightsOn,
      pollen: layer("pollen"),
      eveningDust: layer("eveningDust"),
      fireflies: layer("fireflies"),
      mistCount: fx.mistSprites.length,
      mistVisible: fx.mistSprites.filter((s) => s.visible).length,
      mistOpacity: +fx.mistSprites.reduce((sum, s) => sum + s.material.opacity, 0).toFixed(3),
      mistColor: fx.mistSprites[0].material.color.getHexString(),
      oceanGlitter: +p.environment.oceanUniforms.uGlitter.value.toFixed(2),
      oceanBioluminescence: +p.environment.oceanUniforms.uBioluminescence.value.toFixed(2),
      environmentIntensity: p.scene.environmentIntensity,
      meteor: {
        visible: fx.meteor.visible,
        opacity: +fx.meteor.material.opacity.toFixed(3),
        scaleX: +fx.meteor.scale.x.toFixed(2)
      },
      groundDetails: p.park.counts.groundDetails,
      rim: { intensity: +p.environment.rim.intensity.toFixed(2), color: p.environment.rim.color.getHexString() }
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

  const day = await snapshot(page);
  assert.equal(day.mode, "day");
  assert.equal(day.pollen.visible, true);
  assert.ok(day.pollen.opacity > 0.75, `day pollen should be visible, got ${day.pollen.opacity}`);
  assert.equal(day.eveningDust.visible, false);
  assert.equal(day.fireflies.visible, false);
  assert.equal(day.mistCount, 15);
  assert.equal(day.mistVisible, 15);
  assert.equal(day.oceanGlitter, 1);
  assert.equal(day.oceanBioluminescence, 0);
  assert.equal(day.environmentIntensity, 0.12);
  assert.deepEqual(day.groundDetails, { grassTufts: 150, pebbles: 64, starfish: 14 });
  assert.equal(day.rim.intensity, 0.3);

  await page.evaluate(() => window.__park.setTimeMode("evening", true));
  await page.waitForTimeout(80);
  const evening = await snapshot(page);
  assert.equal(evening.mode, "evening");
  assert.equal(evening.pollen.visible, false);
  assert.equal(evening.eveningDust.visible, true);
  assert.ok(evening.eveningDust.opacity > 0.85);
  assert.equal(evening.fireflies.visible, false);
  assert.equal(evening.oceanGlitter, 1.3);
  assert.equal(evening.oceanBioluminescence, 0.04);
  assert.ok(evening.mistColor !== day.mistColor, "mist colour should change with time of day");
  assert.equal(evening.rim.intensity, 0.38);
  assert.notEqual(evening.rim.color, day.rim.color);

  await page.evaluate(() => window.__park.setTimeMode("night", true));
  await page.waitForTimeout(80);
  const night = await snapshot(page);
  assert.equal(night.mode, "night");
  assert.equal(night.pollen.visible, false);
  assert.equal(night.eveningDust.visible, false);
  assert.equal(night.fireflies.visible, true);
  assert.ok(night.fireflies.opacity > 0.95);
  assert.equal(night.oceanBioluminescence, 0.95);
  assert.equal(night.environmentIntensity, 0.1);
  assert.equal(night.rim.intensity, 0.32);

  // Светлячки — природный свет, выключатель фонариков их не трогает.
  await page.click("#lightsBtn");
  await page.waitForTimeout(80);
  const nightDark = await snapshot(page);
  assert.equal(nightDark.lightsOn, false);
  assert.equal(nightDark.fireflies.visible, true);
  assert.equal(nightDark.fireflies.opacity, night.fireflies.opacity);
  await page.click("#lightsBtn");

  // Падающая звезда должна появиться в ночном небе и затем погаснуть.
  await page.waitForFunction(() => window.__park.atmosphereFx.layers.meteor.visible, null, { timeout: 20000 });
  const meteor = await snapshot(page);
  assert.equal(meteor.meteor.visible, true);
  assert.ok(meteor.meteor.scaleX > 0.5, "meteor should have non-zero length");
  await page.waitForFunction(() => !window.__park.atmosphereFx.layers.meteor.visible, null, { timeout: 20000 });

  // При переходе обратно в день ночные эффекты сразу скрываются.
  await page.evaluate(() => window.__park.setTimeMode("day", true));
  await page.waitForTimeout(80);
  const backToDay = await snapshot(page);
  assert.equal(backToDay.fireflies.visible, false);
  assert.equal(backToDay.meteor.visible, false);
  assert.equal(backToDay.oceanBioluminescence, 0);
  assert.equal(backToDay.pollen.visible, true);

  assert.deepEqual(errors, [], "no page errors or console errors");
  console.log(JSON.stringify({ ok: true, day, evening, night, nightDark, meteor, backToDay }, null, 2));
} finally {
  await browser.close();
}
