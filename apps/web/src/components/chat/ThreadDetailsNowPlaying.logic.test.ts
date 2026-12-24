import { describe, expect, it } from "vite-plus/test";

import { formatTrackTime, nowPlayingPosition } from "./ThreadDetailsNowPlaying.logic";

const track = { playing: true, positionMs: 10_000, durationMs: 60_000, sampledAt: 1_000 };

describe("nowPlayingPosition", () => {
  it("moves a playing track on from its last report", () => {
    expect(nowPlayingPosition(track, 4_000)).toBe(13_000);
  });

  it("holds a paused track", () => {
    expect(nowPlayingPosition({ ...track, playing: false }, 4_000)).toBe(10_000);
  });

  it("stops at the end and ignores a clock that runs behind", () => {
    expect(nowPlayingPosition(track, 900_000)).toBe(60_000);
    expect(nowPlayingPosition(track, 0)).toBe(10_000);
  });
});

describe("formatTrackTime", () => {
  it("shows hours only for long tracks", () => {
    expect(formatTrackTime(65_900)).toBe("1:05");
    expect(formatTrackTime(3_723_000)).toBe("1:02:03");
  });
});
