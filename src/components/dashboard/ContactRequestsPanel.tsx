"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAccount } from "@/components/dashboard/DashboardShell";
import {
  approveContactRequest,
  declineContactRequest,
  deleteContactRequest,
  listContactGrants,
  listContactRequests,
  revokeContactGrant,
} from "@/lib/data";
import type { ContactGrant, ContactRequest } from "@/lib/types";

type Req = ContactRequest & { uid: string };
type Grant = ContactGrant & { uid: string };

const fmtDate = (ms: number) => new Date(ms).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

function Who({ name, username, at, label }: { name: string; username: string; at: number; label: string }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="truncate font-medium text-ink">
        {username ? (
          <Link href={`/${username}`} target="_blank" className="hover:underline">
            {name}
          </Link>
        ) : (
          name
        )}
      </p>
      <p className="text-xs text-faint">
        {label} {fmtDate(at)}
        {username ? ` · helloqr.vercel.app/${username}` : ""}
      </p>
    </div>
  );
}

/** The owner's side of approve-to-reveal: who asked, who may see the details, and the way to take access back. */
export function ContactRequestsPanel({ onPending }: { onPending: (n: number) => void }) {
  const { username, profile } = useAccount();
  const [requests, setRequests] = useState<Req[] | null>(null);
  const [grants, setGrants] = useState<Grant[] | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const reload = useCallback(async () => {
    try {
      const [r, g] = await Promise.all([listContactRequests(username), listContactGrants(username)]);
      setRequests(r);
      setGrants(g);
      onPending(r.filter((x) => x.status === "pending").length);
    } catch {
      setError("Couldn't load contact requests.");
    }
  }, [username, onPending]);

  useEffect(() => {
    void Promise.resolve().then(reload);
  }, [reload]);

  async function act(uid: string, work: () => Promise<void>, failure: string) {
    setBusy(uid);
    setError("");
    try {
      await work();
      await reload();
    } catch {
      setError(failure);
    } finally {
      setBusy("");
    }
  }

  const pending = (requests ?? []).filter((r) => r.status === "pending");
  const declined = (requests ?? []).filter((r) => r.status === "declined");

  if (requests === null || grants === null) {
    return error ? (
      <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm font-medium text-danger">
        {error}
      </p>
    ) : (
      <div className="skeleton h-24" />
    );
  }

  return (
    <div className="space-y-6">
      {profile.contactMode !== "approval" && (
        <p className="rounded-xl bg-surface-2 p-3 text-sm text-muted">
          Your card shows your email and phone to everyone, so nobody needs to ask.{" "}
          <Link href="/dashboard/profile" className="font-medium text-ink underline">
            Switch to “Approve each person”
          </Link>{" "}
          to use requests.
        </p>
      )}

      {error && (
        <p role="alert" className="rounded-xl bg-danger-soft p-3 text-sm font-medium text-danger">
          {error}
        </p>
      )}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">Waiting for you · {pending.length}</h2>
        {pending.length === 0 ? (
          <p className="text-sm text-muted">No open requests.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {pending.map((r) => (
              <li key={r.uid} className="panel p-4">
                <Who name={r.name} username={r.username} at={r.createdAt} label="Asked" />
                {r.message && <p className="mt-2 rounded-lg bg-surface-2 p-2 text-sm whitespace-pre-line text-text">{r.message}</p>}
                <div className="mt-3 flex gap-2">
                  <button type="button" className="btn btn-primary btn-sm" disabled={busy === r.uid} onClick={() => act(r.uid, () => approveContactRequest(username, r), "Couldn't approve that request.")}>
                    Approve
                  </button>
                  <button type="button" className="btn btn-ghost btn-sm" disabled={busy === r.uid} onClick={() => act(r.uid, () => declineContactRequest(username, r.uid), "Couldn't decline that request.")}>
                    Decline
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-ink">Can see your details · {grants.length}</h2>
        {grants.length === 0 ? (
          <p className="text-sm text-muted">Nobody yet.</p>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {grants.map((g) => (
              <li key={g.uid} className="panel flex items-center gap-3 p-4">
                <Who name={g.name} username={g.username} at={g.grantedAt} label="Approved" />
                <button
                  type="button"
                  className="text-sm font-medium text-muted hover:text-danger"
                  disabled={busy === g.uid}
                  onClick={() => {
                    if (window.confirm(`Stop ${g.name} from seeing your email and phone? They keep anything they already copied.`)) {
                      void act(g.uid, () => revokeContactGrant(username, g.uid), "Couldn't take access back.");
                    }
                  }}
                >
                  Take back
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {declined.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold text-ink">Declined · {declined.length}</h2>
          <p className="text-xs text-muted">These people can&apos;t ask again. Remove one to let them ask again.</p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {declined.map((r) => (
              <li key={r.uid} className="panel flex items-center gap-3 p-4">
                <Who name={r.name} username={r.username} at={r.createdAt} label="Asked" />
                <button type="button" className="text-sm font-medium text-muted hover:text-ink" disabled={busy === r.uid} onClick={() => act(r.uid, () => deleteContactRequest(username, r.uid), "Couldn't remove that request.")}>
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
