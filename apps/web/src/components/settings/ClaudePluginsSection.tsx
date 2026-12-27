import { changeClaudePlugin } from "@t3tools/client-runtime/claude-plugins";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  AvailableClaudePlugin,
  ClaudePluginChange,
  InstalledClaudePlugin,
} from "@t3tools/contracts/claudePlugins";
import { T, useGT, useMessages } from "gt-react";
import { SearchIcon, Trash2Icon } from "lucide-react";
import { useState } from "react";

import { useFormattingLocale } from "../../i18n/I18nProvider";
import { runEnvironmentSpeech as runEnvironmentRequest } from "../../speech/runEnvironmentSpeech";
import { claudePluginsAtom } from "../../state/claudePlugins";
import { useDebouncedValue } from "../../state/queries";
import { useEnvironmentQuery } from "../../state/query";
import { readPreparedConnection } from "../../state/session";
import { Button } from "../ui/button";
import { InputGroup, InputGroupAddon, InputGroupInput } from "../ui/input-group";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { Spinner } from "../ui/spinner";
import { Switch } from "../ui/switch";
import { toastManager } from "../ui/toast";
import { SettingsRow, SettingsSection } from "./settingsLayout";

const SEARCH_DEBOUNCE_MS = 250;

type ChangePlugin = (change: ClaudePluginChange, name: string) => void;

/** Settings → Tools: Claude Code's plugins, installed for the account Claude runs with. */
export function ClaudePluginsSection({ environmentId }: { readonly environmentId: EnvironmentId }) {
  const gt = useGT();
  const m = useMessages();
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);
  const plugins = useEnvironmentQuery(claudePluginsAtom(environmentId)(query));
  const [shown, setShown] = useState(plugins.data);
  if (plugins.data !== null && plugins.data !== shown) setShown(plugins.data);
  const [busy, setBusy] = useState<ReadonlyMap<string, ClaudePluginChange["action"]>>(new Map());

  const change: ChangePlugin = async ({ id, action }, name) => {
    const prepared = readPreparedConnection(environmentId);
    if (prepared === null) return;
    setBusy((current) => new Map(current).set(id, action));
    const problem = await runEnvironmentRequest(changeClaudePlugin(prepared, { id, action })).catch(
      (error: unknown) => thrownErrorMessage(error, m) ?? gt`The environment request failed.`,
    );
    setBusy((current) => new Map([...current].filter(([other]) => other !== id)));
    plugins.refresh();
    if (problem !== null) {
      toastManager.add({
        type: "error",
        title: gt`Couldn't change ${{ plugin: name }}`,
        description: problem,
      });
    } else if (action === "install") {
      toastManager.add({
        type: "success",
        title: gt`Installed ${{ plugin: name }}`,
        description: gt`New Claude threads can use it.`,
      });
    }
  };

  return (
    <SettingsSection
      id="claude-plugins"
      title={gt`Claude plugins`}
      description={
        <T>Plugins run code on this environment with your access. Install only ones you trust.</T>
      }
      headerAction={
        <InputGroup className="w-56">
          <InputGroupAddon>
            <SearchIcon aria-hidden />
          </InputGroupAddon>
          <InputGroupInput
            type="search"
            size="sm"
            aria-label={gt`Search plugins`}
            placeholder={gt`Search plugins`}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </InputGroup>
      }
    >
      {plugins.error !== null ? (
        <SettingsRow
          title={<T>Couldn't read the plugins</T>}
          description={<span role="alert">{plugins.error}</span>}
          control={
            <Button variant="outline" size="sm" onClick={plugins.refresh}>
              <T>Try again</T>
            </Button>
          }
        />
      ) : shown === null ? (
        <SettingsRow
          title={
            <span className="inline-flex items-center gap-2">
              <Spinner size="sm" tone="muted" />
              <T>Reading the plugins…</T>
            </span>
          }
          role="status"
          aria-busy="true"
        />
      ) : shown.installed.length + shown.available.length === 0 ? (
        <SettingsRow title={<T>No plugins found</T>} />
      ) : (
        <>
          {shown.installed.map((plugin) => (
            <InstalledPluginRow
              key={plugin.id}
              plugin={plugin}
              pending={busy.get(plugin.id)}
              onChange={change}
            />
          ))}
          <AvailablePlugins
            plugins={shown.available}
            total={shown.total}
            busy={busy}
            onChange={change}
          />
        </>
      )}
    </SettingsSection>
  );
}

function InstalledPluginRow({
  plugin,
  pending,
  onChange,
}: {
  readonly plugin: InstalledClaudePlugin;
  readonly pending: ClaudePluginChange["action"] | undefined;
  readonly onChange: ChangePlugin;
}) {
  const gt = useGT();
  const { id, name, description, version, enabled } = plugin;
  return (
    <SettingsRow
      title={
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="truncate">{name}</span>
          {version === null ? null : (
            <span className="text-xs font-normal text-muted-foreground">{version}</span>
          )}
        </span>
      }
      description={
        <span className="line-clamp-2">{description || id.slice(id.indexOf("@") + 1)}</span>
      }
      control={
        <div className="flex items-center gap-2">
          {pending ? <Spinner size="sm" tone="muted" /> : null}
          <SharedTooltipTrigger
            render={
              <Button
                variant="ghost"
                size="icon-sm"
                disabled={pending !== undefined}
                aria-label={gt`Uninstall ${{ plugin: name }}`}
                onClick={() => onChange({ id, action: "uninstall" }, name)}
              />
            }
            label={gt`Uninstall`}
          >
            <Trash2Icon aria-hidden />
          </SharedTooltipTrigger>
          <Switch
            checked={pending === "enable" ? true : pending === "disable" ? false : enabled}
            disabled={pending !== undefined}
            aria-label={gt`Use ${{ plugin: name }}`}
            onCheckedChange={(on) => onChange({ id, action: on ? "enable" : "disable" }, name)}
          />
        </div>
      }
    />
  );
}

function AvailablePlugins({
  plugins,
  total,
  busy,
  onChange,
}: {
  readonly plugins: ReadonlyArray<AvailableClaudePlugin>;
  readonly total: number;
  readonly busy: ReadonlyMap<string, ClaudePluginChange["action"]>;
  readonly onChange: ChangePlugin;
}) {
  const gt = useGT();
  const locale = useFormattingLocale();
  const compact = new Intl.NumberFormat(locale, { notation: "compact" });
  return (
    <>
      {plugins.map(({ id, name, description, marketplace, installs }) => (
        <SettingsRow
          key={id}
          title={
            <span className="flex min-w-0 items-baseline gap-2">
              <span className="truncate">{name}</span>
              <span className="shrink-0 text-xs font-normal text-muted-foreground">
                {installs === null
                  ? marketplace
                  : `${marketplace} · ${gt`${{ installs: compact.format(installs) }} installs`}`}
              </span>
            </span>
          }
          description={<span className="line-clamp-2">{description}</span>}
          control={
            <Button
              variant="outline"
              size="sm"
              disabled={busy.has(id)}
              aria-label={gt`Install ${{ name }}`}
              onClick={() => onChange({ id, action: "install" }, name)}
            >
              {busy.has(id) ? <Spinner size="sm" /> : null}
              <T>Install</T>
            </Button>
          }
        />
      ))}
      {total > plugins.length ? (
        <p className="px-4 py-2 text-xs text-muted-foreground">
          {gt`${{ count: new Intl.NumberFormat(locale).format(total) }} plugins in the catalog. Search to find the others.`}
        </p>
      ) : null}
    </>
  );
}
