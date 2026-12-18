import { chromium } from "playwright-core";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = resolve(process.argv[2] || join(root, "preview.png"));
const width = Number(process.argv[3] || 1440);
const height = Number(process.argv[4] || 900);
const view = process.argv[5] || "overview";
const htmlName = process.argv[6] || "index.html";
const mode = process.env.PARK_MODE || "day";
const lightsOn = process.env.PARK_LIGHTS !== "off";
const coasterIndex = Number(process.env.PARK_COASTER ?? 0);
const ride = process.env.PARK_RIDE === "1";
const edge = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const software = process.env.PARK_SOFTWARE === "1";
const browser = await chromium.launch({
  executablePath: edge,
  headless: true,
  args: [
    ...(software
      ? ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]
      : ["--enable-gpu"]),
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--disable-gpu-sandbox",
    "--hide-scrollbars",
    "--force-color-profile=srgb"
  ]
});

const logs = [];
try {
  const context = await browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: 1,
    colorScheme: "light"
  });
  const page = await context.newPage();
  page.on("console", (message) => {
    logs.push(`[${message.type()}] ${message.text()}`);
  });
  page.on("pageerror", (error) => {
    logs.push(`[pageerror] ${error.stack || error}`);
  });
  page.on("requestfailed", (request) => {
    logs.push(`[requestfailed] ${request.url()} ${request.failure()?.errorText || ""}`);
  });

  const url = pathToFileURL(join(root, htmlName)).href;
  await page.goto(url, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => window.__parkReady === true || Boolean(window.__parkError), null, { timeout: 90000 });

  const diagnostics = await page.evaluate(() => {
    const p = window.__park;
    const gl = p?.renderer?.getContext?.();
    const debugInfo = gl?.getExtension("WEBGL_debug_renderer_info");
    return {
      ready: window.__parkReady,
      error: window.__parkError || null,
      webglRenderer: debugInfo && gl ? gl.getParameter(debugInfo.UNMASKED_RENDERER_WEBGL) : null,
      renderInfo: p?.renderer?.info?.render || null,
      memory: p?.renderer?.info?.memory || null,
      counts: p?.park?.counts || null,
      obstacles: p?.park?.obstacles?.length ?? null,
      time: p?.time ?? null,
      camera: p?.camera ? p.camera.position.toArray() : null
    };
  });

  await page.evaluate(
    ({ key, selectedMode, lights, coaster, rideMode }) => {
      const p = window.__park;
      if (!p) return;
      if (key !== "overview") p.goToView(key, true);
      p.setTimeMode(selectedMode, true);
      if (p.mood.lightsOn !== lights) p.toggleLights(true);
      if (Number.isFinite(coaster)) p.setActiveCoaster(coaster);
      if (rideMode && !p.riding) p.enterRide();
    },
    { key: view, selectedMode: mode, lights: lightsOn, coaster: coasterIndex, rideMode: ride }
  );
  await page.waitForTimeout(Number(process.env.PARK_WAIT || 2000));
  await page.screenshot({ path: out, type: "png" });
  console.log(JSON.stringify({ out, width, height, view, mode, lightsOn, coasterIndex, ride, diagnostics, logs }, null, 2));
} finally {
  await browser.close();
}
