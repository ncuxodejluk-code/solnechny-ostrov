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

try {
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error.stack || error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(pathToFileURL(join(root, "index.html")).href, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => window.__parkReady === true || Boolean(window.__parkError), null, { timeout: 90000 });
  assert.equal(await page.evaluate(() => window.__parkError || null), null);

  const report = await page.evaluate(() => {
    const out = [];
    for (const coaster of window.__park.park.coasters.list) {
      const pts = coaster.debug.points;
      const N = pts.length;
      const len = coaster.totalLength;
      const arc = (i, j) => (Math.min(Math.abs(i - j), N - Math.abs(i - j)) / N) * len;

      // Пересечения проекции трассы на плоскость XZ для несмежных участков.
      // Ближайшие 1,2 м дуги — это обычное примыкание соседних сегментов.
      const crossings = [];
      for (let i = 0; i < N; i++) {
        const a = pts[i], b = pts[(i + 1) % N];
        const rx = b.x - a.x, rz = b.z - a.z;
        for (let j = i + 1; j < N; j++) {
          if (arc(i, j) < 1.2 || arc((i + 1) % N, (j + 1) % N) < 1.2) continue;
          const c = pts[j], d = pts[(j + 1) % N];
          const sx = d.x - c.x, sz = d.z - c.z;
          const den = rx * sz - rz * sx;
          if (Math.abs(den) < 1e-9) continue;
          const qx = c.x - a.x, qz = c.z - a.z;
          const t = (qx * sz - qz * sx) / den;
          const u = (qx * rz - qz * rx) / den;
          if (t >= 0 && t < 1 && u >= 0 && u < 1) crossings.push([i, j]);
        }
      }

      // Минимальный трёхмерный просвет между участками, разнесёнными по дуге
      // не менее чем на 3 м. Ширина полотна с рельсами — около 1,47 м.
      let minClearance = { d: Infinity, i: 0, j: 0 };
      for (let i = 0; i < N; i++) {
        for (let j = i + 1; j < N; j++) {
          if (arc(i, j) < 3) continue;
          const d = pts[i].distanceTo(pts[j]);
          if (d < minClearance.d) minClearance = { d, i, j };
        }
      }

      // Локальный радиус кривизны: он должен быть больше половины колеи,
      // иначе изгиб завернёт рельс сам в себя.
      let minRadius = Infinity;
      const k = 3;
      for (let i = 0; i < N; i++) {
        const a = pts[(i - k + N) % N], b = pts[i], c = pts[(i + k) % N];
        const ab = a.distanceTo(b), bc = b.distanceTo(c), ca = c.distanceTo(a);
        const area2 = b.clone().sub(a).cross(c.clone().sub(a)).length();
        if (area2 > 1e-9) minRadius = Math.min(minRadius, (ab * bc * ca) / (2 * area2));
      }

      out.push({
        name: coaster.name,
        length: +len.toFixed(1),
        crossings: crossings.length,
        minClearance: +minClearance.d.toFixed(2),
        minClearanceArc: +arc(minClearance.i, minClearance.j).toFixed(1),
        minRadius: +minRadius.toFixed(2)
      });
    }
    return out;
  });

  for (const r of report) {
    assert.equal(r.crossings, 0, `${r.name}: трасса не должна пересекать саму себя в плане`);
    assert.ok(r.minClearance > 1.8, `${r.name}: между несмежными ветвями рельсов должен быть просвет, получено ${r.minClearance} м`);
    assert.ok(r.minRadius > 0.8, `${r.name}: слишком тугой изгиб трассы, радиус ${r.minRadius} м`);
  }
  assert.deepEqual(errors, [], "no page errors or console errors");
  console.log(JSON.stringify({ ok: true, coasters: report }, null, 2));
} finally {
  await browser.close();
}
