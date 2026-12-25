import "~/index.css";

import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import { EnvironmentId, ThreadId } from "@t3tools/contracts/baseSchemas";
import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { Dialog, DialogPopup } from "../ui/dialog";
import { VerificationDialogContent } from "./ThreadDetailsVerification";
import { buildVerificationRequest } from "./threadVerification.logic";

const threadRef = {
  environmentId: EnvironmentId.make("local"),
  threadId: ThreadId.make("thread"),
};

it("asks for the chosen checks, and lets a failed request be sent again", async () => {
  const onRequest = vi
    .fn<(text: string) => Promise<void>>()
    .mockRejectedValueOnce(new Error("Offline"))
    .mockResolvedValue(undefined);
  await using screen = await render(
    <Dialog open>
      <DialogPopup>
        <VerificationDialogContent
          threadRef={threadRef}
          cwd="/work/app"
          busy={false}
          onRequest={onRequest}
          projection={null}
        />
      </DialogPopup>
    </Dialog>,
  );
  const record = screen.getByRole("checkbox", { name: "Record the browser" });
  await expect.element(record).toHaveAttribute("aria-disabled", "true");
  await userEvent.click(screen.getByRole("checkbox", { name: "Browser checks" }));
  await userEvent.click(record);
  const run = screen.getByRole("button", { name: "Run verification" });
  await userEvent.click(run);
  await expect.element(screen.getByRole("alert")).toHaveTextContent("Offline");
  await userEvent.click(run);
  await expect.poll(() => onRequest.mock.calls.length).toBe(2);
  expect(onRequest).toHaveBeenLastCalledWith(
    buildVerificationRequest({ tests: true, browser: true, recording: true }),
  );
});

it("shows failures and never calls an unreported result passed", async () => {
  const command = { type: "command_execution", runId: "run", status: "completed" };
  const projection = {
    runs: [{ id: "run", ordinal: 1, status: "completed" }],
    turnItems: [
      {
        type: "user_message",
        id: "request",
        runId: "run",
        ordinal: 0,
        text: buildVerificationRequest({ tests: true, browser: false, recording: false }),
      },
      { ...command, id: "a", ordinal: 1, input: "npm test", exitCode: 1 },
      { ...command, id: "b", ordinal: 2, input: "npm run lint" },
      {
        type: "assistant_message",
        id: "answer",
        runId: "run",
        ordinal: 3,
        text: "One test fails.",
        streaming: false,
      },
    ],
  } as unknown as OrchestrationV2ThreadProjection;
  await using screen = await render(
    <Dialog open>
      <DialogPopup>
        <VerificationDialogContent
          threadRef={threadRef}
          cwd={null}
          busy={false}
          onRequest={undefined}
          projection={projection}
        />
      </DialogPopup>
    </Dialog>,
  );
  await expect.element(screen.getByText("Failed (1)")).toBeVisible();
  await expect.element(screen.getByText("No exit code")).toBeVisible();
  await expect.element(screen.getByText("One test fails.")).toBeVisible();
  await expect.element(screen.getByRole("button", { name: "Run verification" })).toBeDisabled();
});
