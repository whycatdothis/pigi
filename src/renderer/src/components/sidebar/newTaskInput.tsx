import { useRef, useState } from 'react';
import {
  TASK_NAME_ERROR,
  TASK_NAME_PATTERN,
  type TaskResult,
  type TaskUpdate,
} from '../../../../shared/ipcContract';
import { Input } from '../ui/input';
import { cn } from '../../lib/utils';
import { TaskEmojiPicker } from './taskEmojiPicker';

/**
 * The inline create row under the Tasks header; replaces a dialog so naming a
 * task happens where the task will appear. Enter creates, Escape or clicking
 * away cancels, and the value survives a failed create for fixing.
 */
export function NewTaskInput({
  existingNames,
  onCreateTask,
  onUpdateTask,
  onCancel,
}: {
  existingNames: string[];
  onCreateTask: (name: string) => Promise<TaskResult>;
  onUpdateTask: (taskPath: string, update: TaskUpdate) => Promise<TaskResult>;
  onCancel: () => void;
}): React.JSX.Element {
  const [value, setValue] = useState('');
  const [emoji, setEmoji] = useState<string | null>(null);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // State lags a rapid second Enter; the ref is what actually dedupes submits.
  const busyRef = useRef(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const submit = async (): Promise<void> => {
    const name = value.trim();
    if (name === '' || busyRef.current) return;
    if (!TASK_NAME_PATTERN.test(name)) {
      setError(TASK_NAME_ERROR);
      return;
    }
    if (existingNames.some((existing) => existing.toLowerCase() === name.toLowerCase())) {
      setError(`A task named "${name}" already exists.`);
      return;
    }
    busyRef.current = true;
    setBusy(true);
    const result = await onCreateTask(name);
    if (result.success && emoji !== null) {
      // Cosmetic: the task already exists, so a failed emoji save only drops the icon.
      const emojiResult = await onUpdateTask(result.task.path, { setEmoji: emoji });
      if (!emojiResult.success) console.error('Failed to set the task emoji:', emojiResult.error);
    }
    busyRef.current = false;
    setBusy(false);
    if (result.success) {
      onCancel();
    } else {
      setError(result.error);
      // Disabled blurred the input; give the focus back for fixing the name.
      inputRef.current?.focus();
    }
  };

  return (
    <div className="pb-1">
      <div
        ref={containerRef}
        className="flex items-center gap-1.5"
        onBlur={() => {
          // Deferred: clicking the emoji slot or a picker button blurs the
          // input first; by the next tick focus has landed, and only a target
          // outside both this row and the (portaled) picker really cancels.
          window.setTimeout(() => {
            if (busyRef.current) return;
            const active = document.activeElement;
            if (active instanceof HTMLElement) {
              if (containerRef.current?.contains(active)) return;
              if (active.closest('[data-slot="popover-content"]') !== null) return;
            }
            onCancel();
          });
        }}
      >
        <TaskEmojiPicker
          open={emojiPickerOpen}
          onOpenChange={setEmojiPickerOpen}
          current={emoji}
          onSelect={setEmoji}
        >
          <button
            type="button"
            title="Pick an emoji"
            aria-label="Pick an emoji"
            className={cn(
              'flex size-7 shrink-0 items-center justify-center rounded-control border text-lg leading-none',
              emoji === null
                ? 'border-dashed border-foreground/40'
                : 'border-transparent hover:bg-foreground/10',
            )}
          >
            {emoji}
          </button>
        </TaskEmojiPicker>
        <Input
          ref={inputRef}
          type="text"
          value={value}
          placeholder="Task name"
          aria-label="Task name"
          aria-invalid={error !== null}
          disabled={busy}
          autoFocus
          spellCheck={false}
          onChange={(event) => {
            setValue(event.target.value);
            setError(null);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing || event.key === 'Process') return;
            if (event.key === 'Enter') {
              event.preventDefault();
              void submit();
            } else if (event.key === 'Escape') {
              event.preventDefault();
              onCancel();
            }
          }}
          // No focus ring: the row is already the active thing on screen,
          // a second outline only shouts.
          className="h-7 focus-visible:border-input focus-visible:ring-0"
        />
      </div>
      {error !== null && <div className="px-1 pt-0.5 text-caption text-destructive">{error}</div>}
    </div>
  );
}
