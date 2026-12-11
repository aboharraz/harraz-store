// DEMO FIXTURE — synthetic demonstration data only (Phase 6B).
// NOT real inventory, NOT real prices. Loaded ONLY in dev
// (import.meta.env.DEV) or with explicit VITE_DEMO_CATALOG=true via the
// dynamic import in src/data/catalog.ts, so production builds without
// that flag exclude this data from the bundle entirely. Tests seed the
// runtime catalog from this fixture explicitly.
// Chargers + cables + power banks (24 synthetic SKUs).
import type { Product } from "../catalog.ts";
import { demoProduct as P } from "./demoProductFactory.ts";

export const DEMO_PRODUCTS_POWER: Product[] = [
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
];
