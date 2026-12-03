import { useState } from 'react';
import type { Editor } from '@tiptap/react';
import { IconAt } from '@tabler/icons-react';
import type { ProjectDirectory } from '../../../../shared/ipcContract';
import { DIRECTORY_TRIGGER, REFERENCE_TRIGGERS } from '../../lib/composerContent';
import { InputGroupButton } from '../ui/input-group';
import { triggerSeparator, type DirectoryTrigger } from './composerExtensions';
import { WorkdirPicker } from './workdirPicker';

/** The prompt's text before the caret, which decides whether a trigger needs a separator. */
function textBeforeCaret(editor: Editor): string {
  const { doc, selection } = editor.state;
  return doc.textBetween(0, selection.from, '\n');
}

/**
 * The composer's two picker triggers: `Add directory` ($, also opened by typing
 * `$`) and a file-reference button that presses the `@` the mention plugin
 * listens for. Both live in the bottom row, out of the text's way.
 */
export function ComposerPickerButtons({
  editor,
  projects,
  trigger = null,
  onPickDirectory,
}: {
  editor: Editor;
  projects: ProjectDirectory[];
  /** A typed `$` opened the picker: it shows without a click and closes on a pick. */
  trigger?: DirectoryTrigger | null;
  onPickDirectory: (path: string) => void;
}): React.JSX.Element {
  const [button, setButton] = useState<HTMLButtonElement | null>(null);
  const [clicked, setClicked] = useState(false);
  const pickerOpen = trigger !== null || clicked;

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
        ref={setButton}
        size="xs"
        title="Add directory ($)"
        aria-label="Add directory"
        aria-expanded={pickerOpen}
        onMouseDown={(event) => event.preventDefault()}
        onClick={() => setClicked(true)}
        className="shrink-0 text-muted-foreground"
      >
        <span className="text-body leading-none">{DIRECTORY_TRIGGER}</span>
        Add directory
      </InputGroupButton>
      <InputGroupButton
        size="icon-xs"
        title="Reference a file (@)"
        aria-label="Reference a file"
        onMouseDown={(event) => event.preventDefault()}
        onClick={insertFileTrigger}
        className="shrink-0 text-muted-foreground"
      >
        <IconAt className="size-3.5" />
      </InputGroupButton>
      {button && pickerOpen && (
        <WorkdirPicker
          anchor={button}
          projects={projects}
          query={trigger?.query ?? ''}
          autoFocusFilter={clicked}
          onPick={(path) => {
            setClicked(false);
            onPickDirectory(path);
          }}
          onClose={() => setClicked(false)}
        />
      )}
    </>
  );
}
