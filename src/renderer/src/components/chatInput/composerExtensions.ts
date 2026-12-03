import {
  ReactNodeViewRenderer,
  type Editor,
  type Extensions,
  type JSONContent,
  type Range,
} from '@tiptap/react';
import Document from '@tiptap/extension-document';
import Paragraph from '@tiptap/extension-paragraph';
import Text from '@tiptap/extension-text';
import HardBreak from '@tiptap/extension-hard-break';
import Mention, { type MentionNodeAttrs } from '@tiptap/extension-mention';
import { Placeholder, UndoRedo } from '@tiptap/extensions';
import { PluginKey, Selection, type EditorState, type Transaction } from '@tiptap/pm/state';
import { ReplaceStep } from '@tiptap/pm/transform';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import type { EditorView } from '@tiptap/pm/view';
import {
  exitSuggestion,
  type SuggestionMatch,
  type SuggestionOptions,
  type SuggestionProps,
  type Trigger,
} from '@tiptap/suggestion';
import type { PathCompletionEntry } from '../../../../shared/ipcContract';
import type { ChatReferenceKind } from '../../lib/chatReferences';
import {
  findPathTokenAtEnd,
  isLeadingSlashCommand,
  isPathQueryText,
  parentPath,
  pathCompletionLabel,
} from '../../lib/pathReferences';
import {
  composerDocumentFromText,
  DIRECTORY_TRIGGER,
  REFERENCE_TRIGGERS,
  referenceKindForTrigger,
  serializeReference,
} from '../../lib/composerContent';
import { PathChip } from './pathChip';
import { ReferenceChip } from './referenceChip';

/** An open `/` or `@` picker in the composer. */
export interface ComposerSuggestion {
  kind: ChatReferenceKind;
  /** Text typed after the trigger character. */
  query: string;
  /** Document range of the trigger and query, replaced on selection. */
  range: Range;
  /** Replace the trigger and query with a reference chip. */
  insertReference: (id: string) => void;
}

const SUGGESTION_KEYS: Record<ChatReferenceKind, PluginKey> = {
  skill: new PluginKey('composerCommandSuggestion'),
  file: new PluginKey('composerFileSuggestion'),
};
const PATH_SUGGESTION_KEY = new PluginKey('composerPathSuggestion');
const ALL_SUGGESTION_KEYS = [...Object.values(SUGGESTION_KEYS), PATH_SUGGESTION_KEY];
const PATH_TRIGGER = '/';
const PATH_REFERENCE_NODE_NAME = 'pathReference';

/** Position right after the opening paragraph tag, i.e. the start of the prompt. */
export const COMPOSER_TEXT_START = 1;

/** Meta that tells a dismissed `/` list to arm again on this transaction. */
const REOPEN_COMMAND_META = 'composerReopenCommandSuggestion';

/**
 * The `/` token that leads the prompt: where it ends as a document position,
 * and whether it is a command rather than a path. Walks node sizes, because a
 * hard break or a chip takes a position and contributes no character: counting
 * characters would put the caret inside the next line.
 */
function leadingSlashToken(doc: ProseMirrorNode): { end: number; command: boolean } | null {
  const paragraph = doc.firstChild;
  if (!paragraph) return null;
  let position = COMPOSER_TEXT_START;
  let token = '';
  for (let index = 0; index < paragraph.childCount; index++) {
    const node = paragraph.child(index);
    if (!node.isText || !node.text) break;
    const boundary = node.text.search(/\s/);
    token += boundary === -1 ? node.text : node.text.slice(0, boundary);
    position += boundary === -1 ? node.text.length : boundary;
    if (boundary !== -1) break;
  }
  if (!token.startsWith(REFERENCE_TRIGGERS.skill)) return null;
  return { end: position, command: isLeadingSlashCommand(token) };
}

/**
 * The `command` button. A command is only read as the prompt's first word, so
 * the `/` goes there whatever the caret was doing. A token already leading the
 * prompt is stepped into instead of doubled — `//x` is a path — and its list is
 * re-armed even after Escape or an earlier press dismissed it, because the
 * plugin keeps its dismissed range until a transaction asks it to forget. A
 * leading path (`/Users/me`) is not a command: the caret goes to its end and no
 * command list opens.
 */
export function openCommandSuggestion(editor: Editor): void {
  const leading = leadingSlashToken(editor.state.doc);
  const chain = editor.chain().focus();
  if (leading === null) {
    chain
      .insertContentAt(COMPOSER_TEXT_START, REFERENCE_TRIGGERS.skill)
      .setMeta(REOPEN_COMMAND_META, true);
  } else if (leading.command) {
    chain.setTextSelection(leading.end).setMeta(REOPEN_COMMAND_META, true);
  } else {
    chain.setTextSelection(leading.end);
  }
  chain.run();
}

export function exitReferenceSuggestion(view: EditorView, kind: ChatReferenceKind): void {
  const key = SUGGESTION_KEYS[kind];
  if (key.getState(view.state)?.active) exitSuggestion(view, key);
}

export function exitPathSuggestion(view: EditorView): void {
  if (PATH_SUGGESTION_KEY.getState(view.state)?.active) exitSuggestion(view, PATH_SUGGESTION_KEY);
}

/**
 * Close every picker. Used after programmatic text changes (drafts, history,
 * restores) so a recalled `/...` or `@...` token does not open a picker that
 * would capture the arrow keys.
 */
export function exitReferenceSuggestions(view: EditorView): void {
  for (const key of ALL_SUGGESTION_KEYS) {
    if (key.getState(view.state)?.active) exitSuggestion(view, key);
  }
}

export function hasActiveSuggestion(state: EditorState): boolean {
  return ALL_SUGGESTION_KEYS.some((key) => key.getState(state)?.active === true);
}

interface ComposerExtensionOptions {
  placeholder: string;
  /** Called with the open picker, or `null` when the picker of `kind` closes. */
  onSuggestionChange: (kind: ChatReferenceKind, suggestion: ComposerSuggestion | null) => void;
  /** Called with the open path picker, or `null` when it closes. */
  onPathSuggestionChange: (suggestion: PathSuggestion | null) => void;
}

/** An open path picker in the composer. */
export interface PathSuggestion {
  /** Token to complete, relative to `baseDir` or the project directory. */
  token: string;
  /** Directory of the folder chip being completed into; `null` for a typed token. */
  baseDir: string | null;
  /** Full path label shown on that folder chip, if any. */
  baseLabel: string | null;
  /** Replace the token (and the folder chip) with a path chip. */
  insert: (entry: PathCompletionEntry) => void;
  /** Go one level up from the folder chip; set only when nothing is typed after it. */
  leaveFolder: (() => void) | null;
  /** Viewport rect of the token being completed, to anchor the picker. */
  anchorRect: () => DOMRect | null;
}

/** Items are computed by the composer, so the plugin itself never lists any. */
type ReferenceSuggestionProps = SuggestionProps<unknown, MentionNodeAttrs>;

function suggestionRenderer(
  kind: ChatReferenceKind,
  onSuggestionChange: ComposerExtensionOptions['onSuggestionChange'],
): SuggestionOptions<unknown, MentionNodeAttrs>['render'] {
  return () => {
    const publish = (props: ReferenceSuggestionProps): void => {
      onSuggestionChange(kind, {
        kind,
        query: props.query,
        range: props.range,
        insertReference: (id) => props.command({ id }),
      });
    };
    return {
      onStart: publish,
      onUpdate: publish,
      onExit: () => onSuggestionChange(kind, null),
    };
  };
}

function findPathSuggestionMatch(config: Trigger): SuggestionMatch {
  const { doc, pos, nodeBefore } = config.$position;

  // Right after a folder chip the picker keeps listing that folder, so the
  // path stays editable until a space commits it.
  if (directoryChipBefore(doc, pos)) return { range: { from: pos, to: pos }, query: '', text: '' };
  if (!nodeBefore?.isText) return null;

  const text = nodeBefore.text ?? '';
  const textStart = pos - text.length;
  if (isPathQueryText(text) && directoryChipBefore(doc, textStart)) {
    return { range: { from: textStart, to: pos }, query: text, text };
  }

  const token = findPathTokenAtEnd(text);
  if (!token) return null;

  const from = textStart + token.startOffset;
  // A leading `/com` belongs to the slash-command picker; `/Users/me` is an
  // absolute path and completes here.
  if (from === COMPOSER_TEXT_START && isLeadingSlashCommand(token.token)) return null;
  // Text glued to a folder chip with a space in it has been committed.
  if (directoryChipBefore(doc, from)) return null;

  return { range: { from, to: pos }, query: token.token, text: token.token };
}

function pathChipContent(path: string, pathKind: 'file' | 'directory', label: string): JSONContent {
  return { type: PATH_REFERENCE_NODE_NAME, attrs: { id: path, pathKind, label } };
}

function pathSuggestionRenderer(
  onPathSuggestionChange: ComposerExtensionOptions['onPathSuggestionChange'],
): SuggestionOptions<unknown, MentionNodeAttrs>['render'] {
  const publish = (
    editor: Editor,
    range: Range,
    query: string,
    anchorRect: PathSuggestion['anchorRect'],
  ): void => {
    const directoryChip = directoryChipBefore(editor.state.doc, range.from);
    // The chip already ends the folder; tolerate a habitual `/` after it.
    const token = directoryChip && query.startsWith(PATH_TRIGGER) ? query.slice(1) : query;
    const baseLabel = directoryChip?.label ?? null;

    const replaceToken = (content: JSONContent[]): void => {
      const target = { from: directoryChip?.from ?? range.from, to: range.to };
      const chain = editor.chain().focus();
      (content.length > 0
        ? chain.insertContentAt(target, content)
        : chain.deleteRange(target)
      ).run();

      // Swapping one folder chip for another keeps the same range and query,
      // and the plugin only notifies when those change. Publish again so the
      // picker lists the new folder.
      const next = PATH_SUGGESTION_KEY.getState(editor.state);
      if (
        next?.active &&
        next.query === query &&
        next.range.from === range.from &&
        next.range.to === range.to
      ) {
        publish(editor, next.range, next.query, anchorRect);
      }
    };

    onPathSuggestionChange({
      token,
      baseDir: directoryChip?.path ?? null,
      baseLabel,
      insert: (entry) => {
        const label = pathCompletionLabel(token, baseLabel, entry.name);
        replaceToken(
          entry.isDirectory
            ? [pathChipContent(entry.path, 'directory', label)]
            : // A file cannot go deeper, so it commits right away.
              [pathChipContent(entry.path, 'file', label), { type: 'text', text: ' ' }],
        );
      },
      leaveFolder:
        directoryChip && query.length === 0
          ? () => {
              const parentLabel = directoryChip.label ? parentPath(directoryChip.label) : null;
              const parentDirectory = parentPath(directoryChip.path);
              replaceToken(
                parentLabel && parentDirectory
                  ? [pathChipContent(parentDirectory, 'directory', parentLabel)]
                  : [],
              );
            }
          : null,
      anchorRect,
    });
  };
  return () => {
    const publishProps = (props: ReferenceSuggestionProps): void =>
      publish(props.editor, props.range, props.query, () => props.clientRect?.() ?? null);
    return {
      onStart: publishProps,
      onUpdate: publishProps,
      onExit: () => onPathSuggestionChange(null),
    };
  };
}

const ReferenceMention = Mention.extend({
  addNodeView() {
    return ReactNodeViewRenderer(ReferenceChip, { as: 'span' });
  },
});

interface DirectoryChipContext {
  /** Document position where the folder chip starts. */
  from: number;
  /** Absolute directory stored on the chip. */
  path: string;
  /** Full path shown on the chip, if it was created by path completion. */
  label: string | null;
}

/** The folder chip ending at `position`, if any. */
function directoryChipBefore(doc: ProseMirrorNode, position: number): DirectoryChipContext | null {
  const chip = doc.resolve(position).nodeBefore;
  if (
    chip?.type.name !== PATH_REFERENCE_NODE_NAME ||
    chip.attrs.pathKind !== 'directory' ||
    typeof chip.attrs.id !== 'string'
  ) {
    return null;
  }

  return {
    from: position - chip.nodeSize,
    path: chip.attrs.id,
    label: typeof chip.attrs.label === 'string' && chip.attrs.label ? chip.attrs.label : null,
  };
}

const PathMention = Mention.extend({
  name: PATH_REFERENCE_NODE_NAME,
  addAttributes() {
    return {
      ...this.parent?.(),
      pathKind: {
        default: 'file',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-path-kind') ?? 'file',
        renderHTML: (attributes: Record<string, unknown>) => ({
          'data-path-kind': String(attributes.pathKind),
        }),
      },
      label: {
        default: '',
        parseHTML: (element: HTMLElement) => element.getAttribute('data-path-label') ?? '',
        renderHTML: (attributes: Record<string, unknown>) =>
          typeof attributes.label === 'string' && attributes.label.length > 0
            ? { 'data-path-label': attributes.label }
            : {},
      },
    };
  },
  addNodeView() {
    return ReactNodeViewRenderer(PathChip, { as: 'span' });
  },
});

/** Bounds of the line holding `position`; hard breaks delimit lines. */
export function composerLineBounds(
  doc: ProseMirrorNode,
  position: number,
): { from: number; to: number } {
  const $position = doc.resolve(position);
  const start = $position.start();
  const end = $position.end();
  let from = start;
  let to: number | null = null;
  $position.parent.forEach((node, offset) => {
    if (node.type.name !== 'hardBreak') return;
    const breakPosition = start + offset;
    if (breakPosition < position) from = breakPosition + 1;
    else if (to === null) to = breakPosition;
  });
  return { from, to: to ?? end };
}

/** Move the caret, or the selection's head, to the line edge. */
export function moveCaretToLineEdge(editor: Editor, edge: 'start' | 'end', extend = false): void {
  const { selection } = editor.state;
  const bounds = composerLineBounds(editor.state.doc, selection.head);
  const head = edge === 'start' ? bounds.from : bounds.to;
  editor
    .chain()
    .setTextSelection(extend ? { from: selection.anchor, to: head } : head)
    .scrollIntoView()
    .run();
}

/**
 * The line edge a macOS line or paragraph motion asks for, or null for every
 * other key. In this one-paragraph composer those motions can only reach the
 * ends of the whole prompt, so they are mapped to the caret's line instead.
 */
export function lineEdgeForKey(event: KeyboardEvent): 'start' | 'end' | null {
  if (event.ctrlKey && !event.metaKey && !event.altKey) {
    const letter = event.key.toLowerCase();
    return letter === 'a' ? 'start' : letter === 'e' ? 'end' : null;
  }
  if (event.metaKey && !event.ctrlKey && !event.altKey) {
    return event.key === 'ArrowLeft' ? 'start' : event.key === 'ArrowRight' ? 'end' : null;
  }
  if (event.altKey && !event.ctrlKey && !event.metaKey) {
    return event.key === 'ArrowUp' ? 'start' : event.key === 'ArrowDown' ? 'end' : null;
  }
  return null;
}

/**
 * Replace the whole composer with `text`, put the caret on its first or last
 * line, and close any picker the old text had opened.
 */
export function replaceComposerText(
  editor: Editor,
  text: string,
  commandNames: ReadonlySet<string>,
  caret: 'start' | 'end',
): void {
  editor
    .chain()
    .setContent(composerDocumentFromText(text, commandNames), { emitUpdate: false })
    // `setContent` keeps the selection at the end of the replaced document,
    // and `focus('start')` skips setting it when the old caret already sits
    // there, so place the selection on the new document explicitly.
    .command(({ tr, dispatch }) => {
      if (dispatch) {
        tr.setSelection(caret === 'start' ? Selection.atStart(tr.doc) : Selection.atEnd(tr.doc));
      }
      return true;
    })
    .scrollIntoView()
    .focus()
    .run();
  exitReferenceSuggestions(editor.view);
}

/** Drop a directory chip at the caret; the trailing space commits it. */
export function insertDirectoryChip(editor: Editor, dir: string): void {
  editor
    .chain()
    .focus()
    .insertContent([pathChipContent(dir, 'directory', ''), { type: 'text', text: ' ' }])
    .run();
}

/**
 * Text that separates a reference trigger from the word before it. The mention
 * plugin accepts only a space or `(` before `@`, so a button pressing it
 * mid-word has to add one or the typed `@` would open nothing.
 */
export function triggerSeparator(before: string): string {
  return before === '' || /[\s(]$/.test(before) ? '' : ' ';
}

/**
 * Document position of the `$` that just opened the directory picker, or null.
 * Only a `$` that starts a word counts: `$HOME`, `5$` and prices stay ordinary
 * text, the same boundary rule `@` uses.
 */
export function directoryTriggerAt(doc: ProseMirrorNode, caret: number): number | null {
  const before = doc.textBetween(0, caret, '\n');
  if (!before.endsWith(DIRECTORY_TRIGGER)) return null;
  const prefix = before.slice(0, before.length - DIRECTORY_TRIGGER.length);
  return prefix === '' || /[\s(]$/.test(prefix) ? caret - DIRECTORY_TRIGGER.length : null;
}

/**
 * True when this transaction typed text ending in the trigger, leaving the caret
 * right after it. A deletion that lands the caret back on an old `$` must not
 * open the picker: the filter would take the caret in the middle of an edit.
 */
export function typedDirectoryTrigger(transaction: Transaction, caret: number): boolean {
  const step = transaction.steps.at(-1);
  // A pure insertion: a replacement or a deletion can leave the caret after a
  // `$` that was already there.
  if (!(step instanceof ReplaceStep) || step.from !== step.to) return false;
  const inserted = step.slice.content;
  if (step.to + inserted.size !== caret) return false;
  const text = inserted.textBetween(0, inserted.size);
  return text.endsWith(DIRECTORY_TRIGGER);
}

/**
 * Replace the `$` at `from` with a directory chip. Only the trigger character
 * is consumed: the pick never guesses at text typed beside it. A `from` that no
 * longer holds the `$` (the prompt was rewritten while the list was open) falls
 * back to the caret, so a pick cannot delete a character it never saw.
 */
export function insertDirectoryChipAt(editor: Editor, from: number, dir: string): void {
  const holdsTrigger =
    editor.state.doc.textBetween(from, from + DIRECTORY_TRIGGER.length) === DIRECTORY_TRIGGER;
  if (!holdsTrigger) {
    insertDirectoryChip(editor, dir);
    return;
  }
  editor
    .chain()
    .focus()
    .insertContentAt({ from, to: from + DIRECTORY_TRIGGER.length }, [
      pathChipContent(dir, 'directory', ''),
      { type: 'text', text: ' ' },
    ])
    .run();
}

/**
 * Plain-text composer: a single paragraph with hard breaks, reference chips,
 * undo history and a placeholder. No marks or block formatting.
 */
export function createComposerExtensions({
  placeholder,
  onSuggestionChange,
  onPathSuggestionChange,
}: ComposerExtensionOptions): Extensions {
  return [
    Document,
    Paragraph,
    Text,
    HardBreak,
    UndoRedo,
    Placeholder.configure({ placeholder }),
    ReferenceMention.configure({
      deleteTriggerWithBackspace: true,
      renderText: ({ node }) =>
        serializeReference(
          referenceKindForTrigger(node.attrs.mentionSuggestionChar),
          typeof node.attrs.id === 'string' ? node.attrs.id : '',
        ),
      suggestions: [
        {
          char: REFERENCE_TRIGGERS.skill,
          pluginKey: SUGGESTION_KEYS.skill,
          // Commands only expand at the start of the prompt.
          allow: ({ range }) => range.from === COMPOSER_TEXT_START,
          // The `command` button re-opens a list Escape dismissed; typing does not.
          shouldResetDismissed: ({ transaction }) =>
            transaction.getMeta(REOPEN_COMMAND_META) === true,
          // The `command` button re-opens a list Escape dismissed; typing does not.
          render: suggestionRenderer('skill', onSuggestionChange),
        },
        {
          char: REFERENCE_TRIGGERS.file,
          pluginKey: SUGGESTION_KEYS.file,
          // `(` lets `(@path)` open the picker; other characters (e.g. emails) do not.
          allowedPrefixes: [' ', '('],
          render: suggestionRenderer('file', onSuggestionChange),
        },
      ],
    }),
    PathMention.configure({
      deleteTriggerWithBackspace: true,
      renderText: ({ node }) => {
        const path = typeof node.attrs.id === 'string' ? node.attrs.id : '';
        // A trailing slash keeps text typed after a folder chip a separate segment.
        return node.attrs.pathKind === 'directory' && !path.endsWith('/') ? `${path}/` : path;
      },
      suggestions: [
        {
          char: PATH_TRIGGER,
          pluginKey: PATH_SUGGESTION_KEY,
          findSuggestionMatch: findPathSuggestionMatch,
          render: pathSuggestionRenderer(onPathSuggestionChange),
        },
      ],
    }),
  ];
}
