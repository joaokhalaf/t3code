import * as Schema from "effect/Schema";

/** `name@marketplace`. It becomes a command argument, so nothing that could read as an option. */
export const ClaudePluginId = Schema.String.check(
  Schema.isPattern(/^[A-Za-z0-9][\w.-]*@[\w.-]+$/),
  Schema.isMaxLength(200),
);

export const InstalledClaudePlugin = Schema.Struct({
  id: ClaudePluginId,
  name: Schema.String,
  description: Schema.String,
  version: Schema.NullOr(Schema.String),
  enabled: Schema.Boolean,
});
export type InstalledClaudePlugin = typeof InstalledClaudePlugin.Type;

export const AvailableClaudePlugin = Schema.Struct({
  id: ClaudePluginId,
  name: Schema.String,
  description: Schema.String,
  marketplace: Schema.String,
  installs: Schema.NullOr(Schema.Number),
});
export type AvailableClaudePlugin = typeof AvailableClaudePlugin.Type;

export const ClaudePluginSearch = Schema.Struct({
  query: Schema.String.check(Schema.isMaxLength(200)),
});

export const ClaudePluginSearchResult = Schema.Struct({
  /** Matches among those the person can uninstall: not the ones Claude Code ships or an administrator chose. */
  installed: Schema.Array(InstalledClaudePlugin),
  /** The first matches not installed; `total` counts them all. */
  available: Schema.Array(AvailableClaudePlugin),
  total: Schema.Number,
});
export type ClaudePluginSearchResult = typeof ClaudePluginSearchResult.Type;

export const ClaudePluginChange = Schema.Struct({
  id: ClaudePluginId,
  action: Schema.Literals(["install", "uninstall", "enable", "disable"]),
});
export type ClaudePluginChange = typeof ClaudePluginChange.Type;

/** `problem` is Claude Code's own explanation, or null when the change was made. */
export const ClaudePluginChangeResult = Schema.Struct({ problem: Schema.NullOr(Schema.String) });
