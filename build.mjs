import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(fileURLToPath(import.meta.url));
const debug = process.argv.includes("--debug");

// В некоторых установках pnpm бинарник esbuild лежит в виртуальном хранилище,
// но не попадает в node_modules/@esbuild. Найдём его явно.
let esbuildPath = join(root, "node_modules", ".bin", process.platform === "win32" ? "esbuild.cmd" : "esbuild");
if (process.platform === "win32") {
  const store = join(root, "node_modules", ".pnpm");
  if (existsSync(store)) {
    const dir = readdirSync(store).find((name) => name.startsWith("@esbuild+win32-x64@"));
    if (dir) {
      const candidate = join(store, dir, "node_modules", "@esbuild", "win32-x64", "esbuild.exe");
      if (existsSync(candidate)) esbuildPath = candidate;
    }
  }
}

const bundlePath = join(root, "park.bundle.js");
const result = spawnSync(
  esbuildPath,
  [
    join(root, "src", "main.js"),
    "--bundle",
    "--format=iife",
    ...(debug ? [] : ["--minify"]),
    "--target=es2020",
    `--outfile=${bundlePath}`,
    "--legal-comments=none",
    "--charset=utf8"
  ],
  { cwd: root, stdio: "inherit" }
);
if (result.error) throw result.error;
if (result.status !== 0) process.exit(result.status ?? 1);

const js = [
  "/*! «Солнечный остров» — интерактивная 3D-сцена. © 2026. */",
  "/*! Включает three.js r187 — Copyright 2010-2026 Three.js Authors, лицензия MIT (https://threejs.org). */",
  readFileSync(bundlePath, "utf8")
].join("\n");

const css = readFileSync(join(root, "src", "style.css"), "utf8");
const template = readFileSync(join(root, "src", "index.template.html"), "utf8");
const favicon = readFileSync(join(root, "src", "favicon.svg"), "utf8").replace(/\s{2,}/g, " ").trim();
const faviconHref = `data:image/svg+xml;base64,${Buffer.from(favicon, "utf8").toString("base64")}`;

const html = template
  .replace("/*__CSS__*/", () => css)
  .replace("/*__FAVICON__*/", () => faviconHref)
  .replace("/*__JS__*/", () => js.replaceAll("</script", "<\\/script"));

const htmlName = debug ? "index.debug.html" : "index.html";
writeFileSync(join(root, htmlName), html, "utf8");

const bytes = Buffer.byteLength(html, "utf8");
console.log(`${htmlName} собран: ${(bytes / 1024).toFixed(0)} КБ`);
