// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, cleanup, renderHook } from '@testing-library/react';
import { Editor } from '@tiptap/react';
import { composerDocumentFromText } from '../../lib/composerContent';
import { createComposerExtensions } from './composerExtensions';
import { useDirectoryPicker } from './useDirectoryPicker';

const editors: Editor[] = [];

function createEditor(text: string): Editor {
  const editor = new Editor({
    element: document.body.appendChild(document.createElement('div')),
    extensions: createComposerExtensions({
      placeholder: '',
      onSuggestionChange: () => {},
      onPathSuggestionChange: () => {},
    }),
    content: composerDocumentFromText(text, new Set()),
  });
  editors.push(editor);
  return editor;
}

/** The hook, on an editor holding `text` with the caret at its end. */
function mount(text: string): {
  editor: Editor;
  result: { current: ReturnType<typeof useDirectoryPicker> };
} {
  const editor = createEditor(text);
  editor.commands.setTextSelection(editor.state.doc.content.size);
  const { result } = renderHook(() => useDirectoryPicker(editor));
  return { editor, result };
}

afterEach(() => {
  cleanup();
  // Destroying the editor cancels any pending work on its view; clearing the
  // body first would leave a detached view to be written to.
  for (const editor of editors.splice(0)) editor.destroy();
  document.body.innerHTML = '';
});

describe('useDirectoryPicker', () => {
  it('opens on a typed $', () => {
    const { editor, result } = mount('echo ');
    act(() => {
      editor.commands.insertContent('$');
    });

    expect(result.current.open).toBe(true);
  });

  it('opens on the ¥ a Chinese IME types for the same key', () => {
    const { editor, result } = mount('echo ');
    act(() => {
      editor.commands.insertContent('¥');
    });

    expect(result.current.open).toBe(true);
  });

  it('stays closed when a deletion lands the caret back on an old $', () => {
    const { editor, result } = mount('echo $');
    act(() => {
      editor.commands.insertContent('H');
    });
    expect(result.current.open).toBe(false);

    // Backspacing the `H` leaves `echo $` with the caret after it. The `$` was
    // not typed now, so reopening would steal the caret mid-edit.
    act(() => {
      editor.commands.deleteRange({ from: 6, to: 7 });
    });

    expect(result.current.open).toBe(false);
  });

  it('cancels without consuming the $', () => {
    const { editor, result } = mount('echo ');
    act(() => {
      editor.commands.insertContent('$');
    });
    act(() => {
      result.current.cancel();
    });

    expect(result.current.open).toBe(false);
    expect(editor.getText()).toBe('echo $');
  });

  it('a pick replaces exactly the trigger character', () => {
    const { editor, result } = mount('echo ');
    act(() => {
      editor.commands.insertContent('$');
    });
    act(() => {
      result.current.pick('/repo/x');
    });

    expect(editor.getText()).toBe('echo /repo/x/ ');
  });

  it('a pick falls back to the caret when the trigger is gone', () => {
    const { editor, result } = mount('echo ');
    act(() => {
      editor.commands.insertContent('$');
    });
    // A restored prompt rewrites the doc without emitting an update, leaving
    // the remembered offset pointing at unrelated text.
    act(() => {
      editor.commands.setContent('plain', { emitUpdate: false });
      editor.commands.setTextSelection(editor.state.doc.content.size);
    });
    act(() => {
      result.current.pick('/repo/x');
    });

    expect(editor.getText()).toBe('plain/repo/x/ ');
  });

  it('the toggle opens the list and its second press closes it', () => {
    const { result } = mount('echo ');
    act(() => {
      result.current.toggle();
    });
    expect(result.current.open).toBe(true);

    act(() => {
      result.current.toggle();
    });
    expect(result.current.open).toBe(false);
  });
});
