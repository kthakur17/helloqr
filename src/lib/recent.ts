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
