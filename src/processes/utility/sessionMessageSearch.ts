/**
 * Extracts and matches the prose a person actually exchanged with the model.
 *
 * Session files hold hundreds of megabytes of thinking and tool output for a
 * few megabytes of chat text, so an index over message text stays small enough
 * to keep in memory for every session.
 */

export interface SearchableSessionMessage {
  role: 'user' | 'assistant';
  text: string;
  textLower: string;
}

export interface SessionMessageMatch {
  role: 'user' | 'assistant';
  snippet: string;
}

const SNIPPET_RADIUS = 70;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function contentText(content: unknown): string {
  if (typeof content === 'string') return content.trim();
  if (!Array.isArray(content)) return '';
  const parts: string[] = [];
  for (const block of content) {
    if (typeof block === 'string') {
      parts.push(block);
    } else if (isRecord(block) && block.type === 'text' && typeof block.text === 'string') {
      parts.push(block.text);
    }
  }
  return parts.join('\n').trim();
}

/** One session JSONL line as searchable prose, or null for everything else. */
export function parseSearchableMessage(line: string): SearchableSessionMessage | null {
  if (!line) return null;
  let entry: unknown;
  try {
    entry = JSON.parse(line);
  } catch {
    return null;
  }
  if (!isRecord(entry) || entry.type !== 'message') return null;
  const message = entry.message;
  if (!isRecord(message)) return null;
  const role = message.role;
  if (role !== 'user' && role !== 'assistant') return null;
  const text = contentText(message.content);
  if (!text) return null;
  return { role, text, textLower: text.toLowerCase() };
}

export function extractSearchableMessages(raw: string): SearchableSessionMessage[] {
  const messages: SearchableSessionMessage[] = [];
  for (const line of raw.split('\n')) {
    const message = parseSearchableMessage(line);
    if (message) messages.push(message);
  }
  return messages;
}

/**
 * Maps a match range in the lowercased text back to the original text.
 * `toLowerCase()` can change UTF-16 length (İ → i̇), so a length difference
 * needs a code-point map instead of assuming the indexes line up.
 */
function originalRange(
  text: string,
  matchIndex: number,
  matchLength: number,
): { start: number; end: number } {
  const starts: number[] = [];
  const ends: number[] = [];
  let offset = 0;
  for (const character of text) {
    const lower = character.toLowerCase();
    for (let unit = 0; unit < lower.length; unit++) {
      starts.push(offset);
      ends.push(offset + character.length);
    }
    offset += character.length;
  }
  const start = starts[matchIndex] ?? 0;
  const end = ends[matchIndex + matchLength - 1] ?? text.length;
  return { start, end: Math.max(end, start) };
}

function buildSnippet(text: string, start: number, end: number): string {
  const snippetStart = Math.max(0, start - SNIPPET_RADIUS);
  const snippetEnd = Math.min(text.length, end + SNIPPET_RADIUS);
  const body = text.slice(snippetStart, snippetEnd).replace(/\s+/g, ' ').trim();
  return `${snippetStart > 0 ? '…' : ''}${body}${snippetEnd < text.length ? '…' : ''}`;
}

/** Latest message containing the lowercased query, or null. */
export function findSessionMessageMatch(
  messages: readonly SearchableSessionMessage[],
  queryLower: string,
): SessionMessageMatch | null {
  if (!queryLower) return null;
  for (let index = messages.length - 1; index >= 0; index--) {
    const message = messages[index];
    if (!message) continue;
    const matchIndex = message.textLower.indexOf(queryLower);
    if (matchIndex === -1) continue;
    const range =
      message.textLower.length === message.text.length
        ? { start: matchIndex, end: matchIndex + queryLower.length }
        : originalRange(message.text, matchIndex, queryLower.length);
    return {
      role: message.role,
      snippet: buildSnippet(message.text, range.start, range.end),
    };
  }
  return null;
}
