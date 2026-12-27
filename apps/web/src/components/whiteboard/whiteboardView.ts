import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import { isWhiteboardArtboard, whiteboardBounds } from "@t3tools/shared/whiteboard";
import { useSyncExternalStore } from "react";

import type { Scene } from "./excalidraw";

/** Room for the floating controls, so fitting never hides anything behind them. */
const MARGIN = { left: 64, right: 24, top: 32, bottom: 76 };
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 8;
/** Narrower than this on screen, an artboard is a blank sheet: many live pages at once are heavy. */
export const MIN_LIVE_ARTBOARD_WIDTH = 120;

export interface WhiteboardView {
  readonly tool: string;
  readonly zoom: number;
  /** Selected elements that have a color and an outline. Artboards do not. */
  readonly selectedCount: number;
  readonly strokeColor: string;
  readonly filled: boolean;
  readonly dashed: boolean;
  readonly selectedArtboard: string | null;
  /** The artboard that takes the clicks. */
  readonly activeArtboard: string | null;
  readonly canUndo: boolean;
  readonly canRedo: boolean;
}

const INITIAL_VIEW: WhiteboardView = {
  tool: "selection",
  zoom: 1,
  selectedCount: 0,
  strokeColor: "",
  filled: false,
  dashed: false,
  selectedArtboard: null,
  activeArtboard: null,
  canUndo: false,
  canRedo: false,
};

/** Excalidraw's state that the app's own controls show. */
export function createWhiteboardViewStore() {
  let view = INITIAL_VIEW;
  const listeners = new Set<() => void>();
  return {
    read: () => view,
    update(change: Partial<WhiteboardView>) {
      const keys = Object.keys(change) as Array<keyof WhiteboardView>;
      if (keys.every((key) => change[key] === view[key])) return;
      view = { ...view, ...change };
      for (const listener of listeners) listener();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
export type WhiteboardViewStore = ReturnType<typeof createWhiteboardViewStore>;

export const useWhiteboardView = (store: WhiteboardViewStore) =>
  useSyncExternalStore(store.subscribe, store.read);

export const selectedShapes = (elements: Scene, { selectedElementIds }: AppState) =>
  elements.filter((e) => !e.isDeleted && selectedElementIds[e.id] && !isWhiteboardArtboard(e));

export function readView(elements: Scene, state: AppState): Partial<WhiteboardView> {
  const selected = selectedShapes(elements, state);
  const [first] = selected;
  const active = state.activeEmbeddable;
  return {
    tool: state.activeTool.type,
    zoom: state.zoom.value,
    selectedCount: selected.length,
    strokeColor: first?.strokeColor ?? state.currentItemStrokeColor,
    filled: (first?.backgroundColor ?? state.currentItemBackgroundColor) !== "transparent",
    dashed: (first?.strokeStyle ?? state.currentItemStrokeStyle) === "dashed",
    selectedArtboard:
      elements.find(
        (e) => !e.isDeleted && state.selectedElementIds[e.id] && isWhiteboardArtboard(e),
      )?.id ?? null,
    activeArtboard: active?.state === "active" ? active.element.id : null,
  };
}

const historyButton = (area: Element, action: "undo" | "redo") =>
  area.querySelector<HTMLButtonElement>(`[data-testid="button-${action}"]`);

/** Excalidraw's API cannot undo; its hidden buttons can. */
export const changeHistory = (area: Element | null, action: "undo" | "redo") => {
  if (area) historyButton(area, action)?.click();
};

export function watchHistory(area: Element, store: WhiteboardViewStore): () => void {
  const read = () => {
    const can = (action: "undo" | "redo") => historyButton(area, action)?.disabled === false;
    store.update({ canUndo: can("undo"), canRedo: can("redo") });
  };
  const observer = new MutationObserver(read);
  observer.observe(area, { subtree: true, childList: true, attributeFilter: ["disabled"] });
  read();
  return () => observer.disconnect();
}

const zoomValue = (value: number) => value as AppState["zoom"]["value"];

const freeSpace = (api: ExcalidrawImperativeAPI) => {
  const { width, height } = api.getAppState();
  return {
    width: Math.max(1, width - MARGIN.left - MARGIN.right),
    height: Math.max(1, height - MARGIN.top - MARGIN.bottom),
  };
};

/** Brings the elements into view. An artboard alone shows from its top. */
export function fitInView(api: ExcalidrawImperativeAPI, elements: readonly ExcalidrawElement[]) {
  const bounds = whiteboardBounds(elements);
  if (!bounds) return;
  const free = freeSpace(api);
  const [first] = elements;
  const singleArtboard = elements.length === 1 && first && isWhiteboardArtboard(first);
  const zoom = Math.max(
    MIN_ZOOM,
    Math.min(free.width / bounds.width, singleArtboard ? 1 : free.height / bounds.height, 1),
  );
  const besides = Math.max(0, free.width - bounds.width * zoom) / 2;
  const above = Math.max(0, free.height - bounds.height * zoom) / 2;
  api.updateScene({
    appState: {
      zoom: { value: zoomValue(zoom) },
      scrollX: (MARGIN.left + besides) / zoom - bounds.x,
      scrollY: (MARGIN.top + above) / zoom - bounds.y,
    },
  });
}

/** The whole board, or its first artboard when all of them together would be too small to read. */
export function fitOnOpen(api: ExcalidrawImperativeAPI, scene: Scene) {
  const elements = scene.filter(({ isDeleted }) => !isDeleted);
  const artboard = elements.find(isWhiteboardArtboard);
  const bounds = whiteboardBounds(elements);
  if (artboard && bounds) {
    const free = freeSpace(api);
    const zoom = Math.min(free.width / bounds.width, free.height / bounds.height);
    if (artboard.width * zoom < MIN_LIVE_ARTBOARD_WIDTH) return fitInView(api, [artboard]);
  }
  fitInView(api, elements);
}

/** Zooms around the middle of the board. */
export function zoomTo(api: ExcalidrawImperativeAPI, wanted: number) {
  const { width, height, scrollX, scrollY, zoom } = api.getAppState();
  const next = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, wanted));
  const shift = 1 / next - 1 / zoom.value;
  api.updateScene({
    appState: {
      zoom: { value: zoomValue(next) },
      scrollX: scrollX + (width / 2) * shift,
      scrollY: scrollY + (height / 2) * shift,
    },
  });
}

/** Clicks go to the selected artboard, or to the one that shows most. */
export function playArtboard(api: ExcalidrawImperativeAPI, selected: string | null) {
  const { scrollX, scrollY, zoom, width, height } = api.getAppState();
  const visible = (start: number, size: number, scroll: number, screen: number) =>
    Math.max(
      0,
      Math.min(screen, (start + size + scroll) * zoom.value) -
        Math.max(0, (start + scroll) * zoom.value),
    );
  const area = (e: ExcalidrawElement) =>
    visible(e.x, e.width, scrollX, width) * visible(e.y, e.height, scrollY, height);
  const artboards = api.getSceneElements().filter(isWhiteboardArtboard);
  const element =
    artboards.find(({ id }) => id === selected) ??
    artboards.toSorted((a, b) => area(b) - area(a))[0];
  if (element?.type !== "embeddable") return;
  if (area(element) === 0 || element.width * zoom.value < 280) fitInView(api, [element]);
  api.updateScene({
    appState: { activeEmbeddable: { element, state: "active" }, selectedElementIds: {} },
  });
}
