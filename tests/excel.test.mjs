// Phase 1g — Excel Centre validation battery.
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCsv, toCsv, validateImportRows } from "../src/features/admin/excel/csv.ts";

const cats = new Set(["chargers", "cables"]);
const header = "sku,name,name_ar,category_slug,brand,base_price,wholesale_price,min_wholesale_qty,status,initial_stock";

test("parseCsv handles quotes, commas inside quotes and CRLF", () => {
  const rows = parseCsv('a,b\r\n"x, y","he said ""hi"""\r\n1,2');
  assert.deepEqual(rows, [["a", "b"], ["x, y", 'he said "hi"'], ["1", "2"]]);
});

test("toCsv escapes and round-trips through parseCsv", () => {
  const csv = toCsv(["a", "b"], [["x,y", 'q"z'], [1, null]]);
  assert.deepEqual(parseCsv(csv), [["a", "b"], ["x,y", 'q"z'], ["1", ""]]);
});

test("valid row passes with parsed data", () => {
  const rows = parseCsv(`${header}\nNEW-1,Charger,,chargers,VoltLine,100,80,10,ACTIVE,25`);
  const [r] = validateImportRows(rows, new Set(), cats);
  assert.equal(r.ok, true);
  assert.equal(r.data.base_price, "100");
  assert.equal(r.data.initial_stock, "25");
});

test("duplicate SKU in file: first passes, second rejected", () => {
  const rows = parseCsv(`${header}\nDUP-1,A,,chargers,,100,80,10,DRAFT,0\nDUP-1,B,,cables,,50,40,5,DRAFT,0`);
  const res = validateImportRows(rows, new Set(), cats);
  assert.equal(res[0].ok, true);
  assert.equal(res[1].ok, false); assert.equal(res[1].reason, "duplicate_sku_in_file");
});

test("existing SKU is rejected, never overwritten", () => {
  const rows = parseCsv(`${header}\nOLD-1,A,,chargers,,100,80,10,DRAFT,0`);
  const [r] = validateImportRows(rows, new Set(["OLD-1"]), cats);
  assert.equal(r.ok, false); assert.equal(r.reason, "sku_already_exists");
});

test("invalid prices are rejected (non-numeric, negative, wholesale >= retail, zero base)", () => {
  for (const [base, ws] of [["abc", "80"], ["-5", "1"], ["100", "100"], ["100", "120"], ["0", ""]]) {
    const rows = parseCsv(`${header}\nP-1,A,,chargers,,${base},${ws},10,DRAFT,0`);
    const [r] = validateImportRows(rows, new Set(), cats);
    assert.equal(r.ok, false, `${base}/${ws}`);
    assert.match(r.reason, /invalid_(base|wholesale)_price/);
  }
});

test("invalid quantities are rejected (MOQ 0/fractional, negative/fractional stock)", () => {
  for (const [moq, stock] of [["0", "0"], ["1.5", "0"], ["10", "-1"], ["10", "2.5"]]) {
    const rows = parseCsv(`${header}\nQ-1,A,,chargers,,100,80,${moq},DRAFT,${stock}`);
    const [r] = validateImportRows(rows, new Set(), cats);
    assert.equal(r.ok, false, `${moq}/${stock}`);
    assert.match(r.reason, /invalid_(moq|initial_stock)/);
  }
});

test("unknown category and missing fields are rejected with named reasons", () => {
  const rows = parseCsv(`${header}\nX-1,A,,phones,,100,80,10,DRAFT,0\nX-2,,,chargers,,100,80,10,DRAFT,0`);
  const res = validateImportRows(rows, new Set(), cats);
  assert.equal(res[0].reason, "unknown_category");
  assert.equal(res[1].reason, "missing_name");
});
