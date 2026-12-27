import { OrchestratorMcpFailure } from "@t3tools/contracts/orchestratorMcp";
import { WhiteboardName } from "@t3tools/contracts/whiteboard";
import { WHITEBOARD_COLORS, WHITEBOARD_DRAW_TOOL_NAME } from "@t3tools/shared/whiteboard";
import * as Schema from "effect/Schema";
import * as McpSchema from "effect/ai/McpSchema";
import * as Tool from "effect/ai/Tool";
import * as Toolkit from "effect/ai/Toolkit";

import * as HtmlRender from "../../../htmlRender/HtmlRender.ts";
import * as ThreadManagementService from "../../../orchestration-v2/ThreadManagementService.ts";
import * as Whiteboards from "../../../whiteboard/Whiteboards.ts";
import * as McpInvocationContext from "../../McpInvocationContext.ts";

const dependencies = [
  McpInvocationContext.McpInvocationContext,
  ThreadManagementService.ThreadManagementService,
  HtmlRender.HtmlRender,
  Whiteboards.Whiteboards,
];

const Board = WhiteboardName.annotate({
  description: "Board name. An existing one in this project is changed; a new one is created.",
});

const ResolveComments = Schema.optional(
  Schema.Array(Schema.String).annotate({
    description: "Ids of the user's comments this takes care of.",
  }),
);

const Point = Schema.Tuple([Schema.Number, Schema.Number]);

const Shape = Schema.Struct({
  id: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(64)).annotate({
    description: "Your own short id. One already on the board is changed.",
  }),
  type: Schema.Literals(["rectangle", "ellipse", "diamond", "text", "arrow", "line"]),
  x: Schema.optional(Schema.Number),
  y: Schema.optional(Schema.Number),
  width: Schema.optional(Schema.Number),
  height: Schema.optional(Schema.Number),
  text: Schema.optional(Schema.String.check(Schema.isMaxLength(2000))),
  size: Schema.optional(Schema.Number.annotate({ description: "Font size, 20 by default." })),
  color: Schema.optional(
    Schema.Literals(Object.keys(WHITEBOARD_COLORS) as Array<keyof typeof WHITEBOARD_COLORS>),
  ),
  from: Schema.optional(Schema.String.annotate({ description: "Shape id where a line starts." })),
  to: Schema.optional(Schema.String.annotate({ description: "Shape id where it ends." })),
  points: Schema.optional(
    Schema.Array(Point).annotate({ description: "Absolute points, for a line without from/to." }),
  ),
  dashed: Schema.optional(Schema.Boolean),
});

export const WhiteboardPictureResult = Schema.Struct({
  mimeType: Schema.Literal("image/png"),
  data: Schema.String,
  width: Schema.Int,
  height: Schema.Int,
});

export const WhiteboardDrawTool = Tool.make(WHITEBOARD_DRAW_TOOL_NAME, {
  description: [
    "Draw on a whiteboard of this project. The user sees the picture inline and can edit it in the Whiteboard panel.",
    "Use it when the user asks for a drawing, or when a flow, architecture, sequence, or state machine is clearer drawn than written.",
    "3 to 10 shapes, labels of 1 to 5 words in the user's language, boxes about 180x80 with gaps of 100 or more, y grows down. Join shapes with arrows by from/to. Color groups by meaning.",
    "Returns a picture: fix overlaps with another call before you answer.",
  ].join(" "),
  parameters: Schema.Struct({
    board: Board,
    shapes: Schema.Array(Shape).check(Schema.isMaxLength(200)),
    remove: Schema.optional(Schema.Array(Schema.String).annotate({ description: "Ids to erase." })),
    resolveComments: ResolveComments,
  }),
  success: Schema.Struct({
    board: Schema.String,
    movedDownBy: Schema.optional(Schema.Number),
    notDrawn: Schema.optional(Schema.Array(Schema.String)),
    note: Schema.optional(Schema.String),
    htmlRender: Schema.optional(
      Schema.Struct({
        attachmentId: Schema.String,
        title: Schema.String,
        height: Schema.Number,
        heights: Schema.optional(Schema.Array(Schema.Tuple([Schema.Int, Schema.Int]))),
      }),
    ),
    screenshot: Schema.optional(WhiteboardPictureResult),
  }),
  failure: OrchestratorMcpFailure,
  dependencies,
})
  .annotate(Tool.Title, "Draw on whiteboard")
  // Changes only the app's own board, never the project, so plan mode may draw.
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, false)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const WhiteboardReadTool = Tool.make("whiteboard_read", {
  description:
    "Read a whiteboard of this project: shapes with ids, the user's comments, artboards, and a picture. Use it when the user mentions a board or attaches an image named like one. Without a name, lists the boards.",
  parameters: Schema.Struct({
    board: Schema.optional(Schema.String),
    artboard: Schema.optional(
      Schema.String.annotate({ description: "Artboard id: also return its HTML." }),
    ),
  }),
  success: Schema.Struct({
    boards: Schema.optional(Schema.Array(Schema.String)),
    board: Schema.optional(Schema.String),
    shapes: Schema.optional(Schema.Array(Schema.Unknown)),
    artboards: Schema.optional(Schema.Array(Schema.Unknown)),
    comments: Schema.optional(Schema.Array(Schema.Unknown)),
    html: Schema.optional(Schema.String),
    screenshot: Schema.optional(WhiteboardPictureResult),
  }),
  failure: OrchestratorMcpFailure,
  dependencies,
})
  .annotate(Tool.Title, "Read whiteboard")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

const WhiteboardArtboardsTool = Tool.make("whiteboard_artboards", {
  description:
    "Put a UI prototype on a whiteboard as live HTML artboards, one per screen, side by side. The user clicks through them, comments on parts, and draws beside them. Use it for mockups and prototypes, and call it again with the same ids after each change. To bring in a Claude Design artifact, read its files and pass each screen here.",
  parameters: Schema.Struct({
    board: Board,
    artboards: Schema.Array(
      Schema.Struct({
        id: Schema.String.check(Schema.isPattern(/^[\w-]{1,64}$/)),
        title: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(80)),
        html: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(512_000)).annotate({
          description: "Full self-contained document. No network: inline styles, scripts, images.",
        }),
        width: Schema.Int.check(Schema.isBetween({ minimum: 200, maximum: 2560 })),
        height: Schema.Int.check(Schema.isBetween({ minimum: 200, maximum: 6000 })),
      }),
    ).check(Schema.isMinLength(1), Schema.isMaxLength(12)),
    resolveComments: ResolveComments,
  }),
  success: Schema.Struct({ board: Schema.String, message: Schema.String }),
  failure: OrchestratorMcpFailure,
  failureMode: "return",
  dependencies,
})
  .annotate(Tool.Title, "Show artboards")
  .annotate(Tool.Readonly, true)
  .annotate(Tool.Destructive, false)
  .annotate(Tool.Idempotent, true)
  .annotate(Tool.OpenWorld, false)
  .annotate(McpSchema.EnabledWhen, McpInvocationContext.hiddenFromOutsideClients);

export const WhiteboardDrawToolkit = Toolkit.make(WhiteboardDrawTool);
export const WhiteboardReadToolkit = Toolkit.make(WhiteboardReadTool);
export const WhiteboardArtboardsToolkit = Toolkit.make(WhiteboardArtboardsTool);
