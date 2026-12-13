// Homepage rotation (Ahmed 2026-12-13): first products renew daily /
// per visit, category-balanced, deterministic per seed.
import { test } from "node:test";
import assert from "node:assert/strict";
import { cairoDayKey, rotatingSelection, seededShuffle } from "../src/domain/rotation/rotation.ts";

const catalog = [];
for (const cat of ["screens", "speakers", "chargers", "cables", "earbuds"]) {
  for (let i = 0; i < 40; i++) catalog.push({ slug: `${cat}-${i}`, category: cat, featured: i === 0 });
}

test("same seed = same selection (stable within a visit)", () => {
  const a = rotatingSelection(catalog, 8, "2026-12-13:v1:featured");
  const b = rotatingSelection(catalog, 8, "2026-12-13:v1:featured");
  assert.deepEqual(a.map((p) => p.slug), b.map((p) => p.slug));
});

test("new day / new visit = different front products", () => {
  const day1 = rotatingSelection(catalog, 8, "2026-12-13:v1:featured").map((p) => p.slug);
  const day2 = rotatingSelection(catalog, 8, "2026-12-14:v1:featured").map((p) => p.slug);
  const visit2 = rotatingSelection(catalog, 8, "2026-12-13:v2:featured").map((p) => p.slug);
  assert.notDeepEqual(day1, day2);
  assert.notDeepEqual(day1, visit2);
});

test("category-balanced: no single category fills the front row", () => {
  for (const seed of ["a", "b", "c", "2026-12-13:v7"]) {
    const picked = rotatingSelection(catalog, 8, seed);
    assert.equal(picked.length, 8);
    assert.equal(new Set(picked.map((p) => p.slug)).size, 8);
    const perCat = {};
    for (const p of picked) perCat[p.category] = (perCat[p.category] ?? 0) + 1;
    assert.ok(Math.max(...Object.values(perCat)) <= 2, JSON.stringify(perCat));
    assert.ok(Object.keys(perCat).length >= 4);
  }
});

test("over many days the whole catalog gets front time", () => {
  const seen = new Set();
  for (let d = 1; d <= 60; d++) {
    for (const p of rotatingSelection(catalog, 8, `day-${d}:v1`)) seen.add(p.slug);
  }
  assert.ok(seen.size > 100, `only ${seen.size} distinct products surfaced`);
});

test("edge cases: empty, zero, fewer than count", () => {
  assert.deepEqual(rotatingSelection([], 8, "x"), []);
  assert.deepEqual(rotatingSelection(catalog, 0, "x"), []);
  assert.equal(rotatingSelection(catalog.slice(0, 3), 8, "x").length, 3);
});

test("cairo day key flips on Cairo midnight", () => {
  assert.equal(cairoDayKey(new Date("2026-12-13T21:30:00Z")), "2026-12-13");
  assert.equal(cairoDayKey(new Date("2026-12-13T22:30:00Z")), "2026-12-14");
});

test("seeded shuffle is a permutation", () => {
  const out = seededShuffle([1, 2, 3, 4, 5], "s");
  assert.deepEqual([...out].sort(), [1, 2, 3, 4, 5]);
});
