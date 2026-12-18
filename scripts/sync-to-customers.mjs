#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const MANIFEST_PATH = path.join(__dirname, "sync-manifest.json");
const TARGETS_PATH = path.join(__dirname, "sync-targets.json");
const TEMPLATE_VERSION_FILE = ".template-version";

function parseArgs(argv) {
  const args = {
    dryRun: false,
    repos: [],
    baseBranch: null,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--dry-run") {
      args.dryRun = true;
    } else if (arg === "--repo") {
      const value = argv[++i];
      if (!value) throw new Error("--repo requires an owner/repo argument.");
      args.repos.push(value.trim());
    } else if (arg === "--base") {
      const value = argv[++i];
      if (!value) throw new Error("--base requires a branch name.");
      args.baseBranch = value.trim();
    } else if (arg === "--help" || arg === "-h") {
      printUsage();
      process.exit(0);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  return args;
}

function printUsage() {
  console.log(`Usage: node scripts/sync-to-customers.mjs [options]

Options:
  --dry-run             Show diff without pushing branches or opening PRs
  --repo <owner/name>   Sync only the specified repository (repeatable)
  --base <branch>       Override target repository default branch
  -h, --help            Show this help message
`);
}

function normalizeRel(relPath) {
  return relPath.replaceAll("\\", "/").replace(/^\.\/+/, "").replace(/\/+$/, "");
}

function pathsOverlap(a, b) {
  const normA = normalizeRel(a);
  const normB = normalizeRel(b);
  return (
    normA === normB ||
    normA.startsWith(`${normB}/`) ||
    normB.startsWith(`${normA}/`)
  );
}

function assertValidRepoSlug(slug) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(slug)) {
    throw new Error(`Invalid repository slug: "${slug}". Expected "owner/repo".`);
  }
}

function loadConfig() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf8"));
  const syncPaths = (manifest.syncPaths ?? []).map(normalizeRel);
  const protectedPaths = (manifest.protectedPaths ?? []).map(normalizeRel);

  for (const syncPath of syncPaths) {
    if (syncPath.startsWith("/") || syncPath.includes("..")) {
      throw new Error(`Unsafe syncPath in manifest: "${syncPath}"`);
    }
    for (const protectedPath of protectedPaths) {
      if (pathsOverlap(syncPath, protectedPath)) {
        throw new Error(
          `Manifest safety error: syncPath "${syncPath}" overlaps protectedPath "${protectedPath}".`,
        );
      }
    }
  }

  const targetsFile = JSON.parse(fs.readFileSync(TARGETS_PATH, "utf8"));
  const configuredTargets = Array.isArray(targetsFile.targets)
    ? targetsFile.targets.map((entry) =>
        typeof entry === "string" ? entry.trim() : entry?.repo?.trim(),
      ).filter(Boolean)
    : [];

  return { syncPaths, protectedPaths, configuredTargets };
}

function run(cmd, args, options = {}) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...options,
  }).trim();
}

function getTemplateMeta() {
  const commit = run("git", ["rev-parse", "HEAD"], { cwd: ROOT_DIR });
  const shortSha = commit.slice(0, 7);
  let templateRepo = "Genesis-Corporation/template-qr-menu";

  try {
    const remoteUrl = run("git", ["remote", "get-url", "origin"], {
      cwd: ROOT_DIR,
    });
    const match = remoteUrl.match(/github\.com[:/]([^/]+\/[^/.]+)(?:\.git)?$/);
    if (match?.[1]) {
      templateRepo = match[1];
    }
  } catch {
    // Keep default templateRepo slug when origin is not configured.
  }

  return { commit, shortSha, templateRepo };
}

function copyDirectoryClean(srcDir, dstDir, relBase, protectedPaths) {
  fs.mkdirSync(dstDir, { recursive: true });

  const srcEntries = new Set(fs.readdirSync(srcDir));
  for (const existing of fs.readdirSync(dstDir)) {
    const entryRel = normalizeRel(`${relBase}/${existing}`);
    if (protectedPaths.some((p) => pathsOverlap(entryRel, p))) continue;
    if (!srcEntries.has(existing)) {
      fs.rmSync(path.join(dstDir, existing), { recursive: true, force: true });
    }
  }

  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const entryRel = normalizeRel(`${relBase}/${entry.name}`);
    if (protectedPaths.some((p) => pathsOverlap(entryRel, p))) continue;

    const srcPath = path.join(srcDir, entry.name);
    const dstPath = path.join(dstDir, entry.name);

    if (entry.isDirectory()) {
      copyDirectoryClean(srcPath, dstPath, entryRel, protectedPaths);
    } else if (entry.isFile()) {
      fs.mkdirSync(path.dirname(dstPath), { recursive: true });
      fs.copyFileSync(srcPath, dstPath);
    }
  }
}

function applySyncPaths(targetDir, syncPaths, protectedPaths, templateMeta) {
  for (const relPath of syncPaths) {
    const srcPath = path.join(ROOT_DIR, relPath);
    const dstPath = path.join(targetDir, relPath);

    if (!fs.existsSync(srcPath)) {
      throw new Error(`Missing syncPath in template repo: "${relPath}"`);
    }

    const stat = fs.statSync(srcPath);
    if (stat.isDirectory()) {
      copyDirectoryClean(srcPath, dstPath, relPath, protectedPaths);
    } else if (stat.isFile()) {
      fs.mkdirSync(path.dirname(dstPath), { recursive: true });
      fs.copyFileSync(srcPath, dstPath);
    }
  }

  const versionPayload = {
    templateRepo: templateMeta.templateRepo,
    commit: templateMeta.commit,
  };
  fs.writeFileSync(
    path.join(targetDir, TEMPLATE_VERSION_FILE),
    `${JSON.stringify(versionPayload, null, 2)}\n`,
    "utf8",
  );
}

function detectDefaultBranch(targetDir, overrideBranch) {
  if (overrideBranch) return overrideBranch;
  try {
    const ref = run("git", ["symbolic-ref", "refs/remotes/origin/HEAD"], {
      cwd: targetDir,
    });
    return ref.replace("refs/remotes/origin/", "");
  } catch {
    return "main";
  }
}

function syncSingleRepo(repoSlug, config, templateMeta, args) {
  assertValidRepoSlug(repoSlug);
  console.log(`\n==> Processing ${repoSlug}${args.dryRun ? " (dry-run)" : ""}`);

  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "qr-menu-sync-"));
  const targetDir = path.join(tempRoot, "repo");
  const syncBranch = `chore/template-sync-${templateMeta.shortSha}`;

  try {
    const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || "";
    if (token) {
      const cloneUrl = `https://x-access-token:${token}@github.com/${repoSlug}.git`;
      run("git", ["clone", "--depth", "1", cloneUrl, targetDir]);
    } else {
      run("gh", ["repo", "clone", repoSlug, targetDir, "--", "--depth", "1"]);
    }

    const baseBranch = detectDefaultBranch(targetDir, args.baseBranch);
    run("git", ["checkout", "-B", syncBranch, `origin/${baseBranch}`], {
      cwd: targetDir,
    });

    applySyncPaths(targetDir, config.syncPaths, config.protectedPaths, templateMeta);

    // Stage only explicitly managed paths plus .template-version (never src/menu.json or public/images).
    run("git", ["add", "-A", "--", ...config.syncPaths, TEMPLATE_VERSION_FILE], {
      cwd: targetDir,
    });

    const stagedFiles = run("git", ["diff", "--cached", "--name-only"], {
      cwd: targetDir,
    })
      .split("\n")
      .map((s) => s.trim())
      .filter(Boolean);

    if (stagedFiles.length === 0) {
      console.log(`    Already up to date with ${templateMeta.shortSha}.`);
      return;
    }

    for (const file of stagedFiles) {
      if (config.protectedPaths.some((p) => pathsOverlap(file, p))) {
        throw new Error(
          `Safety check aborted sync for ${repoSlug}: protected path staged (${file}).`,
        );
      }
    }

    const stat = run("git", ["diff", "--cached", "--stat"], { cwd: targetDir });
    console.log(stat);

    if (args.dryRun) {
      console.log(`    Dry-run complete. Would open PR to "${baseBranch}" from "${syncBranch}".`);
      return;
    }

    run(
      "git",
      [
        "-c",
        "user.name=template-qr-menu-bot",
        "-c",
        "user.email=template-qr-menu-bot@users.noreply.github.com",
        "commit",
        "-m",
        `chore(template): sync UI from ${templateMeta.templateRepo}@${templateMeta.shortSha}`,
      ],
      { cwd: targetDir },
    );

    run("git", ["push", "--force-with-lease", "-u", "origin", syncBranch], {
      cwd: targetDir,
    });

    const existingPr = run(
      "gh",
      ["pr", "list", "-R", repoSlug, "--head", syncBranch, "--state", "open", "--json", "url", "--jq", ".[0].url // \"\""],
      { cwd: targetDir },
    );

    if (existingPr) {
      console.log(`    Updated existing PR: ${existingPr}`);
      return;
    }

    const prTitle = `chore(template): QR menü arayüz güncellemesi (${templateMeta.shortSha})`;
    const prBody = [
      `Bu PR, \`${templateMeta.templateRepo}\` reposunun \`${templateMeta.shortSha}\` commit'inden otomatik olarak oluşturulmuştur.`,
      "",
      "### Korunan müşteri verileri (dokunulmadı)",
      ...config.protectedPaths.map((p) => `- \`${p}\``),
      "",
      "### Güncellenen dosyalar",
      ...stagedFiles.map((f) => `- \`${f}\``),
    ].join("\n");

    const prUrl = run(
      "gh",
      [
        "pr",
        "create",
        "-R",
        repoSlug,
        "--base",
        baseBranch,
        "--head",
        syncBranch,
        "--title",
        prTitle,
        "--body",
        prBody,
      ],
      { cwd: targetDir },
    );
    console.log(`    Created PR: ${prUrl}`);
  } finally {
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const config = loadConfig();
  const targets = args.repos.length > 0 ? args.repos : config.configuredTargets;

  if (targets.length === 0) {
    console.log(
      "No target repositories configured in scripts/sync-targets.json. Nothing to sync.",
    );
    return;
  }

  const templateMeta = getTemplateMeta();
  console.log(
    `Template source: ${templateMeta.templateRepo}@${templateMeta.shortSha} (${targets.length} target(s))`,
  );

  for (const repoSlug of targets) {
    syncSingleRepo(repoSlug, config, templateMeta, args);
  }
}

main();
