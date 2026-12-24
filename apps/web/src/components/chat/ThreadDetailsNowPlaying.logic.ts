import type { DesktopNowPlaying } from "@t3tools/contracts/ipc";

/** Players report their position rarely, so a playing track moves on from its last report. */
export function nowPlayingPosition(
  track: Pick<DesktopNowPlaying, "playing" | "positionMs" | "durationMs" | "sampledAt">,
  now: number,
): number {
  const elapsed = track.playing ? Math.max(0, now - track.sampledAt) : 0;
  return Math.min(track.durationMs, Math.max(0, track.positionMs + elapsed));
}

export function formatTrackTime(ms: number): string {
  const total = Math.floor(ms / 1000);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const seconds = String(total % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${seconds}`
    : `${minutes}:${seconds}`;
}
