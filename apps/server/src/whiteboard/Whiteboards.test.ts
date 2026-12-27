import * as NodeServices from "@effect/platform-node/NodeServices";
import { expect, it } from "@effect/vitest";
import { ProjectId } from "@t3tools/contracts/baseSchemas";
import { type Whiteboard, WhiteboardId } from "@t3tools/contracts/whiteboard";
import * as SecureRandom from "effect/crypto/SecureRandom";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";

import * as ServerConfig from "../config.ts";
import type { WhiteboardShape } from "./drawing.ts";
import * as Whiteboards from "./Whiteboards.ts";

const layer = Whiteboards.layer.pipe(
  Layer.provide(ServerConfig.layerTest(process.cwd(), { prefix: "t3-whiteboards-" })),
  Layer.provide(SecureRandom.layerWebCrypto),
  Layer.provide(NodeServices.layer),
);

const projectId = ProjectId.make("project/../1");
const request = {
  projectId,
  threadId: "thread-1",
  name: "Checkout",
  remove: [],
  resolveComments: [],
};
const live = (board: Whiteboard | null) =>
  board?.elements.filter(({ isDeleted }) => !isDeleted) ?? [];

const flow: ReadonlyArray<WhiteboardShape> = [
  { id: "web", type: "rectangle", x: 0, y: 0, text: "Web" },
  { id: "api", type: "ellipse", x: 400, y: 0, text: "API", color: "blue" },
  { id: "call", type: "arrow", from: "web", to: "api", text: "1. order" },
];

it.layer(layer)("Whiteboards", (it) => {
  it.effect("keeps both sides when a client saves over a drawing it has not seen", () =>
    Effect.gen(function* () {
      const whiteboards = yield* Whiteboards.Whiteboards;
      const { board: first } = yield* whiteboards.draw({ ...request, shapes: flow });
      const reference = { projectId, boardId: first.id };

      yield* whiteboards.draw({
        ...request,
        shapes: [{ id: "db", type: "rectangle", x: 800, y: 0, text: "Database" }],
        remove: ["web"],
      });
      const mine = first.elements.map((element) =>
        element.id === "api" ? { ...element, x: 500, version: element.version + 5 } : element,
      );
      yield* whiteboards.save({
        ...reference,
        name: "Checkout",
        elements: mine,
        comments: [],
        files: [],
      });

      const merged = live(yield* whiteboards.read(reference));
      expect(merged.map(({ id }) => id).toSorted()).toEqual([
        "api",
        "api-label",
        "call",
        "call-label",
        "db",
        "db-label",
      ]);
      expect(merged.find(({ id }) => id === "api")?.x).toBe(500);
    }),
  );

  it.effect("moves a first drawing below what the board already has, and its arrows with it", () =>
    Effect.gen(function* () {
      const whiteboards = yield* Whiteboards.Whiteboards;
      const { movedDownBy, board } = yield* whiteboards.draw({
        ...request,
        threadId: "thread-2",
        name: "checkout",
        shapes: flow.map((shape) => ({
          ...shape,
          id: `b-${shape.id}`,
          ...(shape.from && { from: "b-web", to: "b-api" }),
        })),
      });
      const top = live(board).find(({ id }) => id === "b-web")!.y;
      expect(movedDownBy).toBeGreaterThan(0);
      expect(top).toBe(movedDownBy);
      expect(live(board).find(({ id }) => id === "b-call")!.y).toBeGreaterThan(top);
      expect(yield* whiteboards.list(projectId)).toHaveLength(1);
    }),
  );

  it.effect("removes a board for good", () =>
    Effect.gen(function* () {
      const whiteboards = yield* Whiteboards.Whiteboards;
      const boardId = WhiteboardId.make("mine");
      const empty = { elements: [], comments: [], files: [] };
      yield* whiteboards.save({ projectId, boardId, name: "Mine", ...empty });
      yield* whiteboards.remove({ projectId, boardId });
      expect(yield* whiteboards.read({ projectId, boardId })).toBeNull();
      expect((yield* whiteboards.list(projectId)).map(({ name }) => name)).not.toContain("Mine");
    }),
  );
});
