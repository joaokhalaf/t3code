import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { AppState, ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import {
  isWhiteboardArtboard,
  WHITEBOARD_COLORS,
  WHITEBOARD_INK,
} from "@t3tools/shared/whiteboard";
import { msg, T, useGT, useMessages } from "gt-react";
import {
  ArrowUpRightIcon,
  CircleIcon,
  DiamondIcon,
  EraserIcon,
  FrameIcon,
  ImageIcon,
  MaximizeIcon,
  MessageSquarePlusIcon,
  MessageSquareTextIcon,
  MinusIcon,
  MousePointer2Icon,
  PaintBucketIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  Redo2Icon,
  SlashIcon,
  SquareDashedIcon,
  SquareIcon,
  Trash2Icon,
  TypeIcon,
  Undo2Icon,
  type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "../../lib/utils";
import { Button } from "../ui/button";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import type { WhiteboardContent, WhiteboardSession } from "./whiteboardSession";
import {
  changeHistory,
  fitInView,
  playArtboard,
  selectedShapes,
  useWhiteboardView,
  type WhiteboardViewStore,
  zoomTo,
} from "./whiteboardView";

const TOOLS = [
  ["selection", msg("Select"), MousePointer2Icon],
  ["freedraw", msg("Pencil"), PencilIcon],
  ["rectangle", msg("Rectangle"), SquareIcon],
  ["ellipse", msg("Ellipse"), CircleIcon],
  ["diamond", msg("Diamond"), DiamondIcon],
  ["arrow", msg("Arrow"), ArrowUpRightIcon],
  ["line", msg("Line"), SlashIcon],
  ["text", msg("Text"), TypeIcon],
  ["image", msg("Image"), ImageIcon],
  ["eraser", msg("Eraser"), EraserIcon],
] as const;

const STYLED_TOOLS = new Set([
  "freedraw",
  "rectangle",
  "ellipse",
  "diamond",
  "arrow",
  "line",
  "text",
]);

const COLORS = [
  [msg("Ink"), WHITEBOARD_INK, "#e9ecef"],
  [msg("Gray"), ...WHITEBOARD_COLORS.gray],
  [msg("Blue"), ...WHITEBOARD_COLORS.blue],
  [msg("Green"), ...WHITEBOARD_COLORS.green],
  [msg("Orange"), ...WHITEBOARD_COLORS.orange],
  [msg("Red"), ...WHITEBOARD_COLORS.red],
  [msg("Purple"), ...WHITEBOARD_COLORS.purple],
] as const;

type Run = (action: (api: ExcalidrawImperativeAPI) => void) => () => void;

export function WhiteboardToolbars({
  area,
  session,
  content,
  view,
  commenting,
  onCommentingChange,
  onAddToChat,
}: {
  readonly area: HTMLElement | null;
  readonly session: WhiteboardSession;
  readonly content: WhiteboardContent;
  readonly view: WhiteboardViewStore;
  readonly commenting: boolean;
  readonly onCommentingChange: (commenting: boolean) => void;
  readonly onAddToChat: (() => void) | undefined;
}) {
  const gt = useGT();
  const messages = useMessages();
  const { tool, zoom, selectedCount, activeArtboard, selectedArtboard, canUndo, canRedo } =
    useWhiteboardView(view);
  const live = content.elements.filter(({ isDeleted }) => !isDeleted);
  const artboards = live.filter(isWhiteboardArtboard);
  const isEmpty = live.length === 0 && content.comments.every(({ isDeleted }) => isDeleted);
  const run: Run = (action) => () => {
    if (session.editor) action(session.editor);
  };

  return (
    <>
      <Bar
        label={gt`Drawing tools`}
        className="top-[calc(50%-1.5rem)] left-3 max-h-[calc(100%-5.5rem)] -translate-y-1/2 flex-col overflow-y-auto [scrollbar-width:none]"
      >
        {TOOLS.map(([type, label, Icon]) => (
          <BarButton
            key={type}
            label={messages(label)}
            side="right"
            pressed={!commenting && tool === type}
            icon={Icon}
            onClick={run((api) => {
              onCommentingChange(false);
              api.setActiveTool({ type });
            })}
          />
        ))}
        <BarButton
          label={gt`Comment`}
          side="right"
          pressed={commenting}
          icon={MessageSquareTextIcon}
          onClick={() => onCommentingChange(!commenting)}
        />
      </Bar>

      {!commenting && (selectedCount > 0 || STYLED_TOOLS.has(tool)) ? (
        <StyleBar run={run} view={view} />
      ) : null}

      <Bar label={gt`Board`} className="bottom-3 left-1/2 -translate-x-1/2">
        <BarButton
          label={gt`Undo`}
          disabled={!canUndo}
          icon={Undo2Icon}
          onClick={() => changeHistory(area, "undo")}
        />
        <BarButton
          label={gt`Redo`}
          disabled={!canRedo}
          icon={Redo2Icon}
          onClick={() => changeHistory(area, "redo")}
        />
        <Divider />
        <BarButton
          label={gt`Zoom out`}
          icon={MinusIcon}
          onClick={run((api) => zoomTo(api, zoom / 1.25))}
        />
        <Menu>
          <MenuTrigger
            render={
              <Button aria-label={gt`Zoom options`} size="sm-pill" variant="ghost-muted">
                <span className="w-8 text-center text-xs tabular-nums">
                  {Math.round(zoom * 100)}%
                </span>
              </Button>
            }
          />
          <MenuPopup align="center" side="top" sideOffset={8}>
            <MenuItem onClick={run((api) => fitInView(api, live))}>
              <MaximizeIcon />
              <T>Fit everything</T>
            </MenuItem>
            <MenuItem onClick={run((api) => zoomTo(api, 1))}>
              <SquareIcon />
              <T>Actual size</T>
            </MenuItem>
            {artboards.length > 0 ? <MenuSeparator /> : null}
            {artboards.map((artboard) => (
              <MenuItem key={artboard.id} onClick={run((api) => fitInView(api, [artboard]))}>
                <FrameIcon />
                <span className="truncate" dir="auto">
                  {String(artboard.customData?.title ?? "")}
                </span>
              </MenuItem>
            ))}
          </MenuPopup>
        </Menu>
        <BarButton
          label={gt`Zoom in`}
          icon={PlusIcon}
          onClick={run((api) => zoomTo(api, zoom * 1.25))}
        />
        {artboards.length > 0 ? (
          <>
            <Divider />
            <BarButton
              label={activeArtboard ? gt`Back to the board` : gt`Click inside the artboard`}
              pressed={activeArtboard !== null}
              icon={activeArtboard ? SquareIcon : PlayIcon}
              onClick={run((api) => {
                onCommentingChange(false);
                if (activeArtboard) api.updateScene({ appState: { activeEmbeddable: null } });
                else playArtboard(api, selectedArtboard);
              })}
            />
          </>
        ) : null}
        {onAddToChat ? (
          <>
            <Divider />
            <BarButton
              label={gt`Add to chat`}
              disabled={isEmpty}
              icon={MessageSquarePlusIcon}
              onClick={onAddToChat}
            />
          </>
        ) : null}
      </Bar>
    </>
  );
}

function StyleBar({ run, view }: { readonly run: Run; readonly view: WhiteboardViewStore }) {
  const gt = useGT();
  const messages = useMessages();
  const { strokeColor, filled, dashed, selectedCount } = useWhiteboardView(view);
  const fillFor = COLORS.find(([, stroke]) => stroke === strokeColor)?.[2] ?? "#e9ecef";
  return (
    <Bar label={gt`Style`} className="bottom-14 left-1/2 -translate-x-1/2">
      {COLORS.map(([label, stroke, fill]) => (
        <button
          key={stroke}
          type="button"
          aria-label={messages(label)}
          aria-pressed={strokeColor === stroke}
          className="group flex h-7 w-6 cursor-pointer items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
          onClick={run((api) =>
            restyle(api, { strokeColor: stroke, ...(filled && { backgroundColor: fill }) }),
          )}
        >
          {/* The dark canvas inverts its colors like this. */}
          <span
            className="size-3.5 rounded-full -outline-offset-5 group-aria-pressed:outline-2 group-aria-pressed:outline-white dark:hue-rotate-180 dark:invert"
            style={{ background: stroke }}
          />
        </button>
      ))}
      <Divider />
      <BarButton
        label={gt`Fill`}
        pressed={filled}
        icon={PaintBucketIcon}
        onClick={run((api) =>
          restyle(api, { backgroundColor: filled ? "transparent" : fillFor, fillStyle: "solid" }),
        )}
      />
      <BarButton
        label={gt`Dashed`}
        pressed={dashed}
        icon={SquareDashedIcon}
        onClick={run((api) => restyle(api, { strokeStyle: dashed ? "solid" : "dashed" }))}
      />
      {selectedCount > 0 ? (
        <BarButton label={gt`Delete`} icon={Trash2Icon} onClick={run(deleteSelected)} />
      ) : null}
    </Bar>
  );
}

function Bar({
  label,
  className,
  children,
}: {
  readonly label: string;
  readonly className: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      role="toolbar"
      aria-label={label}
      className={cn(
        "absolute z-3 flex items-center gap-0.5 rounded-full border bg-popover p-1 text-popover-foreground shadow-lg/5",
        className,
      )}
      // Focus stays on the drawing, or its keyboard shortcuts stop after a click here.
      onMouseDown={(event) => event.preventDefault()}
    >
      {children}
    </div>
  );
}

function BarButton({
  label,
  icon: Icon,
  side = "top",
  pressed,
  disabled,
  onClick,
}: {
  readonly label: string;
  readonly icon: LucideIcon;
  readonly side?: "top" | "right";
  readonly pressed?: boolean;
  readonly disabled?: boolean;
  readonly onClick: () => void;
}) {
  return (
    <SharedTooltipTrigger
      label={label}
      side={side}
      render={
        <Button
          aria-label={label}
          aria-pressed={pressed}
          data-pressed={pressed ? "" : undefined}
          disabled={disabled}
          size="icon-sm-pill"
          variant="ghost-muted"
          onClick={onClick}
        />
      }
    >
      <Icon />
    </SharedTooltipTrigger>
  );
}

const Divider = () => <span aria-hidden className="mx-0.5 h-4 w-px shrink-0 bg-border" />;

interface Style {
  readonly strokeColor?: string;
  readonly backgroundColor?: string;
  readonly fillStyle?: AppState["currentItemFillStyle"];
  readonly strokeStyle?: AppState["currentItemStrokeStyle"];
}

/** Changes what is selected, and what is drawn next. */
function restyle(api: ExcalidrawImperativeAPI, style: Style) {
  const elements = api.getSceneElementsIncludingDeleted();
  const state = api.getAppState();
  const targets = new Set(selectedShapes(elements, state).map(({ id }) => id));
  api.updateScene({
    elements: elements.map((e) => (targets.has(e.id) ? newElementWith(e, style) : e)),
    appState: {
      currentItemStrokeColor: style.strokeColor ?? state.currentItemStrokeColor,
      currentItemBackgroundColor: style.backgroundColor ?? state.currentItemBackgroundColor,
      currentItemFillStyle: style.fillStyle ?? state.currentItemFillStyle,
      currentItemStrokeStyle: style.strokeStyle ?? state.currentItemStrokeStyle,
    },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
}

function deleteSelected(api: ExcalidrawImperativeAPI) {
  const elements = api.getSceneElementsIncludingDeleted();
  const targets = new Set(selectedShapes(elements, api.getAppState()).map(({ id }) => id));
  api.updateScene({
    // The text inside a shape leaves with it.
    elements: elements.map((e) =>
      targets.has(e.id) || (e.type === "text" && e.containerId && targets.has(e.containerId))
        ? newElementWith(e, { isDeleted: true })
        : e,
    ),
    appState: { selectedElementIds: {} },
    captureUpdate: CaptureUpdateAction.IMMEDIATELY,
  });
}
