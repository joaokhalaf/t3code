import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { OrchestrationV2ThreadProjection } from "@t3tools/contracts/orchestrationV2";
import { T, plural, part, useGT } from "gt-react";
import { ClipboardCheckIcon } from "lucide-react";
import { useState } from "react";

import { useQuietThreadProjection, useThreadProjection } from "../../state/entities";
import ChatMarkdown from "../ChatMarkdown";
import { Button } from "../ui/button";
import { Checkbox } from "../ui/checkbox";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Label } from "../ui/label";
import { Spinner } from "../ui/spinner";
import { ThreadDetailsControl } from "./ThreadDetailsControl";
import {
  THREAD_DETAILS_PANEL_ICON_CLASS,
  THREAD_DETAILS_PANEL_LABEL_CLASS,
} from "./threadDetailsPanelStyles";
import {
  buildVerificationRequest,
  selectVerification,
  verificationAnswer,
} from "./threadVerification.logic";
import { cn } from "../../lib/utils";

interface ThreadDetailsVerificationProps {
  readonly threadRef: ScopedThreadRef;
  readonly cwd: string | null;
  /** The agent is working, so a request would only wait in the queue. */
  readonly busy: boolean;
  /** Absent when this connection may only read the thread. */
  readonly onRequest: ((text: string) => Promise<void>) | undefined;
}

export function ThreadDetailsVerification(props: ThreadDetailsVerificationProps) {
  const gt = useGT();
  const [open, setOpen] = useState(false);
  const verification = selectVerification(useQuietThreadProjection(props.threadRef)?.projection);
  const failed =
    verification?.commands.filter((command) => command.status === "failed").length ?? 0;
  return (
    <>
      <ThreadDetailsControl size="xs" variant="ghost" onClick={() => setOpen(true)}>
        {verification?.state === "running" ? (
          <Spinner aria-hidden tone="muted" className="shrink-0" />
        ) : (
          <ClipboardCheckIcon className={THREAD_DETAILS_PANEL_ICON_CLASS} aria-hidden />
        )}
        <span className={cn("min-w-0 flex-1 truncate", THREAD_DETAILS_PANEL_LABEL_CLASS)}>
          {verification?.state === "running" ? <T>Verifying changes</T> : <T>Verify changes</T>}
        </span>
        {failed > 0 && verification?.outdated === false ? (
          <span className="shrink-0 text-xs text-destructive tabular-nums">
            {gt`${plural(
              { count: failed },
              {
                one: part`${{ count: failed }} failed`,
                other: part`${{ count: failed }} failed`,
              },
            )}`}
          </span>
        ) : null}
      </ThreadDetailsControl>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogPopup className="sm:max-w-2xl">
          <ConnectedVerificationDialogContent {...props} />
        </DialogPopup>
      </Dialog>
    </>
  );
}

function ConnectedVerificationDialogContent(props: ThreadDetailsVerificationProps) {
  const thread = useThreadProjection(props.threadRef);
  return <VerificationDialogContent {...props} projection={thread?.projection ?? null} />;
}

export function VerificationDialogContent({
  threadRef,
  cwd,
  busy,
  onRequest,
  projection,
}: ThreadDetailsVerificationProps & {
  readonly projection: Pick<OrchestrationV2ThreadProjection, "turnItems" | "runs"> | null;
}) {
  const gt = useGT();
  const [tests, setTests] = useState(true);
  const [browser, setBrowser] = useState(false);
  const [recording, setRecording] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const verification = selectVerification(projection);
  const answer = verificationAnswer(projection, verification?.answerId ?? null);
  const running = verification?.state === "running";
  const waits = busy || running;

  const request = async () => {
    if (!onRequest) return;
    setSending(true);
    setError(null);
    try {
      await onRequest(buildVerificationRequest({ tests, browser, recording }));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : gt`Could not request the verification.`);
    }
    setSending(false);
  };

  const stateLabel = {
    running: gt`Running`,
    finished: gt`Finished`,
    failed: gt`Failed`,
    interrupted: gt`Interrupted`,
  };
  const commandLabel = {
    passed: gt`Passed`,
    failed: gt`Failed`,
    running: gt`Running`,
    interrupted: gt`Interrupted`,
    unconfirmed: gt`No exit code`,
  };
  return (
    <>
      <DialogHeader>
        <DialogTitle>
          <T>Verify changes</T>
        </DialogTitle>
        <DialogDescription>
          <T>This thread's agent checks the current changes and reports. It does not fix them.</T>
        </DialogDescription>
      </DialogHeader>
      <DialogPanel>
        <div className="flex flex-wrap gap-x-5 gap-y-3">
          <Label>
            <Checkbox checked={tests} onCheckedChange={setTests} />
            <T>Tests and static checks</T>
          </Label>
          <Label>
            <Checkbox checked={browser} onCheckedChange={setBrowser} />
            <T>Browser checks</T>
          </Label>
          <Label>
            <Checkbox
              checked={browser && recording}
              disabled={!browser}
              onCheckedChange={setRecording}
            />
            <span className={browser ? undefined : "text-muted-foreground"}>
              <T>Record the browser</T>
            </span>
          </Label>
        </div>
        {error === null ? null : (
          <p role="alert" className="mt-3 text-sm text-destructive">
            {error}
          </p>
        )}
        {verification === null ? null : (
          <section aria-labelledby="verification-report-heading" className="mt-5 border-t pt-4">
            <div className="flex items-baseline justify-between gap-3">
              <h3 id="verification-report-heading" className="text-sm font-medium">
                <T>Last verification</T>
              </h3>
              <span className="text-xs text-muted-foreground">
                {stateLabel[verification.state]}
              </span>
            </div>
            {verification.outdated ? (
              <p className="mt-1 text-xs text-warning-foreground">
                <T>The thread has moved on since then, so this may be out of date.</T>
              </p>
            ) : null}
            {verification.commands.length === 0 ? null : (
              <ul className="mt-3 divide-y divide-border/60 rounded-lg border">
                {verification.commands.map((command) => (
                  <li key={command.id} className="flex items-start gap-3 px-3 py-2 text-xs">
                    <code dir="ltr" className="line-clamp-3 min-w-0 flex-1 break-all">
                      {command.command}
                    </code>
                    <span
                      className={cn(
                        "shrink-0 tabular-nums",
                        command.status === "failed"
                          ? "text-destructive"
                          : command.status === "passed"
                            ? "text-success-foreground"
                            : "text-muted-foreground",
                      )}
                    >
                      {commandLabel[command.status]}
                      {command.status === "failed" && command.exitCode
                        ? ` (${command.exitCode})`
                        : null}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            {answer === null ? null : (
              <div className="mt-4">
                <ChatMarkdown
                  text={answer.text}
                  cwd={cwd ?? undefined}
                  threadRef={threadRef}
                  environmentId={threadRef.environmentId}
                  isStreaming={answer.streaming}
                />
              </div>
            )}
          </section>
        )}
      </DialogPanel>
      <DialogFooter>
        {waits ? (
          <p role="status" className="me-auto self-center text-xs text-muted-foreground">
            <T>Wait for the agent to finish its current turn.</T>
          </p>
        ) : null}
        <Button
          disabled={!onRequest || waits || sending || (!tests && !browser)}
          onClick={() => void request()}
        >
          <T>Run verification</T>
        </Button>
      </DialogFooter>
    </>
  );
}
