import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import fuzzysort from 'fuzzysort';
import { IconFolderOpen, IconSearch } from '@tabler/icons-react';
import { toast } from 'sonner';
import type { ProjectDirectory } from '../../../../shared/ipcContract';
import { cn, tildePath } from '../../lib/utils';
import { getHomeDir, pickDirectory } from '../../services/piAgentClient';

const ROW_CLASS_NAME =
  'flex w-full items-center gap-2 rounded-control px-2 py-1 text-left text-ui text-foreground';

/**
 * The composer's directory list: the recent projects on top of the prompt, the
 * same inline surface as the `@` list, with the system dialog pinned last.
 */
export function WorkdirPicker({
  projects,
  triggerRef,
  onPick,
  onClose,
  onCancel,
}: {
  projects: ProjectDirectory[];
  /** The `directory` button: its own press toggles, so it is not "outside". */
  triggerRef: RefObject<HTMLButtonElement | null>;
  onPick: (path: string) => void;
  /** Dismissed without a pick. */
  onClose: () => void;
  /** Escape: dismiss and put the caret back in the prompt. */
  onCancel: () => void;
}): React.JSX.Element {
  const panelRef = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const homeDir = getHomeDir();

  const filtered = useMemo(() => {
    if (!search.trim()) return projects;
    return fuzzysort.go(search, projects, { key: 'name' }).map((result) => result.obj);
  }, [search, projects]);

  const openSystemDialog = (): void => {
    void pickDirectory().then((result) => {
      if (!result.success) toast.error(result.error || 'Could not open the directory picker.');
      else if (result.path !== null) onPick(result.path);
    });
  };

  // The Open row is one more stop in the same sequence as the projects, so the
  // arrows reach the system dialog too instead of stopping at the last match.
  const openRowIndex = filtered.length;
  const moveSelection = (delta: number): void => {
    setSelectedIndex((index) => (index + delta + openRowIndex + 1) % (openRowIndex + 1));
  };
  const choose = (index: number): void => {
    if (index === openRowIndex) {
      openSystemDialog();
      return;
    }
    const project = filtered[index];
    if (project) onPick(project.path);
  };

  // There is no popover layer to dismiss it: a press anywhere else closes the
  // list, the way a click outside a menu does. Blur would also fight the Open
  // row, whose system dialog takes the window's focus.
  useEffect(() => {
    const handlePointerDown = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (panelRef.current?.contains(target) || triggerRef.current?.contains(target)) return;
      onClose();
    };
    document.addEventListener('pointerdown', handlePointerDown, true);
    return () => document.removeEventListener('pointerdown', handlePointerDown, true);
  }, [onClose, triggerRef]);

  return (
    <div
      ref={panelRef}
      data-testid="directory-picker"
      className="absolute bottom-full left-0 right-0 z-30 mb-2 overflow-hidden rounded-surface bg-popover/50 shadow-md ring-[0.5px] ring-foreground/25 backdrop-blur-md"
    >
      <div className="flex items-center gap-2 border-b border-border/60 px-2 py-1.5">
        <IconSearch className="size-3.5 shrink-0 text-muted-foreground" />
        <input
          // The `$` is only the trigger: the caret lands here so the next
          // keystroke filters the list instead of reaching the prompt.
          autoFocus
          data-testid="directory-filter"
          value={search}
          placeholder="Filter directories"
          className="w-full bg-transparent text-ui text-foreground outline-none placeholder:text-muted-foreground"
          onChange={(event) => {
            setSearch(event.target.value);
            setSelectedIndex(0);
          }}
          onKeyDown={(event) => {
            // A Chinese IME commits a candidate on Enter; picking a directory
            // then would turn a keystroke meant for the candidate list into a
            // pick. `nativeEvent` is where the flag lives for a React handler.
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Escape') {
              event.preventDefault();
              onCancel();
              return;
            }
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              moveSelection(1);
              return;
            }
            if (event.key === 'ArrowUp') {
              event.preventDefault();
              moveSelection(-1);
              return;
            }
            if (event.key === 'Enter' || event.key === 'Tab') {
              event.preventDefault();
              choose(selectedIndex);
            }
          }}
        />
      </div>
      {/* One padding box for the list and the pinned row: the Open row is an
          item's twin, not a strip under a divider. */}
      <div className="flex max-h-[25vh] flex-col p-1">
        <div role="listbox" className="min-h-0 overflow-y-auto">
          {filtered.length === 0 ? (
            <div className="px-2 py-1 text-ui text-muted-foreground">No directories found</div>
          ) : (
            filtered.map((project, index) => (
              <button
                key={project.path}
                type="button"
                role="option"
                aria-selected={index === selectedIndex}
                title={tildePath(project.path, homeDir)}
                className={cn(
                  ROW_CLASS_NAME,
                  index === selectedIndex && 'bg-accent-subtle text-[var(--system-accent)]',
                )}
                onMouseDown={(event) => {
                  event.preventDefault();
                  onPick(project.path);
                }}
                onMouseEnter={() => setSelectedIndex(index)}
              >
                <IconFolderOpen className="size-4 shrink-0" />
                <span className="truncate">{project.name}</span>
              </button>
            ))
          )}
        </div>
        <button
          type="button"
          aria-selected={selectedIndex === openRowIndex}
          className={cn(
            ROW_CLASS_NAME,
            'text-muted-foreground',
            selectedIndex === openRowIndex && 'bg-accent-subtle',
          )}
          onMouseDown={(event) => {
            event.preventDefault();
            openSystemDialog();
          }}
          onMouseEnter={() => setSelectedIndex(openRowIndex)}
        >
          <IconFolderOpen className="size-4 shrink-0" />
          Open directory…
        </button>
      </div>
    </div>
  );
}
