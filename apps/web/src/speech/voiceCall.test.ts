import type { VoiceInputState } from "@t3tools/client-runtime/voice-input";
import { afterEach, beforeEach, expect, it, vi } from "vite-plus/test";

import { createPauseDetector, VoiceCall, type VoiceCallReply } from "./voiceCall";
import { IDLE_VOICE_STATE } from "./voiceInputSession";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

function setup(options: { readonly micFails?: boolean } = {}) {
  let state: VoiceInputState = IDLE_VOICE_STATE;
  let level = 0;
  let thread: { working: boolean; replies: ReadonlyArray<VoiceCallReply> } = {
    working: false,
    replies: [{ id: "old", text: "Before the call" }],
  };
  let finishReading = () => {};
  const sessionListeners = new Set<() => void>();
  const levelListeners = new Set<() => void>();
  const threadListeners = new Set<() => void>();
  const listen = (listeners: Set<() => void>) => (listener: () => void) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  };
  const setMic = (next: VoiceInputState) => {
    state = next;
    for (const listener of sessionListeners) listener();
  };
  const spoken: string[] = [];
  const send = vi.fn(() => setMic({ ...IDLE_VOICE_STATE, phase: "transcribing" }));
  const call = new VoiceCall();
  const host = {
    session: {
      subscribe: listen(sessionListeners),
      subscribeLevel: listen(levelListeners),
      getActivity: () => ({ level, levels: 0, preview: null }),
      getSnapshot: () => ({
        state,
        target: null,
        recordingStartedAt: null,
        draftHadText: false,
        sendPending: false,
      }),
    },
    startListening: async () => {
      if (!options.micFails) setMic({ ...IDLE_VOICE_STATE, phase: "recording" });
    },
    stopListening: () => setMic(IDLE_VOICE_STATE),
    send,
    thread: { subscribe: listen(threadListeners), read: () => thread },
    speak: (reply: VoiceCallReply) => {
      spoken.push(reply.text);
      return new Promise<void>((resolve) => {
        finishReading = resolve;
      });
    },
    stopSpeaking: () => finishReading(),
  };
  return {
    call,
    host,
    send,
    spoken,
    setMic,
    mic: () => state.phase,
    phase: () => call.getSnapshot()?.phase ?? "ended",
    say: (value: number, count: number) => {
      level = value;
      for (let index = 0; index < count; index++) for (const listener of levelListeners) listener();
    },
    setThread: (next: typeof thread) => {
      thread = next;
      for (const listener of threadListeners) listener();
    },
    finishReading: async () => {
      finishReading();
      await vi.advanceTimersByTimeAsync(0);
    },
    begin: async () => {
      call.start("thread");
      const detach = call.attach("thread", host);
      await vi.advanceTimersByTimeAsync(0);
      return detach;
    },
  };
}

it("sends at a pause, reads the reply, and listens again", async () => {
  const test = setup();
  await test.begin();
  expect(test.phase()).toBe("listening");

  test.say(0.4, 20);
  test.say(0, 30);
  expect(test.send).toHaveBeenCalledOnce();
  expect(test.phase()).toBe("thinking");

  test.setMic(IDLE_VOICE_STATE);
  test.setThread({ working: true, replies: [] });
  expect(test.phase()).toBe("thinking");
  test.setThread({ working: false, replies: [{ id: "new", text: "Hello" }] });
  expect(test.phase()).toBe("speaking");
  expect(test.spoken).toEqual(["Hello"]);
  expect(test.mic()).toBe("idle");

  await test.finishReading();
  expect(test.phase()).toBe("listening");
  expect(test.mic()).toBe("recording");
});

it("reads replies in order and skips the waiting ones on interrupt", async () => {
  const test = setup();
  await test.begin();
  const [first, second, third] = ["1", "2", "3"].map((id) => ({ id, text: id }));
  test.setThread({ working: true, replies: [first!, second!] });
  await test.finishReading();
  expect(test.spoken).toEqual(["1", "2"]);

  test.setThread({ working: false, replies: [first!, second!, third!] });
  test.call.interrupt();
  await vi.advanceTimersByTimeAsync(0);
  expect(test.spoken).toEqual(["1", "2"]);
  expect(test.phase()).toBe("listening");
});

it("listens again when nothing was said or nothing was sent", async () => {
  const test = setup();
  await test.begin();
  test.say(0.4, 20);
  test.say(0, 30);
  test.setMic({ phase: "error", error: "", errorAction: "retry", errorCode: "no-speech" });
  await vi.advanceTimersByTimeAsync(0);
  expect(test.phase()).toBe("listening");

  test.say(0.4, 20);
  test.say(0, 30);
  test.setMic(IDLE_VOICE_STATE);
  expect(test.phase()).toBe("thinking");
  await vi.advanceTimersByTimeAsync(5_000);
  expect(test.phase()).toBe("listening");
});

it("keeps the microphone closed while muted", async () => {
  const test = setup();
  await test.begin();
  test.call.toggleMute();
  expect(test.mic()).toBe("idle");
  expect(test.call.getSnapshot()?.muted).toBe(true);
  test.call.toggleMute();
  await vi.advanceTimersByTimeAsync(0);
  expect(test.mic()).toBe("recording");
});

it("ends when the microphone fails, when Escape stops it, and when its composer leaves", async () => {
  const failing = setup({ micFails: true });
  await failing.begin();
  expect(failing.phase()).toBe("ended");

  const escaped = setup();
  await escaped.begin();
  escaped.setMic(IDLE_VOICE_STATE);
  expect(escaped.phase()).toBe("ended");

  const left = setup();
  const detach = await left.begin();
  detach();
  left.call.attach("thread", left.host);
  await vi.advanceTimersByTimeAsync(5_000);
  expect(left.phase()).toBe("listening");
  left.call.attach("thread", left.host)();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(left.phase()).toBe("ended");
  expect(left.mic()).toBe("idle");
});

it("hears speech above steady room noise and gives up on a silent room", () => {
  const noisy = createPauseDetector();
  const hear = (detect: typeof noisy, level: number, count: number) =>
    Array.from({ length: count }, () => detect(level)).at(-1);
  expect(hear(noisy, 0.1, 60)).toBe("waiting");
  expect(hear(noisy, 0.4, 20)).toBe("speaking");
  expect(hear(noisy, 0.1, 30)).toBe("finished");
  expect(hear(createPauseDetector(), 0.01, 300)).toBe("nothing");
});
