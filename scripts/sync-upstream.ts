#!/usr/bin/env node
// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- A one-shot maintenance script; synchronous Node APIs keep it small.
// Merges the original project's main into the current branch. Both the common ancestor and the new
// version are rebranded first, so the rename never conflicts and only real overlaps are left.
// With --keep-conflicts, overlaps are committed between conflict markers for someone to resolve, and
// the script exits with status 2 after listing the files.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodeOS from "node:os";
import * as NodePath from "node:path";

const UPSTREAM_URL = "https://github.com/pingdotgg/t3code.git";
const keepConflicts = process.argv.includes("--keep-conflicts");
const root = NodePath.resolve(import.meta.dirname, "..");
const DEPENDENCIES = [
  ".",
  "apps/desktop",
  "apps/mobile",
  "apps/web",
  "oxlint-plugin-t3code",
  "scripts",
];

// Jaca's own text. Upstream's edits to its version of these say nothing about ours.
const KEPT = ["README.md", "TRADEMARK.md"];

// Byte counts that both projects change all the time, so a line merge would always conflict.
const BUDGET = "apps/server/src/provider/agentContextBudget.json";

// Jaca's own folders, services and ids. Some files keep the original's on purpose, such as the mobile
// apps', so each applies only to a file where our version no longer has the original name.
const RENAMES: ReadonlyArray<readonly [original: RegExp, ours: string]> = [
  [/com\.t3tools\.t3code/g, "dev.khalaf.kcode"],
  [/pingdotgg\/t3code/g, "joaokhalaf/t3code"],
  [/t3code-v2/g, "kcode"],
  [/(?<=x-scheme-handler\/)t3code/g, "kcode"],
  // The live home alone, for a file that keeps the `.t3` of a worktree.
  [/(?<=~\/|\/home\/\w+\/|\b(?:HomeDirectory|homedir\(\)|home), ")\.t3(?![\w.-])/g, ".kcode"],
  [/(?<![\w@)\]])\.t3(?![\w.-])/g, ".kcode"],
  [/(?<![\w@.-]|pingdotgg\/|joaokhalaf\/)t3code(?![\w/])/g, "kcode"],
];

function git(args: ReadonlyArray<string>, cwd = root): string {
  return NodeChildProcess.execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
}

function budgetAt(commit: string): Record<string, number> {
  return JSON.parse(git(["show", `${commit}:${BUDGET}`]));
}

/** Adds what upstream's text grew or shrank by to our own counts. The server's test measures it. */
function mergedBudget(base: string, ours: string, upstream: string): string {
  const before = budgetAt(base);
  const own = budgetAt(ours);
  const merged = Object.entries(budgetAt(upstream)).map(([key, bytes]) => [
    key,
    bytes + (own[key] ?? 0) - (before[key] ?? 0),
  ]);
  return `${JSON.stringify(Object.fromEntries(merged), null, 2)}\n`;
}

/** Repeats in `checkout` the renames our version made, so that they are not a difference to merge. */
function repeatRenames(checkout: string, ours: string): void {
  const changed = git(["diff", "--name-only", "--diff-filter=M", ours], checkout).split("\n");
  const renamed = changed.filter((name) => {
    const file = NodePath.join(checkout, name);
    if (name === "" || name.endsWith(".json") || !NodeFS.lstatSync(file).isFile()) return false;
    const text = NodeFS.readFileSync(file, "utf8");
    if (!RENAMES.some(([original]) => text.search(original) !== -1)) return false;
    const own = git(["show", `${ours}:${name}`]);
    const result = RENAMES.reduce(
      (current, [original, replacement]) =>
        own.search(original) === -1 && own.includes(replacement)
          ? current.replace(original, replacement)
          : current,
      text,
    );
    if (result === text) return false;
    NodeFS.writeFileSync(file, result);
    return true;
  });
  // A shorter name can make a wrapped line fit.
  if (renamed.length > 0) {
    NodeChildProcess.execFileSync("vp", ["fmt", "--write", ...renamed], {
      cwd: checkout,
      stdio: "inherit",
    });
  }
}

/** Commits `source` as Jaca would hold it, without touching any branch. */
function rebranded(source: string, ours: string, directory: string, budget?: string): string {
  const checkout = NodePath.join(directory, source);
  git(["worktree", "add", "--detach", "--no-checkout", checkout, source]);
  try {
    git(["sparse-checkout", "set", "--no-cone", "/*", "!/.repos/"], checkout);
    git(["checkout", "--quiet"], checkout);
    for (const name of DEPENDENCIES) {
      NodeFS.symlinkSync(
        NodePath.join(root, name, "node_modules"),
        NodePath.join(checkout, name, "node_modules"),
      );
    }
    // GitHub runs only .github/workflows, and the original's need its own secrets and runners.
    git(["mv", ".github/workflows", ".github/upstream-workflows"], checkout);
    NodeChildProcess.execFileSync(
      process.execPath,
      [NodePath.join(root, "scripts/rebrand.ts"), checkout],
      { stdio: "inherit" },
    );
    repeatRenames(checkout, ours);
    git(["checkout", "--quiet", ours, "--", ...KEPT, BUDGET], checkout);
    if (budget !== undefined) NodeFS.writeFileSync(NodePath.join(checkout, BUDGET), budget);
    git(["add", "--update"], checkout);
    const tree = git(["write-tree"], checkout);
    return git(["commit-tree", tree, "-m", `Rebranded ${source}`]);
  } finally {
    git(["worktree", "remove", "--force", checkout]);
  }
}

if (git(["status", "--porcelain", "--untracked-files=no"]) !== "") {
  throw new Error("Commit or stash your changes first.");
}
git(["fetch", "--quiet", "--no-tags", UPSTREAM_URL, "main"]);
const upstream = git(["rev-parse", "FETCH_HEAD"]);
const base = git(["merge-base", "HEAD", upstream]);
if (base === upstream) {
  console.log("Already up to date.");
  process.exit(0);
}

const directory = NodeFS.mkdtempSync(NodePath.join(NodeOS.tmpdir(), "kcode-sync-"));
try {
  const ours = git(["rev-parse", "HEAD"]);
  const baseCommit = rebranded(base, ours, directory);
  const theirs = rebranded(upstream, ours, directory, mergedBudget(base, ours, upstream));
  const merge = NodeChildProcess.spawnSync(
    "git",
    [
      "merge-tree",
      "--write-tree",
      "--name-only",
      "--no-messages",
      `--merge-base=${baseCommit}`,
      ours,
      theirs,
    ],
    { cwd: root, encoding: "utf8" },
  );
  const [tree, ...conflicts] = merge.stdout.trim().split("\n");
  const conflicted = merge.status === 1 && tree !== undefined;
  if (tree === undefined || (merge.status !== 0 && !conflicted)) {
    throw new Error(`git merge-tree failed: ${merge.stderr}`);
  }
  if (conflicted) {
    console.error(`Conflicts to resolve by hand:\n${conflicts.join("\n")}`);
    process.exitCode = keepConflicts ? 2 : 1;
  }
  if (!conflicted || keepConflicts) {
    const count = git(["rev-list", "--count", `${base}..${upstream}`]);
    const message = `Merge ${count} commits from T3 Code (${upstream.slice(0, 9)})`;
    const commit = git(["commit-tree", tree, "-p", ours, "-p", upstream, "-m", message]);
    git(["merge", "--quiet", "--ff-only", commit]);
    console.log(message);
  }
} finally {
  NodeFS.rmSync(directory, { recursive: true, force: true });
}
