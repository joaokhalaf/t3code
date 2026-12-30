import { KeyVaultName } from "@t3tools/contracts/keyVault";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as KeyVault from "../../../secrets/KeyVault.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const KeyVaultTool = Tool.make("key_vault", {
  description:
    'List the API keys the user saved for you, by name. Read a `file` only in the command that needs it, e.g. `OPENAI_API_KEY="$(cat <file>)" npm test`. Never print, copy or commit a value.',
  success: Schema.Struct({
    keys: Schema.Array(Schema.Struct({ name: KeyVaultName, file: Schema.String })),
  }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies: [
    McpInvocationContext.McpInvocationContext,
    ThreadManagementService.ThreadManagementService,
    KeyVault.KeyVault,
  ],
})
  .annotate(Tool.Title, "List saved API keys")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const KeyVaultToolkit = Toolkit.make(KeyVaultTool);
