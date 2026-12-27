import { voiceInputBlocksSubmission } from "@t3tools/client-runtime/voice-input";
import type { ReadAloudSettings } from "@t3tools/contracts/readAloud";

import { IDLE_VOICE_STATE, type VoiceInputSession } from "./voiceInputSession";

export type VoiceCallPhase = "listening" | "thinking" | "speaking";

export type VoiceCallSnapshot = {
  readonly threadKey: string;
  readonly phase: VoiceCallPhase;
  readonly muted: boolean;
};

export type VoiceCallReply = { readonly id: string; readonly text: string };

/** What the composer showing the call's thread lends it. */
export type VoiceCallHost = {
  readonly session: Pick<
    VoiceInputSession,
    "subscribe" | "subscribeLevel" | "getActivity" | "getSnapshot"
  > | null;
  readonly startListening: () => Promise<void>;
  readonly stopListening: () => void;
  /** Ends the recording and sends its transcript. */
  readonly send: () => void;
  readonly thread: {
    readonly subscribe: (listener: () => void) => () => void;
    readonly read: () => {
      readonly working: boolean;
      readonly replies: ReadonlyArray<VoiceCallReply>;
    };
  };
  readonly speak: (reply: VoiceCallReply) => Promise<void>;
  readonly stopSpeaking: () => void;
};

// Microphone levels arrive 20 times a second.
const SPEECH_LEVELS = 3;
const PAUSE_LEVELS = 24;
/** The environment closes a stream that hears nothing for 15 seconds. */
const QUIET_LEVELS = 12 * 20;

/** Finds the pause that ends what the person says, above whatever noise the room makes. */
export function createPauseDetector() {
  let noise = 1;
  let loud = 0;
  let quiet = 0;
  let spoke = false;
  return (level: number): "waiting" | "speaking" | "finished" | "nothing" => {
    noise = level < noise ? level : noise + (level - noise) * 0.002;
    const speaking = level > Math.min(0.3, Math.max(0.07, noise * 2.2 + 0.03));
    loud = speaking ? loud + 1 : 0;
    quiet = speaking ? 0 : quiet + 1;
    if (loud >= SPEECH_LEVELS) spoke = true;
    if (!spoke) return quiet >= QUIET_LEVELS ? "nothing" : "waiting";
    return quiet >= PAUSE_LEVELS ? "finished" : "speaking";
  };
}

/** A sent message shows up as work within this long, or the call listens again. */
const SEND_GRACE_MS = 5_000;
/** The composer remounts when a draft becomes a thread; a longer absence ends the call. */
const DETACHED_MS = 1_500;

/** System voices need no setup, so a call can read replies before read-aloud is turned on. */
export function voiceCallReadAloud(settings: ReadAloudSettings): ReadAloudSettings {
  return settings.provider === "off" ? { ...settings, provider: "system" } : settings;
}

/** A hands-free conversation: listen, send at a pause, read the reply, listen again. */
export class VoiceCall {
  private snapshot: VoiceCallSnapshot | null = null;
  private readonly listeners = new Set<() => void>();
  private host: VoiceCallHost | null = null;
  private detach: (() => void) | null = null;
  private detachTimer: ReturnType<typeof setTimeout> | undefined;
  private graceTimer: ReturnType<typeof setTimeout> | undefined;
  /** Replies already read, or written before the call. Null until the thread is first read. */
  private known: Set<string> | null = null;
  private microphone: "closed" | "opening" | "open" | "sending" = "closed";
  /** Tells a slow microphone start that the call has moved on. */
  private attempt = 0;
  private speaking = false;
  private stepping = false;
  private detectPause = createPauseDetector();

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly getSnapshot = () => this.snapshot;

  start(threadKey: string) {
    this.hangUp();
    this.known = null;
    this.publish({ threadKey, phase: "listening", muted: false });
  }

  hangUp() {
    if (!this.snapshot) return;
    clearTimeout(this.graceTimer);
    this.graceTimer = undefined;
    this.closeMicrophone();
    if (this.speaking) this.host?.stopSpeaking();
    this.speaking = false;
    this.publish(null);
  }

  /** Connects the call to the composer that shows `threadKey`, until the returned function runs. */
  attach(threadKey: string, host: VoiceCallHost): () => void {
    if (this.snapshot?.threadKey !== threadKey) return () => {};
    clearTimeout(this.detachTimer);
    this.detach?.();
    this.host = host;
    const step = () => this.step();
    const stops = [
      host.thread.subscribe(step),
      host.session?.subscribe(step),
      host.session?.subscribeLevel(() => this.hear(host.session?.getActivity().level ?? 0)),
    ];
    const detach = () => {
      if (this.detach !== detach) return;
      this.detach = null;
      for (const stop of stops) stop?.();
      this.detachTimer = setTimeout(() => this.hangUp(), DETACHED_MS);
    };
    this.detach = detach;
    this.step();
    return detach;
  }

  toggleMute() {
    if (!this.snapshot) return;
    const muted = !this.snapshot.muted;
    this.publish({ ...this.snapshot, muted });
    if (muted && this.microphone !== "sending") this.closeMicrophone();
    this.step();
  }

  /** Stops reading and skips the replies that wait to be read. */
  interrupt() {
    if (!this.host || !this.known) return;
    for (const reply of this.host.thread.read().replies) this.known.add(reply.id);
    this.host.stopSpeaking();
  }

  private hear(level: number) {
    if (this.microphone !== "open" || this.recording().phase !== "recording") return;
    const heard = this.detectPause(level);
    if (heard === "finished") {
      this.microphone = "sending";
      this.host?.send();
    } else if (heard === "nothing") {
      this.closeMicrophone();
      this.step();
    }
  }

  private recording() {
    return this.host?.session?.getSnapshot().state ?? IDLE_VOICE_STATE;
  }

  private closeMicrophone() {
    if (this.microphone === "closed") return;
    this.microphone = "closed";
    this.host?.stopListening();
  }

  private openMicrophone(host: VoiceCallHost) {
    this.microphone = "opening";
    const attempt = ++this.attempt;
    this.detectPause = createPauseDetector();
    void host.startListening().finally(() => {
      if (this.microphone !== "opening" || this.attempt !== attempt) return;
      this.microphone = "open";
      this.step();
    });
  }

  private step() {
    // Opening or closing the microphone notifies this call again before it returns.
    if (this.stepping || !this.snapshot || !this.host) return;
    this.stepping = true;
    try {
      const phase = this.advance(this.host, this.snapshot.muted);
      if (phase === null) this.hangUp();
      else if (phase !== this.snapshot.phase) this.publish({ ...this.snapshot, phase });
    } finally {
      this.stepping = false;
    }
  }

  /** The phase the call is in now, or null when it cannot go on. */
  private advance(host: VoiceCallHost, muted: boolean): VoiceCallPhase | null {
    const { working, replies } = host.thread.read();
    this.known ??= new Set(replies.map((reply) => reply.id));
    if (working) this.clearGrace();
    if (this.speaking) return "speaking";
    if (this.microphone === "sending") {
      if (voiceInputBlocksSubmission(this.recording())) return "thinking";
      this.microphone = "closed";
      if (this.recording().phase === "error") {
        if (!this.dismissSilence(host)) return null;
      } else {
        this.graceTimer = setTimeout(() => {
          this.graceTimer = undefined;
          this.step();
        }, SEND_GRACE_MS);
      }
    }
    const known = this.known;
    const reply = replies.find((candidate) => !known.has(candidate.id));
    if (reply) {
      known.add(reply.id);
      this.clearGrace();
      this.closeMicrophone();
      this.speaking = true;
      void host.speak(reply).finally(() => {
        this.speaking = false;
        this.step();
      });
      return "speaking";
    }
    if (working || this.graceTimer !== undefined) {
      this.closeMicrophone();
      return "thinking";
    }
    if (muted) return "listening";
    if (this.microphone === "open" && this.recording().phase === "error") {
      if (!this.dismissSilence(host)) return null;
      this.microphone = "closed";
    }
    // Escape, a missing model or a refused microphone leaves nothing recording.
    if (this.microphone === "open" && this.recording().phase === "idle") return null;
    // A closed recording takes a moment to let go of the microphone.
    if (this.microphone === "closed" && !voiceInputBlocksSubmission(this.recording()))
      this.openMicrophone(host);
    return "listening";
  }

  private clearGrace() {
    clearTimeout(this.graceTimer);
    this.graceTimer = undefined;
  }

  /** False for a real failure, which stays beside the microphone for the person to read. */
  private dismissSilence(host: VoiceCallHost) {
    if (this.recording().errorCode !== "no-speech") return false;
    host.stopListening();
    return true;
  }

  private publish(snapshot: VoiceCallSnapshot | null) {
    this.snapshot = snapshot;
    for (const listener of this.listeners) listener();
  }
}

export const voiceCall = new VoiceCall();
