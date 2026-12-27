import type { WhiteboardComment, WhiteboardElement } from "@t3tools/contracts/whiteboard";

export const WHITEBOARD_DRAW_TOOL_NAME = "whiteboard_draw";

/** Outline and fill of each color an agent can name. Excalidraw's own palette. */
export const WHITEBOARD_COLORS = {
  gray: ["#495057", "#e9ecef"],
  blue: ["#1971c2", "#a5d8ff"],
  green: ["#2f9e44", "#b2f2bb"],
  orange: ["#f08c00", "#ffec99"],
  red: ["#e03131", "#ffc9c9"],
  purple: ["#9c36b5", "#eebefa"],
} as const;
export type WhiteboardColor = keyof typeof WHITEBOARD_COLORS;
export const WHITEBOARD_INK = "#1e1e1e";

export type WhiteboardPoint = readonly [x: number, y: number];

export interface WhiteboardBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface Versioned {
  readonly id: string;
  readonly version: number;
  readonly versionNonce: number;
}

/** Excalidraw's own rule: the higher version wins, and a tie goes to the lower nonce. */
const isNewer = (candidate: Versioned, current: Versioned) =>
  candidate.version > current.version ||
  (candidate.version === current.version && candidate.versionNonce < current.versionNonce);

/**
 * Joins two copies of the same list, whoever saved last. The order is `incoming`'s; what only
 * `current` has stays, after it.
 */
export function mergeWhiteboardItems<Item extends Versioned>(
  current: ReadonlyArray<Item>,
  incoming: ReadonlyArray<Item>,
): ReadonlyArray<Item> {
  const known = new Map(current.map((item) => [item.id, item]));
  const incomingIds = new Set(incoming.map(({ id }) => id));
  return [
    ...incoming.map((item) => {
      const existing = known.get(item.id);
      return existing === undefined || isNewer(item, existing) ? item : existing;
    }),
    ...current.filter(({ id }) => !incomingIds.has(id)),
  ];
}

export function whiteboardBounds(boxes: ReadonlyArray<WhiteboardBox>): WhiteboardBox | null {
  if (boxes.length === 0) return null;
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  const bottom = Math.max(...boxes.map((box) => box.y + box.height));
  return { x, y, width: right - x, height: bottom - y };
}

/** Where a comment is now, in board coordinates. */
export function whiteboardCommentPosition(
  comment: Pick<WhiteboardComment, "x" | "y" | "elementId">,
  elements: ReadonlyArray<Pick<WhiteboardElement, "id" | "x" | "y" | "isDeleted">>,
): WhiteboardPoint {
  const owner = elements.find(({ id, isDeleted }) => id === comment.elementId && !isDeleted);
  return owner ? [owner.x + comment.x, owner.y + comment.y] : [comment.x, comment.y];
}

const ARTBOARD_LINK_PREFIX = "artboard:";

/** Excalidraw only draws an embeddable that has a link, so an artboard's names itself. */
export const whiteboardArtboardLink = (id: string) => `${ARTBOARD_LINK_PREFIX}${id}`;

export const isWhiteboardArtboardLink = (link: string) => link.startsWith(ARTBOARD_LINK_PREFIX);

export const isWhiteboardArtboard = (element: {
  readonly type: string;
  readonly link?: unknown;
}): boolean =>
  element.type === "embeddable" &&
  typeof element.link === "string" &&
  isWhiteboardArtboardLink(element.link);
