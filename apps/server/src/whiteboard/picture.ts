import type { WhiteboardElement, WhiteboardFile } from "@t3tools/contracts/whiteboard";
import { isWhiteboardArtboard, whiteboardBounds } from "@t3tools/shared/whiteboard";
import { HTML_RENDER_COLUMN_WIDTH } from "@t3tools/shared/htmlRender";

import { artboardTitle, whiteboardPoints } from "./drawing.ts";

const MARGIN = 24;
const MAX_PICTURE_HEIGHT = 1600;

const escape = (text: string) =>
  text.replace(/[&<>"]/gu, (character) => `&#${character.codePointAt(0)};`);

/** What Excalidraw's dark mode (`invert(93%) hue-rotate(180deg)`) makes of a color. */
function darkColor(hex: string): string {
  const [r, g, b] = [1, 3, 5].map(
    (at) => 0.93 * 255 - 0.86 * Number.parseInt(hex.slice(at, at + 2), 16),
  ) as [number, number, number];
  const channels = [
    -0.574 * r + 1.43 * g + 0.144 * b,
    0.426 * r + 0.43 * g + 0.144 * b,
    0.426 * r + 1.43 * g - 0.856 * b,
  ].map((value) => Math.round(Math.min(255, Math.max(0, value))));
  return `rgb(${channels.join(" ")})`;
}

/** The attribute is for browsers without `light-dark()`, which skip the style. */
function paint(property: "fill" | "stroke", value: unknown, fallback = "#1e1e1e"): string {
  const color = typeof value === "string" ? value : fallback;
  if (!/^#[\da-f]{6}$/iu.test(color)) return `${property}="${escape(color)}"`;
  return `${property}="${color}" style="${property}:light-dark(${color},${darkColor(color)})"`;
}

const stroke = (element: WhiteboardElement) => {
  const width = Number(element.strokeWidth ?? 2);
  const dash =
    element.strokeStyle === "dashed"
      ? ` stroke-dasharray="8 ${8 + width}"`
      : element.strokeStyle === "dotted"
        ? ` stroke-dasharray="1.5 ${6 + width}"`
        : "";
  return `${paint("stroke", element.strokeColor)} stroke-width="${width}"${dash}`;
};

const hasFill = ({ backgroundColor }: WhiteboardElement) =>
  typeof backgroundColor === "string" && backgroundColor !== "transparent";

const polyline = (points: ReadonlyArray<readonly [number, number]>) =>
  points.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");

function arrowhead(points: ReadonlyArray<readonly [number, number]>, element: WhiteboardElement) {
  const [before, tip] = [points.at(-2), points.at(-1)];
  if (!before || !tip) return "";
  const angle = Math.atan2(tip[1] - before[1], tip[0] - before[0]);
  const side = (turn: number) =>
    [tip[0] - 14 * Math.cos(angle + turn), tip[1] - 14 * Math.sin(angle + turn)] as const;
  return `<polyline points="${polyline([side(0.42), tip, side(-0.42)])}" fill="none" ${paint("stroke", element.strokeColor)} stroke-width="${Number(element.strokeWidth ?? 2)}"/>`;
}

function text(element: WhiteboardElement, onArrow: boolean) {
  const size = Number(element.fontSize ?? 20);
  const lines = String(element.text ?? "").split("\n");
  const align = element.textAlign === "center" ? 0.5 : element.textAlign === "right" ? 1 : 0;
  const anchor = align === 0.5 ? "middle" : align === 1 ? "end" : "start";
  const x = element.x + element.width * align;
  const lineHeight = element.height / lines.length;
  const spans = lines
    .map(
      (line, index) =>
        `<tspan x="${x}" y="${element.y + lineHeight * (index + 0.5)}">${escape(line)}</tspan>`,
    )
    .join("");
  // An arrow's label sits on its line, so the line stops around the letters.
  return `<text${onArrow ? ' class="on-arrow"' : ""} font-size="${size}" text-anchor="${anchor}" dominant-baseline="central" ${paint("fill", element.strokeColor)}>${spans}</text>`;
}

function draw(
  element: WhiteboardElement,
  arrows: ReadonlySet<string>,
  files: ReadonlyMap<string, WhiteboardFile>,
): string {
  const { type, x, y, width, height } = element;
  // Two passes, because one element cannot hold both style attributes.
  const outline = (tag: string) =>
    `${hasFill(element) ? `<${tag} ${paint("fill", element.backgroundColor)}/>` : ""}<${tag} fill="none" ${stroke(element)}/>`;
  if (isWhiteboardArtboard(element)) {
    const size = Math.max(16, Math.min(48, width / 14));
    return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="8" fill="#fff" stroke="#868e96" stroke-width="2"/><text x="${x + width / 2}" y="${y + height / 2}" font-size="${size}" text-anchor="middle" fill="#495057">${escape(artboardTitle(element))}</text>`;
  }
  switch (type) {
    case "rectangle":
      return outline(
        `rect x="${x}" y="${y}" width="${width}" height="${height}" rx="${element.roundness ? Math.min(16, width / 4, height / 4) : 0}"`,
      );
    case "ellipse":
      return outline(
        `ellipse cx="${x + width / 2}" cy="${y + height / 2}" rx="${width / 2}" ry="${height / 2}"`,
      );
    case "diamond":
      return outline(
        `polygon points="${x + width / 2},${y} ${x + width},${y + height / 2} ${x + width / 2},${y + height} ${x},${y + height / 2}"`,
      );
    case "text":
      return text(element, arrows.has(String(element.containerId)));
    case "arrow":
    case "line":
    case "freedraw": {
      const points = whiteboardPoints(element);
      const path = `polyline points="${polyline(points)}"`;
      const line = type === "line" ? outline(path) : `<${path} fill="none" ${stroke(element)}/>`;
      return element.endArrowhead ? line + arrowhead(points, element) : line;
    }
    case "image": {
      const file = files.get(String(element.fileId));
      return file && /^data:image\/[\w+.-]+;base64,[\w+/=]+$/u.test(file.dataURL)
        ? `<image x="${x}" y="${y}" width="${width}" height="${height}" preserveAspectRatio="none" href="${file.dataURL}"/>`
        : "";
    }
    default:
      return "";
  }
}

const turned = (element: WhiteboardElement, content: string) => {
  const angle = Number(element.angle ?? 0);
  if (!angle || !content) return content;
  const [cx, cy] = [element.x + element.width / 2, element.y + element.height / 2];
  return `<g transform="rotate(${(angle * 180) / Math.PI} ${cx} ${cy})">${content}</g>`;
};

export interface WhiteboardPicture {
  readonly html: string;
  readonly height: number;
}

/** The board as a self-contained page that follows the reader's theme. Null for an empty board. */
export function whiteboardPicture(
  all: ReadonlyArray<WhiteboardElement>,
  files: ReadonlyArray<WhiteboardFile>,
): WhiteboardPicture | null {
  const elements = all.filter(({ isDeleted }) => !isDeleted);
  const bounds = whiteboardBounds(
    elements.flatMap((element) =>
      element.type === "arrow" || element.type === "line"
        ? whiteboardPoints(element).map(([x, y]) => ({ x, y, width: 0, height: 0 }))
        : [element],
    ),
  );
  if (!bounds) return null;
  const width = bounds.width + 2 * MARGIN;
  const height = bounds.height + 2 * MARGIN;
  const byId = new Map(files.map((file) => [file.id, file]));
  const arrows = new Set(elements.filter(({ type }) => type === "arrow").map(({ id }) => id));
  const body = elements.map((element) => turned(element, draw(element, arrows, byId))).join("");
  const scale = Math.min(1, HTML_RENDER_COLUMN_WIDTH / width, MAX_PICTURE_HEIGHT / height);
  const shownHeight = Math.max(80, Math.ceil(height * scale));
  const html = `<!doctype html><html><head><meta charset="utf-8"><style>
svg{display:block;margin:0 auto;width:100%;max-width:${Math.ceil(width * scale)}px;height:auto;font-family:"Excalifont","Comic Neue","Segoe Print","Bradley Hand",var(--font-sans),sans-serif}
polyline{stroke-linecap:round;stroke-linejoin:round}
.on-arrow{paint-order:stroke;stroke:var(--background);stroke-width:8px;stroke-linejoin:round}
</style></head><body><svg viewBox="${bounds.x - MARGIN} ${bounds.y - MARGIN} ${width} ${height}" role="img">${body}</svg></body></html>`;
  return { html, height: shownHeight };
}
