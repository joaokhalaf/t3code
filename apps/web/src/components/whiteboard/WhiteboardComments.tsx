import type { WhiteboardComment } from "@t3tools/contracts/whiteboard";
import { isWhiteboardArtboard, whiteboardCommentPosition } from "@t3tools/shared/whiteboard";
import { T, useGT } from "gt-react";
import { Trash2Icon } from "lucide-react";
import { type MouseEvent, useState } from "react";

import { randomUUID } from "../../lib/utils";
import { Button } from "../ui/button";
import { Textarea } from "../ui/textarea";
import { artboardTargetAt } from "./artboardDocument";
import { type Scene, toWire } from "./excalidraw";
import type { WhiteboardContent, WhiteboardSession } from "./whiteboardSession";
import type { WhiteboardViewStore } from "./whiteboardView";

type Draft = Omit<WhiteboardComment, "version" | "versionNonce" | "isDeleted">;

/** A board coordinate as a CSS length that follows the scroll and the zoom. */
const onScreen = (value: number, axis: "x" | "y") =>
  `(${value} + var(--board-scroll-${axis}, 0)) * var(--board-zoom, 1) * 1px`;

/** The topmost element at a point. Without one, the comment belongs to the board. */
const elementAt = (elements: Scene, x: number, y: number) =>
  elements.findLast(
    (e) =>
      !e.isDeleted &&
      e.type !== "arrow" &&
      e.type !== "line" &&
      !(e.type === "text" && e.containerId) &&
      x >= e.x &&
      x <= e.x + e.width &&
      y >= e.y &&
      y <= e.y + e.height,
  );

export function WhiteboardComments({
  session,
  content: { elements, comments },
  view,
  commenting,
  onCommentingChange,
}: {
  readonly session: WhiteboardSession;
  readonly content: WhiteboardContent;
  readonly view: WhiteboardViewStore;
  readonly commenting: boolean;
  readonly onCommentingChange: (commenting: boolean) => void;
}) {
  const gt = useGT();
  const [open, setOpen] = useState<Draft | null>(null);
  const shown = comments.filter(({ isDeleted }) => !isDeleted);

  const place = async (event: MouseEvent<HTMLButtonElement>) => {
    const area = event.currentTarget;
    const { left, top } = area.getBoundingClientRect();
    const style = getComputedStyle(area);
    const scroll = (axis: "x" | "y") =>
      Number(style.getPropertyValue(`--board-scroll-${axis}`) || 0);
    const { zoom } = view.read();
    const x = (event.clientX - left) / zoom - scroll("x");
    const y = (event.clientY - top) / zoom - scroll("y");
    const owner = elementAt(elements, x, y);
    const [dx, dy] = [x - (owner?.x ?? 0), y - (owner?.y ?? 0)];
    const frame = owner
      ? (area
          .closest("[data-whiteboard]")
          ?.querySelector<HTMLIFrameElement>(`iframe[data-artboard="${CSS.escape(owner.id)}"]`) ??
        null)
      : null;
    onCommentingChange(false);
    const target = await artboardTargetAt(frame, dx, dy);
    setOpen({ id: randomUUID(), x: dx, y: dy, text: "", elementId: owner?.id ?? null, target });
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-2 overflow-hidden">
      {elements.map((element) =>
        !element.isDeleted && isWhiteboardArtboard(element) ? (
          <span
            key={element.id}
            dir="auto"
            className="absolute -translate-y-full truncate pb-1.5 font-medium text-muted-foreground text-xs"
            style={{
              left: `calc(${onScreen(element.x, "x")})`,
              top: `calc(${onScreen(element.y, "y")})`,
              width: `calc(${element.width} * var(--board-zoom, 1) * 1px)`,
            }}
          >
            {String(element.customData?.title ?? "")}
          </span>
        ) : null,
      )}
      {commenting ? (
        <button
          type="button"
          aria-label={gt`Click where you want to comment`}
          className="pointer-events-auto absolute inset-0 cursor-crosshair"
          onClick={(event) => void place(event)}
          onKeyDown={(event) => event.key === "Escape" && onCommentingChange(false)}
          onWheel={({ currentTarget, nativeEvent }) => {
            // The wheel keeps moving the board underneath.
            currentTarget
              .closest("[data-whiteboard]")
              ?.querySelector("canvas.interactive")
              ?.dispatchEvent(new WheelEvent("wheel", nativeEvent));
          }}
        />
      ) : null}
      {shown.map((comment, index) => {
        const [x, y] = whiteboardCommentPosition(comment, toWire(elements));
        return (
          <button
            key={comment.id}
            type="button"
            aria-label={gt`Comment ${{ number: index + 1 }}: ${{ text: comment.text }}`}
            className="pointer-events-auto absolute flex size-6 -translate-y-full cursor-pointer items-center justify-center rounded-full rounded-bl-none bg-foreground font-semibold text-background text-xs tabular-nums shadow-md outline-none ring-2 ring-background focus-visible:ring-ring"
            style={{ left: `calc(${onScreen(x, "x")})`, top: `calc(${onScreen(y, "y")})` }}
            onClick={() => setOpen(comment)}
          >
            {index + 1}
          </button>
        );
      })}
      {open ? (
        <CommentEditor
          key={open.id}
          comment={open}
          position={whiteboardCommentPosition(open, toWire(elements))}
          onSave={(text) => {
            session.putComment({
              id: open.id,
              x: open.x,
              y: open.y,
              elementId: open.elementId,
              target: open.target,
              text,
            });
            setOpen(null);
          }}
          onDelete={
            shown.some(({ id }) => id === open.id)
              ? () => {
                  session.removeComment(open.id);
                  setOpen(null);
                }
              : undefined
          }
          onClose={() => setOpen(null)}
        />
      ) : null}
    </div>
  );
}

const focusOnMount = (node: HTMLTextAreaElement | null) => node?.focus();

function CommentEditor({
  comment,
  position: [x, y],
  onSave,
  onDelete,
  onClose,
}: {
  readonly comment: Draft;
  readonly position: readonly [number, number];
  readonly onSave: (text: string) => void;
  readonly onDelete: (() => void) | undefined;
  readonly onClose: () => void;
}) {
  const gt = useGT();
  const [text, setText] = useState(comment.text);
  const isEmpty = text.trim() === "";
  return (
    <fieldset
      aria-label={gt`Comment`}
      className="pointer-events-auto absolute flex w-64 flex-col gap-2 rounded-xl border bg-popover p-2 text-popover-foreground shadow-lg/5"
      style={{
        left: `clamp(3.5rem, ${onScreen(x, "x")}, 100% - 16.75rem)`,
        top: `clamp(0.5rem, ${onScreen(y, "y")} + 0.5rem, 100% - 11rem)`,
      }}
      onKeyDown={(event) => {
        // Keys typed here are not the board's shortcuts.
        event.stopPropagation();
        if (event.key === "Escape") onClose();
      }}
    >
      <Textarea
        ref={focusOnMount}
        aria-label={gt`Comment text`}
        placeholder={gt`Add a comment`}
        size="sm"
        rows={2}
        maxLength={4000}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
          event.preventDefault();
          if (!isEmpty) onSave(text.trim());
        }}
      />
      <div className="flex items-center justify-end gap-1">
        {onDelete ? (
          <Button
            aria-label={gt`Delete comment`}
            size="icon-xs"
            variant="ghost-destructive"
            onClick={onDelete}
          >
            <Trash2Icon />
          </Button>
        ) : null}
        <span className="flex-1" />
        <Button size="xs" variant="ghost" onClick={onClose}>
          <T>Cancel</T>
        </Button>
        <Button size="xs" disabled={isEmpty} onClick={() => onSave(text.trim())}>
          <T>Comment</T>
        </Button>
      </div>
    </fieldset>
  );
}
