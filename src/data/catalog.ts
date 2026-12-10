// Demo catalog (featureFlags.demoMode = true). SYNTHETIC demonstration data only —
// not real inventory, not real prices. Replaced by the API layer when the backend
// is integrated. Categories are exactly the 8 categories the store already
// navigates to (DesktopNav / routes) — no category exists without products.
// Prices are integer minor units (piastres), per src/i18n/formatters.js.
// No reviews, ratings or sales counts exist anywhere in this data — by design.
export type LocaleCode = "ar" | "en";
export interface LocalizedText { ar: string; en: string }
export type StockStatus = "in_stock" | "low" | "out";
export interface Category { slug: string; name: LocalizedText; image: string; blurb: LocalizedText }
export interface ProductSpec { k: LocalizedText; v: LocalizedText }
export interface Product {
  slug: string; category: string; brand: string;
  priceMinor: number; wholesalePriceMinor: number; moq: number;
  stockStatus: StockStatus; stockCap: number;
  compareAtMinor: number | null; featured: boolean; isNew: boolean;
  images: string[]; name: LocalizedText; description: LocalizedText; specs: ProductSpec[];
  /** Phase 2 (API mode only): the Django product id + real SKU. Absent in demo data. */
  apiId?: number; sku?: string;
}
export const loc = (locale: string): LocaleCode => (locale === "en" ? "en" : "ar");
const img = (n: number): string => `/demo-images/demo-${n}.svg`;

export let CATEGORIES: Category[] = [
  { slug: "cases-covers", name: { ar: "جرابات وأغطية", en: "Cases & Covers" }, image: img(1), blurb: { ar: "حماية يومية بهدوء وأناقة", en: "Everyday protection, calm and clean" } },
  { slug: "screen-protectors", name: { ar: "سكرينات حماية", en: "Screen Protectors" }, image: img(1), blurb: { ar: "زجاج مقوّى وتركيب سهل", en: "Tempered glass, easy fitting" } },
  { slug: "chargers", name: { ar: "شواحن", en: "Chargers" }, image: img(2), blurb: { ar: "شحن سريع وآمن", en: "Fast, safe charging" } },
  { slug: "cables", name: { ar: "كابلات", en: "Cables" }, image: img(3), blurb: { ar: "كابلات متينة لكل الأجهزة", en: "Durable cables for every device" } },
  { slug: "power-banks", name: { ar: "باور بانك", en: "Power Banks" }, image: img(2), blurb: { ar: "طاقة احتياطية طوال اليوم", en: "Backup power all day" } },
  { slug: "audio", name: { ar: "سماعات", en: "Audio" }, image: img(4), blurb: { ar: "صوت واضح وراحة في الاستخدام", en: "Clear sound, comfortable fit" } },
  { slug: "smartwatch", name: { ar: "إكسسوارات ساعة ذكية", en: "Smartwatch Accessories" }, image: img(4), blurb: { ar: "أساور وحماية للساعات الذكية", en: "Straps and protection for smartwatches" } },
  { slug: "car-accessories", name: { ar: "إكسسوارات سيارة", en: "Car Accessories" }, image: img(3), blurb: { ar: "حلول عملية داخل السيارة", en: "Practical in-car solutions" } },
];

const P = (slug: string, category: string, brand: string, price: number, wholesale: number, moq: number, stock: StockStatus, extra: Partial<Product> = {}): Product => ({
  slug, category, brand, sku: `DEMO-${slug.toUpperCase()}`,
  priceMinor: price, wholesalePriceMinor: wholesale, moq,
  stockStatus: stock, // in_stock | low | out — exact quantities are never displayed
  stockCap: stock === "out" ? 0 : stock === "low" ? 3 : 40, // internal quantity cap only
  compareAtMinor: null, featured: false, isNew: false,
  images: [img(1), img(2), img(3)],
  name: { ar: "", en: "" }, description: { ar: "", en: "" }, specs: [],
  ...extra,
});

export let PRODUCTS: Product[] = [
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
  P("gan-charger-25w", "chargers", "VoltLine", 44900, 34000, 10, "in_stock", { featured: true,
    name: { ar: "شاحن سريع 25W بمنفذ USB-C", en: "25W Fast Charger — USB-C" },
    description: { ar: "شاحن جداري بقدرة 25W ومنفذ USB-C واحد، حماية من الحرارة والجهد الزائد.", en: "25W wall charger with a single USB-C port and heat/over-voltage protection." },
    specs: [{ k: { ar: "القدرة", en: "Output" }, v: { ar: "25W", en: "25W" } }, { k: { ar: "المنفذ", en: "Port" }, v: { ar: "USB-C", en: "USB-C" } }] }),
  P("dual-charger-40w", "chargers", "VoltLine", 64900, 49000, 10, "out", {
    name: { ar: "شاحن مزدوج 40W", en: "40W Dual-Port Charger" },
    description: { ar: "شاحن بمنفذين USB-C وUSB-A لشحن جهازين معًا.", en: "Dual USB-C + USB-A charger for two devices at once." }, specs: [] }),
  P("braided-cable-usbc", "cables", "VoltLine", 12900, 9000, 20, "in_stock", { featured: true, isNew: true,
    name: { ar: "كابل مضفّر USB-C — 1.5م", en: "Braided USB-C Cable — 1.5m" },
    description: { ar: "كابل مضفّر مقاوم للتشابك بطول 1.5 متر وموصلات معدنية.", en: "Tangle-resistant braided cable, 1.5m, with metal connectors." },
    specs: [{ k: { ar: "الطول", en: "Length" }, v: { ar: "1.5 متر", en: "1.5 m" } }] }),
  P("cable-lightning-1m", "cables", "VoltLine", 15900, 11500, 20, "low", {
    name: { ar: "كابل Lightning — 1م", en: "Lightning Cable — 1m" },
    description: { ar: "كابل شحن ونقل بيانات بطول 1 متر.", en: "Charge and data cable, 1m." }, specs: [] }),
  P("powerbank-10000", "power-banks", "VoltLine", 89900, 68000, 5, "in_stock", { featured: true, compareAtMinor: 99900,
    name: { ar: "باور بانك 10000mAh", en: "Power Bank 10000mAh" },
    description: { ar: "بطارية خارجية بسعة 10000mAh ومنفذين للشحن ومؤشر LED لمستوى الشحن.", en: "10000mAh power bank with two charging ports and an LED charge indicator." },
    specs: [{ k: { ar: "السعة", en: "Capacity" }, v: { ar: "10000mAh", en: "10000mAh" } }] }),
  P("powerbank-20000", "power-banks", "VoltLine", 139900, 106000, 5, "in_stock", {
    name: { ar: "باور بانك 20000mAh شحن سريع", en: "Power Bank 20000mAh Fast Charge" },
    description: { ar: "سعة كبيرة مع شحن سريع ومنفذ USB-C ثنائي الاتجاه.", en: "Large capacity with fast charging and a two-way USB-C port." }, specs: [] }),
  P("wired-earphones", "audio", "SoundPods", 24900, 18500, 10, "in_stock", {
    name: { ar: "سماعة سلكية بميكروفون", en: "Wired Earphones with Mic" },
    description: { ar: "سماعة سلكية 3.5mm بميكروفون وزر تحكم بالمكالمات.", en: "3.5mm wired earphones with microphone and call control button." }, specs: [] }),
  P("wireless-earbuds", "audio", "SoundPods", 119900, 91000, 5, "in_stock", { featured: true, isNew: true,
    name: { ar: "سماعة لاسلكية بعلبة شحن", en: "Wireless Earbuds with Charging Case" },
    description: { ar: "سماعات لاسلكية بعلبة شحن مدمجة وبلوتوث ثابت الاتصال.", en: "Wireless earbuds with a charging case and stable Bluetooth connection." }, specs: [] }),
  P("watch-strap-silicone", "smartwatch", "Harraz Basics", 17900, 13000, 10, "in_stock", {
    name: { ar: "سوار سيليكون للساعة الذكية", en: "Silicone Smartwatch Strap" },
    description: { ar: "سوار سيليكون ناعم مقاوم للعرق بمقاسات متعددة.", en: "Soft sweat-resistant silicone strap in multiple sizes." }, specs: [] }),
  P("watch-case-cover", "smartwatch", "Harraz Basics", 11900, 8500, 10, "out", {
    name: { ar: "غطاء حماية للساعة الذكية", en: "Smartwatch Protective Cover" },
    description: { ar: "غطاء حماية كامل للشاشة وجسم الساعة.", en: "Full cover protecting the watch screen and body." }, specs: [] }),
  P("car-holder-magnetic", "car-accessories", "Harraz Basics", 21900, 16000, 10, "in_stock", {
    name: { ar: "حامل موبايل مغناطيسي للسيارة", en: "Magnetic Car Phone Holder" },
    description: { ar: "حامل يثبّت على فتحة التكييف بقاعدة مغناطيسية قوية.", en: "Air-vent holder with a strong magnetic base." }, specs: [] }),
  P("car-charger-dual", "car-accessories", "VoltLine", 32900, 24500, 10, "low", { compareAtMinor: 37900,
    name: { ar: "شاحن سيارة مزدوج", en: "Dual Car Charger" },
    description: { ar: "شاحن سيارة بمنفذين لشحن جهازين أثناء القيادة.", en: "Two-port car charger for charging on the drive." }, specs: [] }),
  // ── Demo expansion (Phase 1c): synthetic SKUs only, same rules as above ──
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
  P("gan-charger-65w", "chargers", "VoltLine", 89900, 68000, 5, "in_stock", { featured: true,
    name: { ar: "شاحن سفر GaN بقدرة 65W", en: "65W GaN Travel Charger" },
    description: { ar: "شاحن صغير بمنفذين USB-C وقدرة تكفي الهواتف والأجهزة اللوحية.", en: "Compact charger with two USB-C ports for phones and tablets." },
    specs: [{ k: { ar: "القدرة", en: "Output" }, v: { ar: "65W", en: "65W" } }] }),
  P("wireless-pad-15w", "chargers", "VoltLine", 34900, 26000, 10, "in_stock", {
    name: { ar: "قاعدة شحن لاسلكي 15W", en: "15W Wireless Charging Pad" },
    description: { ar: "قاعدة شحن لاسلكي مسطحة بسطح مانع للانزلاق.", en: "Flat wireless charging pad with a non-slip surface." }, specs: [] }),
  P("wireless-magnetic-stand", "chargers", "VoltLine", 49900, 37500, 10, "in_stock", {
    name: { ar: "حامل شحن لاسلكي مغناطيسي", en: "Magnetic Wireless Charging Stand" },
    description: { ar: "حامل مكتبي يثبّت الهاتف مغناطيسياً أثناء الشحن.", en: "Desk stand that holds the phone magnetically while charging." }, specs: [] }),
  P("triple-charger-3port", "chargers", "VoltLine", 54900, 41500, 10, "in_stock", {
    name: { ar: "شاحن جداري بثلاثة منافذ", en: "3-Port Wall Charger" },
    description: { ar: "ثلاثة منافذ لشحن ثلاثة أجهزة في نفس الوقت.", en: "Three ports to charge three devices at once." }, specs: [] }),
  P("travel-adapter-multi", "chargers", "VoltLine", 42900, 32000, 10, "low", {
    name: { ar: "محول سفر متعدد المقابس", en: "Multi-Plug Travel Adapter" },
    description: { ar: "محول بقوابس قابلة للتبديل ومنفذ USB-C مدمج.", en: "Adapter with interchangeable plugs and a built-in USB-C port." }, specs: [] }),
  P("charging-dock-3in1", "chargers", "VoltLine", 79900, 60000, 5, "out", {
    name: { ar: "قاعدة شحن 3 في 1", en: "3-in-1 Charging Dock" },
    description: { ar: "قاعدة واحدة للهاتف والسماعات والساعة الذكية.", en: "One dock for phone, earbuds and smartwatch." }, specs: [] }),
  P("cable-usbc-100w-2m", "cables", "VoltLine", 18900, 13500, 20, "in_stock", {
    name: { ar: "كابل USB-C بقدرة 100W — 2م", en: "100W USB-C Cable — 2m" },
    description: { ar: "كابل شحن سريع بقدرة 100W وطول مترين.", en: "100W fast-charge cable, two metres long." },
    specs: [{ k: { ar: "الطول", en: "Length" }, v: { ar: "2 متر", en: "2 m" } }] }),
  P("cable-usba-usbc-1m", "cables", "VoltLine", 8900, 6000, 20, "in_stock", {
    name: { ar: "كابل USB-A إلى USB-C — 1م", en: "USB-A to USB-C Cable — 1m" },
    description: { ar: "كابل أساسي للشحن ونقل البيانات.", en: "Everyday charge and data cable." }, specs: [] }),
  P("cable-3in1", "cables", "VoltLine", 16900, 12000, 20, "in_stock", {
    name: { ar: "كابل 3 في 1 متعدد الرؤوس", en: "3-in-1 Multi-Head Cable" },
    description: { ar: "ثلاثة رؤوس (USB-C وLightning وMicro) في كابل واحد.", en: "USB-C, Lightning and Micro heads in a single cable." }, specs: [] }),
  P("cable-coiled-car", "cables", "VoltLine", 11900, 8500, 20, "in_stock", {
    name: { ar: "كابل حلزوني للسيارة", en: "Coiled Car Cable" },
    description: { ar: "كابل حلزوني مدمج لا يتشابك داخل السيارة.", en: "Compact coiled cable that stays tidy in the car." }, specs: [] }),
  P("cable-right-angle", "cables", "VoltLine", 13900, 9800, 20, "in_stock", {
    name: { ar: "كابل بزاوية قائمة للألعاب", en: "Right-Angle Gaming Cable" },
    description: { ar: "موصل بزاوية 90 درجة مريح أثناء اللعب والشحن.", en: "90-degree connector that stays out of the way while gaming." }, specs: [] }),
  P("cable-short-30cm", "cables", "VoltLine", 6900, 4800, 20, "low", {
    name: { ar: "كابل قصير 30 سم للباور بانك", en: "Short 30cm Power-Bank Cable" },
    description: { ar: "طول قصير عملي مع الباور بانك دون فوضى.", en: "Short, tidy length made for power banks." }, specs: [] }),
  P("powerbank-mini-5000", "power-banks", "VoltLine", 49900, 37500, 5, "in_stock", {
    name: { ar: "باور بانك صغير 5000mAh", en: "Mini Power Bank 5000mAh" },
    description: { ar: "حجم جيب خفيف لشحنة طارئة أثناء اليوم.", en: "Pocket-size and light, for one emergency top-up a day." }, specs: [] }),
  P("powerbank-30000", "power-banks", "VoltLine", 189900, 144000, 5, "in_stock", {
    name: { ar: "باور بانك 30000mAh", en: "Power Bank 30000mAh" },
    description: { ar: "سعة كبيرة لعدة شحنات كاملة وثلاثة منافذ.", en: "Large capacity for several full charges, three ports." }, specs: [] }),
  P("powerbank-magnetic-10000", "power-banks", "VoltLine", 109900, 83000, 5, "in_stock", { isNew: true,
    name: { ar: "باور بانك مغناطيسي لاسلكي 10000mAh", en: "Magnetic Wireless Power Bank 10000mAh" },
    description: { ar: "يلتصق مغناطيسياً بظهر الهاتف ويشحن لاسلكياً أو بالكابل.", en: "Snaps magnetically to the phone back; charges wirelessly or by cable." }, specs: [] }),
  P("powerbank-builtin-cables", "power-banks", "VoltLine", 99900, 75500, 5, "in_stock", {
    name: { ar: "باور بانك بكابلات مدمجة", en: "Power Bank with Built-In Cables" },
    description: { ar: "كابلات USB-C وLightning مدمجة في الجسم — بلا كابلات إضافية.", en: "Built-in USB-C and Lightning cables — nothing extra to carry." }, specs: [] }),
  P("powerbank-display-20000", "power-banks", "VoltLine", 129900, 98500, 5, "low", {
    name: { ar: "باور بانك 20000mAh بشاشة رقمية", en: "Power Bank 20000mAh with Digital Display" },
    description: { ar: "شاشة رقمية تعرض نسبة الشحن المتبقية بدقة.", en: "Digital display shows the exact remaining charge." }, specs: [] }),
  P("powerbank-laptop-27000", "power-banks", "VoltLine", 219900, 167000, 3, "in_stock", {
    name: { ar: "باور بانك 27000mAh للأجهزة الكبيرة", en: "Power Bank 27000mAh for Large Devices" },
    description: { ar: "قدرة عالية بمنفذ USB-C قوي للأجهزة اللوحية واللابتوبات الصغيرة.", en: "High output USB-C for tablets and small laptops." }, specs: [] }),
  P("bluetooth-speaker-mini", "audio", "SoundPods", 59900, 45000, 5, "in_stock", {
    name: { ar: "مكبر صوت بلوتوث صغير", en: "Mini Bluetooth Speaker" },
    description: { ar: "مكبر محمول بصوت واضح وبطارية تدوم طوال اليوم.", en: "Portable speaker with clear sound and all-day battery." }, specs: [] }),
  P("neckband-earphones", "audio", "SoundPods", 44900, 33500, 10, "in_stock", {
    name: { ar: "سماعة رقبة لاسلكية", en: "Wireless Neckband Earphones" },
    description: { ar: "شريط رقبة خفيف وسماعات مغناطيسية للاستخدام الرياضي.", en: "Light neckband with magnetic earbuds for sports use." }, specs: [] }),
  P("usbc-earphones", "audio", "SoundPods", 19900, 14800, 10, "in_stock", {
    name: { ar: "سماعة سلكية بمنفذ USB-C", en: "USB-C Wired Earphones" },
    description: { ar: "سماعة بمنفذ USB-C وميكروفون مدمج للمكالمات.", en: "USB-C earphones with a built-in call microphone." }, specs: [] }),
  P("earbuds-pro-anc", "audio", "SoundPods", 159900, 121000, 5, "in_stock", { featured: true, compareAtMinor: 179900,
    name: { ar: "سماعات لاسلكية بعزل ضوضاء نشط", en: "Wireless Earbuds with Active Noise Cancelling" },
    description: { ar: "عزل ضوضاء نشط وعلبة شحن سريع بمنفذ USB-C.", en: "Active noise cancelling with a fast-charge USB-C case." }, specs: [] }),
  P("sports-earbuds-hook", "audio", "SoundPods", 69900, 52500, 10, "in_stock", {
    name: { ar: "سماعات رياضية بخطاف أذن", en: "Sports Earbuds with Ear Hooks" },
    description: { ar: "خطافات تثبيت ومقاومة للعرق للجري والتمرين.", en: "Secure ear hooks and sweat resistance for running and training." }, specs: [] }),
  P("bluetooth-receiver", "audio", "SoundPods", 29900, 22000, 10, "out", {
    name: { ar: "مستقبل بلوتوث للصوتيات", en: "Bluetooth Audio Receiver" },
    description: { ar: "يحوّل السماعات السلكية وسماعات السيارة إلى لاسلكية.", en: "Turns wired earphones and car audio wireless." }, specs: [] }),
  P("watch-strap-metal", "smartwatch", "Harraz Basics", 34900, 26000, 10, "in_stock", {
    name: { ar: "سوار معدني للساعة الذكية", en: "Metal Link Smartwatch Strap" },
    description: { ar: "سوار ستانلس بإغلاق مغناطيسي قابل للتعديل.", en: "Stainless strap with an adjustable magnetic clasp." }, specs: [] }),
  P("watch-strap-nylon", "smartwatch", "Harraz Basics", 14900, 10800, 10, "in_stock", {
    name: { ar: "سوار نايلون رياضي للساعة", en: "Nylon Sport Watch Strap" },
    description: { ar: "نايلون خفيف يتنفس ومقاوم للعرق.", en: "Light breathable nylon that resists sweat." }, specs: [] }),
  P("watch-strap-leather", "smartwatch", "Harraz Basics", 29900, 22500, 10, "low", {
    name: { ar: "سوار جلد للساعة الذكية", en: "Leather Smartwatch Strap" },
    description: { ar: "جلد صناعي بخياطة نظيفة وإبزيم معدني.", en: "Synthetic leather with clean stitching and a metal buckle." }, specs: [] }),
  P("watch-charging-cable", "smartwatch", "VoltLine", 19900, 14500, 10, "in_stock", {
    name: { ar: "كابل شحن مغناطيسي للساعة الذكية", en: "Magnetic Smartwatch Charging Cable" },
    description: { ar: "قاعدة شحن مغناطيسية بطول متر واحد.", en: "Magnetic charging puck on a one-metre cable." }, specs: [] }),
  P("watch-glass-2pack", "smartwatch", "ArmorTek", 9900, 7000, 20, "in_stock", {
    name: { ar: "حماية شاشة ساعة — قطعتان", en: "Watch Screen Protector — 2 Pack" },
    description: { ar: "قطعتا حماية زجاجية لشاشة الساعة الذكية.", en: "Two glass protectors for the smartwatch screen." }, specs: [] }),
  P("watch-dock-stand", "smartwatch", "Harraz Basics", 24900, 18500, 10, "in_stock", {
    name: { ar: "حامل شحن مكتبي للساعة الذكية", en: "Smartwatch Charging Dock Stand" },
    description: { ar: "حامل مكتبي يثبت قاعدة الشحن بزاوية عرض مريحة.", en: "Desk stand that holds the charging puck at a viewing angle." }, specs: [] }),
  P("car-holder-gravity", "car-accessories", "Harraz Basics", 18900, 13800, 10, "in_stock", {
    name: { ar: "حامل سيارة بآلية الجاذبية", en: "Gravity Car Phone Holder" },
    description: { ar: "يُغلق تلقائياً على الهاتف بوزنه عند وضعه.", en: "Closes automatically around the phone under its own weight." }, specs: [] }),
  P("car-holder-dashboard", "car-accessories", "Harraz Basics", 22900, 16800, 10, "in_stock", {
    name: { ar: "حامل تابلوه بقاعدة لاصقة", en: "Dashboard Phone Holder" },
    description: { ar: "قاعدة لاصقة قوية للتابلوه أو الزجاج الأمامي.", en: "Strong suction base for dashboard or windshield." }, specs: [] }),
  P("car-charger-3port-cable", "car-accessories", "VoltLine", 39900, 29800, 10, "in_stock", {
    name: { ar: "شاحن سيارة ثلاثي المنافذ مع كابل", en: "3-Port Car Charger with Cable" },
    description: { ar: "ثلاثة منافذ وكابل مدمج للراكب الخلفي.", en: "Three ports plus a built-in cable that reaches the back seat." }, specs: [] }),
  P("car-wireless-charger-mount", "car-accessories", "VoltLine", 54900, 41000, 10, "in_stock", { isNew: true,
    name: { ar: "حامل سيارة بشحن لاسلكي", en: "Car Holder with Wireless Charging" },
    description: { ar: "حامل فتحة تكييف يشحن الهاتف لاسلكياً أثناء القيادة.", en: "Air-vent holder that charges the phone wirelessly while driving." }, specs: [] }),
  P("headrest-tablet-holder", "car-accessories", "Harraz Basics", 32900, 24500, 10, "in_stock", {
    name: { ar: "حامل تابلت لمسند الرأس الخلفي", en: "Headrest Tablet Holder" },
    description: { ar: "يثبت على مسند الرأس لمشاهدة الركاب في الخلف.", en: "Mounts to the headrest for back-seat viewing." }, specs: [] }),
  P("car-charger-voltmeter", "car-accessories", "VoltLine", 28900, 21000, 10, "low", {
    name: { ar: "شاحن سيارة بمؤشر جهد البطارية", en: "Car Charger with Battery Voltage Display" },
    description: { ar: "شاشة صغيرة تعرض جهد بطارية السيارة أثناء الشحن.", en: "Small display shows the car battery voltage while charging." }, specs: [] }),
];

export let BRANDS = [...new Set(PRODUCTS.map((p) => p.brand))].sort();

// ── Phase 2 runtime catalog swap ─────────────────────────────────────────────
// In API mode (VITE_API_BASE_URL set) the bootstrap in AppProviders fetches
// the REAL catalog from Django and replaces the demo arrays below via
// setCatalogData(). PRODUCTS/CATEGORIES are `let` live bindings so every
// existing importer sees the swap. catalogSource records where the data
// came from; "api-empty" means the API answered but holds no products —
// the storefront then shows honest empty states, never demo products
// (the demo fallback in API mode requires VITE_DEMO_CATALOG=true).
export type CatalogSource = "demo" | "api" | "api-empty";
export let catalogSource: CatalogSource = "demo";
export function setCatalogData(products: Product[], categories: Category[], source: CatalogSource): void {
  PRODUCTS = products;
  CATEGORIES = categories;
  BRANDS = [...new Set(products.map((p) => p.brand))].sort();
  catalogSource = source;
}
export const GOVERNORATES = [
  { ar: "القاهرة", en: "Cairo" }, { ar: "الجيزة", en: "Giza" }, { ar: "الإسكندرية", en: "Alexandria" },
  { ar: "الدقهلية", en: "Dakahlia" }, { ar: "الشرقية", en: "Sharqia" }, { ar: "الغربية", en: "Gharbia" },
  { ar: "المنوفية", en: "Monufia" }, { ar: "القليوبية", en: "Qalyubia" }, { ar: "البحيرة", en: "Beheira" },
  { ar: "كفر الشيخ", en: "Kafr El Sheikh" }, { ar: "دمياط", en: "Damietta" }, { ar: "بورسعيد", en: "Port Said" },
  { ar: "الإسماعيلية", en: "Ismailia" }, { ar: "السويس", en: "Suez" }, { ar: "الفيوم", en: "Faiyum" },
  { ar: "بني سويف", en: "Beni Suef" }, { ar: "المنيا", en: "Minya" }, { ar: "أسيوط", en: "Asyut" },
  { ar: "سوهاج", en: "Sohag" }, { ar: "قنا", en: "Qena" }, { ar: "الأقصر", en: "Luxor" },
  { ar: "أسوان", en: "Aswan" }, { ar: "البحر الأحمر", en: "Red Sea" }, { ar: "مطروح", en: "Matrouh" },
  { ar: "شمال سيناء", en: "North Sinai" }, { ar: "جنوب سيناء", en: "South Sinai" }, { ar: "الوادي الجديد", en: "New Valley" },
];
export const getProduct = (slug: string): Product | undefined => PRODUCTS.find((p) => p.slug === slug);
export const getCategory = (slug: string): Category | undefined => CATEGORIES.find((c) => c.slug === slug);
export const productsInCategory = (slug: string): Product[] => PRODUCTS.filter((p) => p.category === slug);
