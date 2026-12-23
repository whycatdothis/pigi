import { describe, expect, it } from 'vitest';
import { extractSearchableMessages, findSessionMessageMatch } from './sessionMessageSearch';

const raw = [
  JSON.stringify({ type: 'session', id: 's1', cwd: '/tmp' }),
  JSON.stringify({
    type: 'message',
    message: { role: 'user', content: [{ type: 'text', text: 'first question' }] },
  }),
  JSON.stringify({
    type: 'message',
    message: {
      role: 'assistant',
      content: [
        { type: 'thinking', thinking: 'hidden reasoning' },
        { type: 'text', text: 'second answer with NEEDLE' },
      ],
    },
  }),
  JSON.stringify({
    type: 'message',
    message: { role: 'toolResult', content: [{ type: 'text', text: 'tool NEEDLE' }] },
  }),
  JSON.stringify({
    type: 'message',
    message: { role: 'user', content: [{ type: 'tool_result', content: 'result NEEDLE' }] },
  }),
  'not json',
].join('\n');

describe('session message search', () => {
  it('extracts only user and assistant prose', () => {
    const messages = extractSearchableMessages(raw);
    expect(messages.map((message) => message.text)).toEqual([
      'first question',
      'second answer with NEEDLE',
    ]);
  });

  it('maps a length-changing lowercase match back to the original snippet', () => {
    const messages = extractSearchableMessages(
      JSON.stringify({
        type: 'message',
        message: { role: 'user', content: [{ type: 'text', text: 'İstanbul notes' }] },
      }),
    );
    expect(findSessionMessageMatch(messages, 'i̇stanbul')?.snippet).toBe('İstanbul notes');
  });

  it('returns a snippet around the latest match', () => {
    const messages = extractSearchableMessages(raw);
    const match = findSessionMessageMatch(messages, 'needle');
    expect(match).toEqual({
      role: 'assistant',
      snippet: 'second answer with NEEDLE',
    });
    expect(findSessionMessageMatch(messages, 'answer')?.snippet).toContain('second answer');
    expect(findSessionMessageMatch(messages, 'missing')).toBeNull();
  });
});
