import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IconMessageCircle } from '@tabler/icons-react';
import { toast } from 'sonner';
import type { ModelInfo, SessionOptions, ThinkingLevel } from '../../../../shared/ipcContract';
import { isAgentBusy, useAppStore } from '../../state/appStore';
import { useSessionChat } from '../../hooks/useSessionChat';
import { useModelCatalog } from '../../hooks/useModelCatalog';
import { useEscapeAbortScope } from '../../hooks/useEscapeAbortScope';
import { useGitBranch } from '../../hooks/useGitBranch';
import type { ChatAttachment } from '../../lib/chatAttachments';
import {
  getSessionOptions,
  getState,
  setModel,
  setThinkingLevel,
} from '../../services/piAgentClient';
import ChatSurface from '../chat/ChatSurface';
import { MessageActionsContext, NO_MESSAGE_ACTIONS } from '../message/messageActions';
import { usePanelWorkspace } from '../tabs/PanelWorkspaceContext';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../ui/empty';

const NO_SKILLS: never[] = [];
const NO_MODELS: ModelInfo[] = [];
const NO_OPTIONS_THINKING: ThinkingLevel[] = [];
/** A forked session shown beside the main chat, with its own composer. */
export default function SideChatPanel({
  sessionPath,
  active,
}: {
  sessionPath: string;
  active: boolean;
}): React.JSX.Element {
  const workspace = usePanelWorkspace();
  const session = useAppStore((state) =>
    sessionPath ? (state.sessions.get(sessionPath) ?? null) : null,
  );
  const {
    transcript,
    restoreInputs,
    handleRestoredInputs,
    send,
    handleAbort: abortSession,
    handleEditQueuedMessage: editQueuedMessage,
    userHistory,
  } = useSessionChat(sessionPath || null);
  const { models: catalogModels, refresh: requestModelRefresh } = useModelCatalog();
  const [sessionOptions, setSessionOptions] = useState<SessionOptions | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!sessionPath) return;
    let cancelled = false;
    void getSessionOptions(sessionPath)
      .then((options) => {
        if (!cancelled) setSessionOptions(options);
      })
      .catch((error) => console.error('Failed to load side chat options:', error));
    return () => {
      cancelled = true;
    };
  }, [sessionPath]);

  const refreshSession = useCallback(async () => {
    if (!sessionPath) return;
    try {
      const [state, options] = await Promise.all([
        getState(sessionPath),
        getSessionOptions(sessionPath),
      ]);
      if (!mountedRef.current) return;
      useAppStore.getState().updateSession(sessionPath, {
        model: state.model,
        thinkingLevel: state.thinkingLevel,
        contextUsage: state.contextUsage,
        autoCompactionEnabled: state.autoCompactionEnabled,
        messageCount: state.messageCount,
      });
      setSessionOptions(options);
    } catch (error) {
      console.error('Failed to refresh side chat state:', error);
    }
  }, [sessionPath]);

  const cwd = session?.cwd ?? workspace.activeCwd;
  const isStreaming = transcript.status !== 'idle';
  const anySessionBusy = useAppStore((state) => {
    for (const entry of state.sessions.values()) {
      if (isAgentBusy(entry.status)) return true;
    }
    return false;
  });
  const { gitBranch, refreshGitBranch } = useGitBranch({
    cwd,
    sessionPath: sessionPath || null,
    isIdle: !isStreaming,
    anySessionBusy,
  });
  const chatFiles = useMemo(
    () => ({ cwd, onOpenFile: workspace.onOpenFile }),
    [cwd, workspace.onOpenFile],
  );

  const sendWithToast = useCallback(
    (message: string, attachments: ChatAttachment[], mode: 'send' | 'followUp') => {
      void send(message, attachments, mode).catch((error) => {
        toast.error(error instanceof Error ? error.message : 'Failed to send the message');
      });
    },
    [send],
  );
  const handleSend = useCallback(
    (message: string, attachments: ChatAttachment[] = []) =>
      sendWithToast(message, attachments, 'send'),
    [sendWithToast],
  );
  const handleFollowUp = useCallback(
    (message: string, attachments: ChatAttachment[] = []) =>
      sendWithToast(message, attachments, 'followUp'),
    [sendWithToast],
  );
  const handleAbort = useCallback(() => abortSession(), [abortSession]);
  const handleEditQueuedMessage = useCallback(
    (type: 'steer' | 'followUp', index: number) => {
      void editQueuedMessage(type, index);
    },
    [editQueuedMessage],
  );
  const handleNoopSlash = useCallback(() => {}, []);
  const handleSelectModel = useCallback(
    (model: ModelInfo) => {
      if (!sessionPath) return;
      useAppStore.getState().updateSession(sessionPath, { model });
      void setModel(sessionPath, model.provider, model.id)
        .then(() => refreshSession())
        .catch((error) => {
          toast.error(error instanceof Error ? error.message : 'Failed to set the model');
          void refreshSession();
        });
    },
    [refreshSession, sessionPath],
  );
  const handleSelectThinkingLevel = useCallback(
    (level: ThinkingLevel) => {
      if (!sessionPath) return;
      useAppStore.getState().updateSession(sessionPath, { thinkingLevel: level });
      void setThinkingLevel(sessionPath, level)
        .then(() => refreshSession())
        .catch((error) => {
          toast.error(error instanceof Error ? error.message : 'Failed to set thinking level');
          void refreshSession();
        });
    },
    [refreshSession, sessionPath],
  );

  useEscapeAbortScope({
    sessionPath: sessionPath || null,
    active,
    busy: isStreaming,
    onAbort: abortSession,
  });

  const modelOptions =
    sessionOptions && sessionOptions.models.length > 0
      ? sessionOptions.models
      : catalogModels.length > 0
        ? catalogModels
        : session?.model
          ? [session.model]
          : NO_MODELS;
  const thinkingLevelOptions =
    sessionOptions?.thinkingLevels ??
    (session?.thinkingLevel ? [session.thinkingLevel] : NO_OPTIONS_THINKING);
  const skillOptions = sessionOptions?.skills ?? NO_SKILLS;

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="side-chat-panel">
      <MessageActionsContext.Provider value={NO_MESSAGE_ACTIONS}>
        <ChatSurface
          sessionPath={sessionPath}
          session={session}
          active={active}
          transcript={transcript}
          chatFiles={chatFiles}
          quoteSessionPath={workspace.sessionPath}
          emptyState={
            transcript.nodes.length === 0 ? (
              <Empty className="pointer-events-none absolute inset-0 border-0">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <IconMessageCircle />
                  </EmptyMedia>
                  <EmptyTitle className="text-lg">Full context, fresh start.</EmptyTitle>
                  <EmptyDescription className="text-caption">
                    Ask a follow-up — it already knows the conversation.
                  </EmptyDescription>
                </EmptyHeader>
              </Empty>
            ) : undefined
          }
          isStreaming={isStreaming}
          queuedSteering={transcript.queuedSteering}
          queuedFollowUp={transcript.queuedFollowUp}
          onEditQueuedMessage={handleEditQueuedMessage}
          onSend={handleSend}
          onFollowUp={handleFollowUp}
          onAbort={handleAbort}
          onSlashCommand={handleNoopSlash}
          gitBranch={gitBranch}
          gitCwd={cwd}
          restoreInputs={restoreInputs}
          onRestoredInputs={handleRestoredInputs}
          onRefreshGitBranch={refreshGitBranch}
          modelOptions={modelOptions}
          thinkingLevelOptions={thinkingLevelOptions}
          skillOptions={skillOptions}
          userHistory={userHistory}
          onSelectModel={handleSelectModel}
          onSelectThinkingLevel={handleSelectThinkingLevel}
          onRequestModelRefresh={requestModelRefresh}
          recentProjects={workspace.projects}
        />
      </MessageActionsContext.Provider>
    </div>
  );
}
