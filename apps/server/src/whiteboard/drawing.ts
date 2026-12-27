import type { WhiteboardComment, WhiteboardElement } from "@t3tools/contracts/whiteboard";
import {
  isWhiteboardArtboard,
  WHITEBOARD_COLORS,
  WHITEBOARD_INK,
  whiteboardArtboardLink,
  whiteboardBounds,
  type WhiteboardBox,
  type WhiteboardColor,
  whiteboardCommentPosition,
  type WhiteboardPoint,
} from "@t3tools/shared/whiteboard";
import * as Hash from "effect/Hash";

/** A shape the way an agent writes it. */
export interface WhiteboardShape {
  readonly id: string;
  readonly type: "rectangle" | "ellipse" | "diamond" | "text" | "arrow" | "line";
  readonly x?: number | undefined;
  readonly y?: number | undefined;
  readonly width?: number | undefined;
  readonly height?: number | undefined;
  readonly text?: string | undefined;
  readonly size?: number | undefined;
  readonly color?: WhiteboardColor | undefined;
  readonly from?: string | undefined;
  readonly to?: string | undefined;
  readonly points?: ReadonlyArray<WhiteboardPoint> | undefined;
  readonly dashed?: boolean | undefined;
}

type Elements = ReadonlyArray<WhiteboardElement>;
type Target = WhiteboardBox & { readonly id: string; readonly type: string };

const SHAPE_TYPES = new Set(["rectangle", "ellipse", "diamond", "text", "arrow", "line"]);
const LINE_HEIGHT = 1.25;
const LABEL_PADDING = 5;
const ARROW_GAP = 6;
const PARALLEL_ARROW_SPACING = 44;
/** Excalidraw's hand-drawn font. */
const EXCALIFONT = 5;

const isLinear = (type: string) => type === "arrow" || type === "line";
const labelId = (id: string) => `${id}-label`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const bindingOf = (element: WhiteboardElement, end: "startBinding" | "endBinding") => {
  const binding = element[end];
  return isRecord(binding) && typeof binding.elementId === "string" ? binding.elementId : undefined;
};

const textOf = (element: WhiteboardElement) =>
  typeof element.originalText === "string" ? element.originalText : String(element.text ?? "");

export const whiteboardPoints = (element: WhiteboardElement): ReadonlyArray<WhiteboardPoint> =>
  Array.isArray(element.points)
    ? element.points.flatMap((point: unknown): WhiteboardPoint[] =>
        Array.isArray(point) && typeof point[0] === "number" && typeof point[1] === "number"
          ? [[element.x + point[0], element.y + point[1]]]
          : [],
      )
    : [];

const labelOf = (elements: Elements, id: string) => {
  const label = elements.find(({ type, containerId }) => type === "text" && containerId === id);
  return label ? textOf(label) : undefined;
};

/** The way back: an element as an agent would write it. */
function toShape(element: WhiteboardElement, elements: Elements): WhiteboardShape | null {
  const { id, type, x, y, width, height } = element;
  if (!SHAPE_TYPES.has(type)) return null;
  const color = Object.entries(WHITEBOARD_COLORS).find(
    ([, [stroke]]) => stroke === element.strokeColor,
  )?.[0] as WhiteboardColor | undefined;
  const shared = {
    id,
    type: type as WhiteboardShape["type"],
    ...(color && { color }),
    ...(element.strokeStyle === "dashed" && { dashed: true }),
  };
  if (type === "text") {
    return { ...shared, x, y, text: textOf(element), size: Number(element.fontSize ?? 20) };
  }
  const text = labelOf(elements, id);
  if (!isLinear(type)) return { ...shared, x, y, width, height, ...(text && { text }) };
  const from = bindingOf(element, "startBinding");
  const to = bindingOf(element, "endBinding");
  return {
    ...shared,
    ...(text && { text }),
    ...(from && { from }),
    ...(to && { to }),
    ...(!(from && to) && {
      points: whiteboardPoints(element).map(([px, py]) => [Math.round(px), Math.round(py)]),
    }),
  };
}

/** Close to Excalifont's widths. A client measures again with the real font. */
function textWidth(text: string, size: number): number {
  let ems = 0;
  for (const character of text) {
    if (/[ijlt.,;:!'|()[\] ]/u.test(character)) ems += 0.33;
    else if (/[mwMW@%]/u.test(character)) ems += 0.86;
    else if (/[A-Z]/u.test(character)) ems += 0.66;
    else ems += character.codePointAt(0)! > 0x2e80 ? 1 : 0.54;
  }
  return ems * size;
}

function wrapText(text: string, size: number, maxWidth: number): string {
  return text
    .split("\n")
    .flatMap((paragraph) => {
      const lines: string[] = [];
      let line = "";
      for (const word of paragraph.split(" ")) {
        const next = line ? `${line} ${word}` : word;
        if (line && textWidth(next, size) > maxWidth) {
          lines.push(line);
          line = word;
        } else {
          line = next;
        }
      }
      return [...lines, line];
    })
    .join("\n");
}

/** How much of a shape's box its label may use, and what a label of a given size needs. */
const LABEL_SHARE = { ellipse: Math.SQRT1_2, diamond: 0.5 } as const;
const labelShare = (type: string) =>
  type === "ellipse" || type === "diamond" ? LABEL_SHARE[type] : 1;

/** Where the line that leaves `start`, inside the shape, toward `target` crosses the edge. */
function edgePoint(shape: Target, start: WhiteboardPoint, target: WhiteboardPoint) {
  const [dx, dy] = [target[0] - start[0], target[1] - start[1]];
  const length = Math.hypot(dx, dy);
  if (length === 0) return start;
  const [halfWidth, halfHeight] = [shape.width / 2 + ARROW_GAP, shape.height / 2 + ARROW_GAP];
  const [cx, cy] = [shape.x + shape.width / 2, shape.y + shape.height / 2];
  const inside = (t: number) => {
    const px = Math.abs(start[0] + dx * t - cx) / halfWidth;
    const py = Math.abs(start[1] + dy * t - cy) / halfHeight;
    if (shape.type === "ellipse") return px * px + py * py <= 1;
    return shape.type === "diamond" ? px + py <= 1 : Math.max(px, py) <= 1;
  };
  // Bisection, because one search then serves all three outlines.
  let [near, far] = [0, (shape.width + shape.height + 2 * ARROW_GAP) / length];
  for (let step = 0; step < 24; step++) {
    const middle = (near + far) / 2;
    if (inside(middle)) near = middle;
    else far = middle;
  }
  return [start[0] + dx * near, start[1] + dy * near] as const;
}

const centerOf = ({ x, y, width, height }: WhiteboardBox): WhiteboardPoint => [
  x + width / 2,
  y + height / 2,
];

/** Arrows between the same pair of shapes run side by side instead of covering each other. */
function connect(
  from: Target,
  to: Target,
  position: number,
  total: number,
  label: string,
): ReadonlyArray<WhiteboardPoint> {
  if (from.id === to.id) {
    const right = from.x + from.width + ARROW_GAP;
    const [, middle] = centerOf(from);
    // The label centers on the loop's far end, so half of it must fit before the shape.
    const turn = right + Math.max(56, label.length * 5 + 16);
    return [
      [right, middle - 20],
      [turn, middle - 20],
      [turn, middle + 20],
      [right, middle + 20],
    ];
  }
  const [a, b] = [centerOf(from), centerOf(to)];
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  // An arrow going the other way keeps the same side.
  const direction = from.id < to.id ? 1 : -1;
  const room = Math.min(from.width, from.height, to.width, to.height) * 0.7;
  const spacing = Math.min(PARALLEL_ARROW_SPACING, total > 1 ? room / (total - 1) : 0);
  const offset = direction * (position - (total - 1) / 2) * spacing;
  const nx = (-(b[1] - a[1]) / length) * offset;
  const ny = ((b[0] - a[0]) / length) * offset;
  const start: WhiteboardPoint = [a[0] + nx, a[1] + ny];
  const end: WhiteboardPoint = [b[0] + nx, b[1] + ny];
  return [edgePoint(from, start, end), edgePoint(to, end, start)];
}

function freePoints(
  { points, x, y, width = 160, height = 0 }: WhiteboardShape,
  from: Target | undefined,
  to: Target | undefined,
): ReadonlyArray<WhiteboardPoint> | null {
  if (points !== undefined && points.length > 1) {
    const [first, second] = [points[0]!, points[1]!];
    const [beforeLast, last] = [points.at(-2)!, points.at(-1)!];
    return [
      from ? edgePoint(from, centerOf(from), second) : first,
      ...points.slice(1, -1),
      to ? edgePoint(to, centerOf(to), beforeLast) : last,
    ];
  }
  return x === undefined || y === undefined
    ? null
    : [
        [x, y],
        [x + width, y + height],
      ];
}

const overlaps = (a: WhiteboardBox, b: WhiteboardBox) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** How far down a first drawing must go so it does not land on what the board already has. */
function clearance(elements: Elements, shapes: ReadonlyArray<WhiteboardShape>): number {
  const boxes = shapes.flatMap((shape): WhiteboardBox[] => {
    if (shape.points) return shape.points.map(([x, y]) => ({ x, y, width: 0, height: 0 }));
    if (shape.x === undefined || shape.y === undefined) return [];
    return [{ x: shape.x, y: shape.y, width: shape.width ?? 180, height: shape.height ?? 80 }];
  });
  const [added, existing] = [whiteboardBounds(boxes), whiteboardBounds(elements)];
  if (!added || !existing) return 0;
  const lands = boxes.some((box) => elements.some((element) => overlaps(box, element)));
  return lands ? Math.round(existing.y + existing.height + 120 - added.y) : 0;
}

const drawnBy = (element: WhiteboardElement, threadId: string) =>
  isRecord(element.customData) && element.customData.threadId === threadId;

/** What a thread drew on the board, with the labels inside its shapes. */
export function elementsDrawnBy(elements: Elements, threadId: string): Elements {
  const ids = new Set(elements.filter((e) => drawnBy(e, threadId)).map(({ id }) => id));
  return elements.filter(({ id, containerId }) => ids.has(id) || ids.has(String(containerId)));
}

interface DrawResult {
  /** The whole board, with a tombstone for each element that left. */
  readonly elements: Elements;
  readonly movedDownBy: number;
  /** Arrows and lines whose ends do not exist. */
  readonly notDrawn: ReadonlyArray<string>;
}

interface DrawInput {
  readonly elements: Elements;
  readonly shapes: ReadonlyArray<WhiteboardShape>;
  readonly remove: ReadonlyArray<string>;
  readonly threadId: string;
  readonly now: number;
}

/** Puts an agent's shapes on a board. A shape whose id is already there changes only what it names. */
export function drawOnWhiteboard(input: DrawInput): DrawResult {
  const { threadId, now } = input;
  const live = input.elements.filter(({ isDeleted }) => !isDeleted);
  const before = new Map(live.map((element) => [element.id, element]));
  const versions = new Map(input.elements.map(({ id, version }) => [id, version]));

  const shapes = new Map<string, WhiteboardShape>();
  for (const shape of input.shapes) {
    const old = before.get(shape.id);
    const base = old && toShape(old, live);
    if (old && !base) continue;
    const { points, ...rest } = base ?? {};
    const kept = shape.from || shape.to || points === undefined ? rest : { ...rest, points };
    shapes.set(shape.id, { ...kept, ...shape });
  }

  const continues =
    input.shapes.some(({ id }) => before.has(id)) || live.some((e) => drawnBy(e, threadId));
  const movedDownBy = continues ? 0 : clearance(live, [...shapes.values()]);
  if (movedDownBy > 0) {
    for (const [id, shape] of shapes) {
      const { x, y, points } = shape;
      shapes.set(id, {
        ...shape,
        ...((x !== undefined || y !== undefined) && { y: (y ?? 0) + movedDownBy }),
        ...(points && { points: points.map(([px, py]) => [px, py + movedDownBy] as const) }),
      });
    }
  }

  // The thread's own arrows follow the shapes it moved.
  for (const element of live) {
    if (!isLinear(element.type) || shapes.has(element.id) || !drawnBy(element, threadId)) continue;
    const ends = [bindingOf(element, "startBinding"), bindingOf(element, "endBinding")];
    const shape = ends.some((end) => end && shapes.has(end)) && toShape(element, live);
    if (shape) shapes.set(element.id, shape);
  }

  const replaced = new Set([...input.remove, ...shapes.keys()]);
  const staying = live.filter(
    ({ id, containerId }) => !replaced.has(id) && !replaced.has(String(containerId)),
  );

  const created: WhiteboardElement[] = [];
  const create = (
    id: string,
    fields: Record<string, unknown> & WhiteboardBox & { type: string },
  ) => {
    const version = (versions.get(id) ?? 0) + 1;
    const element: WhiteboardElement = {
      angle: 0,
      strokeColor: WHITEBOARD_INK,
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: "solid",
      roughness: 1,
      opacity: 100,
      groupIds: [],
      frameId: null,
      roundness: null,
      seed: Math.abs(Hash.string(id)),
      boundElements: null,
      updated: now,
      link: null,
      locked: false,
      customData: { threadId },
      ...fields,
      id,
      version,
      versionNonce: Math.abs(Hash.string(`${id}:${version}:${now}`)),
      isDeleted: false,
    };
    created.push(element);
    return element;
  };
  const createText = (
    id: string,
    text: string,
    size: number,
    place: (width: number, height: number) => { readonly x: number; readonly y: number },
    label?: { readonly containerId: string; readonly maxWidth: number },
  ) => {
    const wrapped = label ? wrapText(text, size, label.maxWidth) : text;
    const lines = wrapped.split("\n");
    const width = Math.max(...lines.map((line) => textWidth(line, size)));
    const height = lines.length * size * LINE_HEIGHT;
    create(id, {
      type: "text",
      ...place(width, height),
      width,
      height,
      text: wrapped,
      originalText: text,
      fontSize: size,
      fontFamily: EXCALIFONT,
      textAlign: label ? "center" : "left",
      verticalAlign: label ? "middle" : "top",
      containerId: label?.containerId ?? null,
      autoResize: true,
      lineHeight: LINE_HEIGHT,
    });
  };

  const solids = [...shapes.values()].filter(({ type }) => !isLinear(type));
  for (const [index, shape] of solids.entries()) {
    const { id, type, text, size = 20, color } = shape;
    const x = shape.x ?? (index % 4) * 280;
    const y = shape.y ?? Math.floor(index / 4) * 180;
    if (type === "text") {
      createText(id, text ?? "", size, () => ({ x, y }));
      const element = created.at(-1)!;
      if (color)
        created[created.length - 1] = { ...element, strokeColor: WHITEBOARD_COLORS[color][0] };
      continue;
    }
    const width = shape.width ?? 180;
    const share = labelShare(type);
    const maxWidth = width * share - 2 * LABEL_PADDING;
    const lines = text ? wrapText(text, size, maxWidth).split("\n").length : 0;
    // Grows like Excalidraw does, so a long label never leaves its shape.
    const height = Math.max(
      shape.height ?? 80,
      lines * ((size * LINE_HEIGHT) / share) + 2 * LABEL_PADDING,
    );
    create(id, {
      type,
      x,
      y,
      width,
      height,
      ...(color && {
        strokeColor: WHITEBOARD_COLORS[color][0],
        backgroundColor: WHITEBOARD_COLORS[color][1],
      }),
      ...(shape.dashed && { strokeStyle: "dashed" }),
      ...(type === "rectangle" && { roundness: { type: 3 } }),
      ...(text && { boundElements: [{ id: labelId(id), type: "text" }] }),
    });
    if (text) {
      createText(
        labelId(id),
        text,
        size,
        (textW, textH) => ({ x: x + (width - textW) / 2, y: y + (height - textH) / 2 }),
        { containerId: id, maxWidth },
      );
    }
  }

  const targets = new Map<string, Target>(
    [...staying, ...created].map((element) => [element.id, element]),
  );
  const linear = [...shapes.values()].filter(({ type }) => isLinear(type));
  const connections: ReadonlyArray<Pick<WhiteboardShape, "from" | "to">> = [
    ...staying
      .filter(({ type }) => isLinear(type))
      .map((element) => ({
        from: bindingOf(element, "startBinding"),
        to: bindingOf(element, "endBinding"),
      })),
    ...linear,
  ];
  const arrivals = new Map<string, string[]>();
  const notDrawn: string[] = [];
  for (const shape of linear) {
    const from = targets.get(shape.from ?? "");
    const to = targets.get(shape.to ?? "");
    const siblings = connections.filter(
      (other) =>
        (other.from === shape.from && other.to === shape.to) ||
        (other.from === shape.to && other.to === shape.from),
    );
    const points =
      from && to
        ? connect(from, to, siblings.indexOf(shape), siblings.length, shape.text ?? "")
        : freePoints(shape, from, to);
    if (!points) {
      notDrawn.push(shape.id);
      continue;
    }
    const [x, y] = points[0]!;
    const box = whiteboardBounds(
      points.map(([px, py]) => ({ x: px, y: py, width: 0, height: 0 })),
    )!;
    const isArrow = shape.type === "arrow";
    const bind = (target: Target | undefined) => {
      if (!target || !isArrow) return null;
      arrivals.set(target.id, [...(arrivals.get(target.id) ?? []), shape.id]);
      return { elementId: target.id, focus: 0, gap: ARROW_GAP };
    };
    create(shape.id, {
      type: shape.type,
      x,
      y,
      width: box.width,
      height: box.height,
      points: points.map(([px, py]) => [px - x, py - y]),
      lastCommittedPoint: null,
      startBinding: bind(from),
      endBinding: bind(to),
      startArrowhead: null,
      endArrowhead: isArrow ? "arrow" : null,
      ...(isArrow && { elbowed: false }),
      ...(shape.color && { strokeColor: WHITEBOARD_COLORS[shape.color][0] }),
      ...(shape.dashed && { strokeStyle: "dashed" }),
      ...(shape.text && { boundElements: [{ id: labelId(shape.id), type: "text" }] }),
    });
    if (shape.text) {
      const middle = points.length / 2;
      const [a, b] = [points[Math.ceil(middle) - 1]!, points[Math.floor(middle)]!];
      const [cx, cy] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      createText(
        labelId(shape.id),
        shape.text,
        shape.size ?? 16,
        (width, height) => ({ x: cx - width / 2, y: cy - height / 2 }),
        { containerId: shape.id, maxWidth: Math.max(120, box.width * 0.7) },
      );
    }
  }

  const byId = new Map(created.map((element) => [element.id, element]));
  /** Each shape also names the arrows that reach it, so they move together when it is dragged. */
  const withArrivals = (element: WhiteboardElement): WhiteboardElement => {
    if (isLinear(element.type)) return element;
    const old = Array.isArray(element.boundElements) ? element.boundElements : [];
    const kept = old.filter((bound) => byId.has(element.id) || !replaced.has(String(bound?.id)));
    const added = arrivals.get(element.id) ?? [];
    if (added.length === 0 && kept.length === old.length) return element;
    const boundElements = [...kept, ...added.map((id) => ({ id, type: "arrow" }))];
    if (byId.has(element.id)) return { ...element, boundElements };
    return { ...element, boundElements, version: element.version + 1, updated: now };
  };

  const ordered = input.elements.map((element): WhiteboardElement => {
    const next = byId.get(element.id);
    if (next) {
      byId.delete(element.id);
      // Keeps the old place in the stacking order.
      return withArrivals({ ...next, ...(element.index ? { index: element.index } : {}) });
    }
    if (element.isDeleted || staying.includes(element)) return withArrivals(element);
    return { ...element, isDeleted: true, version: element.version + 1, updated: now };
  });
  const added = created.filter(({ id }) => byId.has(id)).map(withArrivals);
  return { elements: [...ordered, ...added], movedDownBy, notDrawn };
}

export interface ArtboardPlacement {
  readonly id: string;
  readonly title: string;
  readonly width: number;
  readonly height: number;
}

/** Adds an artboard to the right of the last one, or resizes the one already there. */
export function placeArtboard(
  elements: Elements,
  artboard: ArtboardPlacement,
  threadId: string,
  now: number,
): Elements {
  const { id, title, width, height } = artboard;
  const old = elements.find((element) => element.id === id);
  const live = elements.filter((element) => !element.isDeleted);
  const artboards = whiteboardBounds(live.filter(isWhiteboardArtboard));
  const everything = whiteboardBounds(live);
  const place = artboards
    ? { x: artboards.x + artboards.width + 80, y: artboards.y }
    : { x: 0, y: everything ? everything.y + everything.height + 160 : 0 };
  const version = (old?.version ?? 0) + 1;
  const next: WhiteboardElement = {
    angle: 0,
    strokeColor: "transparent",
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 1,
    strokeStyle: "solid",
    roughness: 0,
    opacity: 100,
    groupIds: [],
    frameId: null,
    roundness: null,
    seed: 1,
    boundElements: null,
    locked: false,
    ...place,
    ...(old && !old.isDeleted ? old : {}),
    type: "embeddable",
    id,
    width,
    height,
    link: whiteboardArtboardLink(id),
    customData: { threadId, title },
    updated: now,
    version,
    versionNonce: Math.abs(Hash.string(`${id}:${version}:${now}`)),
    isDeleted: false,
  };
  return old ? elements.map((element) => (element === old ? next : element)) : [...elements, next];
}

export const artboardTitle = (element: WhiteboardElement) =>
  isRecord(element.customData) && typeof element.customData.title === "string"
    ? element.customData.title
    : "";

/** The board as text, for an agent to read next to its picture. */
export function describeWhiteboard(all: Elements, allComments: ReadonlyArray<WhiteboardComment>) {
  const elements = all.filter(({ isDeleted }) => !isDeleted);
  const round = ({ x, y, width, height }: WhiteboardBox) => ({
    x: Math.round(x),
    y: Math.round(y),
    width: Math.round(width),
    height: Math.round(height),
  });
  const artboards = elements.filter(isWhiteboardArtboard);
  const shapes = elements.flatMap((element): ReadonlyArray<object> => {
    // A shape already carries the text inside it.
    if (isWhiteboardArtboard(element) || element.containerId) return [];
    const shape = toShape(element, elements);
    if (shape && isLinear(shape.type)) return [shape];
    return [{ ...(shape ?? { id: element.id, type: element.type }), ...round(element) }];
  });
  return {
    shapes,
    artboards: artboards.map((element) => ({
      id: element.id,
      title: artboardTitle(element),
      ...round(element),
    })),
    comments: allComments
      .filter(({ isDeleted }) => !isDeleted)
      .map((comment, index) => {
        const [x, y] = whiteboardCommentPosition(comment, elements);
        return {
          id: comment.id,
          number: index + 1,
          text: comment.text,
          x: Math.round(x),
          y: Math.round(y),
          ...(comment.elementId && { on: comment.elementId }),
          ...(comment.target && { pointsAt: comment.target }),
        };
      }),
  };
}
