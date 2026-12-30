import {
  KeyVaultError,
  KeyVaultName,
  type KeyVaultRemoveInput,
  type KeyVaultSaveInput,
} from "@t3tools/contracts/keyVault";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";

const PREFIX = "vault-";
const SUFFIX = ".bin";
const isName = Schema.is(KeyVaultName);

interface VaultKey {
  readonly name: KeyVaultName;
  /** Owner-only file holding exactly the value, for the agent's own commands. */
  readonly file: string;
}

/** API keys the user saved for agents to use in any thread, until the user removes them. */
export class KeyVault extends Context.Service<
  KeyVault,
  {
    readonly list: Effect.Effect<ReadonlyArray<VaultKey>, KeyVaultError>;
    readonly save: (input: KeyVaultSaveInput) => Effect.Effect<void, KeyVaultError>;
    readonly remove: (input: KeyVaultRemoveInput) => Effect.Effect<void, KeyVaultError>;
  }
>()("t3/secrets/KeyVault") {}

const make = Effect.gen(function* () {
  const store = yield* ServerSecretStore.ServerSecretStore;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const { directory } = store;

  const list: KeyVault["Service"]["list"] =
    directory === undefined
      ? Effect.succeed([])
      : fileSystem.readDirectory(directory).pipe(
          Effect.map((files) =>
            files
              .flatMap((file) => {
                if (!file.startsWith(PREFIX) || !file.endsWith(SUFFIX)) return [];
                const name = file.slice(PREFIX.length, -SUFFIX.length);
                return isName(name) ? [{ name, file: path.join(directory, file) }] : [];
              })
              .sort((a, b) => (a.name < b.name ? -1 : 1)),
          ),
          Effect.mapError((cause) => new KeyVaultError({ operation: "list", cause })),
          Effect.withSpan("KeyVault.list"),
        );

  const save = Effect.fn("KeyVault.save")(function* (input: KeyVaultSaveInput) {
    yield* store
      .set(`${PREFIX}${input.name}`, new TextEncoder().encode(input.value))
      .pipe(Effect.mapError((cause) => new KeyVaultError({ operation: "save", cause })));
  });

  const remove = Effect.fn("KeyVault.remove")(function* (input: KeyVaultRemoveInput) {
    yield* store
      .remove(`${PREFIX}${input.name}`)
      .pipe(Effect.mapError((cause) => new KeyVaultError({ operation: "remove", cause })));
  });

  return KeyVault.of({ list, save, remove });
});

export const layer = Layer.effect(KeyVault, make);
