"use client";

import { useEffect } from "react";
import { addRecent, readRecent, SYNC_FLAG_KEY, writeRecent } from "@/lib/recent";

/** Notes this card in the visitor's own browser so it can be found again later. Syncs only if they turned that on. */
export function RememberVisit({ username, displayName, headline, thumb }: { username: string; displayName: string; headline: string; thumb: string }) {
  useEffect(() => {
    const card = { username, displayName, headline, thumb, at: Date.now() };
    writeRecent(addRecent(readRecent(), card));
    try {
      if (window.localStorage.getItem(SYNC_FLAG_KEY) === "1") {
        void import("@/lib/seenSync").then((m) => m.uploadOpened(card)).catch(() => undefined);
      }
    } catch {
      // Storage blocked: nothing to sync.
    }
  }, [username, displayName, headline, thumb]);
  return null;
}
