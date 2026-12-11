import * as esbuild from "esbuild";
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const distDir = resolve(root, "dist");

if (!existsSync(distDir)) {
  mkdirSync(distDir, { recursive: true });
}

const entryPoints = [
  {
    in: resolve(root, "src/background/service-worker.ts"),
    out: resolve(distDir, "service-worker.js"),
    outfile: "dist/service-worker.js",
  },
  {
    in: resolve(root, "src/content/content-script.ts"),
    out: resolve(distDir, "content-script.js"),
    outfile: "dist/content-script.js",
  },
];

let failed = false;

for (const entry of entryPoints) {
  try {
    await esbuild.build({
      entryPoints: [entry.in],
      outfile: entry.out,
      bundle: true,
      format: "iife",
      target: "chrome120",
    });
  } catch (err) {
    console.error(`Build failed for ${entry.in}:`, err);
    failed = true;
  }
}

copyFileSync(resolve(root, "manifest.json"), resolve(distDir, "manifest.json"));

// The icons (Ink & Marker U1, D-043): copy icons/ into dist/icons/.
const iconsDir = resolve(root, "icons");
const distIcons = resolve(distDir, "icons");
rmSync(distIcons, { recursive: true, force: true });
mkdirSync(distIcons, { recursive: true });
for (const name of readdirSync(iconsDir)) {
  const from = resolve(iconsDir, name);
  if (statSync(from).isFile()) copyFileSync(from, resolve(distIcons, name));
}

const outputs = [
  resolve(distDir, "service-worker.js"),
  resolve(distDir, "content-script.js"),
  resolve(distDir, "manifest.json"),
];

for (const out of outputs) {
  if (!existsSync(out)) {
    console.error(`Missing output file: ${out}`);
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}
