import type { AssistantNode } from '../state/transcriptController';

/** Whether an assistant message actually says something. A model that pads a
 *  tool call with a blank spacer (`"\n\n"`) has not spoken: rendering it draws
 *  an empty row, and counting it as content hides the turn's real output behind
 *  it. One predicate for every reader of assistant text — when two callers
 *  disagree, one shows a blank box the other skips. */
export function hasAssistantText(node: AssistantNode): boolean {
  return node.text.trim().length > 0;
}
