import type { Category, Product } from "../../data/catalog.ts";
// Bilingual, typo-tolerant search over the real catalog data (normalises Arabic
// diacritics/alef forms and ة/ه, ي/ى; supports a small synonym map; falls back to
// edit-distance ≤1 token matching for typos).
const SYNONYMS: Record<string, string> = { case: "جراب", cover: "جراب", charger: "شاحن", cable: "كابل", glass: "سكرينة", protector: "حماية", earbuds: "سماعة", earphones: "سماعة", powerbank: "باور", holder: "حامل" };
export function normalize(text: string | null | undefined): string {
  return (text ?? "").toLowerCase()
    .replace(/[ً-ٰٟ]/g, "")
    .replace(/[إأآا]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي")
    .replace(/\s+/g, " ").trim();
}
function editDistance(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 1) return 99;
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
export function searchProducts(products: Product[], categories: Category[], query: string): Product[] {
  const q = normalize(query).replace(/-/g, " ").replace(/\s+/g, " ").trim(); // SKU hyphens: "HZ-0001" == "hz 0001"
  if (!q) return [];
  const catName = (slug: string): string => { const c = categories.find((x) => x.slug === slug); return c ? `${c.name.ar} ${c.name.en}` : ""; };
  const expanded = q.split(" ").map((w) => SYNONYMS[w] ?? w).join(" ");
  const terms = [...new Set((q + " " + expanded).split(" ").filter(Boolean))];
  const scored: { product: Product; score: number }[] = [];
  for (const p of products) {
    // SKU is the store's own identifier (WhatsApp/order reference) —
    // it must be searchable (FE-12), as must specs and variant
    // names/SKUs. Hyphens are spaced so "HZ-0001" and "hz 0001" match.
    const variantText = (p.variants ?? []).map((v) => `${v.name} ${v.sku}`).join(" ");
    const specText = (p.specs ?? []).map((s) => `${s.k.ar} ${s.k.en} ${s.v.ar} ${s.v.en}`).join(" ");
    const hay = normalize(`${p.name.ar} ${p.name.en} ${p.brand} ${catName(p.category)} ${p.slug.replace(/-/g, " ")} ${(p.sku ?? "").replace(/-/g, " ")} ${variantText.replace(/-/g, " ")} ${specText}`);
    const words = hay.split(" ");
    let score = 0;
    for (const term of terms) {
      if (hay.includes(term)) score += 3;
      else if (term.length >= 4 && words.some((w) => editDistance(w, term) <= 1)) score += 1;
    }
    // An exact SKU query (with or without hyphens) ranks first.
    const skuFlat = normalize(p.sku ?? "").replace(/[^a-z0-9]/g, "");
    if (skuFlat && skuFlat === q.replace(/[^a-z0-9]/g, "")) score += 100;
    if (score > 0) scored.push({ product: p, score });
  }
  return scored.sort((a, b) => b.score - a.score).map((s) => s.product);
}
