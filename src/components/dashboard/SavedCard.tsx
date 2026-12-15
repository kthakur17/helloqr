"use client";

import Link from "next/link";
import { useState } from "react";
import { Avatar } from "@/components/Avatar";
import { ContactReveal } from "@/components/ContactReveal";
import { getContactAccess, requestContact, type ContactAccess } from "@/lib/data";
import type { Connection, Profile } from "@/lib/types";

type Saved = Connection & { username: string };
type Panel = { kind: "closed" } | { kind: "loading" } | { kind: "open"; access: ContactAccess | null } | { kind: "error" };

const fmtDate = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

/**
 * A saved person, shown from their card as it is now, so a changed headline, photo, email or phone
 * shows up here without anyone re-saving. `live` is null when the card was deleted.
 */
export function SavedCard({
  row,
  live,
  uid,
  myName,
  myUsername,
  onRemove,
}: {
  row: Saved;
  live: Profile | null | undefined;
  uid: string;
  myName: string;
  myUsername: string;
  onRemove: () => void;
}) {
  const [panel, setPanel] = useState<Panel>({ kind: "closed" });
  const gone = live === null;
  const view = live ?? row;
  const approval = live?.contactMode === "approval";

  async function toggle() {
    if (panel.kind !== "closed") {
      setPanel({ kind: "closed" });
      return;
    }
    if (!live) {
      return;
    }
    if (!approval) {
      setPanel({ kind: "open", access: null });
      return;
    }
    setPanel({ kind: "loading" });
    try {
      setPanel({ kind: "open", access: await getContactAccess(row.username, uid) });
    } catch {
      setPanel({ kind: "error" });
    }
  }

  async function ask() {
    setPanel({ kind: "loading" });
    try {
      await requestContact(row.username, uid, myName, myUsername, "");
      setPanel({ kind: "open", access: { state: "pending" } });
    } catch {
      setPanel({ kind: "error" });
    }
  }

  return (
    <li className="panel flex gap-3 p-4">
      <Avatar src={view.thumb} name={view.displayName} className="size-12 text-sm" />
      <div className="min-w-0 flex-1">
        {gone ? (
          <p className="truncate font-medium text-ink">{row.displayName}</p>
        ) : (
          <Link href={`/${row.username}`} target="_blank" className="block truncate font-medium text-ink hover:underline">
            {view.displayName}
          </Link>
        )}
        {gone ? <p className="text-sm text-danger">This card is no longer available.</p> : view.headline && <p className="truncate text-sm text-muted">{view.headline}</p>}
        <p className="mt-1 text-xs text-faint">
          {row.eventName ? `Met at ${row.eventName} · ` : ""}
          {fmtDate(row.savedAt)}
        </p>
        {row.note && <p className="mt-2 rounded-lg bg-surface-2 p-2 text-sm whitespace-pre-line text-text">{row.note}</p>}

        {!gone && live && (
          <div className="mt-2">
            <button type="button" className="text-xs font-medium text-muted hover:text-ink" onClick={toggle}>
              {panel.kind === "closed" ? "Contact details" : "Hide contact details"}
            </button>
            {panel.kind === "loading" && <div className="skeleton mt-2 h-10" />}
            {panel.kind === "error" && <p className="mt-2 text-xs text-danger">Couldn&apos;t load. Try again.</p>}
            {panel.kind === "open" && (
              <div className="mt-2">
                {panel.access === null && <ContactReveal username={row.username} details={{ email: live.contactEmail, phone: live.contactPhone }} />}
                {panel.access?.state === "granted" && <ContactReveal username={row.username} details={panel.access.details} />}
                {panel.access?.state === "none" && (
                  <div className="space-y-1.5">
                    <p className="text-sm text-muted">{view.displayName.split(/\s+/)[0]} shares these with people they approve.</p>
                    <button type="button" className="btn btn-primary btn-sm" onClick={ask}>
                      Request email and phone
                    </button>
                  </div>
                )}
                {panel.access?.state === "pending" && <p className="text-sm text-muted">Request sent. Waiting for their answer.</p>}
                {panel.access?.state === "declined" && <p className="text-sm text-muted">They haven&apos;t shared their details with you.</p>}
              </div>
            )}
          </div>
        )}
      </div>
      <button type="button" onClick={onRemove} className="-m-2 self-start p-2 text-sm text-faint hover:text-danger" aria-label={`Remove ${row.displayName}`}>
        ×
      </button>
    </li>
  );
}
