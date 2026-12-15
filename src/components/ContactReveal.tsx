"use client";

import { useState } from "react";
import type { ContactDetails } from "@/lib/types";

/** Email and phone someone shared with you, with a button to put them in your phone. */
export function ContactReveal({ username, details }: { username: string; details: ContactDetails }) {
  const [error, setError] = useState("");
  const phoneHref = details.phone.replace(/[^\d+]/g, "");

  if (!details.email && !details.phone) {
    return <p className="text-sm text-muted">They haven&apos;t added an email or phone yet.</p>;
  }

  async function save() {
    setError("");
    try {
      const flow = await import("@/lib/contactFlow");
      await flow.saveToPhone(username, details);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't make the contact file.");
    }
  }

  return (
    <div className="space-y-1.5 text-sm">
      {details.email && (
        <p>
          <a href={`mailto:${details.email}`} className="font-medium text-ink underline-offset-2 hover:underline">
            {details.email}
          </a>
        </p>
      )}
      {details.phone && (
        <p>
          <a href={`tel:${phoneHref}`} className="font-medium text-ink underline-offset-2 hover:underline">
            {details.phone}
          </a>
        </p>
      )}
      <button type="button" className="text-xs font-medium text-muted hover:text-ink" onClick={save}>
        Save to phone contacts
      </button>
      {error && (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
