import type { ReactNode, Ref } from 'react';
import type {
  ModelInfo,
  ProjectDirectory,
  PromptInput,
  SkillSlashCommand,
  ThinkingLevel,
} from '../../../../shared/ipcContract';
import type { SessionEntry } from '../../state/appStore';
import type { TranscriptState } from '../../state/transcriptController';
import type { ChatAttachment } from '../../lib/chatAttachments';
import { STREAMING_QUEUE_BAR_STEP_PX } from '../../lib/layoutConstants';
import { escapeAbortScopeProps } from '../../lib/focusScopes';
import MessageList, { type MessageListHandle } from '../transcript/MessageList';
import StreamingQueue from '../transcript/StreamingQueue';
import ChatInput, { type ChatInputHandle } from '../chatInput';
import { ChatFilesContext, type ChatFiles } from '../message/chatFiles';

export interface ChatSurfaceProps {
  sessionPath: string;
  session: SessionEntry | null;
  active: boolean;
  transcript: TranscriptState;
  chatFiles: ChatFiles;
  quoteSessionPath?: string | null;
  emptyState?: ReactNode;
  messageListRef?: Ref<MessageListHandle>;
  chatInputRef?: Ref<ChatInputHandle>;
  isStreaming: boolean;
  busyLabel?: string;
  queuedSteering: string[];
  queuedFollowUp: string[];
  onEditQueuedMessage: (type: 'steer' | 'followUp', index: number) => void;
  onSend: (message: string, attachments: ChatAttachment[]) => void;
  onFollowUp: (message: string, attachments: ChatAttachment[]) => void;
  onAbort: () => void;
  onSlashCommand: (command: string, arg: string) => void;
  gitBranch: string | null;
  gitCwd: string;
  restoreInputs: PromptInput[] | null;
  onRestoredInputs: () => void;
  onRefreshGitBranch: () => Promise<void>;
  modelOptions: ModelInfo[];
  thinkingLevelOptions: ThinkingLevel[];
  skillOptions: SkillSlashCommand[];
  userHistory: string[];
  onSelectModel: (model: ModelInfo) => void;
  onSelectThinkingLevel: (thinkingLevel: ThinkingLevel) => void;
  onRequestModelRefresh: () => void;
  recentProjects: ProjectDirectory[];
}

/** The shared transcript + queue + composer surface for every chat. */
export default function ChatSurface({
  sessionPath,
  session,
  active,
  transcript,
  chatFiles,
  quoteSessionPath,
  emptyState,
  messageListRef,
  chatInputRef,
  isStreaming,
  busyLabel,
  queuedSteering,
  queuedFollowUp,
  onEditQueuedMessage,
  onSend,
  onFollowUp,
  onAbort,
  onSlashCommand,
  gitBranch,
  gitCwd,
  restoreInputs,
  onRestoredInputs,
  onRefreshGitBranch,
  modelOptions,
  thinkingLevelOptions,
  skillOptions,
  userHistory,
  onSelectModel,
  onSelectThinkingLevel,
  onRequestModelRefresh,
  recentProjects,
}: ChatSurfaceProps): React.JSX.Element {
  const queueBarCount = 1 + (isStreaming ? queuedSteering.length + queuedFollowUp.length : 0);

  return (
    <div
      className="relative flex min-h-0 flex-1 flex-col"
      {...escapeAbortScopeProps(sessionPath || null)}
    >
      <div className="relative flex min-h-0 flex-1 flex-col overflow-clip">
        <ChatFilesContext.Provider value={chatFiles}>
          <MessageList
            key={sessionPath}
            ref={messageListRef}
            nodes={transcript.nodes}
            sessionPath={sessionPath}
            quoteSessionPath={quoteSessionPath}
            active={active}
          />
        </ChatFilesContext.Provider>
        {emptyState}
      </div>
      <div className="relative z-10 shrink-0">
        {/* Flow anchor for the absolutely positioned queue. Its height is the
            bars' visible rise (computed, not measured), so the list viewport
            shrinks smoothly above them instead of being covered. The queue's
            -mb-14 lets ChatInput (DOM-later, z-10) overlap its bottom padding. */}
        <div
          className="relative z-10 shrink-0 transition-[height] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] reduce-motion:transition-none"
          style={{ height: queueBarCount * STREAMING_QUEUE_BAR_STEP_PX }}
        >
          <div className="absolute inset-x-0 bottom-0">
            <StreamingQueue
              isStreaming={isStreaming}
              queuedSteering={queuedSteering}
              queuedFollowUp={queuedFollowUp}
              onEditQueuedMessage={onEditQueuedMessage}
              busyLabel={busyLabel}
            />
          </div>
        </div>
        <ChatInput
          ref={chatInputRef}
          onSend={onSend}
          onFollowUp={onFollowUp}
          onAbort={onAbort}
          onSlashCommand={onSlashCommand}
          isStreaming={isStreaming}
          gitBranch={gitBranch}
          gitCwd={gitCwd}
          restoreInputs={restoreInputs}
          onRestoredInputs={onRestoredInputs}
          onRefreshGitBranch={onRefreshGitBranch}
          session={session}
          modelOptions={modelOptions}
          thinkingLevelOptions={thinkingLevelOptions}
          skillOptions={skillOptions}
          userHistory={userHistory}
          onSelectModel={onSelectModel}
          onSelectThinkingLevel={onSelectThinkingLevel}
          onRequestModelRefresh={onRequestModelRefresh}
          recentProjects={recentProjects}
        />
      </div>
    </div>
  );
}
