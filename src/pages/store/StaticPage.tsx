import { useLocation } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { whatsappLink } from "../../utils/whatsappLink.js";
import { loc } from "../../data/catalog.ts";
import { depositConfig } from "../../config/checkout.config.ts";
// Static information pages (FE-42): copy is mode-aware and states only
// what the store actually does. Known facts: WhatsApp 201043374349,
// Vodafone Cash 01043374349, InstaPay 01068454058, 50% deposit including
// shipping, wholesale account + per-product MOQ (2026-12-12). Policy gaps the
// owner has not published (return window, warranty terms, legal entity)
// are marked as such — nothing is invented.
const KEYS: Record<string, string> = { "/about": "pages.about", "/contact": "pages.contact", "/faq": "pages.faq", "/shipping": "pages.shipping", "/returns-warranty": "pages.returnsWarranty", "/privacy": "pages.privacy", "/terms": "pages.terms" };

function bodyFor(pathname: string, demo: boolean): { ar: string[]; en: string[] } {
  const depositAr = "العربون 50% من إجمالي الطلب شاملًا الشحن، ويُدفع عبر فودافون كاش إلى 01043374349 أو إنستا باي إلى 01068454058، ثم يُرسل الإيصال على واتساب. الحجز غير مؤكد حتى يتحقق المتجر من العربون.";
  const depositEn = "The deposit is 50% of the order total including shipping, paid via Vodafone Cash to 01043374349 or InstaPay to 01068454058, with the receipt sent on WhatsApp. The reservation is not confirmed until the store verifies the deposit.";
  switch (pathname) {
    case "/about": return {
      ar: ["حراز ستور — متجر إكسسوارات موبايل مصري يبيع قطاعي وجملة. الدفع عند الاستلام أو بعربون واتساب 50%.", depositAr],
      en: ["HARRAZ STORE is an Egyptian mobile-accessories store selling retail and wholesale. Pay Cash on Delivery or with a 50% WhatsApp deposit.", depositEn] };
    case "/contact": return {
      ar: ["للدعم وطلبات الجملة تواصل معنا على واتساب: 201043374349.", "فودافون كاش: 01043374349 — إنستا باي: 01068454058."],
      en: ["For support and wholesale orders, message us on WhatsApp: 201043374349.", "Vodafone Cash: 01043374349 — InstaPay: 01068454058."] };
    case "/faq": return {
      ar: ["وسائل الدفع: الدفع عند الاستلام، أو عربون 50% عبر واتساب. فوري غير مفعّلة حاليًا.", depositAr,
        "أسعار الجملة تُطبق تلقائيًا عندما تبلغ كمية المنتج الواحد الحد الأدنى الخاص به (MOQ) — كميات منتجات مختلفة لا تُجمع.",
        "تُختار المحافظة والمدينة عند إتمام الشراء، ورسوم الشحن يؤكدها المتجر مع الطلب."],
      en: ["Payment methods: Cash on Delivery, or a 50% WhatsApp deposit. Fawry is not activated yet.", depositEn,
        "Wholesale prices apply automatically when one product's quantity reaches its own minimum (MOQ) — quantities of different products never combine.",
        "Governorate and city are chosen at checkout; the store confirms the shipping fee with your order."] };
    case "/shipping": return {
      ar: ["التوصيل داخل مصر. اختر المحافظة والمدينة عند إتمام الشراء — رسوم الشحن وموعد التوصيل يؤكدهما المتجر مع طلبك، ولا تُعرض أرقام غير مؤكدة هنا."],
      en: ["Delivery within Egypt. Choose your governorate and city at checkout — the store confirms the shipping fee and delivery timing with your order; no unconfirmed figures are shown here."] };
    case "/returns-warranty": return {
      ar: ["تختلف مدة الضمان حسب المنتج وتظهر في صفحة المنتج عندما تكون متاحة.",
        "مدة وشروط الاستبدال والاسترجاع النهائية لم ينشرها مالك المتجر بعد — تواصل على واتساب 201043374349 قبل الشراء إذا كان ذلك مهمًا لطلبك."],
      en: ["Warranty periods vary by product and are shown on the product page when available.",
        "The final returns/exchange window and conditions have not been published by the store owner yet — message WhatsApp 201043374349 before ordering if this matters for your order."] };
    case "/privacy": return demo ? {
      ar: ["في الوضع التجريبي تُحفظ السلة والمفضلة واللغة على جهازك فقط (localStorage بمفاتيح محددة)، ولا تُرسل بيانات طلب إلى خادم."],
      en: ["In demo mode, cart, wishlist and language are stored only on your device (localStorage under allow-listed keys), and no order data is sent to a server."] } : {
      ar: ["عند إتمام طلب تُرسل بياناتك (الاسم، رقم الموبايل، المحافظة والمدينة، العنوان، ملاحظات الطلب) إلى نظام المتجر لتنفيذ الطلب والتواصل معك بشأنه.",
        "السلة والمفضلة واللغة تُحفظ على جهازك (localStorage). رقم الطلب وحالته فقط يُحفظان في جلسة المتصفح — لا تُحفظ بياناتك الشخصية الكاملة هناك.",
        "لا نبيع بياناتك. للاستفسار عن بياناتك تواصل على واتساب 201043374349. سياسة الخصوصية القانونية الكاملة ينشرها مالك المتجر."],
      en: ["When you place an order, your details (name, mobile, governorate and city, address, order notes) are sent to the store system to fulfil the order and contact you about it.",
        "Cart, wishlist and language are stored on your device (localStorage). Only the order number and status are kept in the browser session — your full personal details are not stored there.",
        "We do not sell your data. For data questions, message WhatsApp 201043374349. The full legal privacy policy is published by the store owner."] };
    case "/terms": return {
      ar: ["الأسعار بالجنيه المصري. أسعار الجملة متاحة فقط لحسابات تجار الجملة المسجلة، وتُطبق عند بلوغ كمية المنتج الواحد حدّه الأدنى (30 قطعة).",
        depositAr,
        demo ? "الأسعار المعروضة حاليًا بيانات تجريبية للعرض فقط." : "الإجمالي النهائي شاملًا الشحن يؤكده نظام المتجر عند تسجيل الطلب.",
        "الشروط والأحكام القانونية الكاملة ينشرها مالك المتجر."],
      en: ["Prices are in Egyptian pounds. Wholesale prices are available only to registered wholesale accounts and apply when a single product's quantity reaches its minimum (30 pieces).",
        depositEn,
        demo ? "Prices currently shown are synthetic demonstration data." : "The final total including shipping is confirmed by the store system when the order is placed.",
        "The full legal Terms & Conditions are published by the store owner."] };
    default: return { ar: [], en: [] };
  }
}

export function StaticPage() {
  const { pathname } = useLocation();
  const { t, locale } = useLocale();
  const demo = useCatalogState().source === "demo";
  const paragraphs = bodyFor(pathname, demo)[loc(locale)];
  return (
    <section className="container page-shell">
      <h1>{t(KEYS[pathname] ?? "pages.about")}</h1>
      {paragraphs.length
        ? paragraphs.map((p, i) => <p key={i} style={{ marginTop: i ? 12 : 0 }}>{p}</p>)
        : <p>{t("shop.staticFallback")}</p>}
      {(pathname === "/contact" || pathname === "/returns-warranty") && (
        <p style={{ marginTop: 16 }}>
          <a className="btn btn-primary btn-md" href={whatsappLink("HARRAZ STORE support")} target="_blank" rel="noreferrer">{t("footer.whatsappSupport")}</a>
        </p>
      )}
      {pathname === "/contact" && (
        <p className="text-muted" style={{ marginTop: 12 }}>
          {depositConfig.channels.map((c) => `${c.name}: ${c.number}`).join(" · ")}
        </p>
      )}
    </section>
  );
}
