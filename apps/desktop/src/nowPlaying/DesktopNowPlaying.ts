/**
 * DesktopNowPlaying - what the operating system says is playing, and its transport controls.
 * The reader process starts with the first read and stops soon after the last one, so a hidden
 * player costs nothing and a reloaded window leaves nothing behind.
 */
import {
  DesktopNowPlayingSchema,
  type DesktopNowPlaying as NowPlaying,
  type DesktopNowPlayingCommand,
} from "@t3tools/contracts/ipc";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { windowsPowerShellPath } from "@t3tools/shared/windowsSystem";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Queue from "effect/Queue";
import * as RcRef from "effect/RcRef";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as ChildProcess from "effect/process/ChildProcess";
import * as ChildProcessSpawner from "effect/process/ChildProcessSpawner";

import { windowsMediaScript } from "./windowsMediaScript.ts";

export class DesktopNowPlaying extends Context.Service<
  DesktopNowPlaying,
  {
    readonly read: Effect.Effect<NowPlaying | null>;
    readonly send: (command: DesktopNowPlayingCommand) => Effect.Effect<void>;
  }
>()("@t3tools/desktop/nowPlaying/DesktopNowPlaying") {}

const decodeLine = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.NullOr(DesktopNowPlayingSchema)),
);

const make = Effect.gen(function* () {
  const platform = yield* HostProcess.Platform;
  if (platform !== "win32") {
    return DesktopNowPlaying.of({
      read: Effect.succeed(null),
      send: Effect.fn("DesktopNowPlaying.send")(() => Effect.void),
    });
  }
  const env = yield* HostProcess.Environment;
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;

  const reader = yield* RcRef.make({
    idleTimeToLive: "10 seconds",
    acquire: Effect.gen(function* () {
      const latest = yield* Ref.make<NowPlaying | null>(null);
      const commands = yield* Queue.unbounded<DesktopNowPlayingCommand>();
      const child = yield* spawner.spawn(
        ChildProcess.make(
          windowsPowerShellPath(env),
          ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", windowsMediaScript],
          {
            stdin: Stream.fromQueue(commands).pipe(
              Stream.map((command) => `${command}\n`),
              Stream.encodeText,
            ),
            stderr: "ignore",
            forceKillAfter: "1 second",
          },
        ),
      );
      yield* child.stdout.pipe(
        Stream.decodeText(),
        Stream.splitLines,
        Stream.runForEach((line) =>
          decodeLine(line).pipe(
            Effect.flatMap((track) => Ref.set(latest, track)),
            Effect.catchTags({
              SchemaError: (error) => Effect.logWarning("Could not read the media session.", error),
            }),
          ),
        ),
        Effect.catchTags({
          PlatformError: (error) => Effect.logWarning("The media reader stopped.", error),
        }),
        // A reader that died must not leave its last track on screen.
        Effect.ensuring(Ref.set(latest, null)),
        Effect.forkScoped,
      );
      return { latest, commands };
    }),
  });

  return DesktopNowPlaying.of({
    read: RcRef.get(reader).pipe(
      Effect.flatMap(({ latest }) => Ref.get(latest)),
      Effect.scoped,
      Effect.catchTags({
        PlatformError: (error) =>
          Effect.logWarning("Could not start the media reader.", error).pipe(Effect.as(null)),
      }),
      Effect.withSpan("DesktopNowPlaying.read"),
    ),
    send: Effect.fn("DesktopNowPlaying.send")(
      function* (command: DesktopNowPlayingCommand) {
        const { commands } = yield* RcRef.get(reader);
        yield* Queue.offer(commands, command);
      },
      Effect.scoped,
      Effect.catchTags({
        PlatformError: (error) => Effect.logWarning("Could not control the media session.", error),
      }),
    ),
  });
});

export const layer = Layer.effect(DesktopNowPlaying, make);
