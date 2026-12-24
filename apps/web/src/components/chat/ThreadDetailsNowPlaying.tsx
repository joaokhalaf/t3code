import { secondTick } from "@t3tools/client-runtime/clock";
import type { DesktopNowPlaying } from "@t3tools/contracts/ipc";
import { useGT } from "gt-react";
import { MusicIcon, PauseIcon, PlayIcon, SkipBackIcon, SkipForwardIcon } from "lucide-react";
import { use, useSyncExternalStore } from "react";

import { controlNowPlaying, readNowPlaying, subscribeNowPlaying } from "../../state/nowPlaying";
import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { HiddenThreadContext } from "./backgroundThread";
import { nowPlayingPosition, formatTrackTime } from "./ThreadDetailsNowPlaying.logic";
import { ThreadDetailsSection } from "./ThreadDetailsSection";

const subscribeNothing = () => () => {};
const readNothing = () => null;

function NowPlayingProgress({ track }: { readonly track: DesktopNowPlaying }) {
  const now = useSyncExternalStore(
    track.playing ? secondTick.subscribe : subscribeNothing,
    secondTick.getSnapshot,
  );
  const position = nowPlayingPosition(track, now);
  return (
    <div className="mt-2.5 flex items-center gap-2 text-3xs text-muted-foreground tabular-nums">
      <span>{formatTrackTime(position)}</span>
      <div className="h-1 min-w-0 flex-1 overflow-hidden rounded-full bg-foreground/10">
        <div
          className="h-full origin-left rounded-full bg-foreground/70 rtl:origin-right"
          style={{ transform: `scaleX(${position / track.durationMs})` }}
        />
      </div>
      <span>{formatTrackTime(track.durationMs)}</span>
    </div>
  );
}

/** What the computer is playing, from any app that reports to the system's media controls. */
export function ThreadDetailsNowPlaying() {
  const gt = useGT();
  const hidden = use(HiddenThreadContext);
  const track = useSyncExternalStore(
    hidden ? subscribeNothing : subscribeNowPlaying,
    hidden ? readNothing : readNowPlaying,
    readNothing,
  );
  if (track === null) return null;
  return (
    <ThreadDetailsSection
      headingId="thread-details-now-playing-heading"
      title={gt`Now playing`}
      showHeading={false}
    >
      <div className="px-2.5 pt-1">
        <div className="flex items-center gap-2.5">
          {track.artwork === null ? (
            <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-foreground/8 text-muted-foreground">
              <MusicIcon className="size-4" aria-hidden />
            </span>
          ) : (
            <img
              src={`data:image/png;base64,${track.artwork}`}
              alt=""
              className="size-10 shrink-0 rounded-md object-cover"
            />
          )}
          <div className="min-w-0 flex-1">
            <Tooltip>
              <TooltipTrigger
                render={<p dir="auto" className="truncate text-xs font-medium text-foreground" />}
              >
                {track.title}
              </TooltipTrigger>
              <TooltipPopup side="top">{track.title}</TooltipPopup>
            </Tooltip>
            <p dir="auto" className="truncate text-2xs text-muted-foreground">
              {track.artist}
            </p>
          </div>
          <div
            className="flex shrink-0 items-center *:text-foreground [&_svg]:fill-current"
            dir="ltr"
          >
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Previous track`}
              disabled={!track.canPrevious}
              onClick={() => controlNowPlaying("previous")}
            >
              <SkipBackIcon />
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={track.playing ? gt`Pause` : gt`Play`}
              disabled={!track.canToggle}
              onClick={() => controlNowPlaying("toggle")}
            >
              {track.playing ? <PauseIcon /> : <PlayIcon />}
            </Button>
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label={gt`Next track`}
              disabled={!track.canNext}
              onClick={() => controlNowPlaying("next")}
            >
              <SkipForwardIcon />
            </Button>
          </div>
        </div>
        {track.durationMs > 0 ? <NowPlayingProgress track={track} /> : null}
      </div>
    </ThreadDetailsSection>
  );
}
