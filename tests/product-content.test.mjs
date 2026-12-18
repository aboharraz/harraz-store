import { test } from "node:test";
import assert from "node:assert/strict";
import {
  cleanLocalizedProductContent,
  cleanProductDescription,
  cleanProductSpecs,
  parseProductDescription,
} from "../src/domain/product/productContent.ts";
import { mapApiProduct } from "../src/services/api/catalogApi.ts";

const screenshotDescription = [
  "تقليل ضوضاء ENC، صوت HiFi، بلوتوث 5.3، تحكم باللمس، بطارية طويلة",
  "Colors: أسود",
  "Warranty: 2-year warranty against manufacturing defects / ضمان سنتين ضد عيوب الصناعة",
  "Discount: 23% off retail",
].join("\n");

test("description keeps product prose and removes intake metadata", () => {
  assert.equal(
    cleanProductDescription(screenshotDescription),
    "تقليل ضوضاء ENC، صوت HiFi، بلوتوث 5.3، تحكم باللمس، بطارية طويلة",
  );
  assert.equal(parseProductDescription(screenshotDescription).colors, "أسود");
});

test("specifications drop warranty, discount and the repeated description", () => {
  const specs = cleanProductSpecs([
    { key: "Colors", value: "أسود" },
    { key: "Discount", value: "23% off retail" },
    { key: "Specifications", value: "تقليل ضوضاء ENC، صوت HiFi، بلوتوث 5.3، تحكم باللمس، بطارية طويلة" },
    { key: "Warranty", value: "2-year warranty against manufacturing defects / ضمان سنتين ضد عيوب الصناعة" },
  ], screenshotDescription);

  assert.deepEqual(specs, [
    { k: { ar: "الألوان", en: "Colors" }, v: { ar: "أسود", en: "Black" } },
  ]);
});

test("english intake colours and labels are localised for Arabic shoppers", () => {
  const description = "Box prints 3-IN-1 OTG adapter; connectors shown: Type-C, Lightning\nColors: black/silver\nWarranty: 2-year warranty\nDiscount: 21% off retail";
  const content = cleanLocalizedProductContent({ ar: description, en: description }, [
    { key: "Colors", value: "black/silver" },
    { key: "Specifications", value: "Box prints 3-IN-1 OTG adapter; connectors shown: Type-C, Lightning" },
  ]);

  assert.equal(content.description.ar, "3-IN-1 OTG adapter; connectors shown: Type-C, Lightning");
  assert.deepEqual(content.specs, [
    { k: { ar: "الألوان", en: "Colors" }, v: { ar: "أسود، فضي", en: "Black / Silver" } },
  ]);
});

test("colours buried only in the description move to specifications", () => {
  const content = cleanLocalizedProductContent(
    { ar: "كابل شحن سريع\nColors: white", en: "كابل شحن سريع\nColors: white" },
    [],
  );
  assert.equal(content.description.ar, "كابل شحن سريع");
  assert.equal(content.specs[0].k.ar, "الألوان");
  assert.equal(content.specs[0].v.ar, "أبيض");
  assert.equal(content.specs[0].v.en, "White");
});

test("internal intake notes never reach the customer", () => {
  const description = "60W cable set\nColors: dark green case (box picture)\nWarranty: 2-year warranty\nDiscount: 21% off retail";
  const specs = cleanProductSpecs([
    { key: "Colors", value: "dark green case (box picture)" },
    { key: "Specifications (2)", value: "product itself not shown out of box" },
  ], description);
  assert.deepEqual(specs, [
    { k: { ar: "الألوان", en: "Colors" }, v: { ar: "أخضر غامق علبة", en: "dark green case" } },
  ]);
});

test("API mapping returns clean content end to end", () => {
  const product = mapApiProduct({
    id: 1,
    name: "Earbuds",
    name_ar: "سماعة",
    slug: "earbuds",
    sku: "HZ-0001",
    category: 1,
    category_slug: "earbuds",
    brand: null,
    brand_name: null,
    description: screenshotDescription,
    base_price: "562.50",
    compare_at_price: "730.54",
    min_wholesale_qty: 30,
    status: "ACTIVE",
    is_featured: false,
    quality_class: "HIGH",
    variants: [],
    images: [],
    specifications: [
      { key: "Colors", value: "أسود" },
      { key: "Discount", value: "23% off retail" },
      { key: "Specifications", value: "تقليل ضوضاء ENC، صوت HiFi، بلوتوث 5.3، تحكم باللمس، بطارية طويلة" },
      { key: "Warranty", value: "2-year warranty against manufacturing defects / ضمان سنتين ضد عيوب الصناعة" },
    ],
  });

  assert.doesNotMatch(product.description.ar, /Colors|Warranty|Discount/);
  assert.deepEqual(product.specs.map((s) => s.k.ar), ["الألوان"]);
});
