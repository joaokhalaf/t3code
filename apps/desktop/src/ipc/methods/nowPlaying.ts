import { DesktopNowPlayingCommandSchema, DesktopNowPlayingSchema } from "@t3tools/contracts/ipc";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";

import { DesktopNowPlaying } from "../../nowPlaying/DesktopNowPlaying.ts";
import * as IpcChannels from "../channels.ts";
import { makeIpcMethod } from "../DesktopIpc.ts";

export const readNowPlaying = makeIpcMethod({
  channel: IpcChannels.READ_NOW_PLAYING_CHANNEL,
  payload: Schema.Void,
  result: Schema.NullOr(DesktopNowPlayingSchema),
  handler: Effect.fn("desktop.ipc.readNowPlaying")(function* () {
    return yield* (yield* DesktopNowPlaying).read;
  }),
});

export const controlNowPlaying = makeIpcMethod({
  channel: IpcChannels.CONTROL_NOW_PLAYING_CHANNEL,
  payload: DesktopNowPlayingCommandSchema,
  result: Schema.Void,
  handler: Effect.fn("desktop.ipc.controlNowPlaying")(function* (command) {
    yield* (yield* DesktopNowPlaying).send(command);
  }),
});
