#!/usr/bin/env node
// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- A one-shot maintenance script; synchronous Node APIs keep it small.
// Renames the upstream product in every shipped source file and moves the translations to the keys
// the renamed messages hash to. scripts/sync-upstream.ts runs it on each side of a merge.
//   node scripts/rebrand.ts [checkout]
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";
import * as NodeUtil from "node:util";

const UPSTREAM_NAME = "T3 Code";
const NAME = "Jaca";
const root = NodePath.resolve(process.argv[2] ?? NodePath.join(import.meta.dirname, ".."));
const TRANSLATED_APPS = ["apps/web", "apps/mobile", "apps/desktop"];
const PATHS = [
  "apps/desktop",
  "apps/mobile",
  "apps/mobile-nitro",
  "apps/server",
  "apps/web",
  // This test reads the prompts the server sends.
  "evals/mcp-tool-use/run.test.ts",
  "oxlint-plugin-t3code",
  "packages",
  "scripts",
  ":!scripts/rebrand.ts",
  // Name the original app on purpose.
  ":!scripts/sync-upstream.ts",
  ":!apps/desktop/src/app/DesktopUserData.test.ts",
  ":!**/translations/*.json",
];

type Catalog = Record<string, unknown>;

// Links and form bodies carry the name with its space encoded.
const rename = (text: string) =>
  [" ", "%20", "+"].reduce(
    (renamed, space) =>
      renamed.replaceAll(UPSTREAM_NAME.replace(" ", space), NAME.replace(" ", space)),
    text,
  );
const readCatalog = (file: string): Catalog => JSON.parse(NodeFS.readFileSync(file, "utf8"));

// Formatting a renamed line can join two pieces of text that the longer name kept apart.
function joinText(message: unknown): unknown {
  if (!Array.isArray(message)) return message;
  const parts: unknown[] = [];
  for (const part of message) {
    const last = parts.at(-1);
    if (typeof part === "string" && typeof last === "string") parts.splice(-1, 1, last + part);
    else parts.push(joinText(part));
  }
  return parts;
}

function keysByMessage(catalog: Catalog): Map<string, string[]> {
  const keys = new Map<string, string[]>();
  for (const [key, message] of Object.entries(catalog)) {
    const text = rename(JSON.stringify(joinText(message)));
    keys.set(text, [...(keys.get(text) ?? []), key]);
  }
  return keys;
}

const catalogsBefore = new Map(
  TRANSLATED_APPS.map((app) => {
    const directory = NodePath.join(root, app, "src/i18n/translations");
    const files = NodeFS.readdirSync(directory).filter((name) => name.endsWith(".json"));
    return [
      app,
      new Map(
        files.map((name) => {
          const file = NodePath.join(directory, name);
          return [file, readCatalog(file)] as const;
        }),
      ),
    ] as const;
  }),
);

const filesWith = (pattern: string, paths: ReadonlyArray<string>) =>
  NodeChildProcess.spawnSync("git", ["grep", "-lIzE", "--untracked", pattern, "--", ...paths], {
    cwd: root,
    encoding: "utf8",
  })
    .stdout.split("\0")
    .filter(Boolean);
function rewrite(names: ReadonlyArray<string>, change: (text: string) => string) {
  for (const name of names) {
    const file = NodePath.join(root, name);
    NodeFS.writeFileSync(file, change(NodeFS.readFileSync(file, "utf8")));
  }
}

const named = filesWith(UPSTREAM_NAME.replace(" ", "( |%20|[+])"), PATHS);
rewrite(named, rename);
// Only the desktop app has a link scheme of its own; both mobile apps keep the original's.
const linked = filesWith("t3code(-dev)?://", ["apps/desktop"]);
rewrite(linked, (text) => text.replace(/t3code(?=(?:-dev)?:\/\/)/g, "kcode"));
const files = [...new Set([...named, ...linked])];
console.log(`Renamed ${files.length} files.`);

const run = NodeUtil.promisify(NodeChildProcess.execFile);
const format = (names: ReadonlyArray<string>) =>
  run("vp", ["fmt", "--write", ...names], { cwd: root, maxBuffer: 1 << 28 });

// The keys hash the formatted text, so this comes before the catalogs.
await format(files);

async function moveTranslations(app: string, before: ReadonlyMap<string, Catalog>) {
  const cwd = NodePath.join(root, app);
  await run(process.execPath, ["node_modules/gt/bin/main.js", "generate"], { cwd });
  const englishFile = NodePath.join(cwd, "src/i18n/translations/en.json");
  const previousKeys = keysByMessage(before.get(englishFile) ?? {});
  const currentKeys = keysByMessage(readCatalog(englishFile));
  let moved = 0;
  for (const [file, previous] of before) {
    const current = readCatalog(file);
    for (const [text, keys] of currentKeys) {
      const added = keys.filter((key) => !(key in previous));
      const retired = (previousKeys.get(text) ?? []).filter((key) => !(key in current));
      if (added.length === 0 || retired.length === 0) continue;
      // Messages that differ only by context share their English, so they pair up in catalog order.
      if (retired.length !== added.length) {
        throw new Error(`${file}: cannot match the translations of ${text}`);
      }
      added.forEach((key, index) => {
        const source = retired[index];
        if (source === undefined || !(source in previous)) return;
        current[key] = previous[source];
        moved++;
      });
    }
    NodeFS.writeFileSync(file, rename(`${JSON.stringify(current, null, 2)}\n`));
  }
  console.log(`${app}: moved ${moved} translations.`);
}

await Promise.all([...catalogsBefore].map(([app, before]) => moveTranslations(app, before)));

await format([...catalogsBefore.values()].flatMap((catalogs) => [...catalogs.keys()]));
