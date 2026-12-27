import { threadRuntimeIsActive } from "@t3tools/client-runtime/state/models";
import { deriveThreadStructureRuntime } from "@t3tools/client-runtime/state/thread-execution";
import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import { useAtomValue } from "@effect/atom-react";
import { useGT } from "gt-react";
import { MicIcon, MicOffIcon, PhoneIcon, PhoneOffIcon, SquareIcon } from "lucide-react";
import { useSyncExternalStore, type ReactNode } from "react";

import { getClientSettings } from "~/hooks/useSettings";
import { appAtomRegistry } from "~/rpc/atomRegistry";
import { readAloudController } from "~/speech/readAloud";
import { useVoiceTranscriptionDestination } from "~/speech/useEnvironmentSpeechInput";
import { voiceCall, voiceCallReadAloud, type VoiceCallHost } from "~/speech/voiceCall";
import { useRetainedVoiceInputSession } from "~/speech/voiceInputSession";
import { serverEnvironment } from "~/state/server";
import { environmentThreadDetails } from "~/state/threads";
import { Button } from "../ui/button";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";
import { ComposerBanner } from "./ComposerBanner";
import { threadLinkOrigins } from "./MarkdownThreadLink";
import { toastReadAloudError } from "./ReadAloudButton";
import { VoiceLevelLine } from "./VoiceLevelLine";

export function useVoiceCall(threadKey: string) {
  const call = useSyncExternalStore(voiceCall.subscribe, voiceCall.getSnapshot);
  return call?.threadKey === threadKey ? call : null;
}

function threadSource(ref: ScopedThreadRef | null): VoiceCallHost["thread"] {
  if (ref === null)
    return { subscribe: () => () => {}, read: () => ({ working: false, replies: [] }) };
  const atom = environmentThreadDetails.threadAtom(ref);
  return {
    subscribe: (listener) => appAtomRegistry.subscribe(atom, listener),
    read: () => {
      const projection = appAtomRegistry.get(atom)?.projection;
      if (!projection) return { working: false, replies: [] };
      return {
        working: threadRuntimeIsActive(deriveThreadStructureRuntime(projection)),
        replies: projection.messages.filter(
          (message) => message.role === "assistant" && !message.streaming && message.text.trim(),
        ),
      };
    },
  };
}

export function VoiceCallButton(props: { threadKey: string; disabled: boolean }) {
  const gt = useGT();
  const active = useVoiceCall(props.threadKey) !== null;
  const label = active ? gt`End voice call` : gt`Start voice call`;
  return (
    <SharedTooltipTrigger
      render={
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label={label}
          disabled={!active && props.disabled}
          onClick={() => (active ? voiceCall.hangUp() : voiceCall.start(props.threadKey))}
          className="shrink-0"
        />
      }
      label={label}
    >
      {active ? <PhoneOffIcon className="text-destructive" /> : <PhoneIcon />}
    </SharedTooltipTrigger>
  );
}

type VoiceCallBarProps = {
  threadKey: string;
  /** Null until the first message creates the thread. */
  threadRef: ScopedThreadRef | null;
  environmentId: ScopedThreadRef["environmentId"];
  onListen: () => Promise<void>;
  onStopListening: () => void;
  onSend: () => void;
};

/** Tucked above the composer during a voice call: whose turn it is, and how to end it. */
export function VoiceCallBar(props: VoiceCallBarProps) {
  return useVoiceCall(props.threadKey) === null ? null : <ActiveVoiceCallBar {...props} />;
}

function ActiveVoiceCallBar(props: VoiceCallBarProps) {
  const { threadKey, threadRef, environmentId, onListen, onStopListening, onSend } = props;
  const gt = useGT();
  const call = useVoiceCall(threadKey);
  const { session } = useRetainedVoiceInputSession(useVoiceTranscriptionDestination());
  const windowsDrivePaths = useAtomValue(
    serverEnvironment.configValueAtom(environmentId),
    (config) => config?.environment.capabilities.windowsDrivePaths,
  );
  const connect = (bar: HTMLDivElement | null) => {
    if (!bar) return;
    return voiceCall.attach(threadKey, {
      session,
      startListening: onListen,
      stopListening: onStopListening,
      send: onSend,
      thread: threadSource(threadRef),
      speak: async (reply) => {
        const id = `${threadKey}:${reply.id}`;
        const settings = voiceCallReadAloud(getClientSettings().readAloud);
        await readAloudController.start(id, reply.text, settings, undefined, false, undefined, {
          windowsDrivePaths,
          appOrigins: threadLinkOrigins(environmentId),
        });
        toastReadAloudError(id, gt`Could not read aloud`);
      },
      stopSpeaking: () => readAloudController.stop(),
    });
  };
  if (!call) return null;
  const listening = call.phase === "listening" && !call.muted;
  return (
    <ComposerBanner.Attachment
      ref={connect}
      className="transition-opacity duration-150 ease-out starting:opacity-0 motion-reduce:transition-none"
    >
      <ComposerBanner.Root role="toolbar" aria-label={gt`Voice call`}>
        <ComposerBanner.Row>
          <ComposerBanner.Icon>
            <PhoneIcon />
          </ComposerBanner.Icon>
          <ComposerBanner.Content>
            <span role="status" className="min-w-0 truncate py-1 font-medium">
              {call.phase === "thinking"
                ? gt`Thinking…`
                : call.phase === "speaking"
                  ? gt`Speaking`
                  : call.muted
                    ? gt`Muted`
                    : gt`Listening`}
            </span>
          </ComposerBanner.Content>
          <ComposerBanner.Actions className="flex-nowrap">
            {listening && session ? (
              <VoiceLevelLine
                subscribe={session.subscribeLevel}
                history={session.getLevelHistory()}
                fadeEdges
                className="h-4 w-24"
              />
            ) : null}
            {call.phase === "speaking" ? (
              <CallAction label={gt`Skip this reply`} onClick={() => voiceCall.interrupt()}>
                <SquareIcon className="fill-current" />
              </CallAction>
            ) : null}
            <CallAction
              label={call.muted ? gt`Unmute` : gt`Mute`}
              onClick={() => voiceCall.toggleMute()}
            >
              {call.muted ? <MicOffIcon /> : <MicIcon />}
            </CallAction>
            <CallAction label={gt`End voice call`} onClick={() => voiceCall.hangUp()}>
              <PhoneOffIcon className="text-destructive" />
            </CallAction>
          </ComposerBanner.Actions>
        </ComposerBanner.Row>
      </ComposerBanner.Root>
    </ComposerBanner.Attachment>
  );
}

function CallAction(props: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <SharedTooltipTrigger
      render={
        <Button
          type="button"
          size="icon-xs"
          variant="ghost"
          aria-label={props.label}
          onClick={props.onClick}
        />
      }
      label={props.label}
    >
      {props.children}
    </SharedTooltipTrigger>
  );
}
