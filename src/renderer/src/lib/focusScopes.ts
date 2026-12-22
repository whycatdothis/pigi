export const ESCAPE_ABORT_SCOPE_ATTRIBUTE = 'data-escape-abort-scope';
export const ESCAPE_ABORT_SCOPE_SELECTOR = `[${ESCAPE_ABORT_SCOPE_ATTRIBUTE}]`;

/** Marks a scope as aborting `sessionPath` on Escape; empty scopes get no marker. */
export function escapeAbortScopeProps(sessionPath: string | null): Record<string, string> {
  return sessionPath ? { [ESCAPE_ABORT_SCOPE_ATTRIBUTE]: sessionPath } : {};
}

/** The session whose abort scope owns `element`, if any. */
export function escapeAbortScopeOf(element: Element | null): string | null {
  const scope = element?.closest(ESCAPE_ABORT_SCOPE_SELECTOR);
  const sessionPath = scope?.getAttribute(ESCAPE_ABORT_SCOPE_ATTRIBUTE);
  return sessionPath || null;
}
