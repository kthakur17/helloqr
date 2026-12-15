import assert from "node:assert/strict";
import { test } from "node:test";
import { addRecent, parseRecent, RECENT_MAX, type RecentCard } from "../src/lib/recent.ts";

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
