import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import { useNavigate } from "@tanstack/react-router";
import { plural, part, useGT, useMessages } from "gt-react";
import { HandIcon } from "lucide-react";
import { memo } from "react";

import { useQuietThreadShells } from "../../state/entities";
import { textDirection } from "../../textDirection";
import { buildThreadRouteParams } from "../../threadRoutes";
import { resolveThreadStatusPill } from "../Sidebar.logic";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { SidebarMenuButton, SidebarMenuItem, useSidebarMobile } from "../ui/sidebar";
import { threadsNeedingYou } from "./needsYou.logic";

/** Threads stopped until someone answers, wherever the list has scrolled or folded them. */
export const SidebarNeedsYou = memo(function SidebarNeedsYou() {
  const gt = useGT();
  const m = useMessages();
  const navigate = useNavigate();
  const { isMobile, setOpenMobile } = useSidebarMobile();
  const threads = threadsNeedingYou(useQuietThreadShells());
  const count = threads.length;
  if (count === 0) return null;
  const label = gt`${plural(
    { count },
    {
      one: part`${{ count }} thread needs you`,
      other: part`${{ count }} threads need you`,
    },
  )}`;
  return (
    <SidebarMenuItem className="shrink-0">
      <Menu>
        <SharedTooltipTrigger
          render={
            <MenuTrigger
              render={
                <SidebarMenuButton size="icon" type="button" aria-label={label} data-needs-you />
              }
            />
          }
          label={label}
        >
          <span className="inline-flex text-warning-foreground">
            <HandIcon className="size-4" />
          </span>
          <span
            aria-hidden
            className="absolute -top-0.5 -right-0.5 flex h-3.5 min-w-3.5 items-center justify-center rounded-full bg-warning px-0.5 text-3xs font-semibold text-background tabular-nums ring-2 ring-sidebar"
          >
            {count > 9 ? "9+" : count}
          </span>
        </SharedTooltipTrigger>
        <MenuPopup side="top" align="start" className="w-72">
          {threads.map((thread) => {
            const status = resolveThreadStatusPill({ thread });
            const title = thread.title || gt`New thread`;
            return (
              <MenuItem
                key={`${thread.environmentId}:${thread.id}`}
                onClick={() => {
                  if (isMobile) setOpenMobile(false);
                  void navigate({
                    to: "/$environmentId/$threadId",
                    params: buildThreadRouteParams(scopeThreadRef(thread.environmentId, thread.id)),
                  });
                }}
              >
                <span dir={textDirection(title)} className="min-w-0 flex-1 truncate">
                  {title}
                </span>
                {status === null ? null : (
                  <span className="shrink-0 text-xs text-muted-foreground">{m(status.label)}</span>
                )}
              </MenuItem>
            );
          })}
        </MenuPopup>
      </Menu>
    </SidebarMenuItem>
  );
});
