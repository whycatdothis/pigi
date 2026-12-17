import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTask, listTasks, stripLegacyWorkDirs, updateTask } from './taskStore';

let root: string;

const legacyState = (workDirs: string[]): string =>
  JSON.stringify(
    {
      workDirs,
      removedDirs: [],
      suggestedDirs: [],
      activeWorkDir: workDirs[0] ?? null,
      dirLog: [{ dir: workDirs[0] ?? '/gone', action: 'added', source: 'manual', at: 1 }],
      hidden: true,
    },
    null,
    2,
  );

const AGENTS_WITH_BLOCK = [
  '# My notes',
  '',
  'keep this',
  '',
  '<!-- pigi:workdirs:start -->',
  '- /old/work/dir',
  '<!-- pigi:workdirs:end -->',
  '',
  'and this',
  '',
].join('\n');

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'pigi-tasks-'));
});

afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

describe('createTask', () => {
  it('creates the directory layout and reads back through listTasks', async () => {
    const task = await createTask('task-foo', root);

    expect(task).toEqual({
      name: 'task-foo',
      path: join(root, 'task-foo'),
      hidden: false,
      emoji: null,
    });
    expect(readFileSync(join(task.path, '.gitignore'), 'utf8')).toBe('.pigi/\n');
    // No working-directory block: a task's sessions run in the task directory
    // and reach other code through composer directory chips.
    const agents = readFileSync(join(task.path, 'AGENTS.md'), 'utf8');
    expect(agents).toContain('pigi task: task-foo');
    expect(agents).not.toContain('pigi:workdirs');
    expect(await listTasks(root)).toEqual([task]);
  });

  it('rejects duplicates case-insensitively and bad names', async () => {
    await createTask('Task-Foo', root);
    await expect(createTask('task-foo', root)).rejects.toThrow('already exists');
    await expect(createTask('a/b', root)).rejects.toThrow('Task names');
    await expect(createTask('.hidden', root)).rejects.toThrow('Task names');
    await expect(createTask('', root)).rejects.toThrow('Task names');
  });

  it('creates directories with spaces and CJK names verbatim', async () => {
    const task = await createTask('订正 数据', root);
    expect(task.path).toBe(join(root, '订正 数据'));
    expect(task.name).toBe('订正 数据');
    const names = (await listTasks(root)).map((listed) => listed.name);
    expect(names).toContain('订正 数据');
    await expect(createTask('订正 数据', root)).rejects.toThrow('already exists');
  });

  it('two creates racing the same name produce exactly one task', async () => {
    // Both name checks resolve before either mkdir starts, so the loser's
    // non-recursive mkdir is what stops it — with the friendly error, and
    // without opening the winner's directory.
    const results = await Promise.allSettled([
      createTask('task-race', root),
      createTask('task-race', root),
    ]);

    const fulfilled = results.filter((result) => result.status === 'fulfilled');
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === 'rejected',
    );
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(Error);
    expect(String(rejected[0].reason)).toMatch('already exists');

    const listed = await listTasks(root);
    expect(listed.map((task) => task.name)).toEqual(['task-race']);
  });
});

describe('listTasks', () => {
  it('reads a corrupt task.json as an empty config instead of failing', async () => {
    const taskPath = join(root, 'broken');
    mkdirSync(join(taskPath, '.pigi'), { recursive: true });
    writeFileSync(join(taskPath, '.pigi', 'task.json'), '{ nope', 'utf8');

    const tasks = await listTasks(root);
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatchObject({ name: 'broken', hidden: false, emoji: null });
  });
});

describe('legacy working-directory state', () => {
  it('strips the managed AGENTS.md block on read, keeping the text around it', async () => {
    const taskPath = join(root, 'old-task');
    mkdirSync(join(taskPath, '.pigi'), { recursive: true });
    writeFileSync(join(taskPath, '.pigi', 'task.json'), legacyState(['/old/work/dir']), 'utf8');
    writeFileSync(join(taskPath, 'AGENTS.md'), AGENTS_WITH_BLOCK, 'utf8');

    const [listed] = await listTasks(root);

    expect(listed).toMatchObject({ name: 'old-task', hidden: true });
    const agents = readFileSync(join(taskPath, 'AGENTS.md'), 'utf8');
    expect(agents).toContain('keep this');
    expect(agents).toContain('and this');
    expect(agents).not.toContain('pigi:workdirs');
    expect(agents).not.toContain('/old/work/dir');
  });

  it('drops the working-directory keys from task.json', async () => {
    const taskPath = join(root, 'old-task');
    mkdirSync(join(taskPath, '.pigi'), { recursive: true });
    writeFileSync(join(taskPath, '.pigi', 'task.json'), legacyState(['/old/work/dir']), 'utf8');

    await listTasks(root);

    const state: unknown = JSON.parse(readFileSync(join(taskPath, '.pigi', 'task.json'), 'utf8'));
    expect(state).toEqual({ hidden: true });
  });

  it('migrates only once: a later read leaves the files alone', async () => {
    const taskPath = join(root, 'old-task');
    mkdirSync(join(taskPath, '.pigi'), { recursive: true });
    writeFileSync(join(taskPath, '.pigi', 'task.json'), legacyState(['/old/work/dir']), 'utf8');

    await listTasks(root);
    const migrated = readFileSync(join(taskPath, '.pigi', 'task.json'), 'utf8');
    // A user edit after the migration must survive the next read.
    writeFileSync(
      join(taskPath, '.pigi', 'task.json'),
      `${migrated.slice(0, -2)}  ,\n  "emoji": "🐛"\n}\n`,
      'utf8',
    );

    const [listed] = await listTasks(root);
    expect(listed.emoji).toBe('🐛');
  });

  it('leaves an AGENTS.md without a block, or a missing one, untouched', async () => {
    const taskPath = join(root, 'old-task');
    mkdirSync(join(taskPath, '.pigi'), { recursive: true });
    writeFileSync(join(taskPath, '.pigi', 'task.json'), legacyState([]), 'utf8');

    await listTasks(root);
    expect(existsSync(join(taskPath, 'AGENTS.md'))).toBe(false);

    writeFileSync(join(taskPath, 'AGENTS.md'), '# mine\n', 'utf8');
    writeFileSync(join(taskPath, '.pigi', 'task.json'), legacyState([]), 'utf8');
    await listTasks(root);
    expect(readFileSync(join(taskPath, 'AGENTS.md'), 'utf8')).toBe('# mine\n');
  });

  it('strips the block on marker evidence alone, with no task.json state', async () => {
    // AGENTS.md is tracked and task.json is gitignored, so a clone keeps the
    // block and loses the keys; the markers must be enough on their own.
    const taskPath = join(root, 'cloned');
    mkdirSync(taskPath, { recursive: true });
    writeFileSync(join(taskPath, 'AGENTS.md'), AGENTS_WITH_BLOCK, 'utf8');

    await listTasks(root);

    const agents = readFileSync(join(taskPath, 'AGENTS.md'), 'utf8');
    expect(agents).toContain('keep this');
    expect(agents).not.toContain('pigi:workdirs');
  });

  it('still migrates when an edit is the first thing that touches the task', async () => {
    const taskPath = join(root, 'old-task');
    mkdirSync(join(taskPath, '.pigi'), { recursive: true });
    writeFileSync(join(taskPath, '.pigi', 'task.json'), legacyState(['/old/dir']), 'utf8');
    writeFileSync(join(taskPath, 'AGENTS.md'), AGENTS_WITH_BLOCK, 'utf8');

    // A rename rewrites task.json; if that came first the keys would be gone
    // and the block stranded.
    await updateTask(taskPath, { renameTo: 'renamed' }, root);
    await listTasks(root);

    expect(readFileSync(join(taskPath, 'AGENTS.md'), 'utf8')).not.toContain('pigi:workdirs');
    expect(
      JSON.parse(readFileSync(join(taskPath, '.pigi', 'task.json'), 'utf8')),
    ).not.toHaveProperty('workDirs');
  });

  it('keeps listing a task whose migration cannot write', async () => {
    // A read must never turn into a failure that hides every task in the list.
    const taskPath = join(root, 'readonly');
    mkdirSync(join(taskPath, '.pigi'), { recursive: true });
    writeFileSync(join(taskPath, 'AGENTS.md'), AGENTS_WITH_BLOCK, 'utf8');
    writeFileSync(join(taskPath, '.pigi', 'task.json'), legacyState([]), 'utf8');
    await chmod(join(taskPath, '.pigi'), 0o500);
    try {
      expect((await listTasks(root)).map((task) => task.name)).toEqual(['readonly']);
    } finally {
      await chmod(join(taskPath, '.pigi'), 0o700);
    }
  });

  it('never truncates a corrupt task.json it cannot parse', async () => {
    const taskPath = join(root, 'hand-edited');
    mkdirSync(join(taskPath, '.pigi'), { recursive: true });
    // Contains a legacy key but is not valid JSON: the user is mid-repair.
    const raw = '{ "workDirs": ["/old"], oops }';
    writeFileSync(join(taskPath, '.pigi', 'task.json'), raw, 'utf8');

    await listTasks(root);

    expect(readFileSync(join(taskPath, '.pigi', 'task.json'), 'utf8')).toBe(raw);
  });
});

describe('stripLegacyWorkDirs', () => {
  it('drops the block between its markers', () => {
    expect(stripLegacyWorkDirs(AGENTS_WITH_BLOCK)).toBe('# My notes\n\nkeep this\n\nand this\n');
  });

  it('rewrites the old template prose that pointed at the list', () => {
    const legacy = [
      '# pigi task: demo',
      '',
      'This directory is the home of the pigi task "demo". Sessions here',
      'work across the working directories listed below.',
      '',
      'Treat each working directory as the project root for anything under it:',
      'cd into it before running project commands, and commit code changes',
      'there, never in this directory. Write plans, reviews, and other task',
      'notes as markdown files in this directory.',
      '',
      '<!-- pigi:workdirs:start -->',
      '- /old/work/dir',
      '<!-- pigi:workdirs:end -->',
      '',
    ].join('\n');

    const stripped = stripLegacyWorkDirs(legacy);
    expect(stripped).not.toBeNull();
    expect(stripped).not.toContain('working director');
    expect(stripped).not.toContain('/old/work/dir');
    expect(stripped).toContain('This directory is the home of the pigi task "demo". Sessions here');
    expect(stripped).toContain('run in this directory.');
  });

  it('leaves a reworded body alone, so a hand-edited task keeps its own wording', () => {
    const edited = [
      '# pigi task: demo',
      '',
      'Sessions here work across the working directories listed below.',
      'Mine, not the template: always run the tests first.',
      '',
    ].join('\n');

    expect(stripLegacyWorkDirs(edited)).toBeNull();
  });

  it('rewrites the prose even when no block was left behind', () => {
    const proseOnly = [
      '# pigi task: demo',
      '',
      'This directory is the home of the pigi task "demo". Sessions here',
      'work across the working directories listed below.',
      '',
      'Treat each working directory as the project root for anything under it:',
      'cd into it before running project commands, and commit code changes',
      'there, never in this directory. Write plans, reviews, and other task',
      'notes as markdown files in this directory.',
      '',
    ].join('\n');

    expect(stripLegacyWorkDirs(proseOnly)).toContain('run in this directory.');
  });

  it('drops a lone marker without swallowing the text around it', () => {
    const orphanEnd = 'notes\n<!-- pigi:workdirs:end -->\nuser list\n';
    expect(stripLegacyWorkDirs(orphanEnd)).toBe('notes\nuser list\n');

    const orphanStart = 'notes\n<!-- pigi:workdirs:start -->\nuser list\n';
    expect(stripLegacyWorkDirs(orphanStart)).toBe('notes\nuser list\n');
  });

  it('rewrites the previous template body that predates the follow sentence', () => {
    const previous = [
      '# pigi task: demo',
      '',
      'This directory is the home of the pigi task "demo". Sessions here',
      'run in this directory.',
      '',
      'Write plans, reviews, and other task notes as markdown files in this',
      'directory. To work in another repository, add a directory chip to the',
      'composer and cd there before running project commands.',
      '',
    ].join('\n');

    const rewritten = stripLegacyWorkDirs(previous);
    expect(rewritten).toContain('as if the session were opened directly in it: follow');
    expect(rewritten).toContain('its AGENTS.md, skills, and other project instructions.');
  });

  it('does not rewrite the current template again', () => {
    const current = [
      '# pigi task: demo',
      '',
      'This directory is the home of the pigi task "demo". Sessions here',
      'run in this directory.',
      '',
      'Write plans, reviews, and other task notes as markdown files in this',
      'directory. To work in another repository, add a directory chip to the',
      'composer and cd there before running project commands. Treat each',
      'directory chip as if the session were opened directly in it: follow',
      'its AGENTS.md, skills, and other project instructions.',
      '',
    ].join('\n');

    expect(stripLegacyWorkDirs(current)).toBeNull();
  });

  it('returns null when there is nothing to strip', () => {
    expect(stripLegacyWorkDirs('# mine\n')).toBeNull();
  });
});

describe('updateTask', () => {
  it('renames the display name without moving the directory', async () => {
    const task = await createTask('task-foo', root);

    const renamed = await updateTask(task.path, { renameTo: 'roadmap 二期 🚀' }, root);
    expect(renamed.name).toBe('roadmap 二期 🚀');
    expect(renamed.path).toBe(task.path);

    await expect(updateTask(task.path, { renameTo: '.dot' }, root)).rejects.toThrow('Task names');
    await expect(updateTask(task.path, { renameTo: 'a/b' }, root)).rejects.toThrow('Task names');

    // The rename is persisted; the directory name is not.
    const [listed] = await listTasks(root);
    expect(listed.name).toBe('roadmap 二期 🚀');
    expect(listed.path).toBe(task.path);

    // Renaming back to the directory name drops the override.
    const back = await updateTask(task.path, { renameTo: 'task-foo' }, root);
    expect(back.name).toBe('task-foo');
    expect(
      JSON.parse(readFileSync(join(task.path, '.pigi', 'task.json'), 'utf8')),
    ).not.toHaveProperty('name');
  });

  it('rejects renames that collide with another task, in either name', async () => {
    const task = await createTask('task-foo', root);
    const other = await createTask('task-bar', root);
    await updateTask(other.path, { renameTo: 'roadmap' }, root);

    await expect(updateTask(task.path, { renameTo: 'Task-Bar' }, root)).rejects.toThrow(
      'already exists',
    );
    await expect(updateTask(task.path, { renameTo: 'ROADMAP' }, root)).rejects.toThrow(
      'already exists',
    );
    await expect(updateTask(task.path, { renameTo: 'a/b' }, root)).rejects.toThrow('Task names');
    // The current own name and a fresh name pass.
    await expect(updateTask(task.path, { renameTo: 'TASK-FOO' }, root)).resolves.toMatchObject({
      name: 'TASK-FOO',
    });
    await expect(createTask('task-foo-2', root)).resolves.toBeTruthy();
    await expect(createTask('roadmap', root)).rejects.toThrow('already exists');
  });

  it('hides and emotes a task, persisting both', async () => {
    const task = await createTask('task-foo', root);
    expect(task.hidden).toBe(false);
    expect(task.emoji).toBeNull();

    const hidden = await updateTask(task.path, { setHidden: true, setEmoji: '🚀' }, root);
    expect(hidden.hidden).toBe(true);
    expect(hidden.emoji).toBe('🚀');

    const [listed] = await listTasks(root);
    expect(listed.hidden).toBe(true);
    expect(listed.emoji).toBe('🚀');

    const cleared = await updateTask(task.path, { setHidden: false, setEmoji: null }, root);
    expect(cleared.hidden).toBe(false);
    expect(cleared.emoji).toBeNull();
  });

  it('refuses directories outside the tasks root', async () => {
    const outside = mkdtempSync(join(tmpdir(), 'pigi-not-a-task-'));
    try {
      await expect(updateTask(outside, { setHidden: true }, root)).rejects.toThrow(
        'Not a task directory',
      );
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });
});
