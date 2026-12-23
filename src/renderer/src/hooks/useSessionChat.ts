import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type Dispatch,
  type SetStateAction,
} from 'react';
import { toast } from 'sonner';
import type { PromptInput } from '../../../shared/ipcContract';
import { sanitizeUserPromptForDisplay } from '../../../shared/chatAttachments';
import { useTranscript, ensureTranscriptSession, getTranscriptController } from './useTranscript';
import type { TranscriptState } from '../state/transcriptController';
import {
  attachmentFilePaths,
  attachmentImageSources,
  promptAttachmentImageSources,
  toPromptAttachments,
  type ChatAttachment,
} from '../lib/chatAttachments';
import { abort, clearQueue, followUp, prompt, steer } from '../services/piAgentClient';

export type ChatSendMode = 'send' | 'followUp';

/**
 * Sends one message into a session: the composer's path, and the one a round of
 * quotes takes when it is aimed at a side chat. Compaction replays it as its own
 * message, a busy session steers or queues it, and an idle one echoes it first.
 */
export async function sendSessionMessage(
  sessionPath: string,
  message: string,
  attachments: ChatAttachment[] = [],
  mode: ChatSendMode = 'send',
): Promise<void> {
  const promptAttachments = toPromptAttachments(attachments);
  const imageSources = attachmentImageSources(attachments);
  const filePaths = attachmentFilePaths(attachments);
  const transcript = getTranscriptController(sessionPath).state;
  if (transcript.isCompacting) {
    ensureTranscriptSession(sessionPath).addCompactionMessage(
      message,
      mode === 'followUp' ? 'followUp' : 'steer',
      promptAttachments,
    );
    return;
  }
  if (transcript.status !== 'idle') {
    if (mode === 'followUp') await followUp(sessionPath, message, promptAttachments);
    else await steer(sessionPath, message, promptAttachments);
    return;
  }
  if (!message.startsWith('/skill:')) {
    ensureTranscriptSession(sessionPath).addUserMessage(message, {
      imageSources,
      filePaths,
      promptAttachments,
    });
  }
  await prompt(sessionPath, message, promptAttachments);
}

export interface SessionChatController {
  transcript: TranscriptState;
  controller: ReturnType<typeof useTranscript>['controller'];
  restoreInputs: PromptInput[] | null;
  setRestoreInputs: Dispatch<SetStateAction<PromptInput[] | null>>;
  handleRestoredInputs: () => void;
  send: (message: string, attachments?: ChatAttachment[], mode?: ChatSendMode) => Promise<void>;
  handleAbort: () => Promise<void>;
  handleEditQueuedMessage: (type: 'steer' | 'followUp', index: number) => Promise<void>;
  userHistory: string[];
}

/**
 * Standard chat behavior for one session: transcript subscription, optimistic
 * user messages, queued steer/follow-up handling, abort/restore and edit.
 * Both the main chat and every side chat run this same controller.
 */
export function useSessionChat(sessionPath: string | null): SessionChatController {
  const { state: transcript, controller } = useTranscript(sessionPath);
  const [restoreInputs, setRestoreInputs] = useState<PromptInput[] | null>(null);

  const handleRestoredInputs = useCallback(() => setRestoreInputs(null), []);

  useEffect(() => {
    if (!sessionPath) return;
    controller.current?.setCompactionReplayCallback(sessionPath, (sessionId, queue) => {
      void (async () => {
        const first = queue[0];
        if (!first.text.startsWith('/skill:')) {
          ensureTranscriptSession(sessionId).addUserMessage(first.text, {
            imageSources: promptAttachmentImageSources(first.attachments),
            filePaths: attachmentFilePaths(first.attachments),
            promptAttachments: first.attachments,
          });
        }
        await prompt(sessionId, first.text, first.attachments ?? []);
        for (let i = 1; i < queue.length; i++) {
          if (queue[i].mode === 'steer') {
            await steer(sessionId, queue[i].text, queue[i].attachments ?? []);
          } else {
            await followUp(sessionId, queue[i].text, queue[i].attachments ?? []);
          }
        }
      })();
    });
  }, [sessionPath, controller]);

  const send = useCallback(
    async (
      message: string,
      attachments: ChatAttachment[] = [],
      mode: ChatSendMode = 'send',
    ): Promise<void> => {
      if (!sessionPath) return;
      await sendSessionMessage(sessionPath, message, attachments, mode);
    },
    [sessionPath],
  );

  const handleAbort = useCallback(async (): Promise<void> => {
    if (!sessionPath) return;
    const localState = getTranscriptController(sessionPath).state;
    const localQueued = [...localState.queuedSteering, ...localState.queuedFollowUp].map(
      (message) => ({ message: sanitizeUserPromptForDisplay(message).text, attachments: [] }),
    );
    let cleared: Awaited<ReturnType<typeof clearQueue>> = null;
    try {
      cleared = await clearQueue(sessionPath);
    } catch (error) {
      console.error('clearQueue failed:', error);
    }
    try {
      await abort(sessionPath);
    } catch (error) {
      console.error('abort failed:', error);
    }
    const queued = cleared ? [...cleared.steering, ...cleared.followUp] : localQueued;
    if (queued.length > 0) {
      setRestoreInputs(queued);
    }
  }, [sessionPath]);

  const handleEditQueuedMessage = useCallback(
    async (type: 'steer' | 'followUp', index: number): Promise<void> => {
      if (!sessionPath) return;
      if (transcript.isCompacting) {
        const editedInput = controller.current?.removeCompactionMessage(type, index);
        if (editedInput) setRestoreInputs([editedInput]);
        return;
      }
      try {
        const cleared = await clearQueue(sessionPath);
        if (!cleared) {
          toast.error('Could not edit the queued message.');
          return;
        }
        const { steering, followUp: followUps } = cleared;
        const editedInput =
          type === 'steer' ? steering.splice(index, 1)[0] : followUps.splice(index, 1)[0];
        for (const input of steering) {
          await steer(sessionPath, input.message, input.attachments);
        }
        for (const input of followUps) {
          await followUp(sessionPath, input.message, input.attachments);
        }
        if (editedInput) setRestoreInputs([editedInput]);
      } catch (err) {
        console.error('Failed to edit queued message:', err);
      }
    },
    [sessionPath, transcript.isCompacting, controller],
  );

  const userHistory = useMemo(
    () =>
      transcript.nodes
        .filter((node) => node.role === 'user')
        .map((node) => node.text)
        .filter((text) => text.length > 0),
    [transcript.nodes],
  );

  return {
    transcript,
    controller,
    restoreInputs,
    setRestoreInputs,
    handleRestoredInputs,
    send,
    handleAbort,
    handleEditQueuedMessage,
    userHistory,
  };
}
