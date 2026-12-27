import { listWhiteboards, removeWhiteboard } from "@t3tools/client-runtime/whiteboard";
import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { WhiteboardId, type WhiteboardSummary } from "@t3tools/contracts/whiteboard";

import { randomUUID } from "../../lib/utils";
import { runEnvironmentSpeech as runEnvironmentRequest } from "../../speech/runEnvironmentSpeech";
import { readPreparedConnection } from "../../state/session";
import { WhiteboardSession } from "./whiteboardSession";

/** An agent's drawing shows up this soon. Runs only while a panel shows the boards. */
const POLL_INTERVAL_MS = 2_500;
const SELECTED_STORAGE_KEY = "t3code:whiteboards:selected";

type BoardEntry = Pick<WhiteboardSummary, "id" | "name" | "updatedAt">;

interface ProjectWhiteboardsSnapshot {
  /** Null until the first answer. */
  readonly boards: ReadonlyArray<BoardEntry> | null;
  readonly failed: boolean;
  readonly session: WhiteboardSession | null;
}

const readSelected = (): Record<string, string> => {
  try {
    return JSON.parse(localStorage.getItem(SELECTED_STORAGE_KEY) ?? "{}") as Record<string, string>;
  } catch {
    return {};
  }
};

/** The boards of one project and the one on screen. */
class ProjectWhiteboards {
  private snapshot: ProjectWhiteboardsSnapshot = { boards: null, failed: false, session: null };
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setInterval> | undefined;
  /** Made here and not saved yet, so the server's list does not have them. */
  private readonly drafts = new Map<WhiteboardId, BoardEntry>();

  constructor(
    private readonly key: string,
    private readonly environmentId: EnvironmentId,
    private readonly projectId: ProjectId,
  ) {}

  readonly getSnapshot = () => this.snapshot;

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    if (this.listeners.size === 1) {
      void this.refresh();
      this.timer = setInterval(() => {
        if (document.visibilityState === "visible") void this.refresh();
      }, POLL_INTERVAL_MS);
    }
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) clearInterval(this.timer);
    };
  };

  private publish(change: Partial<ProjectWhiteboardsSnapshot>) {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }

  async refresh() {
    const prepared = readPreparedConnection(this.environmentId);
    if (!prepared) return;
    try {
      const saved = await runEnvironmentRequest(listWhiteboards(prepared, this.projectId));
      for (const { id } of saved) this.drafts.delete(id);
      const boards = [...this.drafts.values(), ...saved];
      const { session } = this.snapshot;
      const current = session?.reference.boardId;
      const summary = saved.find(({ id }) => id === current);
      if (session && (summary || !this.drafts.has(session.reference.boardId))) {
        session.follow(summary);
      }
      const gone = session?.getSnapshot().status === "deleted";
      this.publish({ boards, failed: false, ...(gone && { session: null }) });
      if (!this.snapshot.session) {
        const selected = readSelected()[this.key];
        const first = boards.find(({ id }) => id === selected) ?? boards[0];
        if (first) this.open(first, false);
      }
    } catch {
      if (this.snapshot.boards === null) this.publish({ failed: true });
    }
  }

  private open(board: BoardEntry, isNew: boolean) {
    localStorage.setItem(
      SELECTED_STORAGE_KEY,
      JSON.stringify({ ...readSelected(), [this.key]: board.id }),
    );
    const reference = { projectId: this.projectId, boardId: board.id };
    this.publish({
      session: new WhiteboardSession(this.environmentId, reference, board.name, isNew),
    });
  }

  select(id: string) {
    const board = this.snapshot.boards?.find((entry) => entry.id === id);
    if (board && id !== this.snapshot.session?.reference.boardId) {
      this.snapshot.session?.flush();
      this.open(board, this.drafts.has(board.id));
    }
  }

  create(nameOf: (number: number) => string) {
    const boards = this.snapshot.boards ?? [];
    let number = boards.length + 1;
    while (boards.some(({ name }) => name === nameOf(number))) number++;
    const board = {
      id: WhiteboardId.make(randomUUID()),
      name: nameOf(number),
      updatedAt: Date.now(),
    };
    this.drafts.set(board.id, board);
    this.snapshot.session?.flush();
    this.publish({ boards: [board, ...boards] });
    this.open(board, true);
  }

  rename(name: string) {
    const { session, boards } = this.snapshot;
    if (!session || !name.trim()) return;
    session.rename(name.trim());
    const id = session.reference.boardId;
    this.publish({
      boards:
        boards?.map((board) => (board.id === id ? { ...board, name: name.trim() } : board)) ?? null,
    });
  }

  async remove() {
    const { session } = this.snapshot;
    const prepared = readPreparedConnection(this.environmentId);
    if (!session || !prepared) throw new Error("The environment is not connected.");
    const id = session.reference.boardId;
    await runEnvironmentRequest(removeWhiteboard(prepared, session.reference));
    this.drafts.delete(id);
    this.publish({
      session: null,
      boards: this.snapshot.boards?.filter((board) => board.id !== id) ?? null,
    });
    await this.refresh();
  }
}

const projects = new Map<string, ProjectWhiteboards>();

export function projectWhiteboards(environmentId: EnvironmentId, projectId: ProjectId) {
  const key = `${environmentId}:${projectId}`;
  let project = projects.get(key);
  if (!project) {
    project = new ProjectWhiteboards(key, environmentId, projectId);
    projects.set(key, project);
  }
  return project;
}
