import { AuthProvidersManageScope } from "@t3tools/contracts/auth";
import { EnvironmentHttpApi } from "@t3tools/contracts/environmentHttp";
import * as Effect from "effect/Effect";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";

import {
  annotateEnvironmentRequest,
  failEnvironmentInternal,
  requireEnvironmentScope,
} from "../auth/http.ts";
import { traceLocalHandlerWork } from "../cloud/traceRelayRequest.ts";
import * as ClaudePlugins from "./ClaudePlugins.ts";

const answer = <A, R>(effect: Effect.Effect<A, ClaudePlugins.ClaudePluginsError, R>) =>
  effect.pipe(
    traceLocalHandlerWork,
    Effect.catch((error) => failEnvironmentInternal("internal_error", error, error.message)),
  );

export const layer = HttpApiBuilder.group(
  EnvironmentHttpApi,
  "claudePlugins",
  Effect.fnUntraced(function* (handlers) {
    const plugins = yield* ClaudePlugins.ClaudePlugins;
    return handlers
      .handle(
        "search",
        Effect.fn("environment.claudePlugins.search")(function* (args) {
          yield* annotateEnvironmentRequest(args.endpoint.identifier);
          yield* requireEnvironmentScope(AuthProvidersManageScope);
          return yield* answer(plugins.search(args.payload.query));
        }),
      )
      .handle(
        "change",
        Effect.fn("environment.claudePlugins.change")(function* (args) {
          yield* annotateEnvironmentRequest(args.endpoint.identifier);
          yield* requireEnvironmentScope(AuthProvidersManageScope);
          return { problem: yield* answer(plugins.change(args.payload)) };
        }),
      );
  }),
);
