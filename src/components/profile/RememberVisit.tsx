"use client";

import { useEffect } from "react";
import { addRecent, readRecent, writeRecent } from "@/lib/recent";

/** Notes this card in the visitor's own browser so it can be found again later. Sends nothing anywhere. */
export function RememberVisit({ username, displayName, headline, thumb }: { username: string; displayName: string; headline: string; thumb: string }) {
  useEffect(() => {
    writeRecent(addRecent(readRecent(), { username, displayName, headline, thumb, at: Date.now() }));
  }, [username, displayName, headline, thumb]);
  return null;
}
