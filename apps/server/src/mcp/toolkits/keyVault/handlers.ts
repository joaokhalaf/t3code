import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Effect from "effect/Effect";

import * as KeyVault from "../../../secrets/KeyVault.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { KeyVaultToolkit } from "./tools.ts";

const handlers = {
  // Reads nothing but credentials, so it is held to the bar of a write: no read-only client, and
  // no work a linked environment started below full access.
  key_vault: McpToolAccess.writes(
    () =>
      Effect.gen(function* () {
        const scope = yield* McpInvocationContext.McpInvocationContext;
        yield* McpInvocationContext.requireThreadScope(scope, "This tool");
        const vault = yield* KeyVault.KeyVault;
        const keys = yield* vault.list.pipe(
          Effect.mapError(
            (error) =>
              new OrchestratorMcpFailure({ code: "orchestration_error", message: error.message }),
          ),
        );
        return { keys };
      }),
    { linkedCallers: { refused: "use the API keys saved here" } },
  ),
} satisfies McpToolAccess.Handlers<typeof KeyVaultToolkit.tools>;

export const layer = McpToolAccess.toLayer(KeyVaultToolkit, handlers);
