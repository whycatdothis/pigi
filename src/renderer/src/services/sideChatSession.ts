import type { PromptInput } from '../../../shared/ipcContract';
import { useAppStore } from '../state/appStore';
import {
  disposeTranscriptSession,
  getTranscriptController,
  markSessionHydrated,
  ensureTranscriptSession,
} from '../hooks/useTranscript';
import { latestForkableEntry } from '../lib/latestForkableEntry';
import {
  createSession,
  destroySession,
  forkSession,
  getSessionTree,
  getState,
  listProjectSessions,
  readSessionMessages,
  resumeSession,
  setModel,
  setThinkingLevel,
  touchSession,
} from './piAgentClient';

export interface SideChatCreation {
  sessionPath: string;
  pendingInput?: PromptInput;
  droppedFileNames?: string[];
}

function refreshSideChatState(sessionPath: string): void {
  void getState(sessionPath)
    .then((sessionState) => {
      useAppStore.getState().updateSession(sessionPath, {
        model: sessionState.model,
        thinkingLevel: sessionState.thinkingLevel,
        contextUsage: sessionState.contextUsage,
        autoCompactionEnabled: sessionState.autoCompactionEnabled,
        messageCount: sessionState.messageCount,
      });
    })
    .catch((error) => console.error('Failed to refresh side chat state:', error));
}

/**
 * Fork the main session's latest forkable message into a session of its own,
 * leaving the main session and its active selection untouched.
 */
export async function createSideChatSession(parentSessionPath: string): Promise<SideChatCreation> {
  const store = useAppStore.getState();
  const parent = store.sessions.get(parentSessionPath);
  if (!parent) throw new Error('The current session is not ready yet');
  const tree = await getSessionTree(parentSessionPath);
  const point = latestForkableEntry(tree);
  if (!point) throw new Error('Nothing to fork yet');
  const result = await forkSession(parentSessionPath, point.entryId, point.position);
  if (!result.success) throw new Error(result.error || 'Failed to fork the session');

  const cwd = parent.cwd;
  const fresh = !result.sessionPath;
  const newPath = result.sessionPath ?? (await createSession(cwd, parentSessionPath));

  try {
    if (fresh) {
      markSessionHydrated(newPath);
      if (parent.model) {
        await setModel(newPath, parent.model.provider, parent.model.id).catch(() => {});
      }
      if (parent.thinkingLevel) {
        await setThinkingLevel(newPath, parent.thinkingLevel).catch(() => {});
      }
    } else {
      const { messages, compactionCount, cacheWarmEntries } = await readSessionMessages(newPath);
      getTranscriptController(newPath).hydrate(messages, compactionCount, cacheWarmEntries);
      await resumeSession(newPath);
      markSessionHydrated(newPath);
    }

    const now = new Date().toISOString();
    useAppStore.getState().addSessionEntry({
      sessionPath: newPath,
      persistedSessionId: '',
      parentSessionPath,
      status: 'idle',
      title: parent.title || 'Side chat',
      cwd,
      createdAt: now,
      model: parent.model,
      thinkingLevel: parent.thinkingLevel,
      contextUsage: null,
      autoCompactionEnabled: false,
      messageCount: 0,
      error: null,
    });
    ensureTranscriptSession(newPath);
    void touchSession(newPath);
    refreshSideChatState(newPath);
    void listProjectSessions([cwd]);
    return {
      sessionPath: newPath,
      pendingInput: result.editorInput,
      droppedFileNames: result.droppedFileNames,
    };
  } catch (error) {
    disposeTranscriptSession(newPath);
    void destroySession(newPath).catch(() => {});
    throw error;
  }
}

/** Stop a side chat's renderer subscriptions and process once its tab is gone. */
export function cleanupSideChatSession(sessionPath: string): void {
  const store = useAppStore.getState();
  if (store.activeSessionPath === sessionPath) return;
  disposeTranscriptSession(sessionPath);
  store.removeSession(sessionPath);
  void destroySession(sessionPath).catch(() => {});
}
