"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ContactReveal } from "@/components/ContactReveal";
import type { ContactContext } from "@/lib/contactFlow";
import type { ContactDetails } from "@/lib/types";

type State =
  | { kind: "idle" }
  | { kind: "loading" }
  | { kind: "form"; ctx: Extract<ContactContext, { self: false }> }
  | { kind: "pending" }
  | { kind: "declined" }
  | { kind: "granted"; details: ContactDetails }
  | { kind: "self" }
  | { kind: "error"; message: string };

/** Shown on a card whose owner approves each person before sharing email and phone. */
export function RequestContact({ username, firstName }: { username: string; firstName: string }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const [name, setName] = useState("");
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const autoStarted = useRef(false);
  const router = useRouter();

  async function start() {
    setState({ kind: "loading" });
    try {
      const flow = await import("@/lib/contactFlow");
      const ctx = await flow.loadContactContext(username);
      if (!ctx) {
        router.push(`/login?next=${encodeURIComponent(`/${username}?request=1`)}`);
        return;
      }
      if (ctx.self) {
        setState({ kind: "self" });
        return;
      }
      if (ctx.access.state === "granted") {
        setState({ kind: "granted", details: ctx.access.details });
      } else if (ctx.access.state === "pending" || ctx.access.state === "declined") {
        setState({ kind: ctx.access.state });
      } else {
        setName(ctx.name);
        setState({ kind: "form", ctx });
      }
    } catch (error) {
      setState({ kind: "error", message: error instanceof Error ? error.message : "Something went wrong." });
    }
  }

  useEffect(() => {
    // Back from the sign-in page with ?request=1: carry on where the visitor left off.
    const params = new URLSearchParams(window.location.search);
    if (params.get("request") === "1" && !autoStarted.current) {
      autoStarted.current = true;
      params.delete("request");
      const qs = params.toString();
      window.history.replaceState(null, "", `${window.location.pathname}${qs ? `?${qs}` : ""}`);
      void start();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- run once on arrival
  }, []);

  async function send(ctx: Extract<ContactContext, { self: false }>) {
    if (!name.trim()) {
      setState({ kind: "error", message: "Add your name so they know who is asking." });
      return;
    }
    setSending(true);
    try {
      const flow = await import("@/lib/contactFlow");
      await flow.sendContactRequest(username, ctx, name, message);
      setState({ kind: "pending" });
    } catch {
      setState({ kind: "error", message: "Couldn't send the request. Please try again." });
    } finally {
      setSending(false);
    }
  }

  return (
    <div>
      {(state.kind === "idle" || state.kind === "loading") && (
        <button
          type="button"
          onClick={start}
          disabled={state.kind === "loading"}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-line p-3 text-sm font-medium text-ink transition-colors hover:bg-surface-2"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true">
            <rect x="5" y="11" width="14" height="9" rx="2" />
            <path d="M8 11V8a4 4 0 0 1 8 0v3" strokeLinecap="round" />
          </svg>
          {state.kind === "loading" ? "Checking…" : `Request ${firstName}'s email and phone`}
        </button>
      )}

      {state.kind === "form" && (
        <form
          className="rounded-xl border border-line-soft bg-surface p-4"
          onSubmit={(e) => {
            e.preventDefault();
            void send(state.ctx);
          }}
        >
          <p className="font-medium text-ink">Ask {firstName} to share their email and phone</p>
          <p className="mt-1 text-xs text-muted">{firstName} sees your name and this message, and decides. You&apos;ll find the answer under Connections.</p>
          <label className="label mt-3" htmlFor="rq-name">
            Your name
          </label>
          <input id="rq-name" className="field" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          <label className="label mt-3" htmlFor="rq-msg">
            Message (optional)
          </label>
          <textarea
            id="rq-msg"
            className="field min-h-16"
            maxLength={200}
            value={message}
            placeholder="We met at the Bangalore Tech Summit."
            onChange={(e) => setMessage(e.target.value)}
          />
          <div className="mt-3 flex gap-2">
            <button type="submit" className="btn btn-primary btn-sm" disabled={sending}>
              {sending ? "Sending…" : "Send request"}
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setState({ kind: "idle" })}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {state.kind === "pending" && (
        <p className="rounded-xl bg-surface-2 p-3 text-center text-sm text-muted">
          Request sent. {firstName} will see it next time they open HelloQR. Check{" "}
          <Link href="/dashboard/connections" className="font-medium text-ink underline">
            Connections
          </Link>{" "}
          later.
        </p>
      )}

      {state.kind === "declined" && <p className="rounded-xl bg-surface-2 p-3 text-center text-sm text-muted">{firstName} hasn&apos;t shared their details with you.</p>}

      {state.kind === "granted" && (
        <div className="rounded-xl border border-line-soft bg-surface p-4">
          <p className="mb-2 text-xs font-medium text-muted">{firstName} shared these with you</p>
          <ContactReveal username={username} details={state.details} />
        </div>
      )}

      {state.kind === "self" && <p className="rounded-xl bg-surface-2 p-3 text-center text-sm text-muted">This is your card. People who ask for your details appear under Connections.</p>}

      {state.kind === "error" && (
        <p role="alert" className="rounded-xl bg-danger-soft p-3 text-center text-sm font-medium text-danger">
          {state.message}{" "}
          <button type="button" className="underline" onClick={() => setState({ kind: "idle" })}>
            Try again
          </button>
        </p>
      )}
    </div>
  );
}
