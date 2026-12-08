import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import ElectronStore from 'electron-store';
import type { ProjectDirectory } from '../../shared/ipcContract';

interface ProjectStoreSchema {
  recentProjects: ProjectDirectory[];
  activeProjectPath: string | null;
}

const STORE_NAME = 'projects';
const RECENT_PROJECTS_KEY = 'recentProjects';
const ACTIVE_PROJECT_PATH_KEY = 'activeProjectPath';
const MAX_RECENT_PROJECTS = 64;

export const ONE_OFF_CHAT_DIRECTORY = join(homedir(), '.pigi', 'one-off-chat');

const store = new ElectronStore<ProjectStoreSchema>({
  name: STORE_NAME,
  defaults: {
    recentProjects: [],
    activeProjectPath: null,
  },
});

function toProjectDirectory(path: string): ProjectDirectory {
  return {
    path,
    name: path === ONE_OFF_CHAT_DIRECTORY ? 'One-off chat' : basename(path) || path,
  };
}

/** A newly opened project is prepended, so the one-off chat would fall off the last slot. */
function withOneOffChatLast(projects: ProjectDirectory[]): ProjectDirectory[] {
  const oneOff = projects.find((project) => project.path === ONE_OFF_CHAT_DIRECTORY);
  const others = projects.filter((project) => project.path !== ONE_OFF_CHAT_DIRECTORY);
  return oneOff
    ? [...others.slice(0, MAX_RECENT_PROJECTS - 1), oneOff]
    : others.slice(0, MAX_RECENT_PROJECTS);
}

export function getRecentProjects(): ProjectDirectory[] {
  return store.get(RECENT_PROJECTS_KEY, []);
}

export function getActiveProjectPath(): string | null {
  return store.get(ACTIVE_PROJECT_PATH_KEY, null);
}

export function getActiveProject(): ProjectDirectory | null {
  const activeProjectPath = getActiveProjectPath();
  if (!activeProjectPath) {
    return null;
  }

  const existing = getRecentProjects().find((project) => project.path === activeProjectPath);
  return existing ?? toProjectDirectory(activeProjectPath);
}

export function setActiveProject(path: string): ProjectDirectory {
  const project = toProjectDirectory(path);
  store.set(ACTIVE_PROJECT_PATH_KEY, project.path);

  return project;
}

export function addRecentProject(path: string): ProjectDirectory {
  const project = toProjectDirectory(path);
  const recentProjects = getRecentProjects().filter((item) => item.path !== project.path);
  const nextProjects = withOneOffChatLast([project, ...recentProjects]);

  store.set(RECENT_PROJECTS_KEY, nextProjects);
  store.set(ACTIVE_PROJECT_PATH_KEY, project.path);

  return project;
}

export async function ensureOneOffChatProject(): Promise<ProjectDirectory> {
  await mkdir(ONE_OFF_CHAT_DIRECTORY, { recursive: true });
  return addRecentProject(ONE_OFF_CHAT_DIRECTORY);
}

export function removeRecentProject(path: string): void {
  const recentProjects = getRecentProjects().filter((item) => item.path !== path);
  store.set(RECENT_PROJECTS_KEY, recentProjects);

  const activeProjectPath = getActiveProjectPath();
  if (activeProjectPath === path) {
    const nextActive = recentProjects.length > 0 ? recentProjects[0].path : null;
    store.set(ACTIVE_PROJECT_PATH_KEY, nextActive);
  }
}

export function reorderRecentProjects(paths: string[]): void {
  const existing = getRecentProjects();
  const byPath = new Map(existing.map((p) => [p.path, p]));
  const reordered: ProjectDirectory[] = [];
  const placed = new Set<string>();
  for (const path of paths) {
    const project = byPath.get(path);
    if (project && !placed.has(path)) {
      reordered.push(project);
      placed.add(path);
    }
  }
  // Append any projects not in the new order (shouldn't happen, but safety)
  for (const project of existing) {
    if (!placed.has(project.path)) {
      reordered.push(project);
    }
  }
  store.set(RECENT_PROJECTS_KEY, reordered);
}

export function getProjectState(): {
  recentProjects: ProjectDirectory[];
  activeProject: ProjectDirectory | null;
} {
  return {
    recentProjects: getRecentProjects(),
    activeProject: getActiveProject(),
  };
}
