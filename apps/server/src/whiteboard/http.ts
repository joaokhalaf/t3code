import { AuthOrchestrationOperateScope, AuthOrchestrationReadScope } from "@t3tools/contracts/auth";
import {
  EnvironmentHttpApi,
  EnvironmentWhiteboardBodyLimit,
} from "@t3tools/contracts/environmentHttp";
import { WHITEBOARD_MAX_BODY_BYTES } from "@t3tools/contracts/whiteboard";
import * as ByteSize from "effect/ByteSize";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as HttpServerRequest from "effect/http/HttpServerRequest";
import * as HttpApiBuilder from "effect/http-api/HttpApiBuilder";

import {
  annotateEnvironmentRequest,
  failEnvironmentInternal,
  requireEnvironmentScope,
} from "../auth/http.ts";
import { traceLocalHandlerWork } from "../cloud/traceRelayRequest.ts";
import * as Whiteboards from "./Whiteboards.ts";

const layerBodyLimit = Layer.succeed(EnvironmentWhiteboardBodyLimit, (effect) =>
  Effect.provideService(
    effect,
    HttpServerRequest.MaxBodySize,
    ByteSize.bytes(WHITEBOARD_MAX_BODY_BYTES),
  ),
);

const answer = <A, R>(effect: Effect.Effect<A, Whiteboards.WhiteboardStoreError, R>) =>
  effect.pipe(
    traceLocalHandlerWork,
    Effect.catch((cause) => failEnvironmentInternal("internal_error", cause)),
  );

export const layer = HttpApiBuilder.group(
  EnvironmentHttpApi,
  "whiteboards",
  Effect.fnUntraced(function* (handlers) {
    const whiteboards = yield* Whiteboards.Whiteboards;
    return handlers
      .handle(
        "list",
        Effect.fn("environment.whiteboards.list")(function* (args) {
          yield* annotateEnvironmentRequest(args.endpoint.identifier);
          yield* requireEnvironmentScope(AuthOrchestrationReadScope);
          const boards = yield* answer(whiteboards.list(args.payload.projectId));
          return { boards };
        }),
      )
      .handle(
        "read",
        Effect.fn("environment.whiteboards.read")(function* (args) {
          yield* annotateEnvironmentRequest(args.endpoint.identifier);
          yield* requireEnvironmentScope(AuthOrchestrationReadScope);
          const board = yield* answer(whiteboards.read(args.payload));
          return { board };
        }),
      )
      .handle(
        "save",
        Effect.fn("environment.whiteboards.save")(function* (args) {
          yield* annotateEnvironmentRequest(args.endpoint.identifier);
          yield* requireEnvironmentScope(AuthOrchestrationOperateScope);
          return yield* answer(whiteboards.save(args.payload));
        }),
      )
      .handle(
        "remove",
        Effect.fn("environment.whiteboards.remove")(function* (args) {
          yield* annotateEnvironmentRequest(args.endpoint.identifier);
          yield* requireEnvironmentScope(AuthOrchestrationOperateScope);
          yield* answer(whiteboards.remove(args.payload));
        }),
      );
  }),
).pipe(Layer.provide(layerBodyLimit));
