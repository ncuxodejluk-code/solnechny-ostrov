import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const browser = await chromium.launch({
  executablePath: "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  headless: true,
  args: [
    "--use-angle=swiftshader",
    "--enable-unsafe-swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
    "--disable-gpu-sandbox",
    "--hide-scrollbars"
  ]
});

try {
  const page = await browser.newPage({ viewport: { width: 900, height: 600 } });
  const errors = [];
  page.on("pageerror", (error) => errors.push(String(error.stack || error)));
  page.on("console", (message) => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.goto(pathToFileURL(join(root, "index.html")).href, { waitUntil: "load", timeout: 60000 });
  await page.waitForFunction(() => window.__parkReady === true || Boolean(window.__parkError), null, { timeout: 90000 });
  const err = await page.evaluate(() => window.__parkError || null);
  assert.equal(err, null, "scene must initialize without errors");

  const report = await page.evaluate(() => {
    const p = window.__park;
    const kids = p.park.debug.kids;
    const { states, graph } = kids.debug;
    const { nodes, validNodes, ringNodes, pathNodes } = graph;
    const validSet = new Set(validNodes);
    const nodeById = (id) => nodes[id];

    const kindCounts = {};
    for (const id of validNodes) {
      const n = nodes[id];
      const key = n.kind === "path" ? n.pathName : n.kind;
      kindCounts[key] = (kindCounts[key] || 0) + 1;
    }
    // Все узлы графа должны иметь хотя бы одного соседа и быть в валидной компоненте.
    const disconnected = validNodes.filter((id) => nodes[id].neighbors.size === 0).length;
    const invalidNeighbors = validNodes.filter((id) =>
      [...nodes[id].neighbors].some((nb) => !validSet.has(nb))
    ).length;

    const initial = states.map((s) => ({
      x: +s.x.toFixed(2),
      z: +s.z.toFixed(2),
      y: +s.y.toFixed(2),
      node: s.node,
      kind: nodes[s.node].kind === "path" ? nodes[s.node].pathName : "plaza",
      moving: s.moving,
      gait: +s.gait.toFixed(2),
      runs: s.runs,
      distance: +s.distance.toFixed(1)
    }));

    let badNumbers = 0;
    let plazaIntrusions = 0;
    let carouselIntrusions = 0;
    let wheelIntrusions = 0;
    let invalidRouteTargets = 0;
    let maxStep = 0;
    const previous = states.map((s) => ({ x: s.x, z: s.z }));
    const startDistance = states.map((s) => s.distance);
    const beforeRuns = states.map((s) => s.runs);
    let phaseSnapshots = states.map((s) => s.phase);
    let swingMoved = false;

    for (let i = 0; i < 2400; i++) {
      p.park.debug.kids.update(1 / 30);
      for (let j = 0; j < states.length; j++) {
        const s = states[j];
        if (![s.x, s.z, s.y, s.phase, s.yaw].every(Number.isFinite)) badNumbers++;
        if (Math.hypot(s.x - 2.8, s.z - 6.1) < 3.2) plazaIntrusions++;
        if (Math.hypot(s.x + 6.6, s.z - 11.2) < 3.95) carouselIntrusions++;
        if (Math.hypot(s.x - 15.6, s.z + 4.6) < 5.35) wheelIntrusions++;
        if (s.route && s.routeIndex < s.route.length && !validSet.has(s.route[s.routeIndex])) invalidRouteTargets++;
        const stepD = Math.hypot(s.x - previous[j].x, s.z - previous[j].z);
        if (stepD > maxStep) maxStep = stepD;
        previous[j].x = s.x;
        previous[j].z = s.z;
      }
      if (i === 40) {
        phaseSnapshots = states.map((s) => s.phase);
      }
      if (i === 41) {
        swingMoved = states.some((s, j) => Math.abs(s.phase - phaseSnapshots[j]) > 0.01);
      }
    }

    const after = states.map((s, i) => ({
      x: +s.x.toFixed(2),
      z: +s.z.toFixed(2),
      moved: +(s.distance - startDistance[i]).toFixed(1),
      runs: s.runs,
      newRuns: s.runs - beforeRuns[i],
      gait: +s.gait.toFixed(2),
      legSwing: +s.legL.rotation.x.toFixed(2),
      armSwing: +s.armL.rotation.x.toFixed(2),
      meshes: s.root.children[0].children.length,
      rootPos: s.root.position.toArray().map((v) => +v.toFixed(2))
    }));

    const animationsMovingNow = states.filter((s) => s.moving || s.pause > 0).length;
    return {
      count: kids.count,
      nodeCount: nodes.length,
      validNodeCount: validNodes.length,
      ringNodes: ringNodes.length,
      pathKinds: Object.keys(pathNodes),
      kindCounts,
      disconnected,
      invalidNeighbors,
      initial,
      after,
      badNumbers,
      plazaIntrusions,
      carouselIntrusions,
      wheelIntrusions,
      invalidRouteTargets,
      maxStep: +maxStep.toFixed(3),
      swingMoved,
      animationsMovingNow
    };
  });

  assert.equal(report.count, 8, "there should be 8 children");
  assert.ok(report.validNodeCount > 70, "walk graph should contain a connected network of path nodes");
  assert.equal(report.disconnected, 0, "no valid graph node should be isolated");
  assert.equal(report.invalidNeighbors, 0, "all neighbors should belong to the valid component");
  assert.equal(report.badNumbers, 0, "kid simulation should not produce NaN values");
  assert.equal(report.plazaIntrusions, 0, "no child should run into the fountain zone");
  assert.equal(report.carouselIntrusions, 0, "no child should run into the carousel deck");
  assert.equal(report.wheelIntrusions, 0, "no child should run under the wheel deck");
  assert.equal(report.invalidRouteTargets, 0, "children should only route through valid walkable nodes");
  assert.ok(report.maxStep < 0.2, "per-step movement should stay limited");
  assert.ok(report.swingMoved, "running animation phase should advance");
  assert.ok(report.after.every((k) => k.moved > 6), "every child should run a meaningful distance in 80 seconds");
  assert.ok(report.after.reduce((sum, k) => sum + k.newRuns, 0) >= 12, "children should finish several random routes");
  assert.ok(report.initial.some((k) => k.moving), "some children should already be mid-run at first frame");
  assert.ok(report.after.every((k) => k.meshes === 5), "each child should be a compact 5-mesh rig");
  assert.ok(report.animationsMovingNow > 0, "children stay in motion / pause rotation cycles");

  console.log(JSON.stringify({ ok: true, errors, report }, null, 2));
  assert.deepEqual(errors, [], "no page errors");
} finally {
  await browser.close();
}
