"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Avatar } from "@/components/Avatar";
import { FindSomeone } from "@/components/dashboard/FindSomeone";
import { ContactRequestsPanel } from "@/components/dashboard/ContactRequestsPanel";
import { SavedCard } from "@/components/dashboard/SavedCard";
import { useAccount } from "@/components/dashboard/DashboardShell";
import { downloadBlob } from "@/lib/cards";
import { toCsv } from "@/lib/csv";
import { deleteLead, deleteSeen, getProfile, getSyncPref, listSeen, putSeen, setSyncPref, listConnections, listContactRequests, listLeads, removeConnection, saveConnection } from "@/lib/data";
import { hrefFor } from "@/lib/links";
import { mergeRecent, readRecent, SYNC_AT_KEY, SYNC_FLAG_KEY, writeRecent, type RecentCard } from "@/lib/recent";
import { track } from "@/lib/track";
import type { Connection, Lead, Profile } from "@/lib/types";
import { buildLeadVCard } from "@/lib/vcard";

type Saved = Connection & { username: string };
type Shared = Lead & { id: string };
type Tab = "saved" | "shared" | "recent" | "requests";

const fmtDate = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

export default function ConnectionsPage() {
  const { user, username, profile } = useAccount();
  const [tab, setTab] = useState<Tab>(() => {
    const wanted = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("tab") : null;
    return wanted === "shared" || wanted === "recent" || wanted === "requests" ? wanted : "saved";
  });
  const [saved, setSaved] = useState<Saved[] | null>(null);
  const [shared, setShared] = useState<Shared[] | null>(null);
  const [recent, setRecent] = useState<RecentCard[] | null>(null);
  // Each saved person's card as it is now; null = deleted, missing = not loaded yet.
  const [live, setLive] = useState<Record<string, Profile | null>>({});
  const [pending, setPending] = useState<number | undefined>(undefined);
  const [picked, setPicked] = useState<string | null>(null);
  const [metAt, setMetAt] = useState("");
  const [pickedNote, setPickedNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [find, setFind] = useState("");
  // null until the account's choice is known; true means this list is also kept in the account.
  const [syncOn, setSyncOn] = useState<boolean | null>(null);
  const [syncBusy, setSyncBusy] = useState(false);
  const searching = find.trim().length > 0;

  useEffect(() => {
    void Promise.resolve().then(() => setRecent(readRecent()));
  }, []);

  useEffect(() => {
    // Learn whether the account syncs, and if so catch this device up.
    let active = true;
    getSyncPref(user.uid)
      .then(async (on) => {
        if (!active) {
          return;
        }
        setSyncOn(on);
        setLocalSync(on);
        if (on) {
          await runSync(Number(window.localStorage.getItem(SYNC_AT_KEY) ?? 0) || 0);
        }
      })
      .catch(() => setSyncOn(null));
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per account
  }, [user.uid]);

  useEffect(() => {
    listConnections(user.uid)
      .then(setSaved)
      .catch(() => setError("Couldn't load your connections."));
    listContactRequests(username)
      .then((r) => setPending(r.filter((x) => x.status === "pending").length))
      .catch(() => setPending(undefined));
    listLeads(username)
      .then(setShared)
      .catch(() => setError("Couldn't load the details people shared with you."));
  }, [user.uid, username]);

  useEffect(() => {
    if (!saved) {
      return;
    }
    let active = true;
    Promise.all(saved.map((r) => getProfile(r.username).catch(() => undefined))).then((cards) => {
      if (!active) {
        return;
      }
      const next: Record<string, Profile | null> = {};
      cards.forEach((card, i) => {
        if (card !== undefined) {
          next[saved[i].username] = card;
        }
      });
      setLive(next);
    });
    return () => {
      active = false;
    };
  }, [saved]);

  useEffect(() => {
    // The tab strip scrolls on a narrow screen, so keep the chosen tab in view.
    document.querySelector('[role="tablist"] [aria-selected="true"]')?.scrollIntoView({ inline: "center", block: "nearest" });
  }, [tab]);

  const q = search.trim().toLowerCase();
  const savedRows = useMemo(
    () => (saved ?? []).filter((r) => !q || `${live[r.username]?.displayName ?? r.displayName} ${live[r.username]?.headline ?? r.headline} ${r.username} ${r.eventName} ${r.note}`.toLowerCase().includes(q)),
    [saved, q, live],
  );
  const sharedRows = useMemo(
    () => (shared ?? []).filter((r) => !q || `${r.name} ${r.company} ${r.email} ${r.phone} ${r.note}`.toLowerCase().includes(q)),
    [shared, q],
  );

  const savedNames = useMemo(() => new Set((saved ?? []).map((r) => r.username)), [saved]);
  const recentAll = useMemo(() => (recent ?? []).filter((r) => r.username !== username && !savedNames.has(r.username)), [recent, username, savedNames]);
  const recentRows = useMemo(
    () => recentAll.filter((r) => !q || `${r.displayName} ${r.headline} ${r.username}`.toLowerCase().includes(q)),
    [recentAll, q],
  );

  function pick(card: RecentCard | null) {
    setPicked(card?.username ?? null);
    setMetAt("");
    setPickedNote("");
  }

  function dropRecent(usernames: string[]) {
    const next = (recent ?? []).filter((r) => !usernames.includes(r.username));
    writeRecent(next);
    setRecent(next);
    if (syncOn) {
      deleteSeen(user.uid, usernames).catch(() => setError("Removed here, but couldn't remove it from your other devices. Try again."));
    }
  }

  function setLocalSync(on: boolean, at?: number) {
    try {
      if (on) {
        window.localStorage.setItem(SYNC_FLAG_KEY, "1");
      } else {
        window.localStorage.removeItem(SYNC_FLAG_KEY);
        window.localStorage.removeItem(SYNC_AT_KEY);
      }
      if (at !== undefined) {
        window.localStorage.setItem(SYNC_AT_KEY, String(at));
      }
    } catch {
      // Private mode: this device just won't sync on its own.
    }
  }

  /** Merges this device's list with the account's copy; the sync time only moves forward once everything is written. */
  async function runSync(startAt: number) {
    const [remote, local] = await Promise.all([listSeen(user.uid), Promise.resolve(readRecent())]);
    const { merged, upload, drop } = mergeRecent(local, remote, startAt);
    await putSeen(user.uid, upload);
    await deleteSeen(user.uid, drop);
    writeRecent(merged);
    setRecent(merged);
    setLocalSync(true, Date.now());
  }

  async function toggleSync(on: boolean) {
    if (!on && !window.confirm("Stop syncing? The copy kept in your account is deleted. The list on each device stays where it is.")) {
      return;
    }
    setSyncBusy(true);
    setError("");
    try {
      if (on) {
        await setSyncPref(user.uid, true);
        await runSync(0);
      } else {
        const remote = await listSeen(user.uid);
        await deleteSeen(
          user.uid,
          remote.map((c) => c.username),
        );
        await setSyncPref(user.uid, false);
        setLocalSync(false);
      }
      setSyncOn(on);
    } catch {
      setError(on ? "Couldn't turn sync on. Try again." : "Couldn't turn sync off. Try again.");
    } finally {
      setSyncBusy(false);
    }
  }

  async function saveRecent(card: RecentCard) {
    setBusy(true);
    try {
      await saveConnection(user.uid, card.username, {
        displayName: card.displayName,
        headline: card.headline,
        thumb: card.thumb,
        eventId: "",
        eventName: metAt.trim().slice(0, 80),
        note: pickedNote.trim().slice(0, 300),
      });
      track(card.username, "saves");
      const fresh = await listConnections(user.uid);
      setSaved(fresh);
      dropRecent([card.username]);
      pick(null);
    } catch {
      setError("Couldn't save that connection.");
    } finally {
      setBusy(false);
    }
  }

  function exportCsv() {
    const origin = window.location.origin;
    if (tab === "saved") {
      const data = [
        ["Name", "Headline", "Card", "Met at", "Note", "Saved on"],
        ...savedRows.map((r) => [live[r.username]?.displayName ?? r.displayName, live[r.username]?.headline ?? r.headline, `${origin}/${r.username}`, r.eventName, r.note, fmtDate(r.savedAt)]),
      ];
      downloadBlob(new Blob([toCsv(data)], { type: "text/csv;charset=utf-8" }), "helloqr-connections.csv");
    } else {
      const data = [
        ["Name", "Company or role", "Email", "Phone", "LinkedIn", "Note", "Shared on"],
        ...sharedRows.map((r) => [r.name, r.company, r.email, r.phone, hrefFor({ type: "linkedin", value: r.linkedin }) ?? "", r.note, fmtDate(r.createdAt)]),
      ];
      downloadBlob(new Blob([toCsv(data)], { type: "text/csv;charset=utf-8" }), "helloqr-shared-with-me.csv");
    }
  }

  async function removeSaved(row: Saved) {
    if (!window.confirm(`Remove ${row.displayName} from your connections?`)) {
      return;
    }
    try {
      await removeConnection(user.uid, row.username);
      setSaved((list) => list?.filter((r) => r.username !== row.username) ?? null);
    } catch {
      setError("Couldn't remove that connection.");
    }
  }

  async function removeShared(row: Shared) {
    if (!window.confirm(`Delete the details ${row.name} shared with you?`)) {
      return;
    }
    try {
      await deleteLead(username, row.id);
      setShared((list) => list?.filter((r) => r.id !== row.id) ?? null);
    } catch {
      setError("Couldn't delete that entry.");
    }
  }

  const rows = tab === "saved" ? savedRows : tab === "shared" ? sharedRows : recentRows;
  const loading = tab === "saved" ? saved === null : tab === "shared" ? shared === null : recent === null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Connections</h1>
          <p className="mt-1 text-muted">Only you can see these lists.</p>
        </div>
        <button type="button" className="btn btn-ghost btn-sm" onClick={exportCsv} disabled={!rows.length || tab === "recent" || tab === "requests"}>
          Export CSV
        </button>
      </div>

      <FindSomeone value={find} onChange={setFind} saved={saved ?? []} live={live} recent={recentAll} shared={shared ?? []} />

      {!searching && (
        <>
      <div className="flex max-w-full overflow-x-auto rounded-xl border border-line bg-surface-2 p-1 [scrollbar-width:none] sm:inline-flex [&::-webkit-scrollbar]:hidden" role="tablist" aria-label="Connection lists">
        {(
          [
            ["saved", "Saved by you", saved?.length],
            ["shared", "Shared with you", shared?.length],
            ["recent", "Recently opened", recent ? recentAll.length : undefined],
            ["requests", "Contact requests", pending],
          ] as const
        ).map(([id, label, count]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`shrink-0 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap transition ${tab === id ? "bg-surface text-ink shadow-sm" : "text-muted hover:text-ink"}`}
          >
            {label}
            {count !== undefined && <span className="ml-1.5 text-faint tabular-nums">{count}</span>}
          </button>
        ))}
      </div>

      {tab !== "requests" && (
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          className="field max-w-xs"
          placeholder={tab === "shared" ? "Search names, companies, notes…" : tab === "saved" ? "Search names, places, notes…" : "Search names, headlines…"}
          aria-label="Search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}

      {tab === "recent" && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-muted">
          <div>
            <p>{syncOn ? "Cards you opened, newest first. Kept in your account so your other devices show them too." : "Cards you opened on this device, newest first. Stored only in this browser."}</p>
            {syncOn !== null && (
              <button type="button" className="-my-1 py-2 font-medium text-ink underline-offset-2 hover:underline" disabled={syncBusy} onClick={() => toggleSync(!syncOn)}>
                {syncBusy ? "Working…" : syncOn ? "Stop syncing across my devices" : "Sync across my devices"}
              </button>
            )}
          </div>
          {recentAll.length > 0 && (
          <button
            type="button"
            className="-my-2 py-2 font-medium hover:text-ink"
            onClick={() => {
              if (window.confirm("Clear the list of cards opened on this device?")) {
                dropRecent(recentAll.map((r) => r.username));
              }
            }}
          >
            Clear list
          </button>
          )}
        </div>
      )}

      {tab === "requests" ? (
        <ContactRequestsPanel onPending={setPending} />
      ) : loading && !error ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="skeleton h-24" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <div className="panel p-8 text-center">
          <p className="font-medium text-ink">
            {search ? "No matches" : tab === "saved" ? "No saved connections yet" : tab === "shared" ? "Nobody has shared their details yet" : "No cards opened on this device yet"}
          </p>
          <p className="mx-auto mt-1 max-w-md text-sm text-muted">
            {search
              ? "Try another search."
              : tab === "saved"
                ? "Scan someone's HelloQR and tap “Save to my HelloQR”."
                : tab === "recent"
                  ? "Every HelloQR card you open on this device shows up here, so you can find someone later even if you forgot to save them."
                  : "When someone opens your card, they can tap “Share your details” to send you their name and contact. You can turn this off under Profile → Contact card."}
          </p>
        </div>
      ) : tab === "recent" ? (
        <div className="space-y-3">
          <ul className="grid gap-3 sm:grid-cols-2">
            {recentRows.map((r) => (
              <li key={r.username} className="panel p-4">
                <div className="flex gap-3">
                  <Avatar src={r.thumb} name={r.displayName} className="size-12 text-sm" />
                  <div className="min-w-0 flex-1">
                    <Link href={`/${r.username}`} target="_blank" className="block truncate font-medium text-ink hover:underline">
                      {r.displayName}
                    </Link>
                    {r.headline && <p className="truncate text-sm text-muted">{r.headline}</p>}
                    <p className="mt-1 text-xs text-faint">Opened {fmtDate(r.at)}</p>
                  </div>
                  <button type="button" onClick={() => dropRecent([r.username])} className="-m-2 self-start p-2 text-sm text-faint hover:text-danger" aria-label={`Remove ${r.displayName} from this list`}>
                    ×
                  </button>
                </div>
                {picked === r.username ? (
                  <form
                    className="mt-3 space-y-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveRecent(r);
                    }}
                  >
                    <input className="field" maxLength={80} value={metAt} placeholder="Met at (optional)" aria-label="Met at" onChange={(e) => setMetAt(e.target.value)} />
                    <textarea className="field min-h-16" maxLength={300} value={pickedNote} placeholder="Note (optional)" aria-label="Note" onChange={(e) => setPickedNote(e.target.value)} />
                    <div className="flex gap-2">
                      <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
                        {busy ? "Saving…" : "Save"}
                      </button>
                      <button type="button" className="btn btn-ghost btn-sm" onClick={() => pick(null)}>
                        Cancel
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className="mt-3 flex gap-2">
                    <Link href={`/${r.username}`} target="_blank" className="btn btn-ghost btn-sm">
                      Open card
                    </Link>
                    <button type="button" className="btn btn-ghost btn-sm" onClick={() => pick(r)}>
                      Save with a note
                    </button>
                  </div>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : tab === "saved" ? (
        <ul className="grid gap-3 sm:grid-cols-2">
          {savedRows.map((r) => (
            <SavedCard
              key={r.username}
              row={r}
              live={live[r.username]}
              uid={user.uid}
              myName={profile.displayName}
              myUsername={username}
              onRemove={() => removeSaved(r)}
            />
          ))}
        </ul>
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {sharedRows.map((r) => {
            const linkedin = r.linkedin ? hrefFor({ type: "linkedin", value: r.linkedin }) : null;
            return (
              <li key={r.id} className="panel flex gap-3 p-4">
                <Avatar name={r.name} className="size-12 text-sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-ink">{r.name}</p>
                  {r.company && <p className="truncate text-sm text-muted">{r.company}</p>}
                  <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-sm">
                    {r.email && (
                      <a href={`mailto:${r.email}`} className="truncate text-ink underline-offset-2 hover:underline">
                        {r.email}
                      </a>
                    )}
                    {r.phone && (
                      <a href={`tel:${r.phone.replace(/[^\d+]/g, "")}`} className="text-ink underline-offset-2 hover:underline">
                        {r.phone}
                      </a>
                    )}
                    {linkedin && (
                      <a href={linkedin} target="_blank" rel="noopener noreferrer" className="text-ink underline-offset-2 hover:underline">
                        LinkedIn
                      </a>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-faint">Shared {fmtDate(r.createdAt)}</p>
                  {r.note && <p className="mt-2 rounded-lg bg-surface-2 p-2 text-sm whitespace-pre-line text-text">{r.note}</p>}
                  <button
                    type="button"
                    className="mt-2 text-xs font-medium text-muted hover:text-ink"
                    onClick={() =>
                      downloadBlob(new Blob([buildLeadVCard(r)], { type: "text/vcard;charset=utf-8" }), `${r.name.replace(/[^\w-]+/g, "-") || "contact"}.vcf`)
                    }
                  >
                    Save to phone contacts
                  </button>
                </div>
                <button type="button" onClick={() => removeShared(r)} className="-m-2 self-start p-2 text-sm text-faint hover:text-danger" aria-label={`Delete ${r.name}`}>
                  ×
                </button>
              </li>
            );
          })}
        </ul>
      )}
        </>
      )}
    </div>
  );
}
