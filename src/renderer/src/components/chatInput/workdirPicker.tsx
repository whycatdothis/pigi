import { useMemo, useState } from 'react';
import fuzzysort from 'fuzzysort';
import { IconFolderOpen } from '@tabler/icons-react';
import type { ProjectDirectory } from '../../../../shared/ipcContract';
import { tildePath } from '../../lib/utils';
import { getHomeDir, pickDirectory } from '../../services/piAgentClient';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '../ui/command';
import { InputGroupButton } from '../ui/input-group';
import { Popover, PopoverAnchor, PopoverContent } from '../ui/popover';

/**
 * The composer's directory picker: one list of recent projects for every
 * composer, plus an Open button in the filter input for the system dialog.
 * Picking a row inserts a directory chip.
 */
export function WorkdirPicker({
  anchor,
  projects,
  query = '',
  autoFocusFilter = true,
  onPick,
  onClose,
}: {
  /** The composer's directory button the popover is anchored to. */
  anchor: HTMLElement;
  projects: ProjectDirectory[];
  /** Text typed into the prompt after the `$`; filters the list like the box would. */
  query?: string;
  /** False when a keystroke opened it: the caret belongs to the prompt, not the filter. */
  autoFocusFilter?: boolean;
  onPick: (path: string) => void;
  onClose: () => void;
}): React.JSX.Element {
  const [search, setSearch] = useState('');
  const homeDir = getHomeDir();

  const filter = autoFocusFilter ? search : query;
  const filtered = useMemo(() => {
    if (!filter.trim()) return projects;
    return fuzzysort.go(filter, projects, { key: 'name' }).map((result) => result.obj);
  }, [filter, projects]);

  return (
    <Popover
      open
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <PopoverAnchor virtualRef={{ current: anchor }} />
      <PopoverContent
        side="top"
        align="start"
        className="w-72 gap-0 p-0"
        // Focus goes back to the composer, not the widget's DOM button.
        onCloseAutoFocus={(event) => event.preventDefault()}
        // Opened by a keystroke, the picker must not take focus: the editor's
        // blur closes every suggestion, which would exit the very trigger that
        // opened this. The typed text still filters the list, below.
        onOpenAutoFocus={autoFocusFilter ? undefined : (event) => event.preventDefault()}
        // A typeahead, not a dialog: only a click elsewhere or Escape closes
        // it. A focus event alone can be the editor taking focus back as the
        // popover mounts, and dismissing on that would flash it away.
        onFocusOutside={(event) => event.preventDefault()}
      >
        <Command shouldFilter={false}>
          <CommandList className="max-h-64">
            <CommandEmpty>No directories found</CommandEmpty>
            <CommandGroup>
              {filtered.map((project) => (
                <CommandItem
                  key={project.path}
                  value={project.path}
                  title={tildePath(project.path, homeDir)}
                  className="h-8"
                  onSelect={() => onPick(project.path)}
                >
                  <IconFolderOpen className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{project.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          <CommandInput
            autoFocus={autoFocusFilter}
            value={filter}
            onValueChange={setSearch}
            placeholder="Filter directories"
            endAddon={
              <InputGroupButton
                variant="outline"
                className="px-1"
                onClick={() => {
                  void pickDirectory().then((result) => {
                    if (result.success && result.path !== null) onPick(result.path);
                  });
                }}
              >
                <IconFolderOpen />
                Open
              </InputGroupButton>
            }
          />
        </Command>
      </PopoverContent>
    </Popover>
  );
}
