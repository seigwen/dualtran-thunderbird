#!/usr/bin/env node
/**
 * sync-core-source.mjs — vendor the DualTran core as *source* for Thunderbird.
 *
 * ATN rejects the published `dualtran` npm package as an unreviewable
 * dependency: it ships a minified bundle. The reviewer's rule allows a local
 * package whose non-minified source travels in the submission archive, so this
 * script copies `src/core/**` from the extension repo into
 * `vendor/dualtran-core/` and declares it as `file:vendor/dualtran-core`.
 *
 * Usage: node scripts/sync-core-source.mjs [--core-repo <path>]
 * Default core repo: ../DualTran-extension (sibling checkout).
 */
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const argIndex = process.argv.indexOf("--core-repo");
const CORE_REPO = path.resolve(
  argIndex >= 0 ? process.argv[argIndex + 1] : path.join(ROOT, "..", "DualTran-extension")
);
const CORE_SRC = path.join(CORE_REPO, "src", "core");
const VENDOR = path.join(ROOT, "vendor", "dualtran-core");

if (!fs.existsSync(path.join(CORE_SRC, "index.js"))) {
  console.error(`[sync-core] ${CORE_SRC} does not look like the core source tree`);
  process.exit(1);
}

let commit = "unknown";
let subject = "";
try {
  commit = execFileSync("git", ["-C", CORE_REPO, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  subject = execFileSync("git", ["-C", CORE_REPO, "log", "-1", "--format=%s"], { encoding: "utf8" }).trim();
} catch {
  /* a source tarball may not be a git checkout */
}

fs.rmSync(VENDOR, { recursive: true, force: true });
fs.mkdirSync(path.join(VENDOR, "src"), { recursive: true });
fs.cpSync(CORE_SRC, path.join(VENDOR, "src", "core"), { recursive: true });

fs.writeFileSync(
  path.join(VENDOR, "package.json"),
  JSON.stringify(
    {
      name: "dualtran",
      version: "1.0.0",
      description: "DualTran cross-host translation engine (vendored source copy for Thunderbird review).",
      license: "MPL-2.0",
      type: "module",
      main: "index.mjs",
      exports: "./index.mjs",
    },
    null,
    2
  ) + "\n"
);
fs.writeFileSync(path.join(VENDOR, "index.mjs"), 'export * from "./src/core/index.js";\n');
fs.writeFileSync(
  path.join(VENDOR, "PROVENANCE.md"),
  `# Vendored DualTran core\n\n` +
    `Source copy of \`src/core\` from the DualTran extension repository, vendored so the\n` +
    `Thunderbird source archive carries non-minified code (ATN review requirement).\n\n` +
    `- Upstream: https://github.com/seigwen/DualTran-extension\n` +
    `- Commit: ${commit}\n` +
    `- Subject: ${subject}\n` +
    `- Synced with: \`node scripts/sync-core-source.mjs\`\n\n` +
    `Do not edit files under \`src/core/\` here; change them upstream and re-run the sync.\n`
);

const count = fs.readdirSync(path.join(VENDOR, "src", "core"), { recursive: true }).length;
console.log(`[sync-core] vendored ${count} entries from ${CORE_SRC} (${commit.slice(0, 7)}) -> ${VENDOR}`);
