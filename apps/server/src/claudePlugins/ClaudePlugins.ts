import type {
  ClaudePluginChange,
  ClaudePluginSearchResult,
} from "@t3tools/contracts/claudePlugins";
import { ClaudeSettings, resolveProviderInstanceEnabled } from "@t3tools/contracts/settings";
import { spawnAndCollect } from "@t3tools/provider-core/server/snapshotProbe";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { resolveSpawnCommand } from "@t3tools/shared/shell";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import {
  makeClaudeEnvironment,
  mergeClaudeProcessEnvironment,
} from "../provider/Drivers/ClaudeHome.ts";
import { deriveProviderInstanceConfigMap } from "../provider/ProviderInstanceRegistryHydration.ts";
import * as ServerSettings from "../serverSettings.ts";
import {
  changeProblem,
  decodeClaudePluginList,
  decodeManifest,
  installedPlugins,
  readCatalog,
  searchCatalog,
  type ClaudePluginCatalog,
} from "./catalog.ts";

/** The list holds thousands of plugins, about 5 MB today. */
const MAX_LIST_BYTES = 32 * 1024 * 1024;
const CATALOG_TTL_MS = 10 * 60_000;

const decodeClaudeSettings = Schema.decodeUnknownOption(ClaudeSettings);

export class ClaudePluginsError extends Schema.TaggedError<ClaudePluginsError>()(
  "ClaudePluginsError",
  {
    reason: Schema.Literals(["turned-off", "unreadable", "not-started"]),
    cause: Schema.optional(Schema.Defect()),
  },
) {
  override get message(): string {
    switch (this.reason) {
      case "turned-off":
        return "Turn on Claude in Providers to use its plugins.";
      case "unreadable":
        return "Claude Code did not list its plugins. Update it in Providers.";
      case "not-started":
        return "Claude Code did not start. Check it in Providers.";
    }
  }
}

export class ClaudePlugins extends Context.Service<
  ClaudePlugins,
  {
    readonly search: (query: string) => Effect.Effect<ClaudePluginSearchResult, ClaudePluginsError>;
    /** Claude Code's reason when it refuses the change, or null when it made it. */
    readonly change: (
      change: ClaudePluginChange,
    ) => Effect.Effect<string | null, ClaudePluginsError>;
  }
>()("t3/claudePlugins/ClaudePlugins") {}

const make = Effect.gen(function* () {
  const serverSettings = yield* ServerSettings.ServerSettingsService;
  const platform = yield* Effect.context<
    ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path
  >();
  const cached = yield* Ref.make<{ at: number; catalog: ClaudePluginCatalog } | null>(null);
  const oneAtATime = yield* Semaphore.make(1);

  const describe = Effect.fn("ClaudePlugins.describe")(function* (installPath: string) {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    return yield* fs.readFileString(path.join(installPath, ".claude-plugin", "plugin.json")).pipe(
      Effect.map((text) =>
        Option.match(decodeManifest(text), {
          onNone: () => "",
          onSome: ({ description }) => description,
        }),
      ),
      Effect.orElseSucceed(() => ""),
    );
  }, Effect.provide(platform));

  const run = Effect.fn("ClaudePlugins.run")(function* (args: ReadonlyArray<string>) {
    const settings = yield* serverSettings.getSettings.pipe(
      Effect.mapError((cause) => new ClaudePluginsError({ reason: "not-started", cause })),
    );
    const instance = Object.values(deriveProviderInstanceConfigMap(settings)).find(
      (candidate) =>
        candidate.driver === "claudeAgent" && resolveProviderInstanceEnabled(candidate),
    );
    const config = Option.getOrNull(decodeClaudeSettings(instance?.config ?? {}));
    if (instance === undefined || config === null)
      return yield* new ClaudePluginsError({ reason: "turned-off" });
    const env = yield* makeClaudeEnvironment(
      config,
      yield* mergeClaudeProcessEnvironment(
        { ...config, enabled: true },
        instance.environment,
        yield* HostProcess.Environment,
      ),
    );
    return yield* resolveSpawnCommand(config.binaryPath, args, { env }).pipe(
      Effect.flatMap((command) =>
        spawnAndCollect(
          config.binaryPath,
          ChildProcess.make(command.command, command.args, {
            env,
            shell: command.shell,
            stdin: "ignore",
          }),
          { maxStdoutBytes: MAX_LIST_BYTES },
        ),
      ),
      Effect.mapError((cause) => new ClaudePluginsError({ reason: "not-started", cause })),
    );
  }, Effect.provide(platform));

  const readList = Effect.fn("ClaudePlugins.readList")(function* () {
    const now = yield* Clock.currentTimeMillis;
    const last = yield* Ref.get(cached);
    if (last !== null && now - last.at < CATALOG_TTL_MS) return last.catalog;
    const { stdout } = yield* run(["plugin", "list", "--available", "--json"]);
    const listed = yield* decodeClaudePluginList(stdout).pipe(
      Effect.mapError((cause) => new ClaudePluginsError({ reason: "unreadable", cause })),
    );
    const descriptions = yield* Effect.forEach(
      installedPlugins(listed),
      ({ id, installPath }) =>
        installPath === undefined
          ? Effect.succeed([id, ""] as const)
          : describe(installPath).pipe(Effect.map((description) => [id, description] as const)),
      { concurrency: 8 },
    );
    const catalog = readCatalog(listed, new Map(descriptions));
    yield* Ref.set(cached, { at: now, catalog });
    return catalog;
  }, oneAtATime.withPermit);

  const search = Effect.fn("ClaudePlugins.search")(function* (query: string) {
    return searchCatalog(yield* readList(), query);
  });

  const change = Effect.fn("ClaudePlugins.change")(function* ({ id, action }: ClaudePluginChange) {
    const args = ["plugin", action, id, "--scope", "user", "--json"];
    const { stdout, stderr } = yield* run(args);
    yield* Ref.set(cached, null);
    return changeProblem(`claude plugin ${action} ${id}`, stdout.trim() ? stdout : stderr);
  }, oneAtATime.withPermit);

  return ClaudePlugins.of({ search, change });
});

export const layer = Layer.effect(ClaudePlugins, make);
