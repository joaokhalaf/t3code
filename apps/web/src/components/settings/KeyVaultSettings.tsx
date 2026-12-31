import { useAtomValue } from "@effect/atom-react";
import { isAtomCommandInterrupted } from "@t3tools/client-runtime/state/runtime";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import { KeyVaultName } from "@t3tools/contracts/keyVault";
import * as Schema from "effect/Schema";
import { T, useGT, Var } from "gt-react";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { useEnvironmentQuery } from "~/state/query";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { SecretInput } from "./SecretInput";
import { SettingsRow, SettingsSection } from "./settingsLayout";
import { useSearchableSetting } from "./settingsSearch";

const EXAMPLE_NAME = "OPENAI_API_KEY";
const isKeyVaultName = Schema.is(KeyVaultName);

type OpenDialog =
  | { readonly mode: "add" }
  | { readonly mode: "replace" | "remove"; readonly name: KeyVaultName };

/** The API keys agents on this environment may use, by name. Values never come back here. */
export function KeyVaultSettings({
  environmentId,
  environmentLabel,
  projectScoped,
}: {
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
  readonly projectScoped: boolean;
}) {
  const gt = useGT();
  const setting = useSearchableSetting();
  const canManage = useAtomValue(serverEnvironment.saveVaultKey.permissionAtom(environmentId));
  const { data, error, refresh } = useEnvironmentQuery(
    serverEnvironment.keyVault({ environmentId, input: {} }),
  );
  const [dialog, setDialog] = useState<OpenDialog | null>(null);
  const editable = canManage && !projectScoped && data !== null;
  const close = () => setDialog(null);
  const done = () => {
    refresh();
    close();
  };
  return (
    <>
      <SettingsSection
        {...setting("key-vault")}
        headerAction={
          editable ? (
            <Button size="xs" variant="outline" onClick={() => setDialog({ mode: "add" })}>
              <PlusIcon className="size-3" aria-hidden />
              <T>Add key</T>
            </Button>
          ) : null
        }
      >
        {projectScoped ? (
          <p className="px-4 pt-3 text-xs text-muted-foreground">
            <T>Environment-wide setting. Select All projects to change it.</T>
          </p>
        ) : null}
        {error !== null ? (
          <SettingsRow title={<span className="text-destructive">{error}</span>} />
        ) : null}
        {data?.names.length === 0 ? (
          <SettingsRow
            title={gt`No API keys saved.`}
            description={gt`Save a key once and agents can use it by name in any thread.`}
          />
        ) : null}
        {data?.names.map((name) => (
          <SettingsRow
            key={name}
            title={<span className="font-mono wrap-anywhere">{name}</span>}
            control={
              editable ? (
                <div className="flex items-center gap-1">
                  <Button
                    size="xs"
                    variant="ghost"
                    aria-label={gt`Replace ${{ name }}`}
                    onClick={() => setDialog({ mode: "replace", name })}
                  >
                    <T>Replace</T>
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    aria-label={gt`Remove ${{ name }}`}
                    onClick={() => setDialog({ mode: "remove", name })}
                  >
                    <T>Remove</T>
                  </Button>
                </div>
              ) : null
            }
          />
        ))}
      </SettingsSection>
      {dialog === null || !editable ? null : dialog.mode === "remove" ? (
        <RemoveKeyDialog
          environmentId={environmentId}
          name={dialog.name}
          onClose={close}
          onRemoved={done}
        />
      ) : (
        <SaveKeyDialog
          environmentId={environmentId}
          environmentLabel={environmentLabel}
          savedNames={data.names}
          onClose={close}
          onSaved={done}
          {...(dialog.mode === "replace" ? { replacing: dialog.name } : {})}
        />
      )}
    </>
  );
}

function SaveKeyDialog({
  environmentId,
  environmentLabel,
  savedNames,
  replacing,
  onClose,
  onSaved,
}: {
  readonly environmentId: EnvironmentId;
  readonly environmentLabel: string;
  readonly savedNames: ReadonlyArray<string>;
  readonly replacing?: KeyVaultName;
  readonly onClose: () => void;
  readonly onSaved: () => void;
}) {
  const gt = useGT();
  const save = useAtomCommand(serverEnvironment.saveVaultKey, {
    label: "save vault key",
    // Failure causes can contain the key.
    reportFailure: false,
    reportDefect: false,
  });
  const [name, setName] = useState<string>(replacing ?? "");
  const [value, setValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const nameError =
    name === "" || replacing !== undefined
      ? null
      : !isKeyVaultName(name)
        ? gt`Use letters, numbers and underscores, starting with a letter.`
        : savedNames.includes(name)
          ? gt`A key with this name is already saved.`
          : null;
  const ready = isKeyVaultName(name) && nameError === null && value.trim() !== "" && !saving;
  const submit = async () => {
    if (!ready) return;
    setSaving(true);
    setFailed(false);
    const result = await save({ environmentId, input: { name, value } });
    setSaving(false);
    if (result._tag === "Success") onSaved();
    else if (!isAtomCommandInterrupted(result)) setFailed(true);
  };
  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !saving) onClose();
      }}
    >
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>
            {replacing === undefined ? gt`Add API key` : gt`Replace ${{ name: replacing }}`}
          </DialogTitle>
          <DialogDescription>
            <T>
              Agents on <Var>{environmentLabel}</Var> can use it in any thread. It is saved
              unencrypted in a file only your user account can read.
            </T>
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <form
            id="key-vault-form"
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            {replacing === undefined ? (
              <div className="grid gap-1.5">
                <Label htmlFor="key-vault-name">
                  <T>Name</T>
                </Label>
                <Input
                  id="key-vault-name"
                  placeholder={EXAMPLE_NAME}
                  value={name}
                  onChange={(event) =>
                    setName(event.target.value.toUpperCase().replace(/[\s-]/g, "_"))
                  }
                  maxLength={64}
                  autoComplete="off"
                  spellCheck={false}
                  disabled={saving}
                  aria-invalid={nameError !== null}
                  aria-describedby={nameError === null ? undefined : "key-vault-name-error"}
                  autoFocus
                />
                {nameError === null ? null : (
                  <p id="key-vault-name-error" role="alert" className="text-xs text-destructive">
                    {nameError}
                  </p>
                )}
              </div>
            ) : null}
            <div className="grid gap-1.5">
              <Label htmlFor="key-vault-value">
                <T>API key</T>
              </Label>
              <SecretInput
                id="key-vault-value"
                placeholder={gt`Enter API key`}
                value={value}
                onChange={(event) => setValue(event.target.value)}
                maxLength={4096}
                disabled={saving}
                autoFocus={replacing !== undefined}
              />
            </div>
            {failed ? (
              <p role="alert" className="text-sm text-destructive">
                <T>Could not save the key. Try again.</T>
              </p>
            ) : null}
          </form>
        </DialogPanel>
        <DialogFooter variant="bare">
          <Button variant="outline" disabled={saving} onClick={onClose}>
            <T>Cancel</T>
          </Button>
          <Button type="submit" form="key-vault-form" disabled={!ready}>
            <T>Save key</T>
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function RemoveKeyDialog({
  environmentId,
  name,
  onClose,
  onRemoved,
}: {
  readonly environmentId: EnvironmentId;
  readonly name: KeyVaultName;
  readonly onClose: () => void;
  readonly onRemoved: () => void;
}) {
  const remove = useAtomCommand(serverEnvironment.removeVaultKey, { reportFailure: false });
  const [removing, setRemoving] = useState(false);
  const [failed, setFailed] = useState(false);
  const confirm = async () => {
    setRemoving(true);
    setFailed(false);
    const result = await remove({ environmentId, input: { name } });
    setRemoving(false);
    if (result._tag === "Success") onRemoved();
    else if (!isAtomCommandInterrupted(result)) setFailed(true);
  };
  return (
    <AlertDialog
      open
      onOpenChange={(next) => {
        if (!next && !removing) onClose();
      }}
    >
      <AlertDialogPopup>
        <AlertDialogHeader>
          <AlertDialogTitle>
            <T>
              Remove <Var>{name}</Var>?
            </T>
          </AlertDialogTitle>
          <AlertDialogDescription>
            <T>Agents can no longer use it. The key still works at its provider.</T>
          </AlertDialogDescription>
          {failed ? (
            <p role="alert" className="text-sm text-destructive">
              <T>Could not remove the key. Try again.</T>
            </p>
          ) : null}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogClose disabled={removing} render={<Button variant="outline" />}>
            <T>Cancel</T>
          </AlertDialogClose>
          <Button variant="destructive" disabled={removing} onClick={() => void confirm()}>
            <T>Remove key</T>
          </Button>
        </AlertDialogFooter>
      </AlertDialogPopup>
    </AlertDialog>
  );
}
