#!/usr/bin/env node
/**
 * Validate Vite+ configuration and lockstep pairing between `vite-plus` and
 * `@voidzero-dev/vite-plus-core`.
 *
 * Zero external dependencies (Node 20+).
 *
 * Usage:
 *   node scripts/check-vite-plus.mjs [--dir <subdir>] [--repo-root <path>] [--skip-renovate] [--offline]
 */

import fs from "node:fs";
import path from "node:path";

const FORBIDDEN_BUNDLED_DEPS = ["vitest", "oxlint", "oxfmt", "tsdown"];
const CORE_SPEC_RE = /^npm:@voidzero-dev\/vite-plus-core@(\d+\.\d+\.\d+(?:[-+][^\s]+)?)$/;
const EXACT_VER_RE = /^(\d+\.\d+\.\d+(?:[-+][^\s]+)?)$/;

function parseArgs(argv) {
  const opts = {
    dir: ".",
    repoRoot: ".",
    skipRenovate: false,
    offline: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dir" && i + 1 < argv.length) {
      opts.dir = argv[++i];
    } else if (arg === "--repo-root" && i + 1 < argv.length) {
      opts.repoRoot = argv[++i];
    } else if (arg === "--skip-renovate") {
      opts.skipRenovate = true;
    } else if (arg === "--offline") {
      opts.offline = true;
    } else if (arg === "-h" || arg === "--help") {
      console.log(
        "Usage: check-vite-plus.mjs [--dir <subdir>] [--repo-root <path>] [--skip-renovate] [--offline]",
      );
      process.exit(0);
    } else {
      console.error(`Unknown argument: ${arg}`);
      process.exit(2);
    }
  }
  return opts;
}

function unquote(val) {
  const trimmed = val.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

/**
 * Minimal indentation-based YAML parser sufficient for pnpm-workspace.yaml
 * (maps, nested maps, and scalar sequences).
 */
function parseSimpleYaml(text) {
  const root = {};
  const stack = [{ indent: -1, container: root, keyInParent: null }];
  const lines = text.split(/\r?\n/);

  for (const rawLine of lines) {
    const line = rawLine.replace(/#.*$/, "");
    if (!line.trim()) continue;

    const indent = line.search(/\S/);
    const content = line.trim();

    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }
    const top = stack[stack.length - 1];

    if (content.startsWith("- ")) {
      if (!Array.isArray(top.container)) {
        // Convert empty placeholder object into array
        const parentFrame = stack[stack.length - 2];
        const arr = [];
        parentFrame.container[top.keyInParent] = arr;
        top.container = arr;
      }
      top.container.push(unquote(content.slice(2)));
      continue;
    }

    const colonIdx = content.indexOf(":");
    if (colonIdx === -1) continue;

    const rawKey = unquote(content.slice(0, colonIdx));
    const rest = content.slice(colonIdx + 1).trim();

    if (rest === "") {
      const child = {};
      top.container[rawKey] = child;
      stack.push({ indent, container: child, keyInParent: rawKey });
    } else {
      top.container[rawKey] = unquote(rest);
    }
  }
  return root;
}

function extractLockfileCatalog(lockText) {
  const lines = lockText.split(/\r?\n/);
  let inCatalogs = false;
  let inDefault = false;
  let currentPkg = null;
  const result = {};

  for (const line of lines) {
    if (/^catalogs:\s*$/.test(line)) {
      inCatalogs = true;
      continue;
    }
    if (inCatalogs && /^\S/.test(line)) {
      break;
    }
    if (!inCatalogs) continue;

    if (/^  default:\s*$/.test(line)) {
      inDefault = true;
      continue;
    }
    if (inDefault && /^  \S/.test(line)) {
      break;
    }
    if (!inDefault) continue;

    const pkgMatch = line.match(/^    (['"]?[^:'"]+['"]?):\s*$/);
    if (pkgMatch) {
      currentPkg = unquote(pkgMatch[1]);
      result[currentPkg] = {};
      continue;
    }
    if (currentPkg) {
      const fieldMatch = line.match(/^      (specifier|version):\s*(.+)$/);
      if (fieldMatch) {
        result[currentPkg][fieldMatch[1]] = unquote(fieldMatch[2]);
      }
    }
  }
  return result;
}

async function resolveExpectedCoreSpec(targetDir, vitePlusVer, offline) {
  const localPkgPath = path.join(targetDir, "node_modules", "vite-plus", "package.json");
  if (fs.existsSync(localPkgPath)) {
    const installed = JSON.parse(fs.readFileSync(localPkgPath, "utf8"));
    return {
      source: "node_modules/vite-plus/package.json",
      installedVersion: installed.version,
      expectedCoreSpec: installed.dependencies?.vite ?? null,
    };
  }

  if (offline) {
    return { source: "offline", installedVersion: null, expectedCoreSpec: null };
  }

  const registryUrl = `https://registry.npmjs.org/vite-plus/${encodeURIComponent(vitePlusVer)}`;
  const res = await fetch(registryUrl, {
    headers: { accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    throw new Error(`Failed to fetch ${registryUrl}: HTTP ${res.status}`);
  }
  const meta = await res.json();
  return {
    source: `npm registry (vite-plus@${vitePlusVer})`,
    installedVersion: meta.version,
    expectedCoreSpec: meta.dependencies?.vite ?? null,
  };
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const repoRoot = path.resolve(opts.repoRoot);
  const targetDir = path.resolve(repoRoot, opts.dir);
  const errors = [];

  // 1. renovate.json check
  if (!opts.skipRenovate) {
    const renovatePath = path.join(repoRoot, "renovate.json");
    if (!fs.existsSync(renovatePath)) {
      errors.push(`Missing renovate.json at ${renovatePath}`);
    } else {
      try {
        const renovate = JSON.parse(fs.readFileSync(renovatePath, "utf8"));
        const extendsList = Array.isArray(renovate.extends) ? renovate.extends : [];
        const hasPreset = extendsList.some(
          (entry) =>
            typeof entry === "string" &&
            (entry === "github>solarhell/.github" || entry.startsWith("github>solarhell/.github")),
        );
        if (!hasPreset) {
          errors.push(
            `renovate.json must extend "github>solarhell/.github" so vite-plus and vite-plus-core upgrade in lockstep`,
          );
        }
      } catch (err) {
        errors.push(`Failed to parse renovate.json: ${err.message}`);
      }
    }
  }

  // 2. package.json check
  const pkgPath = path.join(targetDir, "package.json");
  if (!fs.existsSync(pkgPath)) {
    errors.push(`Missing package.json at ${pkgPath}`);
  } else {
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      const deps = pkg.dependencies ?? {};
      const devDeps = pkg.devDependencies ?? {};

      if (devDeps.vite !== "catalog:") {
        errors.push(`package.json devDependencies.vite must be "catalog:" (got ${JSON.stringify(devDeps.vite)})`);
      }
      if (devDeps["vite-plus"] !== "catalog:") {
        errors.push(
          `package.json devDependencies["vite-plus"] must be "catalog:" (got ${JSON.stringify(devDeps["vite-plus"])})`,
        );
      }
      if ("vite" in deps || "vite-plus" in deps) {
        errors.push(`package.json must not declare "vite" or "vite-plus" in dependencies (use devDependencies)`);
      }
      for (const forbidden of FORBIDDEN_BUNDLED_DEPS) {
        if (forbidden in deps || forbidden in devDeps) {
          errors.push(
            `package.json must not directly depend on "${forbidden}" (it is bundled and managed by vite-plus)`,
          );
        }
      }
      if ("packageManager" in pkg) {
        errors.push(
          `package.json must use devEngines.packageManager instead of legacy top-level "packageManager"`,
        );
      }
      const pm = pkg.devEngines?.packageManager;
      if (!pm || pm.name !== "pnpm" || !pm.version || pm.onFail !== "download") {
        errors.push(
          `package.json must define devEngines.packageManager with { name: "pnpm", version: "<x.y.z>", onFail: "download" }`,
        );
      }
    } catch (err) {
      errors.push(`Failed to parse package.json: ${err.message}`);
    }
  }

  // 3. pnpm-workspace.yaml check
  const wsPath = path.join(targetDir, "pnpm-workspace.yaml");
  let catalogVite = null;
  let catalogVitePlus = null;

  if (!fs.existsSync(wsPath)) {
    errors.push(`Missing pnpm-workspace.yaml at ${wsPath}`);
  } else {
    const ws = parseSimpleYaml(fs.readFileSync(wsPath, "utf8"));

    if (String(ws.minimumReleaseAge) !== "0") {
      errors.push(
        `pnpm-workspace.yaml must set "minimumReleaseAge: 0" (got ${JSON.stringify(ws.minimumReleaseAge)})`,
      );
    }

    catalogVite = ws.catalog?.vite ?? null;
    catalogVitePlus = ws.catalog?.["vite-plus"] ?? null;

    if (!catalogVite || !CORE_SPEC_RE.test(catalogVite)) {
      errors.push(
        `pnpm-workspace.yaml catalog.vite must pin an exact version "npm:@voidzero-dev/vite-plus-core@<x.y.z>" (got ${JSON.stringify(catalogVite)})`,
      );
    }
    if (!catalogVitePlus || !EXACT_VER_RE.test(catalogVitePlus)) {
      errors.push(
        `pnpm-workspace.yaml catalog["vite-plus"] must pin an exact version "<x.y.z>" (got ${JSON.stringify(catalogVitePlus)})`,
      );
    }

    const overrides = ws.overrides ?? {};
    if (overrides["vite@*"] !== "catalog:") {
      errors.push(
        `pnpm-workspace.yaml overrides must include 'vite@*: "catalog:"' (got ${JSON.stringify(overrides)})`,
      );
    }
    if ("vite" in overrides) {
      errors.push(
        `pnpm-workspace.yaml overrides should use 'vite@*: "catalog:"' instead of 'vite: "catalog:"'`,
      );
    }

    const allowAny = ws.peerDependencyRules?.allowAny;
    if (!Array.isArray(allowAny) || !allowAny.includes("vite")) {
      errors.push(`pnpm-workspace.yaml peerDependencyRules.allowAny must include "vite"`);
    }
    if (ws.peerDependencyRules?.allowedVersions?.vite !== "*") {
      errors.push(`pnpm-workspace.yaml peerDependencyRules.allowedVersions.vite must be "*"`);
    }
  }

  // 4. Lockstep pairing check (vite-plus <-> @voidzero-dev/vite-plus-core)
  if (catalogVite && catalogVitePlus && CORE_SPEC_RE.test(catalogVite) && EXACT_VER_RE.test(catalogVitePlus)) {
    try {
      const resolved = await resolveExpectedCoreSpec(targetDir, catalogVitePlus, opts.offline);
      if (resolved.installedVersion && resolved.installedVersion !== catalogVitePlus) {
        errors.push(
          `Installed vite-plus (${resolved.installedVersion}) does not match catalog["vite-plus"] (${catalogVitePlus}); run pnpm install`,
        );
      }
      if (resolved.expectedCoreSpec && resolved.expectedCoreSpec !== catalogVite) {
        errors.push(
          `Vite+ lockstep mismatch (${resolved.source}): vite-plus@${catalogVitePlus} requires vite="${resolved.expectedCoreSpec}", but catalog.vite is "${catalogVite}"`,
        );
      }
    } catch (err) {
      errors.push(`Failed to verify vite-plus lockstep pairing: ${err.message}`);
    }

    // 5. pnpm-lock.yaml catalog consistency check
    const lockPath = path.join(targetDir, "pnpm-lock.yaml");
    if (fs.existsSync(lockPath)) {
      const lockCatalog = extractLockfileCatalog(fs.readFileSync(lockPath, "utf8"));
      if (lockCatalog.vite?.specifier && lockCatalog.vite.specifier !== catalogVite) {
        errors.push(
          `pnpm-lock.yaml catalog.vite (${lockCatalog.vite.specifier}) is out of sync with pnpm-workspace.yaml (${catalogVite}); run pnpm install`,
        );
      }
      if (lockCatalog["vite-plus"]?.specifier && lockCatalog["vite-plus"].specifier !== catalogVitePlus) {
        errors.push(
          `pnpm-lock.yaml catalog["vite-plus"] (${lockCatalog["vite-plus"].specifier}) is out of sync with pnpm-workspace.yaml (${catalogVitePlus}); run pnpm install`,
        );
      }
    }
  }

  if (errors.length > 0) {
    console.error(`❌ Vite+ compliance check failed for ${path.relative(repoRoot, targetDir) || "."}:`);
    for (const err of errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }

  console.log(
    `✅ Vite+ compliance check passed (${path.relative(repoRoot, targetDir) || "."}): vite-plus@${catalogVitePlus} <-> ${catalogVite}`,
  );
}

main().catch((err) => {
  console.error(`❌ Unexpected error in check-vite-plus: ${err.message}`);
  process.exit(1);
});
