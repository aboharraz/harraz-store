import { Link, useLocation } from "react-router-dom";
import { Check, Phone } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { whatsappLink } from "../../utils/whatsappLink.js";
import { loc } from "../../data/catalog.ts";
import { QUALITY_CLASSES, QUALITY_INFO } from "../../domain/quality/quality.ts";
// Static information pages (footer «الدعم» + «الشركة», 2026-12-12):
// real Arabic/English content stating only what the store actually
// does. Known rules: Egypt only, mobile accessories retail +
// wholesale, WhatsApp orders/support 201043374349, hotline
// 01068454058 (اتصل بنا, tap-to-call), COD, 50% deposit including
// shipping (deposit channels are shown in checkout / the WhatsApp
// order flow only — never in the footer or here), wholesale prices
// for administration-approved wholesale accounts only at per-product MOQ 30,
// 2-year warranty on all products. No shipping fees/timelines are
// invented — unknown figures are confirmed with the order on
// WhatsApp. Unpublished policy details are marked as such.
const KEYS: Record<string, string> = { "/about": "pages.about", "/contact": "pages.contact", "/faq": "pages.faq", "/shipping": "pages.shipping", "/returns-warranty": "pages.returnsWarranty", "/privacy": "pages.privacy", "/terms": "pages.terms" };
export const HOTLINE_NUMBER = "01068454058";
export const HOTLINE_TEL = "tel:+201068454058";

function bodyFor(pathname: string, demo: boolean): { ar: string[]; en: string[] } {
  const depositAr = "العربون 50% من إجمالي الطلب شاملًا الشحن، وتظهر قنوات دفع العربون عند إتمام الشراء وفي رسالة واتساب الطلب، ثم يُرسل إيصال الدفع على واتساب. الحجز غير مؤكد حتى يتحقق المتجر من العربون، والمبلغ المتبقي يُدفع عند الاستلام.";
  const depositEn = "The deposit is 50% of the order total including shipping. Deposit payment channels are shown at checkout and in the WhatsApp order message; send the payment receipt on WhatsApp. The reservation is not confirmed until the store verifies the deposit, and the remaining balance is paid on delivery.";
  switch (pathname) {
    case "/about": return {
      ar: ["حراز ستور — متجر مصري متخصص في إكسسوارات الموبايل، يبيع قطاعي للعملاء وجملة لتجار الجملة المسجلين، والتوصيل داخل مصر فقط.",
        "تقدر تطلب من غير حساب: اختر منتجاتك، واملأ اسمك ورقم موبايلك ومحافظتك وعنوانك بالتفصيل، وهيكمل طلبك على واتساب برقم طلب واضح وتفاصيل كاملة. ولو عملت حساب، هتلاقي طلباتك وإشعاراتك ومفضلتك في صفحة «حسابي».",
        "كل منتجاتنا عليها ضمان سنتين ضد عيوب الصناعة. أسعار الجملة متاحة فقط لحسابات تجار الجملة المعتمدة من إدارة المتجر، وتُطبق عند شراء الحد الأدنى لكل منتج (30 قطعة من نفس المنتج).",
        depositAr],
      en: ["HARRAZ STORE is an Egyptian store specialising in mobile accessories, selling retail to customers and wholesale to registered wholesale traders, with delivery inside Egypt only.",
        "You can order without an account: choose your products, enter your name, mobile, governorate and detailed address, and your order continues on WhatsApp with a clear order number and full details. With an account, your orders, notifications and wishlist live on your My Account page.",
        "All our products carry a 2-year warranty against manufacturing defects. Wholesale prices are available only to wholesale accounts approved by the store administration and apply at each product's minimum quantity (30 pieces of the same product).",
        depositEn] };
    case "/contact": return {
      ar: ["للطلبات والدعم وطلبات الجملة، كلمنا على واتساب: 201043374349 — ده رقم الطلبات والدعم على واتساب.",
        "وللاتصال المباشر، الخط الساخن ظاهر تحت — اضغط عليه للاتصال فورًا."],
      en: ["For orders, support and wholesale inquiries, message us on WhatsApp: 201043374349 — that is the WhatsApp orders/support number.",
        "For a direct call, the hotline is shown below — tap it to call now."] };
    case "/faq": return {
      ar: ["إزاي أطلب؟ اختر منتجاتك وحطها في السلة، وبعدين املأ بياناتك (الاسم، رقم الموبايل، المحافظة، العنوان بالتفصيل) عند إتمام الشراء. هيتفتح واتساب برسالة فيها طلبك كامل: المنتجات والكميات والأسعار والإجمالي والعربون المطلوب. تقدر تطلب من غير حساب، أو تعمل حساب لمتابعة طلباتك من صفحة «حسابي».",
        "إيه وسائل الدفع؟ الدفع عند الاستلام، أو عربون 50% من الإجمالي شاملًا الشحن يُدفع قبل تأكيد الحجز، والمتبقي عند الاستلام. فوري غير مفعّلة حاليًا فلا يمكن إصدار كود دفع بها.",
        depositAr,
        "الشحن بكام وبياخد قد إيه؟ رسوم الشحن وموعد التوصيل بيأكدهما المتجر مع طلبك على واتساب حسب محافظتك — لا نعرض أرقامًا غير مؤكدة هنا.",
        "أسعار الجملة لمين؟ لحسابات تجار الجملة المعتمدة من إدارة المتجر فقط. سجّل طلب جملة باسم متجرك أو قدّم طلبًا من حسابك الحالي، وطلبك هيتراجع ويتوافق عليه من الإدارة. سعر الجملة يُطبق عندما تبلغ كمية المنتج الواحد حدّه الأدنى (30 قطعة من نفس المنتج) — كميات منتجات مختلفة لا تُجمع أبدًا.",
        "الضمان قد إيه؟ كل المنتجات عليها ضمان سنتين ضد عيوب الصناعة. ولأي استفسار عن الاستبدال أو الضمان كلمنا على واتساب 201043374349 برقم طلبك.",
        "إزاي أتابع طلبي؟ من صفحة «تتبع الطلب» برقم الطلب ورقم الموبايل المستخدم في الطلب، أو من صفحة «حسابي» لو طلبت وانت مسجل دخول."],
      en: ["How do I order? Add products to your cart, then enter your details (name, mobile, governorate, detailed address) at checkout. WhatsApp opens with your full order: items, quantities, prices, total and the required deposit. You can order without an account, or create one to follow your orders from My Account.",
        "What payment methods are available? Cash on Delivery, or a 50% deposit of the total including shipping paid before the reservation is confirmed, with the rest on delivery. Fawry is not activated yet, so no Fawry payment code can be issued.",
        depositEn,
        "How much is shipping and how long does it take? The store confirms the shipping fee and delivery timing with your order on WhatsApp according to your governorate — no unconfirmed figures are shown here.",
        "Who gets wholesale prices? Wholesale accounts approved by the store administration only. Register a wholesale request with your shop name, or apply from your current account — your request will be reviewed and approved by the administration. The wholesale price applies when one product's quantity reaches its minimum (30 pieces of the same product) — quantities of different products never combine.",
        "How long is the warranty? All products carry a 2-year warranty against manufacturing defects. For exchange or warranty questions, message WhatsApp 201043374349 with your order number.",
        "How do I track my order? From the Track Your Order page with your order number and the mobile used for the order, or from My Account if you ordered while signed in."] };
    case "/shipping": return {
      ar: ["التوصيل داخل مصر فقط، لجميع المحافظات. عند إتمام الشراء اختر محافظتك واكتب عنوانك بالتفصيل — لا نطلب مدينة منفصلة، العنوان التفصيلي يكفي مع المحافظة.",
        "رسوم الشحن تُحسب حسب المحافظة وتظهر لك تقديريًا عند إتمام الشراء إن كانت متاحة، والرقم النهائي يؤكده المتجر مع طلبك على واتساب. موعد التوصيل يؤكده المتجر مع الطلب أيضًا — لا نعلن مواعيد أو رسومًا غير مؤكدة هنا.",
        "العربون 50% من إجمالي الطلب شاملًا الشحن، والمبلغ المتبقي يُدفع عند الاستلام. تأكد من صحة رقم موبايلك وعنوانك حتى يقدر المتجر يتواصل معاك لتأكيد الطلب والتوصيل."],
      en: ["Delivery is inside Egypt only, to all governorates. At checkout, choose your governorate and enter your detailed address — no separate city is asked for; the detailed address plus governorate is enough.",
        "The shipping fee depends on your governorate and is shown as an estimate at checkout when available; the final figure is confirmed by the store with your order on WhatsApp. Delivery timing is also confirmed with the order — no unconfirmed fees or timelines are announced here.",
        "The deposit is 50% of the order total including shipping, and the remaining balance is paid on delivery. Please make sure your mobile number and address are correct so the store can reach you to confirm the order and delivery."] };
    case "/returns-warranty": return {
      ar: ["كل منتجات حراز ستور عليها ضمان سنتين ضد عيوب الصناعة.",
        "لو وصلك منتج فيه عيب أو مشكلة، كلمنا على واتساب 201043374349 برقم طلبك ووصف المشكلة، وهنراجع معاك حالة المنتج والضمان ونقولك الخطوة الجاية بوضوح.",
        "شروط ومدة الاستبدال والاسترجاع النهائية لم تُنشر بعد بصيغة رسمية — اسألنا على واتساب قبل الشراء لو النقطة دي مهمة لطلبك، وهنرد عليك بما هو مطبق فعلًا من غير وعود غير مؤكدة."],
      en: ["All HARRAZ STORE products carry a 2-year warranty against manufacturing defects.",
        "If a product arrives with a defect or a problem, message WhatsApp 201043374349 with your order number and a description of the problem; we will review the product and warranty status with you and tell you the next step clearly.",
        "The final exchange/returns window and conditions have not been published in official form yet — ask us on WhatsApp before ordering if this matters for your order, and we will answer with what actually applies, without unconfirmed promises."] };
    case "/privacy": return demo ? {
      ar: ["في الوضع التجريبي تُحفظ السلة والمفضلة واللغة على جهازك فقط (localStorage بمفاتيح محددة)، ولا تُرسل بيانات طلب إلى خادم."],
      en: ["In demo mode, cart, wishlist and language are stored only on your device (localStorage under allow-listed keys), and no order data is sent to a server."] } : {
      ar: ["عند إتمام طلب تُرسل بياناتك (الاسم، رقم الموبايل، المحافظة، العنوان بالتفصيل، ملاحظات الطلب) إلى نظام المتجر لتنفيذ الطلب والتواصل معك بشأنه، وتظهر في رسالة واتساب الطلب التي ترسلها أنت للمتجر.",
        "لو عملت حساب، بيتحفظ بريدك واسمك ورقم موبايلك وطلباتك في نظام المتجر عشان تقدر تتابعها من صفحة «حسابي». جلسة تسجيل الدخول بتتحفظ في كوكي آمن من الخادم، ولا تُحفظ كلمة مرورك في متصفحك.",
        "السلة والمفضلة واللغة تُحفظ على جهازك (localStorage)، والكتالوج العام قد يُحفظ مؤقتًا على جهازك لتسريع التصفح — أسعار الجملة لا تُحفظ في هذا الكاش أبدًا. رقم الطلب وحالته فقط يُحفظان في جلسة المتصفح.",
        "لا نبيع بياناتك. للاستفسار عن بياناتك تواصل على واتساب 201043374349. سياسة الخصوصية القانونية الكاملة ينشرها مالك المتجر."],
      en: ["When you place an order, your details (name, mobile, governorate, detailed address, order notes) are sent to the store system to fulfil the order and contact you about it, and they appear in the WhatsApp order message you send to the store.",
        "If you create an account, your email, name, mobile and orders are stored in the store system so you can follow them from My Account. Your sign-in session is kept in a secure server cookie; your password is never stored in your browser.",
        "Cart, wishlist and language are stored on your device (localStorage), and the public catalog may be cached temporarily on your device to speed up browsing — wholesale prices are never kept in that cache. Only the order number and status are kept in the browser session.",
        "We do not sell your data. For data questions, message WhatsApp 201043374349. The full legal privacy policy is published by the store owner."] };
    case "/terms": return {
      ar: ["الأسعار بالجنيه المصري، والبيع والتوصيل داخل مصر فقط. المنتجات إكسسوارات موبايل قطاعي وجملة — لا نبيع هواتف.",
        "الطلب يكتمل عبر واتساب: فتح واتساب أو إرسال الرسالة لا يعني الدفع ولا تأكيد الحجز. الحجز يُؤكد فقط بعد ما يتحقق المتجر من عربون 50% من الإجمالي شاملًا الشحن، والمتبقي يُدفع عند الاستلام. الدفع عند الاستلام متاح، وفوري غير مفعّلة حاليًا.",
        "أسعار الجملة متاحة فقط لحسابات تجار الجملة المعتمدة من إدارة المتجر، وتُطبق عند بلوغ كمية المنتج الواحد حدّه الأدنى (30 قطعة من نفس المنتج) — كميات منتجات مختلفة لا تُجمع. الإجمالي النهائي شاملًا الشحن يؤكده نظام المتجر عند تسجيل الطلب.",
        "كل المنتجات عليها ضمان سنتين ضد عيوب الصناعة. الشروط والأحكام القانونية الكاملة ينشرها مالك المتجر، وما هو مكتوب هنا هو ملخص ما هو مطبق فعلًا في المتجر."],
      en: ["Prices are in Egyptian pounds, and sales and delivery are inside Egypt only. Products are mobile accessories, retail and wholesale — we do not sell phones.",
        "Orders are completed via WhatsApp: opening WhatsApp or sending the message does not mean payment or a confirmed reservation. A reservation is confirmed only after the store verifies the 50% deposit of the total including shipping, with the rest paid on delivery. Cash on Delivery is available; Fawry is not activated yet.",
        "Wholesale prices are available only to wholesale accounts approved by the store administration and apply when a single product's quantity reaches its minimum (30 pieces of the same product) — quantities of different products never combine. The final total including shipping is confirmed by the store system when the order is placed.",
        "All products carry a 2-year warranty against manufacturing defects. The full legal Terms & Conditions are published by the store owner; what is written here summarises what actually applies in the store."] };
    case "/quality": return {
      ar: ["في حراز ستور بنصنف جودة كل منتج بصراحة، والتصنيف ظاهر على كارت المنتج وصفحته. لو مش متأكدين من المصدر بنكتب «غير موثق» — مش بندّعي حاجة مش متأكدين منها.",
        "كل منتجاتنا عليها ضمان سنتين ضد عيوب الصناعة، وصور المنتجات صور توضيحية للمنتج. المواصفات المعروضة هي كما وردتنا من غير إضافة تقييمات أو أرقام مبيعات وهمية."],
      en: ["At HARRAZ STORE we classify every product's quality honestly, and the class is shown on the product card and page. If we are not sure of the source we write “Unverified” — we never claim what we have not verified.",
        "All our products carry a 2-year warranty against manufacturing defects, and product photos are illustrative product images. Specifications are shown as received, with no invented ratings or sales figures."] };
    default: return { ar: [], en: [] };
  }
}

export function StaticPage() {
  const { pathname } = useLocation();
  const { t, locale } = useLocale();
  const demo = useCatalogState().source === "demo";
  const paragraphs = bodyFor(pathname, demo)[loc(locale)];
  const ar = loc(locale) === "ar";
  return (
    <section className="container page-shell">
      <h1>{pathname === "/quality" ? (ar ? "تصنيف الجودة" : "Quality classification") : t(KEYS[pathname] ?? "pages.about")}</h1>
      <div style={{ maxWidth: 760, marginInline: "auto", paddingInline: "var(--space-2)" }}>
        {paragraphs.length
          ? paragraphs.map((p, i) => <p key={i} style={{ marginTop: i ? 14 : 0 }}>{p}</p>)
          : <p>{t("shop.staticFallback")}</p>}

        {pathname === "/about" && (
          <div style={{ marginTop: 26, display: "grid", gap: 14, textAlign: "center" }}>
            <article style={{ padding: "18px 16px", borderRadius: 16, background: "var(--surface, rgba(255,255,255,0.04))" }}>
              <h2 style={{ margin: "0 0 8px", fontSize: "1.15rem" }}>{t("shop.retailTitle")}</h2>
              <p className="text-muted" style={{ margin: 0 }}>{t("shop.retailBody")}</p>
            </article>
            <article style={{ padding: "18px 16px", borderRadius: 16, background: "var(--surface, rgba(255,255,255,0.04))" }}>
              <h2 style={{ margin: "0 0 8px", fontSize: "1.15rem" }}>{t("shop.wholesaleTitle")}</h2>
              <p className="text-muted" style={{ margin: "0 0 14px" }}>{t("shop.wholesaleBody")}</p>
              <Link to="/wholesale" className="btn btn-secondary btn-md">{t("shop.wholesaleCta")}</Link>
            </article>
            <article style={{ padding: "18px 16px", borderRadius: 16, background: "var(--surface, rgba(255,255,255,0.04))" }}>
              <h2 style={{ margin: "0 0 12px", fontSize: "1.15rem" }}>{t("shop.trustTitle")}</h2>
              <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
                {[t("shop.trust1"), t("shop.trust2"), t("shop.trust3"), t("shop.trust4")].map((x) => (
                  <li key={x} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
                    <Check size={15} strokeWidth={3} aria-hidden="true" /> {x}
                  </li>
                ))}
              </ul>
            </article>
          </div>
        )}
        {pathname === "/quality" && (
          <div style={{ marginTop: 26, display: "grid", gap: 14, textAlign: "center" }}>
            {QUALITY_CLASSES.map((code) => (
              <article key={code} style={{ padding: "18px 16px", borderRadius: 16, background: "var(--surface, rgba(255,255,255,0.04))", border: "1px solid rgba(199,205,214,0.35)" }}>
                <h2 style={{ margin: "0 0 8px", fontSize: "1.15rem" }}>{QUALITY_INFO[code].label[loc(locale)]}</h2>
                <p className="text-muted" style={{ margin: 0 }}>{QUALITY_INFO[code].explain[loc(locale)]}</p>
              </article>
            ))}
            <article style={{ padding: "18px 16px", borderRadius: 16, background: "#4A2C1A" }}>
              <h2 style={{ margin: "0 0 8px", fontSize: "1.15rem", color: "#F5EFE8" }}>{ar ? "الضمان" : "Warranty"}</h2>
              <p style={{ margin: 0, color: "#F5EFE8" }}>{ar ? "ضمان سنتين ضد عيوب الصناعة على كل المنتجات." : "2-year warranty against manufacturing defects on all products."}</p>
            </article>
          </div>
        )}
        {pathname === "/contact" && (
          <>
            <p style={{ marginTop: 22 }}>
              <a className="btn btn-primary btn-lg" href={HOTLINE_TEL}
                aria-label={ar ? `الخط الساخن ${HOTLINE_NUMBER}` : `Hotline ${HOTLINE_NUMBER}`}>
                <Phone size={18} aria-hidden="true" />
                {ar ? "الخط الساخن" : "Hotline"}: <span className="ltr-isolate">{HOTLINE_NUMBER}</span>
              </a>
            </p>
            <p style={{ marginTop: 14 }}>
              <a className="btn btn-secondary btn-lg" href={whatsappLink("HARRAZ STORE support")} target="_blank" rel="noreferrer">
                {ar ? "واتساب الطلبات والدعم" : "WhatsApp orders & support"}: <span className="ltr-isolate">201043374349</span>
              </a>
            </p>
          </>
        )}
        {pathname === "/returns-warranty" && (
          <p style={{ marginTop: 18 }}>
            <a className="btn btn-primary btn-md" href={whatsappLink("HARRAZ STORE support")} target="_blank" rel="noreferrer">{t("footer.whatsappSupport")}</a>
          </p>
        )}
      </div>
    </section>
  );
}
