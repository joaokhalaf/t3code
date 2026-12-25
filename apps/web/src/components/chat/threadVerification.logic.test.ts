import type { ThreadStructure } from "@t3tools/client-runtime/state/models";
import { describe, expect, it } from "vite-plus/test";

import {
  buildVerificationRequest,
  selectVerification,
  verificationCommandStatus,
} from "./threadVerification.logic";

const request = buildVerificationRequest({ tests: true, browser: false, recording: true });
const thread = (value: { turnItems: ReadonlyArray<object>; runs: ReadonlyArray<object> }) =>
  value as unknown as Pick<ThreadStructure, "turnItems" | "runs">;
const command = (id: string, runId: string | null, ordinal: number, exitCode: number) => ({
  type: "command_execution",
  id,
  runId,
  ordinal,
  input: id,
  status: "completed",
  exitCode,
});

describe("thread verification", () => {
  it.each([
    [{ status: "completed", exitCode: 0 }, "passed"],
    [{ status: "completed" }, "unconfirmed"],
    [{ status: "completed", exitCode: 2 }, "failed"],
    [{ status: "completed", exitCode: 0, outputIndicatesFailure: true }, "failed"],
    [{ status: "running", exitCode: 0 }, "running"],
    [{ status: "interrupted", exitCode: 0 }, "interrupted"],
  ] as const)("does not call a command passed without a zero exit code: %o", (item, expected) => {
    expect(verificationCommandStatus(item)).toBe(expected);
  });

  it("keeps only the latest verification's own evidence and says when the thread moved on", () => {
    const turnItems = [
      { type: "user_message", id: "a", runId: "old", ordinal: 0, text: request },
      command("old check", "old", 1, 1),
      { type: "user_message", id: "b", runId: "verify", ordinal: 2, text: request },
      command("npm test", "verify", 3, 0),
      { type: "assistant_message", id: "report", runId: "verify", ordinal: 4, streaming: false },
    ];
    const runs = [
      { id: "old", ordinal: 1, status: "completed" },
      { id: "verify", ordinal: 2, status: "completed" },
    ];
    expect(selectVerification(thread({ turnItems, runs }))).toMatchObject({
      state: "finished",
      outdated: false,
      commands: [{ command: "npm test", status: "passed" }],
      answerId: "report",
    });
    expect(
      selectVerification(
        thread({
          turnItems: [...turnItems, command("later", "edit", 6, 1)],
          runs: [...runs, { id: "edit", ordinal: 3, status: "running" }],
        }),
      ),
    ).toMatchObject({ outdated: true, commands: [{ command: "npm test" }] });
  });

  it("does not give a queued request commands that belong to no run", () => {
    const verification = selectVerification(
      thread({
        turnItems: [
          { type: "user_message", id: "a", runId: null, ordinal: 0, text: request },
          command("unrelated", null, 1, 0),
        ],
        runs: [],
      }),
    );
    expect(verification).toMatchObject({ state: "running", commands: [] });
  });

  it("asks for a recording only with the browser checks", () => {
    expect(request).toContain("Do not record videos.");
    expect(buildVerificationRequest({ tests: true, browser: true, recording: true })).toContain(
      "Record the browser checks",
    );
  });
});
