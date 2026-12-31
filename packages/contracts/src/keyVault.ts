import * as Schema from "effect/Schema";

import { TrimmedNonEmptyString } from "./baseSchemas.ts";

/** Uppercase only, so two names never share a file on a case-insensitive disk. */
export const KeyVaultName = Schema.String.check(
  Schema.isMaxLength(64),
  Schema.isPattern(/^[A-Z_][A-Z0-9_]*$/),
);
export type KeyVaultName = typeof KeyVaultName.Type;

/** Names only: a saved value never goes back to a client. */
export const KeyVaultListResult = Schema.Struct({ names: Schema.Array(KeyVaultName) });
export type KeyVaultListResult = typeof KeyVaultListResult.Type;

/** Replaces the value when the name is already saved. */
export const KeyVaultSaveInput = Schema.Struct({
  name: KeyVaultName,
  value: TrimmedNonEmptyString.check(Schema.isMaxLength(4096)),
});
export type KeyVaultSaveInput = typeof KeyVaultSaveInput.Type;

export const KeyVaultRemoveInput = Schema.Struct({ name: KeyVaultName });
export type KeyVaultRemoveInput = typeof KeyVaultRemoveInput.Type;

const KEY_VAULT_FAILURE_MESSAGES = {
  list: "Could not read the saved keys.",
  save: "Could not save the key.",
  remove: "Could not remove the key.",
} as const;

export class KeyVaultError extends Schema.TaggedError<KeyVaultError>()("KeyVaultError", {
  operation: Schema.Literals(["list", "save", "remove"]),
  cause: Schema.optionalKey(Schema.Defect()),
}) {
  override get message(): string {
    return KEY_VAULT_FAILURE_MESSAGES[this.operation];
  }
}
