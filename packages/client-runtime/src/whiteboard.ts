import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import type { WhiteboardReference, WhiteboardSaveRequest } from "@t3tools/contracts/whiteboard";
import * as Effect from "effect/Effect";

import * as RemoteEnvironmentAuthorization from "./authorization/service.ts";
import type { PreparedConnection } from "./connection/model.ts";
import * as ManagedRelay from "./relay/managedRelay.ts";
import type {
  makeEnvironmentHttpApiGroupClient,
  makeEnvironmentHttpApiUrlBuilder,
} from "./rpc/http.ts";
import { executeAuthenticatedEnvironmentHttpRequest } from "./state/environmentHttpAuth.ts";

type WhiteboardsClient = Effect.Success<
  ReturnType<typeof makeEnvironmentHttpApiGroupClient<"whiteboards">>
>;

const request = Effect.fn("clientRuntime.whiteboard.request")(function* <A, E>(input: {
  readonly prepared: PreparedConnection;
  readonly timeoutMs?: number;
  readonly path: (
    urls: ReturnType<typeof makeEnvironmentHttpApiUrlBuilder>["whiteboards"],
  ) => string;
  readonly run: (input: {
    readonly client: WhiteboardsClient;
    readonly headers: { readonly authorization?: string; readonly dpop?: string };
  }) => Effect.Effect<A, E>;
}) {
  return yield* executeAuthenticatedEnvironmentHttpRequest({
    group: "whiteboards",
    prepared: input.prepared,
    signer: yield* Effect.serviceOption(ManagedRelay.ManagedRelayDpopSigner),
    remoteAuthorization: yield* Effect.serviceOption(
      RemoteEnvironmentAuthorization.RemoteEnvironmentAuthorization,
    ),
    method: "POST",
    url: input.path,
    timeoutMs: input.timeoutMs ?? 30_000,
    request: input.run,
  });
});

export const listWhiteboards = (prepared: PreparedConnection, projectId: ProjectId) =>
  request({
    prepared,
    path: (urls) => urls.list(),
    run: ({ client, headers }) => client.list({ headers, payload: { projectId } }),
  }).pipe(Effect.map(({ boards }) => boards));

export const readWhiteboard = (prepared: PreparedConnection, reference: WhiteboardReference) =>
  request({
    prepared,
    path: (urls) => urls.read(),
    run: ({ client, headers }) => client.read({ headers, payload: reference }),
  }).pipe(Effect.map(({ board }) => board));

export const saveWhiteboard = (prepared: PreparedConnection, board: WhiteboardSaveRequest) =>
  request({
    prepared,
    // A board with pictures can take a while over a tunnel.
    timeoutMs: 120_000,
    path: (urls) => urls.save(),
    run: ({ client, headers }) => client.save({ headers, payload: board }),
  });

export const removeWhiteboard = (prepared: PreparedConnection, reference: WhiteboardReference) =>
  request({
    prepared,
    path: (urls) => urls.remove(),
    run: ({ client, headers }) => client.remove({ headers, payload: reference }),
  });
