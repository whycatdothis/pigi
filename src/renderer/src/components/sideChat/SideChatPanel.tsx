import { useCallback, useMemo, useState } from 'react';
import { toast } from 'sonner';
import type { PromptInput, ModelInfo, ThinkingLevel } from '../../../../shared/ipcContract';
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
  prompt,
  setModel,
  setThinkingLevel,
  steer,
} from '../../services/piAgentClient';
import MessageList from '../transcript/MessageList';
import ChatInput from '../chatInput';
import { ChatFilesContext } from '../message/chatFiles';
import { usePanelWorkspace } from '../tabs/PanelWorkspaceContext';

const NO_SKILLS: never[] = [];
const NO_MODELS: ModelInfo[] = [];
const NO_THINKING: ThinkingLevel[] = [];

function extractHistory(nodes: ReturnType<typeof useTranscript>['state']['nodes']): string[] {
  return nodes
    .filter((node) => node.role === 'user')
    .map((node) => node.text)
    .filter((text) => text.length > 0);
}

/** A forked session shown beside the main chat, with its own composer. */
export default function SideChatPanel({
  tabId,
  sessionPath,
  pendingInput,
  onConsumePendingInput,
}: {
  tabId: string;
  sessionPath: string;
  pendingInput: PromptInput | null;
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
  const [lastModel, setLastModel] = useState<ModelInfo | null>(null);
  const [lastThinking, setLastThinking] = useState<ThinkingLevel | null>(null);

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
  const handleRequestModelRefresh = useCallback(() => {}, []);
  const handleRefreshGitBranch = useCallback(() => Promise.resolve(), []);
  const handleSelectModel = useCallback(
    (model: ModelInfo) => {
      setLastModel(model);
      if (!sessionPath) return;
      void setModel(sessionPath, model.provider, model.id).catch((error) => {
        toast.error(error instanceof Error ? error.message : 'Failed to set the model');
      });
    },
    [sessionPath],
  );
  const handleSelectThinkingLevel = useCallback(
    (level: ThinkingLevel) => {
      setLastThinking(level);
      if (!sessionPath) return;
      void setThinkingLevel(sessionPath, level).catch((error) => {
        toast.error(error instanceof Error ? error.message : 'Failed to set thinking level');
      });
    },
    [sessionPath],
  );

  const modelOptions = session?.model ? [session.model] : lastModel ? [lastModel] : NO_MODELS;
  const thinkingLevelOptions = session?.thinkingLevel
    ? [session.thinkingLevel]
    : lastThinking
      ? [lastThinking]
      : NO_THINKING;
  const isStreaming = transcript.status !== 'idle';

  return (
    <div key={tabId} className="flex h-full min-h-0 flex-col" data-testid="side-chat-panel">
      <div className="relative min-h-0 flex-1 overflow-clip">
        <ChatFilesContext.Provider value={chatFiles}>
          <MessageList key={sessionPath} nodes={transcript.nodes} sessionPath={sessionPath} />
        </ChatFilesContext.Provider>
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
          skillOptions={NO_SKILLS}
          userHistory={userHistory}
          onSelectModel={handleSelectModel}
          onSelectThinkingLevel={handleSelectThinkingLevel}
          onRequestModelRefresh={handleRequestModelRefresh}
        />
      </div>
    </div>
  );
}
