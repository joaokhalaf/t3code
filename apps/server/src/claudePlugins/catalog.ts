import {
  ClaudePluginId,
  type AvailableClaudePlugin,
  type ClaudePluginSearchResult,
  type InstalledClaudePlugin,
} from "@t3tools/contracts/claudePlugins";
import { fromLenientJson } from "@t3tools/shared/schemaJson";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

const SEARCH_RESULTS = 40;

const ListedInstalled = Schema.Struct({
  id: ClaudePluginId,
  version: Schema.optional(Schema.String),
  scope: Schema.optional(Schema.String),
  enabled: Schema.optional(Schema.Boolean),
  displayName: Schema.optional(Schema.String),
  summary: Schema.optional(Schema.String),
  installPath: Schema.optional(Schema.String),
});

const ListedAvailable = Schema.Struct({
  pluginId: ClaudePluginId,
  name: Schema.String,
  description: Schema.optional(Schema.String),
  marketplaceName: Schema.String,
  installCount: Schema.optional(Schema.Number),
});

const Listed = fromLenientJson(
  Schema.Struct({
    installed: Schema.Array(Schema.Unknown),
    available: Schema.Array(Schema.Unknown),
  }),
);

export const decodeClaudePluginList = Schema.decodeUnknownEffect(Listed);
const decodeInstalled = Schema.decodeUnknownOption(ListedInstalled);
const decodeAvailable = Schema.decodeUnknownOption(ListedAvailable);

export interface ClaudePluginCatalog {
  readonly installed: ReadonlyArray<InstalledClaudePlugin>;
  /** Most installed first. */
  readonly available: ReadonlyArray<AvailableClaudePlugin>;
}

/** Without the ones Claude Code ships or an administrator chose. */
export const installedPlugins = (listed: typeof Listed.Type) =>
  listed.installed
    .flatMap((entry) => Option.toArray(decodeInstalled(entry)))
    .filter((plugin) => plugin.scope === "user" && !plugin.id.endsWith("@builtin"));

const Manifest = Schema.Struct({ description: Schema.String });
export const decodeManifest = Schema.decodeUnknownOption(fromLenientJson(Manifest));

/** Claude Code leaves installed plugins out of `available`, so `descriptions` come from their manifests. */
export function readCatalog(
  listed: typeof Listed.Type,
  descriptions: ReadonlyMap<string, string>,
): ClaudePluginCatalog {
  const available = listed.available.flatMap((entry) =>
    Option.toArray(decodeAvailable(entry)).map((plugin) => ({
      id: plugin.pluginId,
      name: plugin.name,
      description: plugin.description ?? "",
      marketplace: plugin.marketplaceName,
      installs: plugin.installCount ?? null,
    })),
  );
  const installed = installedPlugins(listed).map((plugin) => ({
    id: plugin.id,
    name: plugin.displayName ?? plugin.id.slice(0, plugin.id.indexOf("@")),
    description: plugin.summary ?? descriptions.get(plugin.id) ?? "",
    version: plugin.version === "unknown" ? null : (plugin.version ?? null),
    enabled: plugin.enabled === true,
  }));
  const installedIds = new Set(installed.map(({ id }) => id));
  return {
    installed,
    available: available
      .filter(({ id }) => !installedIds.has(id))
      .toSorted((a, b) => (b.installs ?? 0) - (a.installs ?? 0)),
  };
}

/** Matches in the name come before matches in the description alone. */
export function searchCatalog(
  catalog: ClaudePluginCatalog,
  query: string,
): ClaudePluginSearchResult {
  const text = query.trim().toLowerCase();
  const words = text.split(/\s+/);
  const matchesWords = (plugin: Pick<AvailableClaudePlugin, "id" | "name" | "description">) => {
    const everything = `${plugin.name} ${plugin.id} ${plugin.description}`.toLowerCase();
    return words.every((word) => everything.includes(word));
  };
  const rank = (plugin: AvailableClaudePlugin) => {
    const name = plugin.name.toLowerCase();
    if (!matchesWords(plugin)) return null;
    if (name === text) return 0;
    if (name.startsWith(text)) return 1;
    return name.includes(text) ? 2 : 3;
  };
  const matches = catalog.available.flatMap((plugin) => {
    const place = rank(plugin);
    return place === null ? [] : [{ place, plugin }];
  });
  return {
    installed: catalog.installed.filter(matchesWords),
    available: matches
      .toSorted((a, b) => a.place - b.place)
      .slice(0, SEARCH_RESULTS)
      .map(({ plugin }) => plugin),
    total: matches.length,
  };
}

const Outcome = Schema.Struct({
  outcome: Schema.String,
  message: Schema.optional(Schema.String),
  alreadyInGoalState: Schema.optional(Schema.Boolean),
  /** The installer a marketplace declares, which Claude Code runs only after the person reads it. */
  shownCommand: Schema.optional(Schema.Unknown),
});
const decodeOutcome = Schema.decodeUnknownOption(Schema.fromJsonString(Outcome));

/** Why Claude Code refused a change, from the last line `--json` prints, or null when it made it. */
export function changeProblem(command: string, output: string): string | null {
  const lines = output.split("\n").filter((line) => line.trim().length > 0);
  const outcome = lines
    .toReversed()
    .flatMap((line) => Option.toArray(decodeOutcome(line)))
    .at(0);
  if (outcome === undefined) return lines.at(-1)?.trim() ?? "Claude Code did not answer.";
  if (outcome.outcome === "ok" || outcome.alreadyInGoalState === true) return null;
  if (outcome.shownCommand != null)
    return `This plugin runs its own installer. Run \`${command}\` in a terminal, where you can read it first.`;
  return outcome.message ?? "Claude Code refused this change.";
}
