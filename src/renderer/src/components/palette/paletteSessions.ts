import type { PiSessionInfo, ProjectDirectory, TaskInfo } from '../../../../shared/ipcContract';
import type { AgentStatus, SessionEntry } from '../../state/appStore';
import { baseName } from '../../lib/utils';

export interface PaletteSession {
  path: string;
  title: string;
  projectName: string;
  cwd: string;
  modified: string;
  status: AgentStatus | null;
  unread: boolean;
}

function sessionTitle(session: PiSessionInfo): string {
  return (session.name || session.firstMessage || 'Untitled').replace(/\s+/g, ' ').trim();
}

/**
 * Every session the app knows about, newest last run first. Live sessions that
 * have no file row yet join the list; their status drives the running marker.
 */
export function buildPaletteSessions({
  projectSessions,
  sessions,
  tasks,
  recentProjects,
  unreadSessionPaths,
}: {
  projectSessions: Record<string, PiSessionInfo[]>;
  sessions: Map<string, SessionEntry>;
  tasks: TaskInfo[];
  recentProjects: ProjectDirectory[];
  unreadSessionPaths: ReadonlySet<string>;
}): PaletteSession[] {
  const namesByPath = new Map<string, string>();
  for (const project of recentProjects) namesByPath.set(project.path, project.name);
  for (const task of tasks) namesByPath.set(task.path, task.name);
  const projectNameFor = (cwd: string): string =>
    namesByPath.get(cwd) ?? baseName(cwd.replace(/\\/g, '/'));

  const rows: PaletteSession[] = [];
  const seen = new Set<string>();
  for (const cwd of Object.keys(projectSessions)) {
    for (const session of projectSessions[cwd] ?? []) {
      if (seen.has(session.path)) continue;
      seen.add(session.path);
      rows.push({
        path: session.path,
        title: sessionTitle(session),
        projectName: projectNameFor(session.cwd),
        cwd: session.cwd,
        modified: session.modified || session.created,
        status: sessions.get(session.path)?.status ?? null,
        unread: unreadSessionPaths.has(session.path),
      });
    }
  }
  for (const entry of sessions.values()) {
    if (seen.has(entry.sessionPath)) continue;
    rows.push({
      path: entry.sessionPath,
      title: entry.title.replace(/\s+/g, ' ').trim() || 'Untitled',
      projectName: projectNameFor(entry.cwd),
      cwd: entry.cwd,
      modified: entry.createdAt,
      status: entry.status,
      unread: unreadSessionPaths.has(entry.sessionPath),
    });
  }
  return rows.sort((a, b) => b.modified.localeCompare(a.modified));
}
