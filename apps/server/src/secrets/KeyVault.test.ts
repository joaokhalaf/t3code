import * as NodeCrypto from "@effect/platform-node/NodeCrypto";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as KeyVault from "./KeyVault.ts";

const layer = KeyVault.layer.pipe(
  Layer.provideMerge(ServerSecretStore.layer),
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "t3-key-vault-" })),
  Layer.provideMerge(Layer.merge(NodeServices.layer, NodeCrypto.layer)),
);

it.effect("keeps named keys in owner-only files and lists nothing else from the store", () =>
  Effect.gen(function* () {
    const vault = yield* KeyVault.KeyVault;
    const store = yield* ServerSecretStore.ServerSecretStore;
    const fileSystem = yield* FileSystem.FileSystem;
    yield* store.set("session-signing-key", new Uint8Array([1]));
    yield* vault.save({ name: "OPENAI_API_KEY", value: "first" });
    yield* vault.save({ name: "OPENAI_API_KEY", value: "second" });
    yield* vault.save({ name: "GROQ_API_KEY", value: "other" });

    const keys = yield* vault.list;
    assert.deepEqual(
      keys.map(({ name }) => name),
      ["GROQ_API_KEY", "OPENAI_API_KEY"],
    );
    const { file } = keys[1]!;
    assert.equal(yield* fileSystem.readFileString(file), "second");
    assert.equal((yield* fileSystem.stat(file)).mode & 0o777, 0o600);

    yield* vault.remove({ name: "OPENAI_API_KEY" });
    assert.deepEqual(
      (yield* vault.list).map(({ name }) => name),
      ["GROQ_API_KEY"],
    );
    assert.isFalse(yield* fileSystem.exists(file));
  }).pipe(Effect.provide(layer)),
);
