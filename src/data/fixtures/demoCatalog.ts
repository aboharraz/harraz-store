// DEMO FIXTURE — synthetic demonstration data only (Phase 6B).
// NOT real inventory, NOT real prices. Loaded ONLY in dev
// (import.meta.env.DEV) or with explicit VITE_DEMO_CATALOG=true via the
// dynamic import in src/data/catalog.ts, so production builds without
// that flag exclude this data from the bundle entirely. Tests seed the
// runtime catalog from this fixture explicitly.

import type { Category, Product } from "../catalog.ts";
import { demoImage as img } from "./demoProductFactory.ts";
import { DEMO_PRODUCTS_PROTECTION } from "./demoProductsProtection.ts";
import { DEMO_PRODUCTS_POWER } from "./demoProductsPower.ts";
import { DEMO_PRODUCTS_AUDIO_WATCH_CAR } from "./demoProductsAudioWatchCar.ts";

// Exactly the 8 categories the store navigates to — no category exists
// without products (asserted in tests/domain.test.mjs).
export const DEMO_CATEGORIES: Category[] = [
  { slug: "cases-covers", name: { ar: "جرابات وأغطية", en: "Cases & Covers" }, image: img(1), blurb: { ar: "حماية يومية بهدوء وأناقة", en: "Everyday protection, calm and clean" } },
  { slug: "screen-protectors", name: { ar: "سكرينات حماية", en: "Screen Protectors" }, image: img(1), blurb: { ar: "زجاج مقوّى وتركيب سهل", en: "Tempered glass, easy fitting" } },
  { slug: "chargers", name: { ar: "شواحن", en: "Chargers" }, image: img(2), blurb: { ar: "شحن سريع وآمن", en: "Fast, safe charging" } },
  { slug: "cables", name: { ar: "كابلات", en: "Cables" }, image: img(3), blurb: { ar: "كابلات متينة لكل الأجهزة", en: "Durable cables for every device" } },
  { slug: "power-banks", name: { ar: "باور بانك", en: "Power Banks" }, image: img(2), blurb: { ar: "طاقة احتياطية طوال اليوم", en: "Backup power all day" } },
  { slug: "audio", name: { ar: "سماعات", en: "Audio" }, image: img(4), blurb: { ar: "صوت واضح وراحة في الاستخدام", en: "Clear sound, comfortable fit" } },
  { slug: "smartwatch", name: { ar: "إكسسوارات ساعة ذكية", en: "Smartwatch Accessories" }, image: img(4), blurb: { ar: "أساور وحماية للساعات الذكية", en: "Straps and protection for smartwatches" } },
  { slug: "car-accessories", name: { ar: "إكسسوارات سيارة", en: "Car Accessories" }, image: img(3), blurb: { ar: "حلول عملية داخل السيارة", en: "Practical in-car solutions" } },
];

export const DEMO_PRODUCTS: Product[] = [
  ...DEMO_PRODUCTS_PROTECTION,
  ...DEMO_PRODUCTS_POWER,
  ...DEMO_PRODUCTS_AUDIO_WATCH_CAR,
];

export const DEMO_BRANDS: string[] = [...new Set(DEMO_PRODUCTS.map((p) => p.brand))].sort();
