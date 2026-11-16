import * as esbuild from "esbuild";
import { readdirSync, statSync, existsSync, mkdirSync } from "node:fs";
import { resolve, relative, dirname, basename, join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, "..");
const srcDir = resolve(root, "src");
const buildTestDir = resolve(root, "build/test");

/**
 * Recursively collect all *.test.ts files under a directory.
 */
function findTestFiles(dir) {
  const results = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      results.push(...findTestFiles(full));
    } else if (entry.endsWith(".test.ts")) {
      results.push(full);
    }
  }
  return results;
}

const testFiles = findTestFiles(srcDir);

if (testFiles.length === 0) {
  console.error("No test files found under src/");
  process.exit(1);
}

if (!existsSync(buildTestDir)) {
  mkdirSync(buildTestDir, { recursive: true });
}

/** Build each test file, preserving folder structure. */
const builtFiles = [];
let failed = false;

for (const file of testFiles) {
  const rel = relative(srcDir, file); // e.g. "shared/annotation.test.ts"
  const outRel = rel.replace(/\.ts$/, ".mjs");
  const outFile = resolve(buildTestDir, outRel);
  const outDir = dirname(outFile);

  if (!existsSync(outDir)) {
    mkdirSync(outDir, { recursive: true });
  }

  try {
    await esbuild.build({
      entryPoints: [file],
      outfile: outFile,
      bundle: true,
      platform: "node",
      format: "esm",
      packages: "external",
    });
    builtFiles.push(outFile);
  } catch (err) {
    console.error(`Build failed for ${file}:`, err);
    failed = true;
  }
}

if (failed) {
  process.exit(1);
}

/** Run Node's built-in test runner on the compiled files. */
const result = spawnSync(
  process.execPath,
  ["--test", ...builtFiles],
  {
    cwd: root,
    stdio: "inherit",
  }
);

process.exit(result.status ?? 1);
