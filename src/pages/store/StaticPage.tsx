import { useLocation } from "react-router-dom";
import { useLocale } from "../../context/LocaleContext.tsx";
import { whatsappLink } from "../../utils/whatsappLink.js";
import { loc } from "../../data/catalog.ts";
// Static information pages. Bodies are structural/honest: they state only what
// the implemented store actually does (COD, governorate at checkout, WhatsApp
// link support). Final policy wording is the store owner's to publish — no
// policy, warranty period, return window or fee is invented here.
const KEYS: Record<string, string> = { "/about": "pages.about", "/contact": "pages.contact", "/faq": "pages.faq", "/shipping": "pages.shipping", "/returns-warranty": "pages.returnsWarranty", "/privacy": "pages.privacy", "/terms": "pages.terms" };
const BODY: Record<string, { ar: string; en: string }> = {
  "/about": { ar: "حراز ستور — متجر إكسسوارات موبايل مصري يبيع قطاعي وجملة. أسعار واضحة، حالة توفر حقيقية على كل منتج، ودفع عند الاستلام.", en: "HARRAZ STORE is an Egyptian mobile-accessories store selling retail and wholesale. Clear prices, a real availability status on every product, and Cash on Delivery." },
  "/contact": { ar: "للدعم وطلبات الجملة استخدم واتساب من الرابط بالأسفل.", en: "For support and wholesale orders, use WhatsApp from the link below." },
  "/faq": { ar: "الدفع عند الاستلام هو وسيلة الدفع المتاحة. تُختار المحافظة عند إتمام الشراء وتُؤكَّد رسوم الشحن مع الطلب. أسعار الجملة تُطبق تلقائيًا في السلة عند بلوغ الحد الأدنى لكمية المنتج.", en: "Cash on Delivery is the available payment method. Your governorate is chosen at checkout and the shipping fee is confirmed with your order. Wholesale prices apply automatically in the cart once a product reaches its minimum quantity." },
  "/shipping": { ar: "التوصيل متاح لجميع المحافظات. اختر محافظتك عند إتمام الشراء — تُؤكَّد رسوم الشحن وموعد التوصيل مع طلبك ولا تُعرض أرقام مخترعة هنا.", en: "Delivery is available to all governorates. Choose yours at checkout — the shipping fee and delivery estimate are confirmed with your order; no invented figures are shown here." },
  "/returns-warranty": { ar: "تختلف مدة الضمان حسب المنتج وتظهر في صفحة كل منتج عندما تكون متاحة. النص النهائي لسياسة الاستبدال والضمان ينشره مالك المتجر.", en: "Warranty periods vary by product and are shown on each product page when available. The final returns & warranty policy text is published by the store owner." },
  "/privacy": { ar: "في الوضع التجريبي تُحفظ بيانات السلة والمفضلة على جهازك فقط (localStorage بمفاتيح محددة)، ولا تُحفظ أي بيانات حساسة. لا يوجد خادم متصل بعد.", en: "In demo mode, cart and wishlist data are stored only on your device (localStorage under allow-listed keys) and no sensitive data is stored. No backend is connected yet." },
  "/terms": { ar: "النص النهائي للشروط والأحكام ينشره مالك المتجر. الأسعار المعروضة في الوضع التجريبي بيانات اصطناعية للعرض فقط.", en: "The final Terms & Conditions text is published by the store owner. Prices shown in demo mode are synthetic demonstration data." },
};
export function StaticPage() {
  const { pathname } = useLocation();
  const { t, locale } = useLocale();
  return (
    <section className="container page-shell">
      <h1>{t(KEYS[pathname] ?? "pages.about")}</h1>
      <p>{BODY[pathname]?.[loc(locale)] ?? t("shop.staticFallback")}</p>
      {pathname === "/contact" && <p style={{ marginTop: 16 }}><a className="btn btn-primary btn-md" href={whatsappLink("HARRAZ STORE support")} target="_blank" rel="noreferrer">{t("footer.whatsappSupport")}</a></p>}
    </section>
  );
}
