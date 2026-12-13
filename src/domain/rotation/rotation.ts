// Homepage product rotation (Ahmed 2026-12-13): the first products on
// the storefront must renew — not the same product stuck forever.
// Deterministic seeded shuffle: same seed = same selection (stable
// within a visit, cache-safe, no flicker on re-render), a new day or a
// new visit = a fresh, category-balanced selection.
export function hashSeed(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function seededRandom(seedText: string): () => number {
  let state = hashSeed(seedText) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: readonly T[], seedText: string): T[] {
  const out = [...items];
  const rand = seededRandom(seedText);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

type Rotatable = { slug: string; category: string; featured?: boolean };

// Category-balanced rotating selection: shuffle inside each category,
// shuffle category order, then round-robin so the first row is never
// eight screen protectors (or any single category) in a row. Products
// the owner flagged featured keep a gentle priority inside their
// category, but they still rotate with the seed.
export function rotatingSelection<T extends Rotatable>(
  products: readonly T[], count: number, seedText: string,
): T[] {
  if (count <= 0 || products.length === 0) return [];
  const byCategory = new Map<string, T[]>();
  for (const p of products) {
    const list = byCategory.get(p.category) ?? [];
    list.push(p);
    byCategory.set(p.category, list);
  }
  const queues = seededShuffle([...byCategory.keys()], `${seedText}:cats`).map((cat) => {
    const shuffled = seededShuffle(byCategory.get(cat)!, `${seedText}:${cat}`);
    return [
      ...shuffled.filter((p) => p.featured),
      ...shuffled.filter((p) => !p.featured),
    ];
  });
  const picked: T[] = [];
  const seen = new Set<string>();
  let progressed = true;
  while (picked.length < count && progressed) {
    progressed = false;
    for (const queue of queues) {
      if (picked.length >= count) break;
      const next = queue.shift();
      if (next && !seen.has(next.slug)) {
        seen.add(next.slug);
        picked.push(next);
        progressed = true;
      }
    }
  }
  return picked;
}

// Africa/Cairo calendar day, so the daily rotation flips at local
// midnight for Egyptian shoppers regardless of device timezone.
export function cairoDayKey(now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(now);
}
