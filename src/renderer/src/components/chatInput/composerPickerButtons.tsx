import type { RefObject } from 'react';
import type { Editor } from '@tiptap/react';
import { DIRECTORY_TRIGGER, REFERENCE_TRIGGERS } from '../../lib/composerContent';
import { InputGroupButton } from '../ui/input-group';
import { cn } from '../../lib/utils';
import {
  exitReferenceSuggestion,
  openCommandSuggestion,
  triggerSeparator,
} from './composerExtensions';

/** The prompt's text before the caret, which decides whether a trigger needs a separator. */
function textBeforeCaret(editor: Editor): string {
  const { doc, selection } = editor.state;
  return doc.textBetween(0, selection.from, '\n');
}

/**
 * An open picker tints its trigger in the accent, colour only: the glyph carries
 * the label's own type size and line box, so the two sit on one baseline.
 */
const ACTIVE_GLYPH_CLASS_NAME = '[color:var(--system-accent)]';
/**
 * One trigger of the bottom row: mono, because `$`, `@` and `/` are how the
 * prompt spells these three pickers, and at the height of the attach and send
 * buttons beside it. The label steps aside in a narrow composer, leaving the
 * glyph the row's meaning: the row clips its overflow, and three labelled
 * buttons do not fit the smallest window.
 */
const TRIGGER_CLASS_NAME =
  'h-8 shrink-0 gap-px px-1 font-mono text-caption text-muted-foreground aria-expanded:text-foreground';
const TRIGGER_LABEL_CLASS_NAME = '@max-[320px]:hidden';

function TriggerButton({
  triggerRef,
  glyph,
  label,
  open,
  onClick,
}: {
  triggerRef?: RefObject<HTMLButtonElement | null>;
  glyph: string;
  label: string;
  /** That trigger's picker is the open one. */
  open: boolean;
  onClick: () => void;
}): React.JSX.Element {
  return (
    <InputGroupButton
      ref={triggerRef}
      size="xs"
      title={`${label} (${glyph})`}
      aria-label={label}
      aria-expanded={open}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={TRIGGER_CLASS_NAME}
    >
      <span className={cn('shrink-0', open && ACTIVE_GLYPH_CLASS_NAME)}>{glyph}</span>
      <span className={TRIGGER_LABEL_CLASS_NAME}>{label}</span>
    </InputGroupButton>
  );
}

/**
 * The composer's picker triggers, one monospaced row of them: `command` (/),
 * `directory` ($) and `file` (@). Each types the character that opens its
 * picker where that character belongs, and a press on the trigger whose picker
 * is already up closes it, which is what `aria-expanded` promises.
 */
export function ComposerPickerButtons({
  editor,
  directoryOpen,
  directoryTriggerRef,
  mentionOpen,
  commandOpen,
  onToggleDirectory,
}: {
  editor: Editor;
  /** The directory picker is open, opened by a click or by a typed `$`. */
  directoryOpen: boolean;
  /** That button, so the picker treats its own press as a toggle, not "outside". */
  directoryTriggerRef: RefObject<HTMLButtonElement | null>;
  /** The `@` mention picker is open on the prompt. */
  mentionOpen: boolean;
  /** The `/` command picker is open on the prompt. */
  commandOpen: boolean;
  onToggleDirectory: () => void;
}): React.JSX.Element {
  // Add the separator the mention plugin requires, so a press mid-word opens
  // the picker instead of leaving a dead `@` glued to the word.
  const toggleFileTrigger = (): void => {
    if (mentionOpen) {
      exitReferenceSuggestion(editor.view, 'file');
      return;
    }
    editor
      .chain()
      .focus()
      .insertContent(`${triggerSeparator(textBeforeCaret(editor))}${REFERENCE_TRIGGERS.file}`)
      .run();
  };

  // A command exists only as the prompt's first word, the one position the
  // suggestion plugin allows, so the `/` goes there whatever the caret was
  // doing; an existing leading token is stepped into instead of doubled.
  const toggleCommandTrigger = (): void => {
    if (commandOpen) {
      exitReferenceSuggestion(editor.view, 'skill');
      return;
    }
    openCommandSuggestion(editor);
  };

  return (
    <>
      <TriggerButton
        glyph={REFERENCE_TRIGGERS.skill}
        label="command"
        open={commandOpen}
        onClick={toggleCommandTrigger}
      />
      <TriggerButton
        triggerRef={directoryTriggerRef}
        glyph={DIRECTORY_TRIGGER}
        label="directory"
        open={directoryOpen}
        onClick={onToggleDirectory}
      />
      <TriggerButton
        glyph={REFERENCE_TRIGGERS.file}
        label="file"
        open={mentionOpen}
        onClick={toggleFileTrigger}
      />
    </>
  );
}
