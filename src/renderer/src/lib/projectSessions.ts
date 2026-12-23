import type { PiSessionInfo } from '../../../shared/ipcContract';
import type { SessionEntry } from '../state/appStore';

/**
 * Sessions in sidebar order, including new sessions not yet listed on disk.
 * Side chats live in the right panel's tabs, never in the sidebar's list.
 */
export function getProjectSessions(
  projectPath: string,
  projectSessions: Record<string, PiSessionInfo[]>,
  sessions: Map<string, SessionEntry>,
): PiSessionInfo[] {
  const listedSessions = (projectSessions[projectPath] ?? []).filter(
    (session) => !session.sideChat,
  );
  const listedPaths = new Set(listedSessions.map((session) => session.path));
  const runningSessions = Array.from(sessions.values())
    .filter(
      (session) =>
        session.cwd === projectPath && !session.sideChat && !listedPaths.has(session.sessionPath),
    )
    .map<PiSessionInfo>((session) => ({
      path: session.sessionPath,
      id: session.persistedSessionId,
      cwd: session.cwd,
      parentSessionPath: session.parentSessionPath,
      isSubagent: session.isSubagent,
      sideChat: session.sideChat,
      created: session.createdAt,
      modified: session.createdAt,
      messageCount: 0,
      firstMessage: session.title,
    }));

  return [...runningSessions, ...listedSessions];
}
