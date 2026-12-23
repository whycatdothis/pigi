import { Fragment, memo } from 'react';
import { IconEyeOff, IconFolder, IconListCheck } from '@tabler/icons-react';
import type { ProjectDirectory, SessionMessageHit, TaskInfo } from '../../../../shared/ipcContract';
import { cn, formatRelativeTime } from '../../lib/utils';
import { FileIcon } from '../fileIcon';
import { CommandGroup, CommandItem, CommandSeparator } from '../ui/command';
import { FuzzyText, SessionStatusMark, SnippetText } from './paletteDisplay';
import { paletteValue, splitFilePath } from './paletteConfig';
import type { PaletteSession } from './paletteSessions';

export interface SessionRow {
  session: PaletteSession;
  titleResult: Fuzzysort.Result | null;
  projectResult: Fuzzysort.Result | null;
  messageHit: SessionMessageHit | null;
}

export interface TaskRow {
  task: TaskInfo;
  result: Fuzzysort.Result | null;
}

export interface ProjectRow {
  project: ProjectDirectory;
  nameResult: Fuzzysort.Result | null;
  pathResult: Fuzzysort.Result | null;
}

function SessionOptionImpl({
  row,
  activeSessionPath,
  relativeTimeBase,
  query,
  onSelect,
}: {
  row: SessionRow;
  activeSessionPath: string | null;
  relativeTimeBase: number;
  query: string;
  onSelect: (value: string) => void;
}): React.JSX.Element {
  const { session, titleResult, projectResult, messageHit } = row;
  const value = paletteValue('session', session.path);
  return (
    <CommandItem
      value={value}
      onSelect={() => onSelect(value)}
      showCheckIcon={false}
      className="px-3 py-2"
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-2">
          <span className="min-w-0 flex-1 truncate text-body">
            <FuzzyText result={titleResult} fallback={session.title} />
          </span>
          <SessionStatusMark status={session.status} />
          {session.path === activeSessionPath && (
            <span className="shrink-0 text-caption text-muted-foreground">Current</span>
          )}
          <span className="shrink-0 text-caption text-muted-foreground">
            {formatRelativeTime(session.modified, relativeTimeBase)}
          </span>
        </div>
        <span className="flex min-w-0 items-center gap-1.5 text-caption text-muted-foreground">
          <span className="shrink-0">
            <FuzzyText result={projectResult} fallback={session.projectName} />
          </span>
        </span>
        {messageHit && (
          <span className="line-clamp-2 min-w-0 text-caption text-muted-foreground">
            <span className="font-medium text-foreground">
              {messageHit.role === 'user' ? 'You' : 'Assistant'}
            </span>
            : <SnippetText snippet={messageHit.snippet} query={query} />
          </span>
        )}
      </div>
    </CommandItem>
  );
}

export const SessionOption = memo(SessionOptionImpl);

function FileOptionImpl({
  file,
  onSelect,
}: {
  file: string;
  onSelect: (value: string) => void;
}): React.JSX.Element {
  const { name, directory } = splitFilePath(file);
  const value = paletteValue('file', file);
  return (
    <CommandItem
      value={value}
      onSelect={() => onSelect(value)}
      showCheckIcon={false}
      className="px-3 py-1.5"
    >
      <FileIcon path={file} />
      <span className="min-w-0 flex-1 truncate text-body">{name}</span>
      {directory && (
        <span className="max-w-[45%] shrink-0 truncate text-caption text-muted-foreground">
          {directory}
        </span>
      )}
    </CommandItem>
  );
}

export const FileOption = memo(FileOptionImpl);

function TaskOptionImpl({
  row,
  onSelect,
}: {
  row: TaskRow;
  onSelect: (value: string) => void;
}): React.JSX.Element {
  const { task, result } = row;
  const value = paletteValue('task', task.path);
  return (
    <CommandItem
      value={value}
      onSelect={() => onSelect(value)}
      showCheckIcon={false}
      className={cn('px-3 py-2', task.hidden && 'opacity-60')}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        {task.emoji === null ? (
          <IconListCheck className="size-4 shrink-0 text-muted-foreground" />
        ) : (
          <span className="size-4 shrink-0 text-center leading-none">{task.emoji}</span>
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-0">
          <span className="min-w-0 flex-1 truncate text-body">
            <FuzzyText result={result} fallback={task.name} />
          </span>
          <span className="text-caption text-muted-foreground">
            {task.hidden ? 'Hidden task' : 'Task'}
          </span>
        </div>
        {task.hidden && <IconEyeOff className="size-4 shrink-0 text-muted-foreground" />}
      </div>
    </CommandItem>
  );
}

export const TaskOption = memo(TaskOptionImpl);

function ProjectOptionImpl({
  row,
  activeProjectPath,
  onSelect,
}: {
  row: ProjectRow;
  activeProjectPath: string | null;
  onSelect: (value: string) => void;
}): React.JSX.Element {
  const { project, nameResult, pathResult } = row;
  const value = paletteValue('project', project.path);
  return (
    <CommandItem
      value={value}
      onSelect={() => onSelect(value)}
      showCheckIcon={false}
      className="px-3 py-2"
    >
      <IconFolder className="size-4 shrink-0 text-muted-foreground" />
      <div className="flex min-w-0 flex-1 flex-col gap-0">
        <span className="min-w-0 flex-1 truncate text-body">
          <FuzzyText result={nameResult} fallback={project.name} />
        </span>
        <span className="min-w-0 truncate text-caption text-muted-foreground">
          <FuzzyText result={pathResult} fallback={project.path} />
        </span>
      </div>
      {project.path === activeProjectPath && (
        <span className="shrink-0 text-caption text-muted-foreground">Current</span>
      )}
    </CommandItem>
  );
}

export const ProjectOption = memo(ProjectOptionImpl);

export interface AllSectionSpec {
  key: 'sessions' | 'files' | 'tasks' | 'projects';
  label: string;
  values: string[];
  truncated: boolean;
}

export function AllSections({
  specs,
  sessionRows,
  fileRows,
  taskRows,
  projectRows,
  activeSessionPath,
  activeProjectPath,
  relativeTimeBase,
  query,
  onSelect,
}: {
  specs: AllSectionSpec[];
  sessionRows: SessionRow[];
  fileRows: string[];
  taskRows: TaskRow[];
  projectRows: ProjectRow[];
  activeSessionPath: string | null;
  activeProjectPath: string | null;
  relativeTimeBase: number;
  query: string;
  onSelect: (value: string) => void;
}): React.JSX.Element {
  return (
    <>
      {specs.map((section, index) => (
        <Fragment key={section.key}>
          {index > 0 && <CommandSeparator />}
          <CommandGroup
            heading={
              section.truncated ? `${section.label} (top ${section.values.length})` : section.label
            }
          >
            {section.key === 'sessions' ? (
              <>
                {sessionRows.map((row) => (
                  <SessionOption
                    key={row.session.path}
                    row={row}
                    activeSessionPath={activeSessionPath}
                    relativeTimeBase={relativeTimeBase}
                    query={query}
                    onSelect={onSelect}
                  />
                ))}
              </>
            ) : section.key === 'files' ? (
              <>
                {fileRows.map((file) => (
                  <FileOption key={file} file={file} onSelect={onSelect} />
                ))}
              </>
            ) : section.key === 'tasks' ? (
              <>
                {taskRows.map((row) => (
                  <TaskOption key={row.task.path} row={row} onSelect={onSelect} />
                ))}
              </>
            ) : (
              <>
                {projectRows.map((row) => (
                  <ProjectOption
                    key={row.project.path}
                    row={row}
                    activeProjectPath={activeProjectPath}
                    onSelect={onSelect}
                  />
                ))}
              </>
            )}
          </CommandGroup>
        </Fragment>
      ))}
    </>
  );
}
