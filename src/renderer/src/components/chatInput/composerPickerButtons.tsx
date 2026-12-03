import type { RefObject } from 'react';
import type { Editor } from '@tiptap/react';
import { DIRECTORY_TRIGGER, REFERENCE_TRIGGERS } from '../../lib/composerContent';
import { InputGroupButton } from '../ui/input-group';
import { cn } from '../../lib/utils';
import { triggerSeparator } from './composerExtensions';

/** The prompt's text before the caret, which decides whether a trigger needs a separator. */
function textBeforeCaret(editor: Editor): string {
  const { doc, selection } = editor.state;
  return doc.textBetween(0, selection.from, '\n');
}

/** The trigger glyph, sized to the label it sits beside. */
const GLYPH_CLASS_NAME = 'text-body leading-none';
/**
 * An open picker tints its trigger in the accent. Colour only, and via the
 * arbitrary `color:` form: a `text-…` colour class competes with `text-body` in
 * tailwind-merge, which drops whichever it sees last.
 */
const ACTIVE_GLYPH_CLASS_NAME = '[color:var(--system-accent)]';

/**
 * The composer's two picker triggers: `directory` ($, opened by a click or
 * by typing `$`) and `file`, which presses the `@` the mention plugin
 * listens for. Both live in the bottom row out of the text's way.
 */
export function ComposerPickerButtons({
  editor,
  directoryOpen,
  directoryTriggerRef,
  mentionOpen,
  onToggleDirectory,
}: {
  editor: Editor;
  /** The directory picker is open, opened by a click or by a typed `$`. */
  directoryOpen: boolean;
  /** That button, so the picker treats its own press as a toggle, not "outside". */
  directoryTriggerRef: RefObject<HTMLButtonElement | null>;
  /** The `@` mention picker is open on the prompt. */
  mentionOpen: boolean;
  onToggleDirectory: () => void;
}): React.JSX.Element {
  // Add the separator the mention plugin requires, so a press mid-word opens
  // the picker instead of leaving a dead `@` glued to the word.
  const insertFileTrigger = (): void => {
    editor
      .chain()
      .focus()
      .insertContent(`${triggerSeparator(textBeforeCaret(editor))}${REFERENCE_TRIGGERS.file}`)
      .run();
  };

  return (
    <>
      <InputGroupButton
        ref={directoryTriggerRef}
        size="xs"
        title="directory ($)"
        aria-label="directory"
        aria-expanded={directoryOpen}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onToggleDirectory}
        className="shrink-0 gap-0 text-muted-foreground aria-expanded:text-foreground"
      >
        <span className={cn(GLYPH_CLASS_NAME, directoryOpen && ACTIVE_GLYPH_CLASS_NAME)}>
          {DIRECTORY_TRIGGER}
        </span>
        directory
      </InputGroupButton>
      <InputGroupButton
        size="xs"
        title="file (@)"
        aria-label="file"
        aria-expanded={mentionOpen}
        onMouseDown={(event) => event.preventDefault()}
        onClick={insertFileTrigger}
        className="shrink-0 gap-0 text-muted-foreground aria-expanded:text-foreground"
      >
        <span className={cn(GLYPH_CLASS_NAME, mentionOpen && ACTIVE_GLYPH_CLASS_NAME)}>
          {REFERENCE_TRIGGERS.file}
        </span>
        file
      </InputGroupButton>
    </>
  );
}
