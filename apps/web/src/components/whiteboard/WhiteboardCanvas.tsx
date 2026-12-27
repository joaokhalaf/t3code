import "@excalidraw/excalidraw/index.css";
import "./whiteboard.css";
import { Excalidraw, getSceneVersion } from "@excalidraw/excalidraw";
import type { ExcalidrawElement } from "@excalidraw/excalidraw/element/types";
import type { AppState } from "@excalidraw/excalidraw/types";
import { isWhiteboardArtboard, isWhiteboardArtboardLink } from "@t3tools/shared/whiteboard";
import { useGT, useLocale } from "gt-react";
import { useState } from "react";

import { useTheme } from "../../hooks/useTheme";
import { artboardDocument } from "./artboardDocument";
import { WhiteboardComments } from "./WhiteboardComments";
import { WhiteboardToolbars } from "./WhiteboardToolbars";
import type { WhiteboardSession, WhiteboardSessionSnapshot } from "./whiteboardSession";
import {
  createWhiteboardViewStore,
  fitOnOpen,
  MIN_LIVE_ARTBOARD_WIDTH,
  readView,
  watchHistory,
} from "./whiteboardView";

const UI_OPTIONS = {
  canvasActions: {
    changeViewBackgroundColor: false,
    clearCanvas: false,
    export: false,
    loadScene: false,
    saveToActiveFile: false,
    toggleTheme: false,
    saveAsImage: false,
  },
} as const;

const GRID_STEP = 40;

/** The dots move with the zoom, but never get too tight or too far apart. */
const gridStep = (zoom: number) => {
  const step = GRID_STEP * zoom;
  return step * 2 ** -Math.floor(Math.log2(step / 32));
};

/** One board in Excalidraw. Change `key` along with `session`. */
export default function WhiteboardCanvas({
  session,
  snapshot: { content },
  onAddToChat,
}: {
  readonly session: WhiteboardSession;
  readonly snapshot: WhiteboardSessionSnapshot;
  readonly onAddToChat: (() => void) | undefined;
}) {
  const gt = useGT();
  const locale = useLocale();
  const { resolvedTheme } = useTheme();
  const [view] = useState(createWhiteboardViewStore);
  const [area, setArea] = useState<HTMLElement | null>(null);
  const [commenting, setCommenting] = useState(false);
  const artboards = new Map(content.artboards.map((artboard) => [artboard.id, artboard]));

  const mount = (node: HTMLElement) => {
    setArea(node);
    const stopWatching = watchHistory(node, view);
    return () => {
      stopWatching();
      session.attach(null);
    };
  };
  // Pins and dots follow the scroll through these variables, with no React render per frame.
  const follow = ({ scrollX, scrollY, zoom }: AppState) => {
    area?.style.setProperty("--board-scroll-x", String(scrollX));
    area?.style.setProperty("--board-scroll-y", String(scrollY));
    area?.style.setProperty("--board-zoom", String(zoom.value));
    area?.style.setProperty("--board-grid", `${gridStep(zoom.value)}px`);
  };

  return (
    <section
      ref={mount}
      aria-label={gt`Whiteboard`}
      data-whiteboard
      className="relative min-h-0 flex-1 overflow-hidden"
    >
      <Excalidraw
        theme={resolvedTheme}
        langCode={locale}
        aiEnabled={false}
        UIOptions={UI_OPTIONS}
        excalidrawAPI={(api) => {
          session.attach(api);
          // Excalidraw is still inside its first render here.
          setTimeout(() => {
            if (session.editor === api) fitOnOpen(api, content.elements);
          });
        }}
        initialData={() => ({
          elements: content.elements,
          files: content.files,
          appState: { viewBackgroundColor: "transparent" },
        })}
        onChange={(elements, state, files) => {
          follow(state);
          view.update(readView(elements, state));
          if (!state.isLoading) session.sceneChanged(getSceneVersion(elements), elements, files);
        }}
        onLinkOpen={({ link }, event) => {
          event.preventDefault();
          if (link && /^https?:/u.test(link)) window.open(link, "_blank", "noopener");
        }}
        validateEmbeddable={isWhiteboardArtboardLink}
        renderEmbeddable={(element, state) => (
          <Artboard
            element={element}
            html={artboards.get(element.id)?.html}
            live={element.width * state.zoom.value >= MIN_LIVE_ARTBOARD_WIDTH}
          />
        )}
      />
      <WhiteboardComments
        session={session}
        content={content}
        view={view}
        commenting={commenting}
        onCommentingChange={setCommenting}
      />
      <WhiteboardToolbars
        area={area}
        session={session}
        content={content}
        view={view}
        commenting={commenting}
        onCommentingChange={setCommenting}
        onAddToChat={onAddToChat}
      />
    </section>
  );
}

function Artboard({
  element,
  html,
  live,
}: {
  readonly element: ExcalidrawElement;
  readonly html: string | undefined;
  readonly live: boolean;
}) {
  if (!isWhiteboardArtboard(element)) return null;
  if (!live || html === undefined) return <div className="absolute inset-0 bg-muted" />;
  return (
    <iframe
      title={String(element.customData?.title ?? "")}
      data-artboard={element.id}
      sandbox="allow-scripts"
      srcDoc={artboardDocument(html)}
      className="absolute inset-0 size-full border-0 bg-white"
    />
  );
}
