import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { WhiteboardElement } from "@t3tools/contracts/whiteboard";

declare global {
  interface Window {
    EXCALIDRAW_ASSET_PATH?: string;
  }
}

/** Large, so it loads only when a board shows. Its fonts come from this app, not from a CDN. */
export function loadExcalidraw() {
  window.EXCALIDRAW_ASSET_PATH ??= new URL(
    `${import.meta.env.BASE_URL}whiteboard-assets/`,
    window.location.origin,
  ).href;
  return import("@excalidraw/excalidraw");
}

type Excalidraw = Awaited<ReturnType<typeof loadExcalidraw>>;

export type Scene = readonly ExcalidrawElement[];

/** Excalidraw's own elements satisfy the wire schema; its type only lacks the index signature. */
export const toWire = (elements: Scene) => elements as unknown as ReadonlyArray<WhiteboardElement>;

/** Excalidraw leaves fields set to `undefined`, which the JSON schemas reject. */
export const asJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

const fromWire = (elements: ReadonlyArray<WhiteboardElement>) => elements as unknown as Scene;

/** Repairs what an agent drew and measures its text with the real font, which must load first. */
export async function restoreScene(
  excalidraw: Excalidraw,
  elements: ReadonlyArray<WhiteboardElement>,
): Promise<Scene> {
  const texts = elements.filter(({ type, isDeleted }) => type === "text" && !isDeleted);
  if (texts.length > 0) {
    await excalidraw.exportToCanvas({
      elements: excalidraw.restoreElements(fromWire(texts), null),
      files: null,
      maxWidthOrHeight: 64,
    });
  }
  return excalidraw.restoreElements(fromWire(elements), null, {
    refreshDimensions: true,
    repairBindings: true,
  });
}
