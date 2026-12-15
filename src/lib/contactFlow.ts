// Loaded only when a visitor taps "Request contact details", so the public card stays free of the Firebase SDK.
import { waitForUser } from "@/lib/connectFlow";
import { getContactAccess, getMyUsername, getProfile, requestContact, type ContactAccess } from "@/lib/data";
import type { ContactDetails } from "@/lib/types";
import { buildVCard } from "@/lib/vcard";

export type ContactContext = { self: true } | { self: false; uid: string; name: string; myUsername: string | null; access: ContactAccess };

/** Null when nobody is signed in. */
export async function loadContactContext(username: string): Promise<ContactContext | null> {
  const user = await waitForUser();
  if (!user) {
    return null;
  }
  const myUsername = await getMyUsername(user.uid);
  if (myUsername === username) {
    return { self: true };
  }
  const access = await getContactAccess(username, user.uid);
  return { self: false, uid: user.uid, name: user.displayName ?? "", myUsername, access };
}

export async function sendContactRequest(username: string, ctx: { uid: string; myUsername: string | null }, name: string, message: string) {
  await requestContact(username, ctx.uid, name, ctx.myUsername, message);
}

/** Downloads a contact file built from the card as it is right now plus the details this person may see. */
export async function saveToPhone(username: string, details: ContactDetails) {
  const profile = await getProfile(username);
  if (!profile) {
    throw new Error("This card is no longer available.");
  }
  const text = buildVCard({ ...profile, contactEmail: details.email, contactPhone: details.phone }, `${window.location.origin}/${username}`);
  const url = URL.createObjectURL(new Blob([text], { type: "text/vcard;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${username}.vcf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
