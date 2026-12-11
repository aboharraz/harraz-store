// DEMO FIXTURE — synthetic demonstration data only (Phase 6B).
// NOT real inventory, NOT real prices. Loaded ONLY in dev
// (import.meta.env.DEV) or with explicit VITE_DEMO_CATALOG=true via the
// dynamic import in src/data/catalog.ts, so production builds without
// that flag exclude this data from the bundle entirely. Tests seed the
// runtime catalog from this fixture explicitly.
// Cases/covers + screen protectors (17 synthetic SKUs).
import type { Product } from "../catalog.ts";
import { demoProduct as P } from "./demoProductFactory.ts";

export const DEMO_PRODUCTS_PROTECTION: Product[] = [
  P("clear-shock-case", "cases-covers", "Harraz Basics", 14900, 11000, 10, "in_stock", { featured: true,
    name: { ar: "جراب شفاف ضد الصدمات", en: "Clear Shockproof Case" },
    description: { ar: "جراب شفاف بحواف مرتفعة لحماية الشاشة والكاميرا، خامة مرنة لا تصفرّ بسرعة.", en: "Clear case with raised edges for screen and camera protection, in a flexible slow-yellowing material." },
    specs: [{ k: { ar: "الخامة", en: "Material" }, v: { ar: "سيليكون مرن", en: "Flexible silicone" } }, { k: { ar: "التوافق", en: "Compatibility" }, v: { ar: "موديلات متعددة — اختر عند الطلب", en: "Multiple models — confirm at checkout" } }] }),
  P("leather-wallet-case", "cases-covers", "Harraz Basics", 29900, 22500, 10, "low", {
    name: { ar: "جراب محفظة جلد", en: "Leather Wallet Case" },
    description: { ar: "جراب بتصميم محفظة مع جيب للبطاقات وإغلاق مغناطيسي.", en: "Wallet-style case with a card pocket and magnetic closure." },
    specs: [{ k: { ar: "الخامة", en: "Material" }, v: { ar: "جلد صناعي", en: "Synthetic leather" } }] }),
  P("tempered-glass-9h", "screen-protectors", "Harraz Basics", 9900, 7000, 20, "in_stock", { featured: true, compareAtMinor: 12900,
    name: { ar: "سكرينة زجاج 9H", en: "9H Tempered Glass Protector" },
    description: { ar: "زجاج مقوّى بصلابة 9H مع طقم تركيب كامل ومنديل تنظيف.", en: "9H tempered glass with a full fitting kit and cleaning wipe." },
    specs: [{ k: { ar: "الصلابة", en: "Hardness" }, v: { ar: "9H", en: "9H" } }] }),
  P("camera-lens-protector", "screen-protectors", "Harraz Basics", 7900, 5500, 20, "in_stock", {
    name: { ar: "حماية عدسة الكاميرا", en: "Camera Lens Protector" },
    description: { ar: "حلقة حماية زجاجية لعدسات الكاميرا الخلفية.", en: "Glass protective ring for rear camera lenses." }, specs: [] }),
  P("magnetic-snap-case", "cases-covers", "ArmorTek", 19900, 14500, 10, "in_stock", {
    name: { ar: "جراب مغناطيسي للشحن اللاسلكي", en: "Magnetic Snap Case for Wireless Charging" },
    description: { ar: "جراب نحيف بحلقة مغناطيسية متوافقة مع الشواحن المغناطيسية.", en: "Slim case with a magnetic ring compatible with magnetic chargers." }, specs: [] }),
  P("rugged-armor-case", "cases-covers", "ArmorTek", 24900, 18000, 10, "in_stock", {
    name: { ar: "جراب مدرّع للحماية القوية", en: "Rugged Armor Case" },
    description: { ar: "زوايا ممتصة للصدمات وظهر صلب للاستخدام اليومي الشاق.", en: "Shock-absorbing corners and a hard back for heavy daily use." }, specs: [] }),
  P("kickstand-clear-case", "cases-covers", "Harraz Basics", 17900, 13000, 10, "in_stock", {
    name: { ar: "جراب شفاف بمسند خلفي", en: "Clear Case with Kickstand" },
    description: { ar: "جراب شفاف بمسند معدني قابل للطي لمشاهدة الفيديو.", en: "Clear case with a folding metal kickstand for video watching." }, specs: [] }),
  P("silicone-soft-case", "cases-covers", "Harraz Basics", 11900, 8500, 20, "in_stock", {
    name: { ar: "جراب سيليكون ناعم", en: "Soft-Touch Silicone Case" },
    description: { ar: "ملمس ناعم وبطانة داخلية لحماية الظهر من الخدوش.", en: "Soft finish with an inner lining that protects the back from scratches." }, specs: [] }),
  P("bumper-edge-case", "cases-covers", "ArmorTek", 13900, 10000, 20, "low", {
    name: { ar: "جراب إطار حماية للحواف", en: "Bumper Edge Case" },
    description: { ar: "إطار حماية يبرز حواف الهاتف مع ظهر مكشوف.", en: "Protective bumper frame that shows off the phone back." }, specs: [] }),
  P("folio-flip-case", "cases-covers", "Harraz Basics", 26900, 20000, 10, "in_stock", {
    name: { ar: "جراب قابل للطي بغطاء أمامي", en: "Folio Flip Case" },
    description: { ar: "غطاء أمامي كامل مع خاصية الوقوف الأفقي.", en: "Full front cover that folds into a landscape stand." }, specs: [] }),
  P("phone-pouch-sleeve", "cases-covers", "Harraz Basics", 9900, 7000, 20, "in_stock", {
    name: { ar: "حافظة قماشية للهاتف", en: "Fabric Phone Pouch Sleeve" },
    description: { ar: "حافظة مبطنة بسحاب للهاتف والإكسسوارات الصغيرة.", en: "Padded zip pouch for a phone and small accessories." }, specs: [] }),
  P("privacy-glass", "screen-protectors", "ArmorTek", 14900, 10500, 20, "in_stock", {
    name: { ar: "سكرينة خصوصية زجاج", en: "Privacy Tempered Glass" },
    description: { ar: "زجاج يقلل زاوية الرؤية الجانبية لحماية الخصوصية.", en: "Glass that narrows the side viewing angle for privacy." }, specs: [] }),
  P("matte-antiglare-glass", "screen-protectors", "ArmorTek", 12900, 9000, 20, "in_stock", {
    name: { ar: "سكرينة مطفية ضد الانعكاس", en: "Matte Anti-Glare Glass" },
    description: { ar: "طبقة مطفية تقلل الانعكاسات وبصمات الأصابع.", en: "Matte finish that reduces reflections and fingerprints." }, specs: [] }),
  P("fullcover-curved-glass", "screen-protectors", "Harraz Basics", 16900, 12000, 20, "in_stock", { isNew: true,
    name: { ar: "سكرينة تغطية كاملة للشاشات المنحنية", en: "Full-Cover Glass for Curved Screens" },
    description: { ar: "تغطية من الحافة للحافة للشاشات المنحنية مع إطار تركيب.", en: "Edge-to-edge coverage for curved screens with a fitting frame." }, specs: [] }),
  P("hydrogel-film", "screen-protectors", "Harraz Basics", 8900, 6000, 20, "in_stock", {
    name: { ar: "فيلم هيدروجيل مرن", en: "Flexible Hydrogel Film" },
    description: { ar: "فيلم مرن يلتصق بالشاشات المنحنية ويصلح الخدوش السطحية.", en: "Flexible film that hugs curved screens and self-heals surface scratches." }, specs: [] }),
  P("screen-camera-kit", "screen-protectors", "ArmorTek", 18900, 13500, 10, "in_stock", {
    name: { ar: "طقم حماية الشاشة والكاميرا", en: "Screen + Camera Protection Kit" },
    description: { ar: "سكرينة شاشة وحماية عدسة كاميرا في علبة واحدة.", en: "Screen protector and camera lens protector in one kit." }, specs: [] }),
  P("bluelight-glass", "screen-protectors", "Harraz Basics", 13900, 9800, 20, "low", {
    name: { ar: "سكرينة بفلتر إضاءة مريحة", en: "Comfort-Light Filter Glass" },
    description: { ar: "زجاج بطبقة فلترة تقلل إجهاد العين أثناء الاستخدام الطويل.", en: "Glass with a filter layer that eases eye strain in long sessions." }, specs: [] }),
];
