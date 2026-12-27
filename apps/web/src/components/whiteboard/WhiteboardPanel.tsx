import type { EnvironmentId, ProjectId } from "@t3tools/contracts/baseSchemas";
import { WHITEBOARD_NAME_MAX_LENGTH } from "@t3tools/contracts/whiteboard";
import { T, useGT } from "gt-react";
import { ChevronDownIcon, PencilIcon, PlusIcon, PresentationIcon, Trash2Icon } from "lucide-react";
import { useState, useSyncExternalStore } from "react";

import { requestConfirmDialog } from "../../confirmDialog";
import { lazyPanel } from "../../lib/lazyPanel";
import { useOwnerWindow } from "../../lib/ownerWindow";
import { Button } from "../ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyTitle } from "../ui/empty";
import { Input } from "../ui/input";
import {
  Menu,
  MenuItem,
  MenuPopup,
  MenuRadioGroup,
  MenuRadioItem,
  MenuSeparator,
  MenuTrigger,
} from "../ui/menu";
import { Spinner } from "../ui/spinner";
import { toastManager } from "../ui/toast";
import { projectWhiteboards } from "./projectWhiteboards";
import { whiteboardImage } from "./whiteboardImage";
import type { WhiteboardSession } from "./whiteboardSession";

const WhiteboardCanvas = lazyPanel(() => import("./WhiteboardCanvas"));

interface WhiteboardPanelProps {
  readonly environmentId: EnvironmentId;
  readonly projectId: ProjectId;
  /** Absent where the chat takes no attachments. */
  readonly onAttachFile: ((readFile: () => Promise<File>) => Promise<void>) | undefined;
}

/** The project's boards. Change `key` along with the project. */
export function WhiteboardPanel({ environmentId, projectId, onAttachFile }: WhiteboardPanelProps) {
  const gt = useGT();
  const project = projectWhiteboards(environmentId, projectId);
  const { boards, failed, session } = useSyncExternalStore(project.subscribe, project.getSnapshot);
  const inMainWindow = useOwnerWindow() === window;
  const [renaming, setRenaming] = useState(false);

  const create = () => project.create((number) => gt`Board ${{ number }}`);

  // Excalidraw listens on the page it was loaded in, so it cannot take input in a pop-out.
  if (!inMainWindow) {
    return (
      <Empty size="compact">
        <EmptyHeader>
          <EmptyTitle>
            <T>Open the whiteboard in the main window</T>
          </EmptyTitle>
          <EmptyDescription>
            <T>Drawing does not work in a separate window.</T>
          </EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  if (boards === null) {
    return (
      <Empty size="compact">
        {failed ? (
          <EmptyHeader>
            <EmptyTitle>
              <T>The whiteboards could not be loaded</T>
            </EmptyTitle>
            <EmptyDescription>
              <T>They need an environment on the same version as this app.</T>
            </EmptyDescription>
          </EmptyHeader>
        ) : (
          <Spinner />
        )}
      </Empty>
    );
  }
  if (!session) {
    return (
      <Empty size="compact">
        <EmptyHeader>
          <EmptyTitle>
            <T>No whiteboards yet</T>
          </EmptyTitle>
          <EmptyDescription>
            <T>Draw an idea, or ask the agent to draw one for you.</T>
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button size="sm" variant="outline" onClick={create}>
            <PlusIcon />
            <T>New board</T>
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  const { boardId } = session.reference;
  const name = boards.find(({ id }) => id === boardId)?.name ?? "";
  const remove = async () => {
    const confirmed = await requestConfirmDialog(
      gt`Delete "${{ name }}"? Its drawing, artboards, and comments are deleted for good.`,
      { variant: "destructive" },
    );
    if (!confirmed) return;
    await project.remove().catch(() => {
      toastManager.add({ type: "error", title: gt`Unable to delete the board` });
    });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex h-9 shrink-0 items-center gap-1 border-b px-2">
        {renaming ? (
          <Input
            key={boardId}
            autoFocus
            aria-label={gt`Board name`}
            size="compact"
            defaultValue={name}
            maxLength={WHITEBOARD_NAME_MAX_LENGTH}
            onFocus={(event) => event.target.select()}
            onBlur={(event) => {
              project.rename(event.target.value);
              setRenaming(false);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") event.currentTarget.value = name;
              if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
            }}
          />
        ) : (
          <Menu>
            <MenuTrigger
              render={
                <Button size="compact" variant="ghost">
                  <PresentationIcon />
                  <span className="min-w-0 max-w-60 truncate" dir="auto">
                    {name}
                  </span>
                  <ChevronDownIcon />
                </Button>
              }
            />
            <MenuPopup align="start" className="max-w-72">
              <MenuRadioGroup value={boardId} onValueChange={(id: string) => project.select(id)}>
                {boards.map((board) => (
                  <MenuRadioItem key={board.id} value={board.id} closeOnClick>
                    <span className="truncate" dir="auto">
                      {board.name}
                    </span>
                  </MenuRadioItem>
                ))}
              </MenuRadioGroup>
              <MenuSeparator />
              <MenuItem onClick={create}>
                <PlusIcon />
                <T>New board</T>
              </MenuItem>
              <MenuItem onClick={() => setRenaming(true)}>
                <PencilIcon />
                <T>Rename</T>
              </MenuItem>
              <MenuItem variant="destructive" onClick={() => void remove()}>
                <Trash2Icon />
                <T>Delete</T>
              </MenuItem>
            </MenuPopup>
          </Menu>
        )}
      </header>
      <OpenWhiteboard key={boardId} name={name} session={session} onAttachFile={onAttachFile} />
    </div>
  );
}

function OpenWhiteboard({
  name,
  session,
  onAttachFile,
}: {
  readonly name: string;
  readonly session: WhiteboardSession;
  readonly onAttachFile: WhiteboardPanelProps["onAttachFile"];
}) {
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot);
  if (snapshot.status === "loading") {
    return (
      <Empty size="compact">
        <Spinner />
      </Empty>
    );
  }
  if (snapshot.status !== "ready") {
    return (
      <Empty size="compact">
        <EmptyHeader>
          <EmptyTitle>
            <T>This board could not be loaded</T>
          </EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button size="sm" variant="outline" onClick={() => session.retry()}>
            <T>Try again</T>
          </Button>
        </EmptyContent>
      </Empty>
    );
  }
  return (
    <>
      {snapshot.unsaved ? (
        <p role="status" className="border-b px-3 py-1.5 text-warning-foreground text-xs">
          <T>Not saved yet. Trying again.</T>
        </p>
      ) : null}
      <WhiteboardCanvas
        session={session}
        snapshot={snapshot}
        onAddToChat={
          onAttachFile
            ? () => {
                // The agent reads the shapes and comments from the server.
                session.flush();
                void onAttachFile(() => whiteboardImage(name, session.getSnapshot().content));
              }
            : undefined
        }
      />
    </>
  );
}
