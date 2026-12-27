import * as Schema from "effect/Schema";

import { ProjectId, TrimmedNonEmptyString } from "./baseSchemas.ts";

export const WHITEBOARD_NAME_MAX_LENGTH = 60;
/** Pictures pasted on a board travel inside its save, so this route takes more than other API calls. */
export const WHITEBOARD_MAX_BODY_BYTES = 24 * 1024 * 1024;

/** Also the board's file name on the server, so nothing that could leave its folder. */
export const WhiteboardId = Schema.String.check(Schema.isPattern(/^[\w-]{1,64}$/)).pipe(
  Schema.brand("WhiteboardId"),
);
export type WhiteboardId = typeof WhiteboardId.Type;

export const WhiteboardName = TrimmedNonEmptyString.check(
  Schema.isMaxLength(WHITEBOARD_NAME_MAX_LENGTH),
);

/**
 * One Excalidraw element. Only the fields the server reads are named; Excalidraw owns the rest.
 * A deleted element stays as a tombstone, so a client that missed the deletion cannot restore it.
 */
export const WhiteboardElement = Schema.StructWithRest(
  Schema.Struct({
    id: Schema.String,
    type: Schema.String,
    x: Schema.Number,
    y: Schema.Number,
    width: Schema.Number,
    height: Schema.Number,
    version: Schema.Number,
    versionNonce: Schema.Number,
    isDeleted: Schema.Boolean,
  }),
  [Schema.Record(Schema.String, Schema.Unknown)],
);
export type WhiteboardElement = typeof WhiteboardElement.Type;

export const WhiteboardComment = Schema.Struct({
  id: Schema.String.check(Schema.isMaxLength(64)),
  /** From the element's corner when `elementId` is set, so the comment moves along with it. */
  x: Schema.Number,
  y: Schema.Number,
  text: Schema.String.check(Schema.isMaxLength(4000)),
  elementId: Schema.NullOr(Schema.String),
  /** What sits under the comment inside an artboard's page. */
  target: Schema.NullOr(Schema.String.check(Schema.isMaxLength(600))),
  version: Schema.Number,
  versionNonce: Schema.Number,
  isDeleted: Schema.Boolean,
});
export type WhiteboardComment = typeof WhiteboardComment.Type;

export const WhiteboardFile = Schema.StructWithRest(
  Schema.Struct({ id: Schema.String, mimeType: Schema.String, dataURL: Schema.String }),
  [Schema.Record(Schema.String, Schema.Unknown)],
);
export type WhiteboardFile = typeof WhiteboardFile.Type;

/** The page an artboard element shows. `id` is the element's. */
export const WhiteboardArtboard = Schema.Struct({
  id: Schema.String,
  title: Schema.String,
  html: Schema.String,
});
export type WhiteboardArtboard = typeof WhiteboardArtboard.Type;

export const WhiteboardSummary = Schema.Struct({
  id: WhiteboardId,
  name: WhiteboardName,
  /** Grows by one with each change, so a client can tell whether it missed one. */
  revision: Schema.Int,
  updatedAt: Schema.Number,
});
export type WhiteboardSummary = typeof WhiteboardSummary.Type;

export const Whiteboard = Schema.Struct({
  ...WhiteboardSummary.fields,
  elements: Schema.Array(WhiteboardElement),
  comments: Schema.Array(WhiteboardComment),
  files: Schema.Array(WhiteboardFile),
  artboards: Schema.Array(WhiteboardArtboard),
});
export type Whiteboard = typeof Whiteboard.Type;

export const WhiteboardListRequest = Schema.Struct({ projectId: ProjectId });
export const WhiteboardListResult = Schema.Struct({ boards: Schema.Array(WhiteboardSummary) });

export const WhiteboardReference = Schema.Struct({ projectId: ProjectId, boardId: WhiteboardId });
export type WhiteboardReference = typeof WhiteboardReference.Type;

/** Creates the board when it does not exist yet. */
export const WhiteboardSaveRequest = Schema.Struct({
  projectId: ProjectId,
  boardId: WhiteboardId,
  name: WhiteboardName,
  elements: Schema.Array(WhiteboardElement),
  comments: Schema.Array(WhiteboardComment),
  /** Only the pictures the server does not have yet. */
  files: Schema.Array(WhiteboardFile),
});
export type WhiteboardSaveRequest = typeof WhiteboardSaveRequest.Type;
