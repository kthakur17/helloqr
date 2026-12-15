import assert from "node:assert/strict";
import { test } from "node:test";
import { editDistance, findPeople, parseQuery, type PersonItem } from "../src/lib/memorySearch.ts";

const NOW = new Date(2026, 11, 15).getTime(); // 15 Dec 2026
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d).getTime();
const person = (over: Partial<PersonItem>): PersonItem => ({
  id: "x",
  kind: "saved",
  name: "",
  headline: "",
  metAt: "",
  note: "",
  username: "",
  at: at(2026, 11, 20),
  ...over,
});

const rahul = person({
  id: "rahul",
  name: "Rahul Verma",
  headline: "Salesforce Developer",
  metAt: "Indore Tech Meetup",
  note: "AI automation pilot",
  at: at(2026, 11, 20),
});
const meera = person({ id: "meera", name: "Meera Iyer", headline: "Product Manager", metAt: "Indore Startup Day", at: at(2026, 9, 5) });
const dev = person({ id: "dev", name: "Dev Patel", headline: "Salesforce Architect", metAt: "Pune Summit", at: at(2026, 11, 3) });

test("parseQuery: months, years and relative words become a date test, filler words are dropped", () => {
  const q = parseQuery("the guy I met at Salesforce event in November 2026", NOW);
  assert.deepEqual(q.terms, ["salesforce"]);
  assert.ok(q.when?.(at(2026, 11, 9)));
  assert.ok(!q.when?.(at(2026, 10, 9)));
  assert.ok(!q.when?.(at(2025, 11, 9)));
  assert.ok(parseQuery("last month", NOW).when?.(at(2026, 11, 9)));
  assert.ok(!parseQuery("last month", NOW).when?.(at(2026, 12, 9)));
  assert.ok(parseQuery("yesterday", NOW).when?.(NOW - 3 * 3_600_000));
});

test("findPeople: more matching words rank higher, and the date adds a boost", () => {
  const hits = findPeople([meera, dev, rahul], "Salesforce Indore November", NOW);
  assert.deepEqual(
    hits.map((h) => h.item.id),
    ["rahul", "dev", "meera"],
  );
  assert.ok(hits[0].why.includes("Date") && hits[0].why.includes("Met at"));
});

test("findPeople: a date alone filters, nothing matching returns nothing", () => {
  assert.deepEqual(
    findPeople([meera, dev, rahul], "last month", NOW)
      .map((h) => h.item.id)
      .sort(),
    ["dev", "rahul"],
  );
  assert.deepEqual(findPeople([meera, dev, rahul], "kubernetes", NOW), []);
  assert.deepEqual(findPeople([meera], "   ", NOW), []);
});

test("findPeople: forgives a typo and matches the start of a word", () => {
  assert.equal(editDistance("salesfroce", "salesforce"), 1);
  assert.deepEqual(
    findPeople([meera, rahul], "salesfroce", NOW).map((h) => h.item.id),
    ["rahul"],
  );
  assert.deepEqual(
    findPeople([meera, rahul], "auto", NOW).map((h) => h.item.id),
    ["rahul"],
  );
});
