// Excel Centre data helpers (Phase 1g). The store has no spreadsheet
// library dependency; the Excel Centre works with CSV — the format
// Excel and Sheets both open natively — so exports open directly in
// Excel and imports accept files saved from Excel as CSV.
//
// Import safety rules (enforced here AND by the API):
//  - New products ONLY: a row whose SKU already exists is REJECTED,
//    never silently overwritten.
//  - Duplicate SKUs inside the file are rejected after the first row.
//  - Invalid prices (non-numeric, negative, wholesale >= retail) and
//    invalid quantities (MOQ not an integer >= 1, initial stock not an
//    integer >= 0) reject the row with a named reason.
//  - Nothing is applied before an explicit preview confirmation in
//    the UI; applying is per-row and every outcome is reported.
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = []; let cell = ""; let quoted = false;
  const src = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n"); // strip Excel UTF-8 BOM (FE-46)
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(cell); cell = ""; }
    else if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else cell += ch;
  }
  if (cell.length > 0 || row.length > 0) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

/** Neutralize spreadsheet formula injection (FE-33): a string cell whose
 *  first non-space character is =, +, -, @, | or % (or that starts with
 *  tab/CR) is prefixed with an apostrophe so Excel/Sheets treat it as
 *  text. Numeric cells are left alone (a real -5 stays a number). */
export function escapeCsvCell(v: string | number | null | undefined): string {
  if (v == null) return "";
  let s = String(v);
  if (typeof v === "string" && /^[\t\r]/.test(s) || typeof v === "string" && /^\s*[=+\-@|%]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(headers: string[], rows: (string | number | null | undefined)[][]): string {
  // UTF-8 BOM so Arabic names open correctly in Excel (FE-33).
  return "\uFEFF" + [headers.map(escapeCsvCell).join(","), ...rows.map((r) => r.map(escapeCsvCell).join(","))].join("\n") + "\n";
}

export const IMPORT_HEADERS = ["sku", "name", "name_ar", "category_slug", "brand", "base_price", "wholesale_price", "min_wholesale_qty", "status", "initial_stock"];

export interface ImportRowResult {
  rowNumber: number; sku: string; ok: boolean; reason: string | null;
  data: Record<string, string> | null;
}

const money = (v: string): number | null => {
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : -1; // -1 marks invalid
};

export function validateImportRows(rows: string[][], existingSkus: Set<string>, categorySlugs: Set<string>): ImportRowResult[] {
  if (rows.length === 0) return [];
  const header = rows[0].map((h) => h.trim().toLowerCase());
  const idx = (name: string): number => header.indexOf(name);
  const seen = new Set<string>();
  const out: ImportRowResult[] = [];
  for (let i = 1; i < rows.length; i++) {
    const cells = rows[i];
    const get = (name: string): string => { const j = idx(name); return j >= 0 ? (cells[j] ?? "").trim() : ""; };
    const sku = get("sku");
    const fail = (reason: string): ImportRowResult => ({ rowNumber: i + 1, sku, ok: false, reason, data: null });
    if (!sku) { out.push(fail("missing_sku")); continue; }
    if (seen.has(sku)) { out.push(fail("duplicate_sku_in_file")); continue; }
    seen.add(sku);
    if (existingSkus.has(sku)) { out.push(fail("sku_already_exists")); continue; }
    if (!get("name")) { out.push(fail("missing_name")); continue; }
    if (!categorySlugs.has(get("category_slug"))) { out.push(fail("unknown_category")); continue; }
    const base = money(get("base_price"));
    if (base === null || base === -1 || base === 0) { out.push(fail("invalid_base_price")); continue; }
    const wholesaleRaw = get("wholesale_price");
    const wholesale = wholesaleRaw === "" ? null : money(wholesaleRaw);
    if (wholesale === -1 || (wholesale !== null && wholesale >= base)) { out.push(fail("invalid_wholesale_price")); continue; }
    const moqRaw = get("min_wholesale_qty") || "1";
    const moq = Number(moqRaw);
    if (!Number.isInteger(moq) || moq < 1) { out.push(fail("invalid_moq")); continue; }
    const stockRaw = get("initial_stock");
    const stock = stockRaw === "" ? 0 : Number(stockRaw);
    if (!Number.isInteger(stock) || stock < 0) { out.push(fail("invalid_initial_stock")); continue; }
    const status = (get("status") || "DRAFT").toUpperCase();
    if (!["DRAFT", "ACTIVE", "ARCHIVED"].includes(status)) { out.push(fail("invalid_status")); continue; }
    out.push({
      rowNumber: i + 1, sku, ok: true, reason: null,
      data: {
        sku, name: get("name"), name_ar: get("name_ar"), category_slug: get("category_slug"),
        brand: get("brand"), base_price: String(base), wholesale_price: wholesale === null ? "" : String(wholesale),
        min_wholesale_qty: String(moq), status, initial_stock: String(stock),
      },
    });
  }
  return out;
}
