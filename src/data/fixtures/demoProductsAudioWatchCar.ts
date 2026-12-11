// DEMO FIXTURE — synthetic demonstration data only (Phase 6B).
// NOT real inventory, NOT real prices. Loaded ONLY in dev
// (import.meta.env.DEV) or with explicit VITE_DEMO_CATALOG=true via the
// dynamic import in src/data/catalog.ts, so production builds without
// that flag exclude this data from the bundle entirely. Tests seed the
// runtime catalog from this fixture explicitly.
// Audio + smartwatch + car accessories (24 synthetic SKUs).
import type { Product } from "../catalog.ts";
import { demoProduct as P } from "./demoProductFactory.ts";

export const DEMO_PRODUCTS_AUDIO_WATCH_CAR: Product[] = [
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
