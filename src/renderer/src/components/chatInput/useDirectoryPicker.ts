import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { Editor } from '@tiptap/react';
import type { Transaction } from '@tiptap/pm/state';
import {
  directoryTriggerAt,
  insertDirectoryChip,
  insertDirectoryChipAt,
  typedDirectoryTrigger,
} from './composerExtensions';

/** The open directory picker, with the position of the trigger that opened it. */
interface OpenDirectoryPicker {
  /** Null when the button opened it; a pick then lands at the caret. */
  trigger: number | null;
}

export interface DirectoryPickerState {
  open: boolean;
  /** The `directory` button: opens on a press, closes on the next one. */
  toggle: () => void;
  /** That button, so its own press is not mistaken for a press outside. */
  triggerRef: RefObject<HTMLButtonElement | null>;
  /** A row was picked: it consumes the trigger when one opened the list. */
  pick: (path: string) => void;
  /** Dismissed without a pick; the trigger, if any, stays as ordinary text. */
  close: () => void;
  /** Escape: dismiss and hand the caret back to the prompt. */
  cancel: () => void;
}

/**
 * The directory picker's state. Only a typed trigger (`$` or `¥`) opens it:
 * selection alone must not, because the filter takes the caret and reopening on
 * the click that put the caret back would steal it straight out again.
 */
export function useDirectoryPicker(editor: Editor): DirectoryPickerState {
  const [picker, setPicker] = useState<OpenDirectoryPicker | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    const handleUpdate = ({ transaction }: { transaction: Transaction }): void => {
      const caret = editor.state.selection.from;
      if (!typedDirectoryTrigger(transaction, caret)) return;
      const trigger = directoryTriggerAt(editor.state.doc, caret);
      if (trigger !== null) setPicker({ trigger });
    };
    editor.on('update', handleUpdate);
    return () => {
      editor.off('update', handleUpdate);
    };
  }, [editor]);

  const close = useCallback(() => setPicker(null), []);
  // Escape and the toggle hand the caret back, since the filter had it; a
  // press elsewhere is the user leaving the composer and keeps their caret.
  const cancel = useCallback(() => {
    setPicker(null);
    editor.commands.focus();
  }, [editor]);
  // A press on the button while the list is up closes it: without this the
  // outside-press handler would close it and the click would open it again.
  const toggle = useCallback(() => {
    if (picker === null) setPicker({ trigger: null });
    else cancel();
  }, [cancel, picker]);
  const pick = useCallback(
    (path: string) => {
      const trigger = picker?.trigger ?? null;
      setPicker(null);
      if (trigger === null) insertDirectoryChip(editor, path);
      else insertDirectoryChipAt(editor, trigger, path);
    },
    [editor, picker],
  );

  return { open: picker !== null, toggle, triggerRef, pick, close, cancel };
}
