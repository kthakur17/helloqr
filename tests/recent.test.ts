import assert from "node:assert/strict";
import { test } from "node:test";
import { addRecent, mergeRecent, parseRecent, RECENT_MAX, type RecentCard } from "../src/lib/recent.ts";

const card = (username: string, at: number): RecentCard => ({ username, displayName: username, headline: "", thumb: "", at });

test("addRecent: newest first, one entry per card", () => {
  const list = addRecent(addRecent([], card("asha", 1)), card("ravi", 2));
  assert.deepEqual(list.map((c) => c.username), ["ravi", "asha"]);
  const again = addRecent(list, card("asha", 3));
  assert.deepEqual(again.map((c) => c.username), ["asha", "ravi"]);
  assert.equal(again[0].at, 3);
});

test("addRecent: keeps only the newest RECENT_MAX cards", () => {
  let list: RecentCard[] = [];
  for (let i = 0; i < RECENT_MAX + 5; i++) {
    list = addRecent(list, card(`user${i}`, i));
  }
  assert.equal(list.length, RECENT_MAX);
  assert.equal(list[0].username, `user${RECENT_MAX + 4}`);
});

test("parseRecent: tolerates empty, broken and wrongly shaped storage", () => {
  assert.deepEqual(parseRecent(null), []);
  assert.deepEqual(parseRecent("{not json"), []);
  assert.deepEqual(parseRecent('{"a":1}'), []);
  assert.deepEqual(parseRecent(JSON.stringify([card("asha", 1), { username: 5 }, null])), [card("asha", 1)]);
});

test("mergeRecent: pulls cards from other devices and uploads new local ones", () => {
  const local = [card("new-here", 50), card("both", 20)];
  const remote = [card("from-phone", 40), card("both", 30)];
  const { merged, upload, drop } = mergeRecent(local, remote, 10);
  assert.deepEqual(merged.map((c) => c.username), ["new-here", "from-phone", "both"]);
  assert.equal(merged.find((c) => c.username === "both")?.at, 30);
  assert.deepEqual(upload.map((c) => c.username), ["new-here"]);
  assert.deepEqual(drop, []);
});

test("mergeRecent: a card removed on another device does not come back", () => {
  // "gone" was synced before (at <= lastSyncAt) and is missing on the server, so it was deleted elsewhere.
  const { merged, upload } = mergeRecent([card("gone", 5), card("fresh", 90)], [], 50);
  assert.deepEqual(merged.map((c) => c.username), ["fresh"]);
  assert.deepEqual(upload.map((c) => c.username), ["fresh"]);
});

test("mergeRecent: reopening a card after the last sync uploads the newer time", () => {
  const { merged, upload } = mergeRecent([card("a", 80)], [card("a", 30)], 50);
  assert.equal(merged[0].at, 80);
  assert.deepEqual(upload.map((c) => c.username), ["a"]);
});

test("mergeRecent: the first sync uploads everything and trims to the cap", () => {
  const local = Array.from({ length: RECENT_MAX + 3 }, (_, i) => card(`u${i}`, i + 1));
  const remote = [card("old-remote", 0)];
  const { merged, upload, drop } = mergeRecent(local, remote, 0);
  assert.equal(merged.length, RECENT_MAX);
  assert.equal(upload.length, RECENT_MAX);
  assert.deepEqual(drop, ["old-remote"]);
});
