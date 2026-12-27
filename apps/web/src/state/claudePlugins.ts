import { searchClaudePlugins } from "@t3tools/client-runtime/claude-plugins";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Atom from "effect/reactivity/Atom";

import { inEnvironmentSpeechRuntime as inEnvironmentRuntime } from "../speech/runEnvironmentSpeech";
import { environmentSession } from "./session";

/** The installed Claude plugins and the catalog's matches for `query`. */
export const claudePluginsAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.family((query: string) =>
    Atom.make((get) =>
      Option.match(get(environmentSession.preparedConnectionValueAtom(environmentId)), {
        onNone: () => Effect.never,
        onSome: (prepared) => inEnvironmentRuntime(searchClaudePlugins(prepared, query)),
      }),
    ).pipe(Atom.withLabel(`claude-plugins:${environmentId}:${query}`)),
  ),
);
