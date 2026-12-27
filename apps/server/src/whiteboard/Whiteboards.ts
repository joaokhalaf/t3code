import type { ProjectId } from "@t3tools/contracts/baseSchemas";
import {
  Whiteboard,
  type WhiteboardArtboard,
  type WhiteboardElement,
  WHITEBOARD_NAME_MAX_LENGTH,
  WhiteboardId,
  type WhiteboardReference,
  type WhiteboardSaveRequest,
  type WhiteboardSummary,
} from "@t3tools/contracts/whiteboard";
import { writeFileStringAtomically } from "@t3tools/shared/atomicWrite";
import { isWhiteboardArtboard, mergeWhiteboardItems } from "@t3tools/shared/whiteboard";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";

import * as ServerConfig from "../config.ts";
import {
  type ArtboardPlacement,
  drawOnWhiteboard,
  placeArtboard,
  type WhiteboardShape,
} from "./drawing.ts";

/** Long enough for a client that was closed over a holiday to learn about a deletion. */
const TOMBSTONE_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;

export class WhiteboardStoreError extends Schema.TaggedError<WhiteboardStoreError>()(
  "WhiteboardStoreError",
  {
    operation: Schema.Literals(["list", "read", "write", "remove"]),
    cause: Schema.Defect(),
  },
) {
  override get message(): string {
    return `The whiteboard storage failed to ${this.operation}.`;
  }
}

export class WhiteboardNotFoundError extends Schema.TaggedError<WhiteboardNotFoundError>()(
  "WhiteboardNotFoundError",
  { boardName: Schema.String },
) {
  override get message(): string {
    return "There is no whiteboard with this name in this project.";
  }
}

interface AgentChange {
  readonly projectId: ProjectId;
  readonly threadId: string;
  /** An existing board by name, in any case, or a new one. */
  readonly name: string;
  readonly resolveComments: ReadonlyArray<string>;
}

export class Whiteboards extends Context.Service<
  Whiteboards,
  {
    readonly list: (
      projectId: ProjectId,
    ) => Effect.Effect<ReadonlyArray<WhiteboardSummary>, WhiteboardStoreError>;
    /** Null when the board was deleted. */
    readonly read: (
      reference: WhiteboardReference,
    ) => Effect.Effect<Whiteboard | null, WhiteboardStoreError>;
    readonly readByName: (
      projectId: ProjectId,
      name: string,
    ) => Effect.Effect<Whiteboard, WhiteboardStoreError | WhiteboardNotFoundError>;
    /** Joins a client's copy with what others changed meanwhile. */
    readonly save: (
      input: WhiteboardSaveRequest,
    ) => Effect.Effect<WhiteboardSummary, WhiteboardStoreError>;
    readonly remove: (reference: WhiteboardReference) => Effect.Effect<void, WhiteboardStoreError>;
    readonly draw: (
      input: AgentChange & {
        readonly shapes: ReadonlyArray<WhiteboardShape>;
        readonly remove: ReadonlyArray<string>;
      },
    ) => Effect.Effect<
      {
        readonly board: Whiteboard;
        readonly movedDownBy: number;
        readonly notDrawn: ReadonlyArray<string>;
      },
      WhiteboardStoreError
    >;
    readonly putArtboards: (
      input: AgentChange & {
        readonly artboards: ReadonlyArray<ArtboardPlacement & { readonly html: string }>;
      },
    ) => Effect.Effect<Whiteboard, WhiteboardStoreError>;
  }
>()("t3/whiteboard/Whiteboards") {}

const WhiteboardJson = Schema.fromJsonString(Whiteboard);
const decodeWhiteboard = Schema.decodeEffect(WhiteboardJson);
const encodeWhiteboard = Schema.encodeEffect(WhiteboardJson);

const summaryOf = ({ id, name, revision, updatedAt }: Whiteboard): WhiteboardSummary => ({
  id,
  name,
  revision,
  updatedAt,
});

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function freeName(name: string, taken: ReadonlyArray<WhiteboardSummary>): string {
  let free = name;
  for (let count = 2; taken.some((board) => sameName(board.name, free)); count++) {
    const suffix = ` ${count}`;
    free = name.slice(0, WHITEBOARD_NAME_MAX_LENGTH - suffix.length) + suffix;
  }
  return free;
}

const isExpired = (element: WhiteboardElement, now: number) =>
  element.isDeleted &&
  typeof element.updated === "number" &&
  now - element.updated > TOMBSTONE_LIFETIME_MS;

/** Drops what no element shows anymore. */
function pruned(board: Whiteboard, now: number): Whiteboard {
  const elements = board.elements.filter((element) => !isExpired(element, now));
  const files = new Set(elements.map(({ fileId }) => fileId));
  const artboards = new Set(elements.filter(isWhiteboardArtboard).map(({ id }) => id));
  return {
    ...board,
    elements,
    files: board.files.filter(({ id }) => files.has(id)),
    artboards: board.artboards.filter(({ id }) => artboards.has(id)),
  };
}

const make = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const random = yield* SecureRandom.SecureRandom;
  const config = yield* ServerConfig.ServerConfig;
  const context = yield* Effect.context<FileSystem.FileSystem | Path.Path>();
  const root = path.join(config.stateDir, "whiteboards");
  const lock = yield* Semaphore.make(1);
  /** Only summaries stay in memory: clients ask for them often, and boards can hold pictures. */
  const known = new Map<ProjectId, Map<WhiteboardId, WhiteboardSummary>>();

  // The prefix keeps an id of only dots from naming a parent folder.
  const directoryOf = (projectId: ProjectId) =>
    path.join(root, `p-${encodeURIComponent(projectId)}`);
  const fileOf = ({ projectId, boardId }: WhiteboardReference) =>
    path.join(directoryOf(projectId), `${boardId}.json`);

  const load = Effect.fn("Whiteboards.load")(function* (reference: WhiteboardReference) {
    const file = fileOf(reference);
    if (!(yield* fs.exists(file))) return null;
    return yield* fs.readFileString(file).pipe(Effect.flatMap(decodeWhiteboard));
  });

  const summaries = Effect.fn("Whiteboards.summaries")(function* (projectId: ProjectId) {
    const cached = known.get(projectId);
    if (cached) return cached;
    const directory = directoryOf(projectId);
    const names = (yield* fs.exists(directory)) ? yield* fs.readDirectory(directory) : [];
    const boards = yield* Effect.forEach(
      names.filter((name) => name.endsWith(".json")),
      (name) =>
        load({ projectId, boardId: WhiteboardId.make(name.slice(0, -".json".length)) }).pipe(
          // One unreadable board must not hide the others.
          Effect.catch((cause) =>
            Effect.logWarning("whiteboard could not be read", { cause }).pipe(Effect.as(null)),
          ),
        ),
    );
    const loaded = new Map(
      boards.flatMap((board) => (board ? [[board.id, summaryOf(board)] as const] : [])),
    );
    known.set(projectId, loaded);
    return loaded;
  });

  const store = Effect.fn("Whiteboards.store")(function* (
    projectId: ProjectId,
    board: Omit<Whiteboard, "updatedAt">,
  ) {
    const boards = yield* summaries(projectId);
    const now = yield* Clock.currentTimeMillis;
    const next = pruned({ ...board, revision: board.revision + 1, updatedAt: now }, now);
    const contents = yield* encodeWhiteboard(next);
    yield* writeFileStringAtomically({
      filePath: fileOf({ projectId, boardId: next.id }),
      contents,
    }).pipe(Effect.provide(context));
    boards.set(next.id, summaryOf(next));
    return next;
  });

  const findOrCreate = Effect.fn("Whiteboards.findOrCreate")(function* (
    projectId: ProjectId,
    name: string,
  ) {
    const boards = [...(yield* summaries(projectId)).values()];
    const existing = boards.find((board) => sameName(board.name, name));
    const board = existing && (yield* load({ projectId, boardId: existing.id }));
    if (board) return board;
    return {
      id: WhiteboardId.make(yield* random.uuidV4()),
      name: name.trim(),
      revision: 0,
      elements: [],
      comments: [],
      files: [],
      artboards: [],
    };
  });

  const resolved = (comments: Whiteboard["comments"], ids: ReadonlyArray<string>) =>
    comments.map((comment) =>
      ids.includes(comment.id) && !comment.isDeleted
        ? { ...comment, isDeleted: true, version: comment.version + 1 }
        : comment,
    );

  const change = (operation: WhiteboardStoreError["operation"]) => {
    const permit = lock.withPermits(1);
    return <A, E, R>(effect: Effect.Effect<A, E, R>) =>
      permit(effect).pipe(
        Effect.mapError((cause) => new WhiteboardStoreError({ operation, cause })),
      );
  };

  const read: Whiteboards["Service"]["read"] = Effect.fn("Whiteboards.read")(
    function* (reference) {
      return yield* load(reference);
    },
    Effect.mapError((cause) => new WhiteboardStoreError({ operation: "read", cause })),
  );

  return Whiteboards.of({
    list: Effect.fn("Whiteboards.list")(function* (projectId) {
      const boards = yield* summaries(projectId);
      return [...boards.values()].toSorted((a, b) => b.updatedAt - a.updatedAt);
    }, change("list")),
    read,
    readByName: Effect.fn("Whiteboards.readByName")(function* (projectId, name) {
      const boards = yield* change("list")(summaries(projectId));
      const summary = [...boards.values()].find((board) => sameName(board.name, name));
      const board = summary && (yield* read({ projectId, boardId: summary.id }));
      return board ?? (yield* new WhiteboardNotFoundError({ boardName: name }));
    }),
    save: Effect.fn("Whiteboards.save")(function* (input) {
      const { projectId, boardId } = input;
      const current = yield* load({ projectId, boardId });
      const others = [...(yield* summaries(projectId)).values()].filter(({ id }) => id !== boardId);
      const files = new Map([...(current?.files ?? []), ...input.files].map((f) => [f.id, f]));
      const board = yield* store(projectId, {
        id: boardId,
        name: freeName(input.name, others),
        revision: current?.revision ?? 0,
        elements: mergeWhiteboardItems(current?.elements ?? [], input.elements),
        comments: mergeWhiteboardItems(current?.comments ?? [], input.comments),
        files: [...files.values()],
        artboards: current?.artboards ?? [],
      });
      return summaryOf(board);
    }, change("write")),
    remove: Effect.fn("Whiteboards.remove")(function* (reference) {
      const boards = yield* summaries(reference.projectId);
      yield* fs.remove(fileOf(reference), { force: true });
      boards.delete(reference.boardId);
    }, change("remove")),
    draw: Effect.fn("Whiteboards.draw")(function* (input) {
      const board = yield* findOrCreate(input.projectId, input.name);
      const { elements, movedDownBy, notDrawn } = drawOnWhiteboard({
        elements: board.elements,
        shapes: input.shapes,
        remove: input.remove,
        threadId: input.threadId,
        now: yield* Clock.currentTimeMillis,
      });
      const comments = resolved(board.comments, input.resolveComments);
      const stored = yield* store(input.projectId, { ...board, elements, comments });
      return { board: stored, movedDownBy, notDrawn };
    }, change("write")),
    putArtboards: Effect.fn("Whiteboards.putArtboards")(function* (input) {
      const board = yield* findOrCreate(input.projectId, input.name);
      const now = yield* Clock.currentTimeMillis;
      const elements = input.artboards.reduce<ReadonlyArray<WhiteboardElement>>(
        (all, artboard) => placeArtboard(all, artboard, input.threadId, now),
        board.elements,
      );
      const pages = new Map<string, WhiteboardArtboard>(
        [...board.artboards, ...input.artboards].map(({ id, title, html }) => [
          id,
          { id, title, html },
        ]),
      );
      return yield* store(input.projectId, {
        ...board,
        elements,
        comments: resolved(board.comments, input.resolveComments),
        artboards: [...pages.values()],
      });
    }, change("write")),
  });
});

export const layer = Layer.effect(Whiteboards, make);
