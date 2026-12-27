import type { BinaryFiles, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { readWhiteboard, saveWhiteboard } from "@t3tools/client-runtime/whiteboard";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type {
  WhiteboardArtboard,
  WhiteboardComment,
  WhiteboardFile,
  WhiteboardReference,
} from "@t3tools/contracts/whiteboard";
import { mergeWhiteboardItems, whiteboardCommentPosition } from "@t3tools/shared/whiteboard";

import { runEnvironmentSpeech as runEnvironmentRequest } from "../../speech/runEnvironmentSpeech";
import { readPreparedConnection } from "../../state/session";
import { fitInView } from "./whiteboardView";
import { asJson, loadExcalidraw, restoreScene, type Scene, toWire } from "./excalidraw";

const SAVE_DELAY_MS = 500;
const RETRY_DELAY_MS = 5_000;

export interface WhiteboardContent {
  readonly elements: Scene;
  readonly files: BinaryFiles;
  readonly comments: ReadonlyArray<WhiteboardComment>;
  readonly artboards: ReadonlyArray<WhiteboardArtboard>;
}

export interface WhiteboardSessionSnapshot {
  readonly status: "loading" | "ready" | "failed" | "deleted";
  readonly content: WhiteboardContent;
  /** The last save did not reach the server; it is tried again by itself. */
  readonly unsaved: boolean;
}

const EMPTY: WhiteboardContent = { elements: [], files: {}, comments: [], artboards: [] };

const toBinaryFiles = (files: ReadonlyArray<WhiteboardFile>) =>
  Object.fromEntries(files.map((file) => [file.id, file])) as unknown as BinaryFiles;

const nextNonce = () => Math.floor(Math.random() * 2 ** 31);

/** One open board: what is on screen, saved shortly after each change, and joined with others' changes. */
export class WhiteboardSession {
  private snapshot: WhiteboardSessionSnapshot = {
    status: "loading",
    content: EMPTY,
    unsaved: false,
  };
  private readonly listeners = new Set<() => void>();
  private api: ExcalidrawImperativeAPI | null = null;
  private revision = 0;
  private sceneVersion: number | null = null;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private dirty = false;
  private work: Promise<void> = Promise.resolve();
  private readonly savedFiles = new Set<string>();

  constructor(
    private readonly environmentId: EnvironmentId,
    readonly reference: WhiteboardReference,
    private name: string,
    isNew: boolean,
  ) {
    if (isNew) this.publish({ status: "ready" });
    else this.enqueue(() => this.pull());
  }

  readonly getSnapshot = () => this.snapshot;

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) this.flush();
    };
  };

  private publish(change: Partial<WhiteboardSessionSnapshot>) {
    this.snapshot = { ...this.snapshot, ...change };
    for (const listener of this.listeners) listener();
  }

  /** Reads and saves run one at a time, so an answer never lands on a newer state. */
  private enqueue(task: () => Promise<void>) {
    this.work = this.work.then(task, task);
  }

  private connection() {
    const prepared = readPreparedConnection(this.environmentId);
    if (!prepared) throw new Error("The environment is not connected.");
    return prepared;
  }

  attach(api: ExcalidrawImperativeAPI | null) {
    this.api = api;
    this.sceneVersion = null;
  }

  get editor() {
    return this.api;
  }

  /** The list told that the server has a newer revision, a new name, or no board anymore. */
  follow(summary: { readonly name: string; readonly revision: number } | undefined) {
    if (summary === undefined) {
      // A board that was never saved is not on the list yet.
      if (this.revision > 0 && !this.dirty) this.publish({ status: "deleted" });
      return;
    }
    if (!this.dirty) this.name = summary.name;
    if (summary.revision > this.revision) this.enqueue(() => this.pull());
  }

  rename(name: string) {
    this.name = name;
    this.changed();
  }

  private async pull() {
    try {
      const [board, excalidraw] = await Promise.all([
        runEnvironmentRequest(readWhiteboard(this.connection(), this.reference)),
        loadExcalidraw(),
      ]);
      if (board === null) return this.publish({ status: "deleted" });
      this.revision = board.revision;
      for (const { id } of board.files) this.savedFiles.add(id);
      const { content } = this.snapshot;
      const known = new Set(content.elements.map(({ id, version }) => `${id}:${version}`));
      const merged = mergeWhiteboardItems(toWire(content.elements), board.elements);
      const restored = await restoreScene(excalidraw, merged);
      // Drawing goes on during the awaits above, so what is on screen now joins again.
      const now = this.snapshot.content;
      const elements = mergeWhiteboardItems(now.elements, restored);
      const files = { ...now.files, ...toBinaryFiles(board.files) };
      this.publish({
        status: "ready",
        content: {
          elements,
          files,
          comments: mergeWhiteboardItems(now.comments, board.comments),
          artboards: board.artboards,
        },
      });
      if (!this.api) return;
      this.api.addFiles(Object.values(files));
      this.api.updateScene({
        elements,
        captureUpdate: excalidraw.CaptureUpdateAction.IMMEDIATELY,
      });
      this.sceneVersion = excalidraw.getSceneVersion(this.api.getSceneElementsIncludingDeleted());
      const arrived = elements.filter(
        ({ id, version, isDeleted }) => !isDeleted && !known.has(`${id}:${version}`),
      );
      // Shows what someone else just drew.
      if (arrived.length > 0) fitInView(this.api, arrived);
    } catch {
      if (this.snapshot.status === "loading") this.publish({ status: "failed" });
    }
  }

  retry() {
    this.publish({ status: "loading" });
    this.enqueue(() => this.pull());
  }

  /** Excalidraw also reports scrolls and selections; only a new scene version is a change. */
  sceneChanged(version: number, elements: Scene, files: BinaryFiles) {
    const before = this.sceneVersion;
    this.sceneVersion = version;
    if (before === null || before === version) return;
    const { content } = this.snapshot;
    const live = new Set(elements.flatMap(({ id, isDeleted }) => (isDeleted ? [] : [id])));
    // A comment on a deleted shape stays where it was.
    const comments = content.comments.map((comment) => {
      if (comment.elementId === null || comment.isDeleted || live.has(comment.elementId)) {
        return comment;
      }
      const [x, y] = whiteboardCommentPosition(comment, toWire(content.elements));
      return { ...comment, x, y, elementId: null, version: comment.version + 1 };
    });
    this.publish({ content: { ...content, elements, files, comments } });
    this.changed();
  }

  putComment(comment: Omit<WhiteboardComment, "version" | "versionNonce" | "isDeleted">) {
    const { content } = this.snapshot;
    const old = content.comments.find(({ id }) => id === comment.id);
    const next = {
      ...comment,
      version: (old?.version ?? 0) + 1,
      versionNonce: nextNonce(),
      isDeleted: false,
    };
    const comments = old
      ? content.comments.map((entry) => (entry === old ? next : entry))
      : [...content.comments, next];
    this.publish({ content: { ...content, comments } });
    this.changed();
  }

  removeComment(id: string) {
    const { content } = this.snapshot;
    const comments = content.comments.map((comment) =>
      comment.id === id ? { ...comment, isDeleted: true, version: comment.version + 1 } : comment,
    );
    this.publish({ content: { ...content, comments } });
    this.changed();
  }

  private changed(delay = SAVE_DELAY_MS) {
    this.dirty = true;
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.flush(), delay);
  }

  flush() {
    clearTimeout(this.saveTimer);
    if (this.dirty) this.enqueue(() => this.save());
  }

  private async save() {
    if (!this.dirty || this.snapshot.status === "deleted") return;
    this.dirty = false;
    const { elements, files, comments } = this.snapshot.content;
    const used = new Set(elements.flatMap((e) => (e.type === "image" ? [e.fileId as string] : [])));
    const newFiles = Object.values(files).filter(
      ({ id }) => used.has(id) && !this.savedFiles.has(id),
    );
    try {
      const saved = await runEnvironmentRequest(
        saveWhiteboard(this.connection(), {
          ...this.reference,
          name: this.name,
          elements: asJson(toWire(elements)),
          comments,
          files: asJson(newFiles) as unknown as ReadonlyArray<WhiteboardFile>,
        }),
      );
      for (const { id } of newFiles) this.savedFiles.add(id);
      const missedChange = saved.revision > this.revision + 1;
      this.revision = saved.revision;
      if (this.snapshot.unsaved) this.publish({ unsaved: false });
      if (missedChange) await this.pull();
    } catch {
      this.publish({ unsaved: true });
      this.changed(RETRY_DELAY_MS);
    }
  }
}
