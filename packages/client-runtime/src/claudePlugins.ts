import type { ClaudePluginChange } from "@t3tools/contracts/claudePlugins";
import { EnvironmentInternalError } from "@t3tools/contracts/environmentHttp";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import * as RemoteEnvironmentAuthorization from "./authorization/service.ts";
import type { PreparedConnection } from "./connection/model.ts";
import * as ManagedRelay from "./relay/managedRelay.ts";
import type {
  makeEnvironmentHttpApiGroupClient,
  makeEnvironmentHttpApiUrlBuilder,
} from "./rpc/http.ts";
import { executeAuthenticatedEnvironmentHttpRequest } from "./state/environmentHttpAuth.ts";

type ClaudePluginsClient = Effect.Success<
  ReturnType<typeof makeEnvironmentHttpApiGroupClient<"claudePlugins">>
>;

const isEnvironmentInternalError = Schema.is(EnvironmentInternalError);

/** The environment's own explanation, such as Claude being turned off. */
export class ClaudePluginsRequestError extends Schema.TaggedError<ClaudePluginsRequestError>()(
  "ClaudePluginsRequestError",
  { detail: Schema.String, cause: Schema.Defect() },
) {
  override get message(): string {
    return this.detail;
  }
}

const request = Effect.fn("clientRuntime.claudePlugins.request")(function* <A, E>(input: {
  readonly prepared: PreparedConnection;
  readonly timeoutMs: number;
  readonly path: (
    urls: ReturnType<typeof makeEnvironmentHttpApiUrlBuilder>["claudePlugins"],
  ) => string;
  readonly run: (input: {
    readonly client: ClaudePluginsClient;
    readonly headers: { readonly authorization?: string; readonly dpop?: string };
  }) => Effect.Effect<A, E>;
}) {
  return yield* executeAuthenticatedEnvironmentHttpRequest({
    group: "claudePlugins",
    prepared: input.prepared,
    signer: yield* Effect.serviceOption(ManagedRelay.ManagedRelayDpopSigner),
    remoteAuthorization: yield* Effect.serviceOption(
      RemoteEnvironmentAuthorization.RemoteEnvironmentAuthorization,
    ),
    method: "POST",
    url: input.path,
    timeoutMs: input.timeoutMs,
    request: input.run,
  }).pipe(
    Effect.mapError((error) =>
      isEnvironmentInternalError(error) && error.detail
        ? new ClaudePluginsRequestError({ detail: error.detail, cause: error })
        : error,
    ),
  );
});

export const searchClaudePlugins = (prepared: PreparedConnection, query: string) =>
  request({
    prepared,
    // Claude Code may update its marketplaces before it lists them.
    timeoutMs: 60_000,
    path: (urls) => urls.search(),
    run: ({ client, headers }) => client.search({ headers, payload: { query } }),
  });

export const changeClaudePlugin = (prepared: PreparedConnection, change: ClaudePluginChange) =>
  request({
    prepared,
    timeoutMs: 180_000,
    path: (urls) => urls.change(),
    run: ({ client, headers }) => client.change({ headers, payload: change }),
  }).pipe(Effect.map(({ problem }) => problem));
