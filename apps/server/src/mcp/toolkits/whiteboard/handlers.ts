import type { ThreadId } from "@t3tools/contracts/baseSchemas";
import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import * as Effect from "effect/Effect";

import * as HtmlRender from "../../../htmlRender/HtmlRender.ts";
import { describeWhiteboard, elementsDrawnBy } from "../../../whiteboard/drawing.ts";
import { type WhiteboardPicture, whiteboardPicture } from "../../../whiteboard/picture.ts";
import * as Whiteboards from "../../../whiteboard/Whiteboards.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";
import * as McpToolAccess from "../../McpToolAccess.ts";
import { loadCaller } from "../../threadAccess.ts";
import {
  WhiteboardArtboardsToolkit,
  WhiteboardDrawToolkit,
  WhiteboardReadToolkit,
} from "./tools.ts";

const toFailure = (error: { readonly _tag: string; readonly message: string }) =>
  new OrchestratorMcpFailure({
    code: error._tag === "WhiteboardNotFoundError" ? "invalid_request" : "orchestration_error",
    message: error.message,
  });

const callerProject = Effect.fn("WhiteboardToolkit.callerProject")(function* () {
  const { scope, caller } = yield* loadCaller();
  const { thread } = yield* McpInvocationContext.requireThreadScope(scope, "Whiteboards");
  if (caller === undefined) {
    return yield* new OrchestratorMcpFailure({
      code: "thread_not_found",
      message: "The calling thread was not found.",
    });
  }
  return { projectId: caller.projectId, threadId: thread.threadId };
});

// Without a browser on this machine the drawing is still on the board; only the agent's look is lost.
const screenshotOf = Effect.fn("WhiteboardToolkit.screenshot")(function* (
  picture: WhiteboardPicture | null,
  threadId: ThreadId,
) {
  if (picture === null) return undefined;
  const htmlRender = yield* HtmlRender.HtmlRender;
  return yield* htmlRender
    .preview({ html: picture.html, threadId, appearance: "light", localImages: false })
    .pipe(
      Effect.map(({ png, width, capturedHeight }) => ({
        mimeType: "image/png" as const,
        data: png,
        width,
        height: capturedHeight,
      })),
      Effect.catch((cause) =>
        Effect.logWarning("whiteboard picture failed", { cause }).pipe(Effect.as(undefined)),
      ),
    );
});

export const layerDraw = McpToolAccess.toLayer(WhiteboardDrawToolkit, {
  whiteboard_draw: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const { projectId, threadId } = yield* callerProject();
      const whiteboards = yield* Whiteboards.Whiteboards;
      const htmlRender = yield* HtmlRender.HtmlRender;
      const { board, movedDownBy, notDrawn } = yield* whiteboards
        .draw({
          projectId,
          threadId,
          name: input.board,
          shapes: input.shapes,
          remove: input.remove ?? [],
          resolveComments: input.resolveComments ?? [],
        })
        .pipe(Effect.mapError(toFailure));
      const live = board.elements.filter(({ isDeleted }) => !isDeleted);
      const picture = whiteboardPicture(elementsDrawnBy(live, threadId), board.files);
      const [screenshot, reference] = yield* Effect.all(
        [
          screenshotOf(picture, threadId),
          picture === null
            ? Effect.undefined
            : htmlRender
                .publish({ ...picture, threadId, title: board.name, localImages: false })
                .pipe(Effect.mapError(toFailure)),
        ],
        { concurrency: 2 },
      );
      return {
        board: board.name,
        ...(movedDownBy > 0 && {
          movedDownBy,
          note: "The board already had content there: add movedDownBy to every y you send from now on.",
        }),
        ...(notDrawn.length > 0 && { notDrawn }),
        ...(reference && { htmlRender: reference }),
        ...(screenshot && { screenshot }),
      };
    }),
  ),
});

export const layerRead = McpToolAccess.toLayer(WhiteboardReadToolkit, {
  whiteboard_read: McpToolAccess.readsAsCaller((input) =>
    Effect.gen(function* () {
      const { projectId, threadId } = yield* callerProject();
      const whiteboards = yield* Whiteboards.Whiteboards;
      if (input.board === undefined) {
        const boards = yield* whiteboards.list(projectId).pipe(Effect.mapError(toFailure));
        return { boards: boards.map(({ name }) => name) };
      }
      const board = yield* whiteboards
        .readByName(projectId, input.board)
        .pipe(Effect.mapError(toFailure));
      const screenshot = yield* screenshotOf(
        whiteboardPicture(board.elements, board.files),
        threadId,
      );
      const page = board.artboards.find(({ id }) => id === input.artboard);
      return {
        board: board.name,
        ...describeWhiteboard(board.elements, board.comments),
        ...(page && { html: page.html }),
        ...(screenshot && { screenshot }),
      };
    }),
  ),
});

export const layerArtboards = McpToolAccess.toLayer(WhiteboardArtboardsToolkit, {
  whiteboard_artboards: McpToolAccess.actsAsCaller((input) =>
    Effect.gen(function* () {
      const { projectId, threadId } = yield* callerProject();
      const whiteboards = yield* Whiteboards.Whiteboards;
      const board = yield* whiteboards
        .putArtboards({
          projectId,
          threadId,
          name: input.board,
          artboards: input.artboards,
          resolveComments: input.resolveComments ?? [],
        })
        .pipe(Effect.mapError(toFailure));
      return {
        board: board.name,
        message: "The user sees the artboards live in the Whiteboard panel. Don't describe them.",
      };
    }),
  ),
});
