import { execFile } from 'node:child_process';
import { mkdir, readdir, readFile, realpath, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, join, sep } from 'node:path';
import { promisify } from 'node:util';

import {
  TASK_NAME_ERROR,
  TASK_NAME_PATTERN,
  type TaskInfo,
  type TaskUpdate,
} from '../../shared/ipcContract';

// Task state lives in <task>/.pigi/task.json, which is gitignored: every task
// directory is a git repo (plan.md and review docs belong in history), but the
// bookkeeping file does not.
const DEFAULT_TASKS_ROOT = join(homedir(), '.pigi', 'tasks');
const STATE_DIR = '.pigi';
const STATE_FILE = 'task.json';
const AGENTS_FILE = 'AGENTS.md';
// Tasks created before working directories were dropped carry a managed list
// in AGENTS.md and the keys that fed it in task.json. Left behind, the list
// tells the agent to work in directories the app no longer tracks, so both go
// on the first read.
const LEGACY_WORKDIRS_START = '<!-- pigi:workdirs:start -->';
const LEGACY_WORKDIRS_END = '<!-- pigi:workdirs:end -->';
const LEGACY_WORKDIRS_KEYS = [
  'workDirs',
  'removedDirs',
  'suggestedDirs',
  'activeWorkDir',
  'dirLog',
];

/** On-disk task state: the optional identity fields only. */
interface TaskConfig {
  /** Display-name override; absent means the directory name. */
  name?: string;
  hidden?: boolean;
  emoji?: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const emptyConfig = (): TaskConfig => ({});

// Only the optional identity fields are read; a field of the wrong type drops
// that field, not the file. Unknown keys are ignored, so a task.json written by
// an older build still loads.
function parseConfig(raw: string): TaskConfig | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isRecord(parsed)) return null;
    const { name, hidden, emoji } = parsed;
    return {
      ...(typeof name === 'string' && TASK_NAME_PATTERN.test(name) ? { name } : {}),
      ...(typeof hidden === 'boolean' ? { hidden } : {}),
      ...((typeof emoji === 'string' && emoji.length > 0) || emoji === null ? { emoji } : {}),
    };
  } catch {
    return null;
  }
}

/** A task's state, and its raw file when it still carries the working-directory keys. */
interface TaskState {
  config: TaskConfig;
  /** The file as read, when an older build's directory state is still in it. */
  legacyRaw: string | null;
  /** The file was unreadable or unparseable: nothing may overwrite it. */
  unreadable: boolean;
}

async function readTaskState(taskDir: string): Promise<TaskState> {
  let raw: string;
  try {
    raw = await readFile(join(taskDir, STATE_DIR, STATE_FILE), 'utf8');
  } catch {
    return { config: emptyConfig(), legacyRaw: null, unreadable: false };
  }
  const config = parseConfig(raw);
  if (config === null) {
    return { config: emptyConfig(), legacyRaw: null, unreadable: true };
  }
  return {
    config,
    legacyRaw: LEGACY_WORKDIRS_KEYS.some((key) => raw.includes(`"${key}"`)) ? raw : null,
    unreadable: false,
  };
}

async function writeFileAtomic(file: string, content: string): Promise<void> {
  // Same-directory temp + rename, so a crash mid-write cannot truncate the
  // previous version.
  const temp = join(
    dirname(file),
    `.${basename(file)}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`,
  );
  try {
    await writeFile(temp, content, 'utf8');
    await rename(temp, file);
  } catch (error) {
    await rm(temp, { force: true });
    throw error;
  }
}

async function writeConfig(taskDir: string, config: TaskConfig): Promise<void> {
  await mkdir(join(taskDir, STATE_DIR), { recursive: true });
  await writeFileAtomic(
    join(taskDir, STATE_DIR, STATE_FILE),
    `${JSON.stringify(config, null, 2)}\n`,
  );
}

/**
 * The task AGENTS.md without its legacy working-directory material: the marked
 * block, and the template prose that pointed at it. The prose is matched
 * verbatim and only rewritten when it is exactly what an older build wrote, so
 * a hand-edited file keeps its own wording. The markers pair as the first START
 * with the first END after it; a lone marker is dropped on its own, since
 * leaving it would swallow the text around it for any later reader.
 * Returns null when there is nothing to strip, so a file that never had the
 * list is never rewritten.
 */
export function stripLegacyWorkDirs(text: string): string | null {
  const isMarker = (line: string): boolean =>
    line.trim() === LEGACY_WORKDIRS_START || line.trim() === LEGACY_WORKDIRS_END;
  const lines = text.split('\n');
  const hasMarker = lines.some(isMarker);
  let kept = lines;
  if (hasMarker) {
    const start = lines.findIndex((line) => line.trim() === LEGACY_WORKDIRS_START);
    const end =
      start === -1
        ? -1
        : lines.findIndex((line, index) => index > start && line.trim() === LEGACY_WORKDIRS_END);
    const paired = start !== -1 && end !== -1;
    kept = lines.filter(
      (line, index) => !(paired && index >= start && index <= end) && !isMarker(line),
    );
    // The block sat between blank lines; keeping one closes the seam instead of
    // leaving the gap it occupied.
    if (paired && start > 0 && kept[start - 1] === '' && kept[start] === '') kept.splice(start, 1);
  }
  const rewritten = replaceLegacyProse(kept.join('\n'));
  if (rewritten === text) return null;
  return rewritten;
}

/** The body of a task's AGENTS.md, after its `# pigi task: …` title line. */
const TASK_AGENTS_BODY = [
  'Write plans, reviews, and other task notes as markdown files in this',
  'directory. To work in another repository, add a directory chip to the',
  'composer and cd there before running project commands. Treat each',
  'directory chip as if the session were opened directly in it: follow',
  'its AGENTS.md, skills, and other project instructions.',
];

/**
 * The previous template body, before the follow-project-instructions sentence.
 * Matched verbatim: a file the user reworded keeps its wording.
 */
const PREVIOUS_AGENTS_BODY = [
  'Write plans, reviews, and other task notes as markdown files in this',
  'directory. To work in another repository, add a directory chip to the',
  'composer and cd there before running project commands.',
];

/**
 * What an older build wrote after the title, pointing at the block of working
 * directories. Matched verbatim: a file the user reworded keeps its wording.
 */
const LEGACY_AGENTS_BODY = [
  'work across the working directories listed below.',
  '',
  'Treat each working directory as the project root for anything under it:',
  'cd into it before running project commands, and commit code changes',
  'there, never in this directory. Write plans, reviews, and other task',
  'notes as markdown files in this directory.',
];

function agentsTemplate(taskName: string): string {
  return [
    `# pigi task: ${taskName}`,
    '',
    `This directory is the home of the pigi task "${taskName}". Sessions here`,
    'run in this directory.',
    '',
    ...TASK_AGENTS_BODY,
    '',
  ].join('\n');
}

/**
 * The AGENTS.md with the old template body replaced by the current one. Only a
 * file whose body still matches the old wording verbatim is rewritten, so a
 * hand-edited task keeps its instructions.
 */
function replaceLegacyProse(text: string): string {
  const lines = text.split('\n');
  const at = lines.findIndex((_, index) =>
    LEGACY_AGENTS_BODY.every((line, offset) => lines[index + offset] === line),
  );
  if (at !== -1) {
    lines.splice(at, LEGACY_AGENTS_BODY.length, 'run in this directory.', '', ...TASK_AGENTS_BODY);
    return lines.join('\n');
  }
  const previous = lines.findIndex((_, index) =>
    PREVIOUS_AGENTS_BODY.every((line, offset) => lines[index + offset] === line),
  );
  if (previous === -1) return text;
  lines.splice(previous, PREVIOUS_AGENTS_BODY.length, ...TASK_AGENTS_BODY);
  return lines.join('\n');
}

const execFileAsync = promisify(execFile);

// Awaited by createTask: returning before git finishes would let a delete
// (or a test's cleanup) race git still writing .git.
async function gitInit(taskDir: string): Promise<void> {
  try {
    await execFileAsync('git', ['init'], { cwd: taskDir });
  } catch (error) {
    // The task still works without history; the file map just loses diffs.
    console.warn(
      `[tasks] git init failed in ${taskDir}:`,
      error instanceof Error ? error.message : String(error),
    );
  }
}

async function ensureGitignore(taskDir: string): Promise<void> {
  const file = join(taskDir, '.gitignore');
  let current = '';
  try {
    current = await readFile(file, 'utf8');
  } catch {
    // Missing .gitignore is the common case.
  }
  if (current.split('\n').some((line) => line.trim() === `${STATE_DIR}/`)) return;
  const separator = current === '' || current.endsWith('\n') ? '' : '\n';
  await writeFile(file, `${current}${separator}${STATE_DIR}/\n`, 'utf8');
}

function toTaskInfo(dirName: string, taskDir: string, config: TaskConfig): TaskInfo {
  return {
    name: config.name ?? dirName,
    path: taskDir,
    hidden: config.hidden ?? false,
    emoji: config.emoji ?? null,
  };
}

/** Every name a task answers to: its directory name and its display override. */
async function takenTaskNames(root: string, excludeDir?: string): Promise<Set<string>> {
  const names = new Set<string>();
  let entries: string[] = [];
  try {
    entries = await readdir(root);
  } catch {
    return names;
  }
  for (const entry of entries) {
    if (entry === excludeDir || !TASK_NAME_PATTERN.test(entry)) continue;
    names.add(entry.toLowerCase());
    const { config } = await readTaskState(join(root, entry));
    if (config.name) names.add(config.name.toLowerCase());
  }
  return names;
}

// A task path must name a directory directly inside the tasks root and keep
// its state files inside itself; symlinks are resolved before comparing so a
// symlinked task dir cannot make the CLI write elsewhere.
async function resolveTaskDir(
  taskPath: string,
  root: string,
): Promise<{ taskDir: string; dirName: string }> {
  const realRoot = await realpath(root).catch(() => root);
  const taskDir = await realpath(taskPath).catch(() => null);
  if (!taskDir || dirname(taskDir) !== realRoot || !TASK_NAME_PATTERN.test(basename(taskDir))) {
    throw new Error(`Not a task directory: ${taskPath}`);
  }
  await assertContained(taskDir);
  return { taskDir, dirName: basename(taskDir) };
}

/**
 * The state a task owns must stay inside it. Shared by the edit path and the
 * read-time migration, so no write can follow a symlinked `.pigi` or
 * `AGENTS.md` out of the task directory.
 */
async function assertContained(taskDir: string): Promise<void> {
  // Both sides resolve: on macOS /var is a symlink to /private/var, so comparing
  // a resolved child against an unresolved parent rejects every task.
  const real = await realpath(taskDir).catch(() => taskDir);
  for (const rel of [STATE_DIR, AGENTS_FILE]) {
    const child: string | null = await realpath(join(real, rel)).catch(() => null);
    if (child && (child === real || !child.startsWith(real + sep))) {
      throw new Error(`Task path escapes the task directory: ${rel}`);
    }
  }
}

// Reads and writes of task.json chain per task directory, so two edits cannot
// interleave and lose one side's write.
const updateQueues = new Map<string, Promise<unknown>>();

function enqueue<T>(taskDir: string, run: () => Promise<T>): Promise<T> {
  const next = (updateQueues.get(taskDir) ?? Promise.resolve()).then(run);
  updateQueues.set(
    taskDir,
    next.catch(() => undefined),
  );
  return next;
}

/**
 * Drops the working-directory state an older build left behind: the keys in
 * task.json and the managed block they were mirrored into in AGENTS.md. The
 * AGENTS.md markers are the signal, because they are tracked in git while
 * task.json is not — a clone or `git clean -xdf` keeps the block and loses the
 * keys. Both writes are best-effort: a task that cannot be cleaned up is still
 * a task, and refusing to list it would hide every task with it.
 */
async function migrateTask(taskDir: string): Promise<void> {
  try {
    await enqueue(taskDir, async () => {
      await assertContained(taskDir);
      const file = join(taskDir, AGENTS_FILE);
      let agents: string | null = null;
      try {
        agents = await readFile(file, 'utf8');
      } catch {
        // No AGENTS.md is the common case for new tasks.
      }
      const stripped = agents === null ? null : stripLegacyWorkDirs(agents);
      const state = await readTaskState(taskDir);
      // An unreadable task.json is the user's to repair; never truncate it.
      if (state.legacyRaw !== null && !state.unreadable) await writeConfig(taskDir, state.config);
      if (stripped !== null) await writeFileAtomic(file, stripped);
    });
  } catch (error) {
    console.warn(
      `[tasks] could not drop the legacy working directories in ${taskDir}:`,
      error instanceof Error ? error.message : String(error),
    );
  }
}

export async function createTask(
  name: string,
  root: string = DEFAULT_TASKS_ROOT,
): Promise<TaskInfo> {
  if (!TASK_NAME_PATTERN.test(name)) {
    throw new Error(TASK_NAME_ERROR);
  }
  // Case-insensitive duplicate check: macOS and Windows file systems are.
  // Display-name overrides collide too, or two rows would show the same name.
  if ((await takenTaskNames(root)).has(name.toLowerCase())) {
    throw new Error(`A task named "${name}" already exists.`);
  }
  const taskDir = join(root, name);
  await mkdir(root, { recursive: true });
  try {
    // Non-recursive on purpose: a create racing an identical name loses here
    // instead of opening the winner's directory and overwriting its task.json.
    await mkdir(taskDir);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
      throw new Error(`A task named "${name}" already exists.`);
    }
    throw error;
  }
  await mkdir(join(taskDir, STATE_DIR), { recursive: true });
  try {
    const config = emptyConfig();
    await writeConfig(taskDir, config);
    await ensureGitignore(taskDir);
    await writeFileAtomic(join(taskDir, AGENTS_FILE), agentsTemplate(name));
    await gitInit(taskDir);
    return toTaskInfo(name, taskDir, config);
  } catch (error) {
    await rm(taskDir, { recursive: true, force: true });
    throw error;
  }
}

export async function listTasks(root: string = DEFAULT_TASKS_ROOT): Promise<TaskInfo[]> {
  let entries: string[];
  try {
    entries = await readdir(root);
  } catch {
    return [];
  }
  const tasks: { task: TaskInfo; mtime: number }[] = [];
  for (const name of entries) {
    if (!TASK_NAME_PATTERN.test(name)) continue;
    const taskDir = join(root, name);
    // stat (not dirent.isDirectory) so a symlinked task dir lists the same
    // way updateTask accepts it.
    const info = await stat(taskDir).catch(() => null);
    if (!info?.isDirectory()) continue;
    // A task is always listed: the migration is a cleanup, never a gate.
    await migrateTask(taskDir);
    tasks.push({
      task: toTaskInfo(name, taskDir, (await readTaskState(taskDir)).config),
      mtime: info.mtimeMs,
    });
  }
  // Most recently touched first; readdir order is arbitrary across platforms.
  tasks.sort((a, b) => b.mtime - a.mtime);
  return tasks.map((entry) => entry.task);
}

export async function updateTask(
  taskPath: string,
  update: TaskUpdate,
  root: string = DEFAULT_TASKS_ROOT,
): Promise<TaskInfo> {
  const { taskDir, dirName } = await resolveTaskDir(taskPath, root);
  // The migration rewrites task.json, so a queued edit alone would drop the
  // signal and leave the AGENTS.md block behind for good.
  await migrateTask(taskDir);
  return enqueue(taskDir, async () => {
    const { config } = await readTaskState(taskDir);

    if (update.renameTo !== undefined) {
      const name = update.renameTo.trim();
      if (!TASK_NAME_PATTERN.test(name)) {
        throw new Error(TASK_NAME_ERROR);
      }
      if (
        name.toLowerCase() !== config.name?.toLowerCase() &&
        name.toLowerCase() !== dirName.toLowerCase() &&
        (await takenTaskNames(root, dirName)).has(name.toLowerCase())
      ) {
        throw new Error(`A task named "${name}" already exists.`);
      }
      // Renaming back to the directory name drops the override.
      if (name === dirName) delete config.name;
      else config.name = name;
    }
    if (update.setHidden !== undefined) {
      if (update.setHidden) config.hidden = true;
      else delete config.hidden;
    }
    if (update.setEmoji !== undefined) {
      if (update.setEmoji === null) delete config.emoji;
      else config.emoji = update.setEmoji;
    }

    await writeConfig(taskDir, config);
    return toTaskInfo(dirName, taskPath, config);
  });
}
