import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";

type NeedsYouInput = Pick<
  EnvironmentThreadShell,
  | "archivedAt"
  | "hasPendingApprovals"
  | "hasPendingUserInput"
  | "pendingSubagentRequest"
  | "pendingGuestMessageCount"
>;

/** Threads that stay stopped until someone approves, answers, or admits a guest's message. */
export function threadsNeedingYou<T extends NeedsYouInput>(threads: ReadonlyArray<T>): T[] {
  return threads.filter(
    (thread) =>
      thread.archivedAt === null &&
      (thread.hasPendingApprovals ||
        thread.hasPendingUserInput ||
        thread.pendingSubagentRequest != null ||
        (thread.pendingGuestMessageCount ?? 0) > 0),
  );
}
