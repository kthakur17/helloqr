// Loaded only on a device where the signed-in owner turned sync on, so ordinary card visits never load Firebase.
import { waitForUser } from "@/lib/connectFlow";
import { putSeen } from "@/lib/data";
import type { RecentCard } from "@/lib/recent";

/** Sends one just-opened card to the synced list; quietly does nothing when nobody is signed in. */
export async function uploadOpened(card: RecentCard) {
  const user = await waitForUser();
  if (user) {
    await putSeen(user.uid, [card]);
  }
}
