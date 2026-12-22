import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IconMessageCircle } from '@tabler/icons-react';
import { toast } from 'sonner';
import type {
  PromptInput,
  ModelInfo,
  ModelCatalogSnapshot,
  SessionOptions,
  ThinkingLevel,
} from '../../../../shared/ipcContract';
import { useAppStore } from '../../state/appStore';
import { useTranscript, ensureTranscriptSession } from '../../hooks/useTranscript';
import {
  attachmentFilePaths,
  attachmentImageSources,
  toPromptAttachments,
  type ChatAttachment,
} from '../../lib/chatAttachments';
import {
  abort,
  followUp,
  getModelCatalog,
  getSessionOptions,
  getState,
  onModelCatalogUpdated,
  prompt,
  refreshModelCatalog,
  setModel,
  setThinkingLevel,
  steer,
} from '../../services/piAgentClient';
import MessageList from '../transcript/MessageList';
import ChatInput from '../chatInput';
import { ChatFilesContext } from '../message/chatFiles';
import { usePanelWorkspace } from '../tabs/PanelWorkspaceContext';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '../ui/empty';

const NO_SKILLS: never[] = [];
const NO_MODELS: ModelInfo[] = [];
const NO_OPTIONS_THINKING: ThinkingLevel[] = [];

function extractHistory(nodes: ReturnType<typeof useTranscript>['state']['nodes']): string[] {
  return nodes
    .filter((node) => node.role === 'user')
    .map((node) => node.text)
    .filter((text) => text.length > 0);
}

/** A forked session shown beside the main chat, with its own composer. */
export default function SideChatPanel({
  sessionPath,
  pendingInput,
  active,
  onConsumePendingInput,
}: {
  sessionPath: string;
  pendingInput: PromptInput | null;
  active: boolean;
  onConsumePendingInput: () => void;
}): React.JSX.Element {
  const workspace = usePanelWorkspace();
  const session = useAppStore((state) =>
    sessionPath ? (state.sessions.get(sessionPath) ?? null) : null,
  );
  const { state: transcript } = useTranscript(sessionPath || null);
  const [restoreInputs, setRestoreInputs] = useState<PromptInput[] | null>(
    pendingInput ? [pendingInput] : null,
  );
  const [sessionOptions, setSessionOptions] = useState<SessionOptions | null>(null);
  const [catalogModels, setCatalogModels] = useState<ModelInfo[]>([]);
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

  useEffect(() => {
    let cancelled = false;
    const apply = (snapshot: ModelCatalogSnapshot): void => {
      if (!cancelled) setCatalogModels(snapshot.models);
    };
    void getModelCatalog()
      .then(apply)
      .catch((error) => console.error('Failed to load model catalog:', error));
    const unsubscribe = onModelCatalogUpdated(apply);
    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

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

  const userHistory = useMemo(() => extractHistory(transcript.nodes), [transcript.nodes]);
  const cwd = session?.cwd ?? workspace.activeCwd;
  const chatFiles = useMemo(
    () => ({ cwd, onOpenFile: workspace.onOpenFile }),
    [cwd, workspace.onOpenFile],
  );

  const handleRestoredInputs = useCallback(() => {
    setRestoreInputs(null);
    onConsumePendingInput();
  }, [onConsumePendingInput]);

  const send = useCallback(
    async (message: string, attachments: ChatAttachment[], mode: 'send' | 'followUp') => {
      if (!sessionPath) return;
      const promptAttachments = toPromptAttachments(attachments);
      const imageSources = attachmentImageSources(attachments);
      const filePaths = attachmentFilePaths(attachments);
      try {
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
        ensureTranscriptSession(sessionPath).addUserMessage(message, {
          imageSources,
          filePaths,
          promptAttachments,
        });
        await prompt(sessionPath, message, promptAttachments);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Failed to send the message');
      }
    },
    [sessionPath, transcript.isCompacting, transcript.status],
  );

  const handleSend = useCallback(
    (message: string, attachments: ChatAttachment[] = []) => {
      void send(message, attachments, 'send');
    },
    [send],
  );
  const handleFollowUp = useCallback(
    (message: string, attachments: ChatAttachment[] = []) => {
      void send(message, attachments, 'followUp');
    },
    [send],
  );
  const handleAbort = useCallback(() => {
    if (sessionPath) void abort(sessionPath).catch(() => {});
  }, [sessionPath]);
  const handleNoopSlash = useCallback(() => {}, []);
  const handleRefreshGitBranch = useCallback(() => Promise.resolve(), []);
  const handleRequestModelRefresh = useCallback(() => {
    void refreshModelCatalog()
      .then((snapshot) => {
        if (mountedRef.current) setCatalogModels(snapshot.models);
      })
      .catch((error) => console.error('Failed to refresh model catalog:', error));
  }, []);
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
  const isStreaming = transcript.status !== 'idle';

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="side-chat-panel">
      <div className="relative flex min-h-0 flex-1 flex-col overflow-clip">
        <ChatFilesContext.Provider value={chatFiles}>
          <MessageList
            key={sessionPath}
            nodes={transcript.nodes}
            sessionPath={sessionPath}
            quoteSessionPath={workspace.sessionPath}
            active={active}
          />
        </ChatFilesContext.Provider>
        {transcript.nodes.length === 0 && (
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
        )}
      </div>
      <div className="relative z-10 shrink-0">
        <ChatInput
          onSend={handleSend}
          onFollowUp={handleFollowUp}
          onAbort={handleAbort}
          onSlashCommand={handleNoopSlash}
          isStreaming={isStreaming}
          gitBranch={null}
          gitCwd={cwd}
          restoreInputs={restoreInputs}
          onRestoredInputs={handleRestoredInputs}
          onRefreshGitBranch={handleRefreshGitBranch}
          session={session}
          modelOptions={modelOptions}
          thinkingLevelOptions={thinkingLevelOptions}
          skillOptions={skillOptions}
          userHistory={userHistory}
          onSelectModel={handleSelectModel}
          onSelectThinkingLevel={handleSelectThinkingLevel}
          onRequestModelRefresh={handleRequestModelRefresh}
        />
      </div>
    </div>
  );
}
