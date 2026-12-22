/**
 * A side chat is a session forked from another session (pigi's main chat) and
 * marked in its own JSONL with a custom entry, like `pigi subagent`.
 */
export const SIDE_CHAT_ENTRY_TYPE = 'pigi.sidechat';

export interface SideChatEntryData {
  version: 1;
  /** The side chat's own session id: a fork copies the marker but gets a new id. */
  sessionId: string;
  /** The session this side chat was forked from. */
  parentSessionPath: string;
  /** 1-based number per parent, so side chat names stay unique. */
  index: number;
}

export interface SideChatMarkerRequest {
  parentSessionPath: string;
  index: number;
}

export interface SideChatInfo {
  parentSessionPath: string;
  index: number;
  /** ISO timestamp of the marker entry; copied history predates it. */
  startedAt: string;
}
