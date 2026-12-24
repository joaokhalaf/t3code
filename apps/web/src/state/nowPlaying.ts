import type { DesktopNowPlaying, DesktopNowPlayingCommand } from "@t3tools/contracts/ipc";
import * as Equal from "effect/Equal";

const POLL_MS = 1_000;
// The desktop reader samples twice a second, so its next sample already has the command's effect.
const AFTER_COMMAND_MS = 600;

let track: DesktopNowPlaying | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;
let generation = 0;
const listeners = new Set<() => void>();

function schedule(delayMs: number): void {
  clearTimeout(timer);
  const run = ++generation;
  timer = setTimeout(() => void poll(run), delayMs);
}

async function poll(run: number): Promise<void> {
  const next = await (window.desktopBridge?.readNowPlaying?.() ?? Promise.resolve(null)).catch(
    () => null,
  );
  if (run !== generation) return;
  if (!Equal.equals(next, track)) {
    track = next;
    for (const listener of listeners) listener();
  }
  schedule(POLL_MS);
}

/** Reads the system's media session only while someone shows it. */
export function subscribeNowPlaying(listener: () => void): () => void {
  if (window.desktopBridge?.readNowPlaying === undefined) return () => {};
  listeners.add(listener);
  if (listeners.size === 1) schedule(0);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    clearTimeout(timer);
    generation += 1;
  };
}

export const readNowPlaying = (): DesktopNowPlaying | null => track;

export function controlNowPlaying(command: DesktopNowPlayingCommand): void {
  void window.desktopBridge
    ?.controlNowPlaying?.(command)
    .catch(() => undefined)
    .then(() => {
      if (listeners.size > 0) schedule(AFTER_COMMAND_MS);
    });
}
