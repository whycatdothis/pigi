import type { AgentSessionEvent, AgentSessionRuntime } from '@earendil-works/pi-coding-agent';
import type { PiPush } from '../../shared/ipcContract';
import { generateSessionTitle } from './autoRename';

let hasAutoRenamed = false;
let snippets: Array<{ role: 'user' | 'assistant'; text: string }> = [];

export function resetAutoRename(): void {
  hasAutoRenamed = false;
  snippets = [];
}

/** An explicit name (rename, side chat title) must survive the first message. */
export function suppressAutoRename(): void {
  hasAutoRenamed = true;
}

export function autoRenameOnce(
  event: AgentSessionEvent & { type: 'message_end' },
  session: AgentSessionRuntime['session'],
  rt: AgentSessionRuntime,
  push: (msg: PiPush) => void,
  isCurrentSession: (sessionManager: unknown) => boolean,
): void {
  if (hasAutoRenamed) {
    return;
  }

  // A rename call from a cursor session would be routed onto the session's own
  // Cursor agent by pi-cursor-sdk, and the second send kills the active run's
  // stream (observed repeatedly). Skip without latching hasAutoRenamed, so a
  // later switch to a non-cursor model can still rename.
  if (session.model?.provider === 'cursor') {
    return;
  }

  const msg = event.message;
  if (msg.role !== 'user' && msg.role !== 'assistant') {
    return;
  }

  const content = Array.isArray(msg.content) ? msg.content : [{ type: 'text', text: msg.content }];
  const text = content
    .filter((c): c is { type: 'text'; text: string } => c.type === 'text')
    .map((c) => c.text)
    .join('');
  if (!text) {
    return;
  }

  snippets.push({ role: msg.role, text });
  if (msg.role !== 'user') {
    return;
  }

  hasAutoRenamed = true;
  const sessionProvider = session.model?.provider;
  const capturedSessionManager = session.sessionManager;
  const capturedCwd = process.cwd();
  const capturedSnippets = snippets;
  void generateSessionTitle(capturedSnippets, rt.services.modelRuntime, sessionProvider).then(
    (title) => {
      if (title && isCurrentSession(capturedSessionManager)) {
        capturedSessionManager.appendSessionInfo(title);
        push({ type: 'auto_title', title, cwd: capturedCwd });
      }
    },
  );
}
