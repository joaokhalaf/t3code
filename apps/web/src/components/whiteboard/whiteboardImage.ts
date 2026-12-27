import type { ExcalidrawElementSkeleton } from "@excalidraw/excalidraw/data/transform";
import { isWhiteboardArtboard, whiteboardCommentPosition } from "@t3tools/shared/whiteboard";

import { loadExcalidraw, toWire } from "./excalidraw";
import type { WhiteboardContent } from "./whiteboardSession";

const MAX_IMAGE_SIDE = 1800;
const PIN_SIZE = 32;

/** The board as a picture for the chat, with its comment pins. Artboards are isolated pages, so they show as titled sheets. */
export async function whiteboardImage(name: string, content: WhiteboardContent): Promise<File> {
  const { convertToExcalidrawElements, exportToBlob } = await loadExcalidraw();
  const live = content.elements.filter(({ isDeleted }) => !isDeleted);
  const sheets = live
    .filter(isWhiteboardArtboard)
    .map(({ x, y, width, height, customData }): ExcalidrawElementSkeleton => ({
      type: "rectangle",
      x,
      y,
      width,
      height,
      strokeColor: "#868e96",
      label: { text: String(customData?.title ?? ""), fontSize: Math.max(20, width / 16) },
    }));
  const pins = content.comments
    .filter(({ isDeleted }) => !isDeleted)
    .map((comment, index): ExcalidrawElementSkeleton => {
      const [x, y] = whiteboardCommentPosition(comment, toWire(content.elements));
      return {
        type: "ellipse",
        x: x - PIN_SIZE / 2,
        y: y - PIN_SIZE / 2,
        width: PIN_SIZE,
        height: PIN_SIZE,
        strokeColor: "#e03131",
        backgroundColor: "#ffc9c9",
        fillStyle: "solid",
        roughness: 0,
        label: { text: String(index + 1), fontSize: 16 },
      };
    });
  const blob = await exportToBlob({
    elements: [
      ...convertToExcalidrawElements(sheets),
      ...live.filter((element) => !isWhiteboardArtboard(element)),
      ...convertToExcalidrawElements(pins),
    ],
    files: content.files,
    exportPadding: 32,
    mimeType: "image/png",
    appState: { exportBackground: true, viewBackgroundColor: "#ffffff" },
    getDimensions: (width: number, height: number) => {
      const scale = Math.min(2, MAX_IMAGE_SIDE / Math.max(width, height));
      return { width: width * scale, height: height * scale, scale };
    },
  });
  return new File([blob], `Whiteboard ${name.replace(/[\\/:*?"<>|]/gu, " ")}.png`, {
    type: "image/png",
  });
}
