import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getCountFromServer,
  getDocs,
  orderBy,
  query,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import type { RecentCard } from "@/lib/recent";
import type { Connection, ContactDetails, ContactGrant, ContactRequest, EventDoc, JoinedEvent, Lead, Profile } from "@/lib/types";

export async function getMyUsername(uid: string): Promise<string | null> {
  const snap = await getDoc(doc(db(), "users", uid));
  return snap.exists() ? (snap.data().username as string) : null;
}

export async function getProfile(username: string): Promise<Profile | null> {
  const snap = await getDoc(doc(db(), "profiles", username));
  return snap.exists() ? (snap.data() as Profile) : null;
}

/** Taken by a live card, or retired when its owner deleted their account. */
export async function isUsernameTaken(username: string): Promise<boolean> {
  const [profile, retired] = await Promise.all([getDoc(doc(db(), "profiles", username)), getDoc(doc(db(), "retired", username))]);
  return profile.exists() || retired.exists();
}

/** Claims the username and creates the profile in one batch; the rules allow one per account. */
export async function claimUsername(uid: string, username: string, profile: Profile): Promise<void> {
  const batch = writeBatch(db());
  batch.set(doc(db(), "profiles", username), profile);
  batch.set(doc(db(), "users", uid), { username, createdAt: Date.now() });
  await batch.commit();
}

export async function saveProfile(username: string, profile: Profile): Promise<void> {
  // Firestore rejects undefined values; optional fields an older card never set are simply left out.
  const data = Object.fromEntries(Object.entries({ ...profile, updatedAt: Date.now() }).filter(([, v]) => v !== undefined));
  await setDoc(doc(db(), "profiles", username), data);
}

/** The private email and phone of the signed-in owner's own card; empty when none are stored. */
export async function getMyContact(username: string): Promise<ContactDetails> {
  const snap = await getDoc(doc(db(), "profiles", username, "contact", "main"));
  const d = snap.data() as Partial<ContactDetails> | undefined;
  return { email: d?.email ?? "", phone: d?.phone ?? "" };
}

/**
 * Saves the card and its contact details together. Approval mode moves email and phone into the private
 * document and blanks them on the public one; public mode puts them back and removes the private copy.
 */
export async function saveProfileAndContact(username: string, profile: Profile): Promise<Profile> {
  const approval = profile.contactMode === "approval";
  const saved: Profile = {
    ...profile,
    contactEmail: approval ? "" : profile.contactEmail,
    contactPhone: approval ? "" : profile.contactPhone,
    updatedAt: Date.now(),
  };
  const data = Object.fromEntries(Object.entries(saved).filter(([, v]) => v !== undefined));
  const batch = writeBatch(db());
  const contactRef = doc(db(), "profiles", username, "contact", "main");
  if (approval) {
    batch.set(contactRef, { email: profile.contactEmail, phone: profile.contactPhone });
  } else {
    batch.delete(contactRef);
  }
  batch.set(doc(db(), "profiles", username), data);
  await batch.commit();
  return saved;
}

export async function getCounters(username: string): Promise<Record<string, number>> {
  const snap = await getDocs(collection(db(), "profiles", username, "counters"));
  const out: Record<string, number> = {};
  snap.forEach((d) => {
    out[d.id] = (d.data().n as number) ?? 0;
  });
  return out;
}

// ---------- events (feature removed) ----------
// Events are no longer offered. These two reads remain so data export and account deletion
// still cover any event data created while the feature existed.

export async function listMyEvents(uid: string): Promise<(EventDoc & { id: string })[]> {
  const snap = await getDocs(query(collection(db(), "events"), where("organiserUid", "==", uid), orderBy("date", "desc")));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as EventDoc) }));
}

export async function listJoined(uid: string): Promise<(JoinedEvent & { id: string })[]> {
  const snap = await getDocs(query(collection(db(), "users", uid, "joined"), orderBy("joinedAt", "desc")));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as JoinedEvent) }));
}

// ---------- details visitors shared with you ----------

export async function listLeads(username: string): Promise<(Lead & { id: string })[]> {
  const snap = await getDocs(query(collection(db(), "profiles", username, "leads"), orderBy("createdAt", "desc")));
  return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Lead) }));
}

export async function countLeads(username: string): Promise<number> {
  return (await getCountFromServer(collection(db(), "profiles", username, "leads"))).data().count;
}

export async function deleteLead(username: string, id: string) {
  await deleteDoc(doc(db(), "profiles", username, "leads", id));
}

// ---------- connections ----------

export async function getConnection(uid: string, username: string): Promise<Connection | null> {
  const snap = await getDoc(doc(db(), "users", uid, "connections", username));
  return snap.exists() ? (snap.data() as Connection) : null;
}

/** `savedAt` defaults to now; pass the original time when updating an existing connection. */
export async function saveConnection(uid: string, username: string, connection: Omit<Connection, "savedAt"> & { savedAt?: number }) {
  const data: Connection = { ...connection, savedAt: connection.savedAt ?? Date.now() };
  await setDoc(doc(db(), "users", uid, "connections", username), data);
}

export async function countConnections(uid: string): Promise<number> {
  return (await getCountFromServer(collection(db(), "users", uid, "connections"))).data().count;
}

export async function removeConnection(uid: string, username: string) {
  await deleteDoc(doc(db(), "users", uid, "connections", username));
}

export async function listConnections(uid: string): Promise<(Connection & { username: string })[]> {
  const snap = await getDocs(query(collection(db(), "users", uid, "connections"), orderBy("savedAt", "desc")));
  return snap.docs.map((d) => ({ username: d.id, ...(d.data() as Connection) }));
}

// ---------- contact requests (approval mode) ----------

export type ContactAccess =
  | { state: "none" }
  | { state: "pending" }
  | { state: "declined" }
  | { state: "granted"; details: ContactDetails };

/** What the signed-in visitor may see of someone's email and phone right now. */
export async function getContactAccess(username: string, uid: string): Promise<ContactAccess> {
  const grant = await getDoc(doc(db(), "profiles", username, "grants", uid));
  if (grant.exists()) {
    const contact = await getDoc(doc(db(), "profiles", username, "contact", "main"));
    const d = contact.data() as Partial<ContactDetails> | undefined;
    return { state: "granted", details: { email: d?.email ?? "", phone: d?.phone ?? "" } };
  }
  const request = await getDoc(doc(db(), "profiles", username, "requests", uid));
  if (!request.exists()) {
    return { state: "none" };
  }
  return { state: (request.data() as ContactRequest).status === "declined" ? "declined" : "pending" };
}

export async function requestContact(username: string, uid: string, name: string, myUsername: string | null, message: string) {
  const request: ContactRequest = {
    name: name.trim().slice(0, 60),
    username: myUsername ?? "",
    message: message.trim().slice(0, 200),
    status: "pending",
    createdAt: Date.now(),
  };
  await setDoc(doc(db(), "profiles", username, "requests", uid), request);
}

export async function listContactRequests(username: string): Promise<(ContactRequest & { uid: string })[]> {
  const snap = await getDocs(query(collection(db(), "profiles", username, "requests"), orderBy("createdAt", "desc")));
  return snap.docs.map((d) => ({ uid: d.id, ...(d.data() as ContactRequest) }));
}

export async function listContactGrants(username: string): Promise<(ContactGrant & { uid: string })[]> {
  const snap = await getDocs(query(collection(db(), "profiles", username, "grants"), orderBy("grantedAt", "desc")));
  return snap.docs.map((d) => ({ uid: d.id, ...(d.data() as ContactGrant) }));
}

export async function approveContactRequest(username: string, request: ContactRequest & { uid: string }) {
  const batch = writeBatch(db());
  const grant: ContactGrant = { name: request.name, username: request.username, grantedAt: Date.now() };
  batch.set(doc(db(), "profiles", username, "grants", request.uid), grant);
  batch.delete(doc(db(), "profiles", username, "requests", request.uid));
  await batch.commit();
}

export async function declineContactRequest(username: string, uid: string) {
  await updateDoc(doc(db(), "profiles", username, "requests", uid), { status: "declined" });
}

/** Removes a pending or declined request; for a declined one this lets that person ask again. */
export async function deleteContactRequest(username: string, uid: string) {
  await deleteDoc(doc(db(), "profiles", username, "requests", uid));
}

export async function revokeContactGrant(username: string, uid: string) {
  await deleteDoc(doc(db(), "profiles", username, "grants", uid));
}

// ---------- synced "recently opened" (opt-in) ----------

export async function getSyncPref(uid: string): Promise<boolean> {
  const snap = await getDoc(doc(db(), "users", uid, "prefs", "sync"));
  return snap.exists() && snap.data().on === true;
}

export async function setSyncPref(uid: string, on: boolean) {
  const ref = doc(db(), "users", uid, "prefs", "sync");
  if (on) {
    await setDoc(ref, { on: true, at: Date.now() });
  } else {
    await deleteDoc(ref);
  }
}

export async function listSeen(uid: string): Promise<RecentCard[]> {
  const snap = await getDocs(collection(db(), "users", uid, "seen"));
  return snap.docs.map((d) => ({ username: d.id, ...(d.data() as Omit<RecentCard, "username">) }));
}

async function inChunks(uid: string, items: string[], apply: (batch: ReturnType<typeof writeBatch>, item: string) => void) {
  for (let i = 0; i < items.length; i += 400) {
    const batch = writeBatch(db());
    items.slice(i, i + 400).forEach((item) => apply(batch, item));
    await batch.commit();
  }
}

export async function putSeen(uid: string, cards: RecentCard[]) {
  const byName = new Map(cards.map((c) => [c.username, c]));
  await inChunks(uid, [...byName.keys()], (batch, username) => {
    const c = byName.get(username)!;
    batch.set(doc(db(), "users", uid, "seen", username), { displayName: c.displayName, headline: c.headline, thumb: c.thumb, at: c.at });
  });
}

export async function deleteSeen(uid: string, usernames: string[]) {
  await inChunks(uid, usernames, (batch, username) => batch.delete(doc(db(), "users", uid, "seen", username)));
}
