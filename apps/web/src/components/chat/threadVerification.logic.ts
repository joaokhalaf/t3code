import type {
  OrchestrationV2RunStatus,
  OrchestrationV2ThreadProjection,
} from "@t3tools/contracts/orchestrationV2";
import type { ThreadStructure } from "@t3tools/client-runtime/state/models";

// Found again in the thread's history, so changing it hides earlier reports.
const REQUEST_HEADING = "## Verify changes\n";

export interface VerificationOptions {
  readonly tests: boolean;
  readonly browser: boolean;
  readonly recording: boolean;
}

export function buildVerificationRequest(options: VerificationOptions): string {
  return (
    REQUEST_HEADING +
    [
      "Verify the current changes in this thread. Do not change the implementation; report problems instead of fixing them.",
      options.tests
        ? "Run the existing tests and static checks that cover the changes."
        : "Do not run command-line tests or static checks.",
      options.browser
        ? "Check the changed user flows in the available browser. Capture only important states and failures."
        : "Do not start browser checks or capture screenshots.",
      options.browser && options.recording
        ? "Record the browser checks if recording is available."
        : "Do not record videos.",
      "Do it yourself, without subagents. End with a short report in my language: commands, exit codes, results, what was covered and what was not. Link screenshots and recordings in Markdown. Never call an unchecked flow passed.",
    ].join("\n")
  );
}

export type VerificationCommandStatus =
  | "passed"
  | "failed"
  | "running"
  | "interrupted"
  | "unconfirmed";

/** Finishing is not passing: only a reported exit code of zero is. */
export function verificationCommandStatus(item: {
  readonly status: string;
  readonly exitCode?: number | undefined;
  readonly outputIndicatesFailure?: boolean | undefined;
}): VerificationCommandStatus {
  if (
    item.status === "failed" ||
    item.outputIndicatesFailure ||
    (item.exitCode !== undefined && item.exitCode !== 0)
  )
    return "failed";
  if (item.status === "cancelled" || item.status === "interrupted") return "interrupted";
  if (item.status !== "completed") return "running";
  return item.exitCode === 0 ? "passed" : "unconfirmed";
}

const ACTIVE_RUN_STATUSES: ReadonlySet<OrchestrationV2RunStatus> = new Set([
  "preparing",
  "queued",
  "starting",
  "running",
  "waiting",
]);

/** The latest requested verification, with only the evidence its own run left. */
export function selectVerification(
  projection: Pick<ThreadStructure, "turnItems" | "runs"> | null | undefined,
) {
  const request = projection?.turnItems.findLast(
    (item) => item.type === "user_message" && item.text.startsWith(REQUEST_HEADING),
  );
  if (!projection || !request) return null;
  const run = projection.runs.find((candidate) => candidate.id === request.runId);
  const items =
    request.runId === null
      ? []
      : projection.turnItems.filter(
          (item) => item.runId === request.runId && item.ordinal > request.ordinal,
        );
  const answers = items.filter((item) => item.type === "assistant_message");
  return {
    /** A request without a run yet is still waiting to start. */
    state:
      run === undefined || ACTIVE_RUN_STATUSES.has(run.status)
        ? ("running" as const)
        : run.status === "completed"
          ? ("finished" as const)
          : run.status === "failed"
            ? ("failed" as const)
            : ("interrupted" as const),
    /** The thread took another turn since, so its files may have changed. */
    outdated:
      run !== undefined && projection.runs.some((candidate) => candidate.ordinal > run.ordinal),
    commands: items
      .filter((item) => item.type === "command_execution")
      .map((item) => ({
        id: item.id,
        command: item.input,
        exitCode: item.exitCode ?? null,
        status: verificationCommandStatus(item),
      })),
    answerId:
      (answers.findLast((item) => item.phase === "final_answer") ?? answers.at(-1))?.id ?? null,
  };
}

export function verificationAnswer(
  projection: Pick<OrchestrationV2ThreadProjection, "turnItems"> | null | undefined,
  answerId: string | null,
) {
  const item = projection?.turnItems.find((candidate) => candidate.id === answerId);
  return item?.type === "assistant_message" ? item : null;
}
