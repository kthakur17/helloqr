"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { findPeople, type PersonItem, type PersonKind } from "@/lib/memorySearch";
import type { RecentCard } from "@/lib/recent";
import type { Connection, Lead, Profile } from "@/lib/types";

type Saved = Connection & { username: string };
type Shared = Lead & { id: string };

const KIND_LABEL: Record<PersonKind, string> = {
  saved: "Saved",
  opened: "Opened",
  shared: "Shared with you",
};
const fmtDate = (ms: number) =>
  new Date(ms).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });

/** One box that searches everyone you have saved, opened or received details from, by whatever you remember. */
export function FindSomeone({
  value,
  onChange,
  saved,
  live,
  recent,
  shared,
}: {
  value: string;
  onChange: (value: string) => void;
  saved: Saved[];
  live: Record<string, Profile | null>;
  recent: RecentCard[];
  shared: Shared[];
}) {
  const { items, extras } = useMemo(() => {
    const items: PersonItem[] = [];
    const extras = new Map<string, { thumb: string; lead?: Shared }>();
    for (const r of saved) {
      const card = live[r.username];
      const id = `saved:${r.username}`;
      items.push({
        id,
        kind: "saved",
        name: card?.displayName ?? r.displayName,
        headline: card?.headline ?? r.headline,
        metAt: r.eventName,
        note: r.note,
        username: r.username,
        at: r.savedAt,
      });
      extras.set(id, { thumb: card?.thumb ?? r.thumb });
    }
    for (const r of recent) {
      const id = `opened:${r.username}`;
      items.push({
        id,
        kind: "opened",
        name: r.displayName,
        headline: r.headline,
        metAt: "",
        note: "",
        username: r.username,
        at: r.at,
      });
      extras.set(id, { thumb: r.thumb });
    }
    for (const r of shared) {
      const id = `shared:${r.id}`;
      items.push({
        id,
        kind: "shared",
        name: r.name,
        headline: r.company,
        metAt: "",
        note: r.note,
        username: "",
        at: r.createdAt,
      });
      extras.set(id, { thumb: "", lead: r });
    }
    return { items, extras };
  }, [saved, live, recent, shared]);

  // Read once on arrival: "yesterday" and "last week" are measured from when the page opened.
  const [now] = useState(() => Date.now());
  const searching = value.trim().length > 0;
  const hits = useMemo(() => (searching ? findPeople(items, value, now) : []), [items, value, searching, now]);

  return (
    <div className="space-y-3">
      <div>
        <label className="label" htmlFor="find-someone">
          Find someone
        </label>
        <input
          id="find-someone"
          type="search"
          className="field"
          placeholder="Whatever you remember, e.g. Salesforce Indore November"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
        {!searching && (
          <p className="mt-1 text-xs text-muted">
            Searches names, headlines, where you met, notes and dates across your saved, opened and shared lists.
          </p>
        )}
      </div>

      {searching &&
        (hits.length === 0 ? (
          <div className="panel p-6 text-center">
            <p className="font-medium text-ink">Nobody matches that yet</p>
            <p className="mx-auto mt-1 max-w-md text-sm text-muted">Try fewer words, a company or a place, or a month like &ldquo;November&rdquo;.</p>
          </div>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {hits.map(({ item, why }) => {
              const extra = extras.get(item.id);
              const lead = extra?.lead;
              return (
                <li key={item.id} className="panel flex gap-3 p-4">
                  <Avatar src={extra?.thumb} name={item.name} className="size-12 text-sm" />
                  <div className="min-w-0 flex-1">
                    {item.username ? (
                      <Link href={`/${item.username}`} target="_blank" className="block truncate font-medium text-ink hover:underline">
                        {item.name}
                      </Link>
                    ) : (
                      <p className="truncate font-medium text-ink">{item.name}</p>
                    )}
                    {item.headline && <p className="truncate text-sm text-muted">{item.headline}</p>}
                    <p className="mt-1 text-xs text-faint">
                      <span className="rounded-full bg-surface-2 px-2 py-0.5 font-medium text-text">{KIND_LABEL[item.kind]}</span>{" "}
                      {item.metAt ? `Met at ${item.metAt} · ` : ""}
                      {fmtDate(item.at)}
                    </p>
                    {item.note && <p className="mt-2 rounded-lg bg-surface-2 p-2 text-sm whitespace-pre-line text-text">{item.note}</p>}
                    {lead && (
                      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-sm">
                        {lead.email && (
                          <a href={`mailto:${lead.email}`} className="truncate font-medium text-ink hover:underline">
                            {lead.email}
                          </a>
                        )}
                        {lead.phone && (
                          <a href={`tel:${lead.phone.replace(/[^\d+]/g, "")}`} className="font-medium text-ink hover:underline">
                            {lead.phone}
                          </a>
                        )}
                      </div>
                    )}
                    <p className="mt-1.5 text-xs text-faint">Matched: {why.join(", ")}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        ))}
    </div>
  );
}
