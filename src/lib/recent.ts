// Cards a visitor opened on this device. Never leaves the browser; the Connections page lists them.
export const RECENT_KEY = "hq:recent:v1";
export const RECENT_MAX = 100;

export interface RecentCard {
  username: string;
  displayName: string;
  headline: string;
  thumb: string;
  at: number;
}

const isCard = (v: unknown): v is RecentCard => {
  const c = v as Partial<RecentCard> | null;
  return (
    !!c &&
    typeof c.username === "string" &&
    typeof c.displayName === "string" &&
    typeof c.headline === "string" &&
    typeof c.thumb === "string" &&
    typeof c.at === "number"
  );
};

export function parseRecent(raw: string | null): RecentCard[] {
  if (!raw) {
    return [];
  }
  try {
    const data: unknown = JSON.parse(raw);
    return Array.isArray(data) ? data.filter(isCard) : [];
  } catch {
    return [];
  }
}

/** Newest first, one entry per card, capped. */
export function addRecent(list: RecentCard[], card: RecentCard): RecentCard[] {
  return [card, ...list.filter((c) => c.username !== card.username)].slice(0, RECENT_MAX);
}

export function readRecent(): RecentCard[] {
  try {
    return parseRecent(window.localStorage.getItem(RECENT_KEY));
  } catch {
    return [];
  }
}

export function writeRecent(list: RecentCard[]) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list));
  } catch {
    // Storage full or blocked: the list is a convenience, so skip silently.
  }
}

// ---------- sync across devices (opt-in) ----------
export const SYNC_FLAG_KEY = "hq:sync";
export const SYNC_AT_KEY = "hq:sync:at";

/**
 * Combines this device's list with the synced copy. A card on both takes the newer time. A card only on the
 * server is new from another device. A card only here is new if it was opened after the last sync; otherwise
 * it was removed somewhere else, so it goes. `upload` are the cards the server needs; `drop` are server
 * cards beyond the cap.
 */
export function mergeRecent(
  local: RecentCard[],
  remote: RecentCard[],
  lastSyncAt: number,
): { merged: RecentCard[]; upload: RecentCard[]; drop: string[] } {
  const remoteBy = new Map(remote.map((c) => [c.username, c]));
  const keep = new Map<string, RecentCard>();
  const upload: RecentCard[] = [];
  for (const c of local) {
    const theirs = remoteBy.get(c.username);
    if (theirs) {
      keep.set(c.username, theirs.at >= c.at ? theirs : c);
      if (c.at > theirs.at) {
        upload.push(c);
      }
    } else if (c.at > lastSyncAt) {
      keep.set(c.username, c);
      upload.push(c);
    }
  }
  for (const c of remote) {
    if (!keep.has(c.username)) {
      keep.set(c.username, c);
    }
  }
  const sorted = [...keep.values()].sort((a, b) => b.at - a.at);
  const merged = sorted.slice(0, RECENT_MAX);
  const kept = new Set(merged.map((c) => c.username));
  return {
    merged,
    upload: upload.filter((c) => kept.has(c.username)),
    drop: remote.filter((c) => !kept.has(c.username)).map((c) => c.username),
  };
}
