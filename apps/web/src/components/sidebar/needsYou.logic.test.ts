import { expect, it } from "vite-plus/test";

import { threadsNeedingYou } from "./needsYou.logic";

const idle = { archivedAt: null, hasPendingApprovals: false, hasPendingUserInput: false };

it("lists threads waiting on an answer and leaves out idle and archived ones", () => {
  const threads = [
    { id: "idle", ...idle },
    { id: "approval", ...idle, hasPendingApprovals: true },
    { id: "question", ...idle, hasPendingUserInput: true },
    { id: "subagent", ...idle, pendingSubagentRequest: "approval" as const },
    { id: "guest", ...idle, pendingGuestMessageCount: 2 },
    { id: "archived", ...idle, hasPendingApprovals: true, archivedAt: "2026-01-01T00:00:00Z" },
  ];
  expect(threadsNeedingYou(threads).map((thread) => thread.id)).toEqual([
    "approval",
    "question",
    "subagent",
    "guest",
  ]);
});
