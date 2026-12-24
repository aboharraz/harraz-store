import { Link, useLocation } from "react-router-dom";
import { Check, Phone } from "lucide-react";
import { useLocale } from "../../context/LocaleContext.tsx";
import { useCatalogState } from "../../context/CatalogContext.tsx";
import { whatsappLink } from "../../utils/whatsappLink.js";
import { loc } from "../../data/catalog.ts";
import { PRICE_SEGMENT_FILTER_CLASSES, QUALITY_INFO } from "../../domain/quality/quality.ts";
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
const KEYS: Record<string, string> = { "/about": "pages.about", "/contact": "pages.contact", "/faq": "pages.faq", "/shipping": "pages.shipping", "/returns-warranty": "pages.returnsWarranty", "/returns": "pages.returnsWarranty", "/privacy": "pages.privacy", "/terms": "pages.terms" };
export const HOTLINE_NUMBER = "01068454058";
export const HOTLINE_TEL = "tel:+201068454058";

function bodyFor(pathname: string, demo: boolean): { ar: string[]; en: string[] } {
  const depositAr = "متدفعش العربون قبل تأكيد التوفر: المتجر هيأكد الأول إن المنتجات متاحة، وبعدها بس بيُطلب عربون 50% من إجمالي الطلب شاملًا نصيبك من الشحن (60%، والمتجر يدفع 40%)، وتظهر قنوات الدفع عند إتمام الشراء وفي رسالة واتساب، ثم يُرسل إيصال الدفع على واتساب. المبلغ المتبقي يُدفع عند الاستلام.";
  const depositEn = "Do not pay the deposit before availability is confirmed: the store first confirms the items are available, and only then is the 50% deposit of the order total including your 60% shipping share (the store pays 40%) requested. Payment channels are shown at checkout and in the WhatsApp order message; send the payment receipt on WhatsApp. The remaining balance is paid on delivery.";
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
        "إيه وسائل الدفع؟ الدفع عند الاستلام، أو عربون 50% من الإجمالي شاملًا نصيبك من الشحن (60%، والمتجر يدفع 40%)، وبيُدفع بس بعد ما المتجر يأكد إن المنتجات متاحة، والمتبقي عند الاستلام. فوري غير مفعّلة حاليًا فلا يمكن إصدار كود دفع بها.",
        depositAr,
        "الشحن بكام وبياخد قد إيه؟ رسوم الشحن بيأكدها المتجر مع طلبك على واتساب حسب محافظتك، ومواعيد الشحن: عملية الشحن بتتم يوم الأربعاء أو الخميس من كل أسبوع، فطلبك بيتحرك في أقرب يوم شحن بعد تأكيد التوفر والعربون.",
        "أسعار الجملة لمين؟ لحسابات تجار الجملة المعتمدة من إدارة المتجر فقط. سجّل طلب جملة باسم متجرك أو قدّم طلبًا من حسابك الحالي، وطلبك هيتراجع ويتوافق عليه من الإدارة. سعر الجملة يُطبق عندما تبلغ كمية المنتج الواحد حدّه الأدنى (30 قطعة من نفس المنتج) — كميات منتجات مختلفة لا تُجمع أبدًا.",
        "الضمان قد إيه؟ كل المنتجات عليها ضمان سنتين ضد عيوب الصناعة. ولأي استفسار عن الاستبدال أو الضمان كلمنا على واتساب 201043374349 برقم طلبك.",
        "إزاي أتابع طلبي؟ من صفحة «تتبع الطلب» برقم الطلب ورقم الموبايل المستخدم في الطلب، أو من صفحة «حسابي» لو طلبت وانت مسجل دخول."],
      en: ["How do I order? Add products to your cart, then enter your details (name, mobile, governorate, detailed address) at checkout. WhatsApp opens with your full order: items, quantities, prices, total and the required deposit. You can order without an account, or create one to follow your orders from My Account.",
        "What payment methods are available? Cash on Delivery, or a 50% deposit of the total including your 60% shipping share (the store pays 40%), paid only after the store confirms the items are available, with the rest on delivery. Fawry is not activated yet, so no Fawry payment code can be issued.",
        depositEn,
        "How much is shipping and how long does it take? The store confirms the shipping fee with your order on WhatsApp according to your governorate. Shipping days: orders are shipped on Wednesday or Thursday of each week, so your order moves on the nearest shipping day after availability and deposit confirmation.",
        "Who gets wholesale prices? Wholesale accounts approved by the store administration only. Register a wholesale request with your shop name, or apply from your current account — your request will be reviewed and approved by the administration. The wholesale price applies when one product's quantity reaches its minimum (30 pieces of the same product) — quantities of different products never combine.",
        "How long is the warranty? All products carry a 2-year warranty against manufacturing defects. For exchange or warranty questions, message WhatsApp 201043374349 with your order number.",
        "How do I track my order? From the Track Your Order page with your order number and the mobile used for the order, or from My Account if you ordered while signed in."] };
    case "/shipping": return {
      ar: ["مواعيد الشحن: عملية الشحن بتتم يوم الأربعاء أو الخميس من كل أسبوع، فطلبك بيتحرك في أقرب يوم شحن بعد تأكيد التوفر والعربون.","التوصيل داخل مصر فقط، لجميع المحافظات. عند إتمام الشراء اختر محافظتك ومنطقة التوصيل إن وُجدت واكتب عنوانك بالتفصيل.",
        "الشحن بالمشاركة: إنت تدفع 60% من رسوم الشحن والمتجر يدفع 40%. نصيبك بيظهر عند إتمام الشراء ويدخل في الإجمالي والعربون. في الدقهلية اختر منطقة التوصيل عند إتمام الشراء وستظهر رسومها (نبروه 15 جنيهًا، والقرى المجاورة لنبروه 30 جنيهًا بسعر خاص — قبل تقسيم 60/40)، والرسوم اللي لسه مش مؤكدة لمحافظتك بيأكدها المتجر معاك على واتساب قبل أي دفع — لا نعرض أرقامًا غير مؤكدة.",
        "متدفعش العربون قبل تأكيد التوفر: بعد تسجيل طلبك، المتجر هيأكد الأول إن المنتجات متاحة، وبعدها بس هيطلب عربون 50% من الإجمالي شاملًا نصيبك من الشحن، والمتبقي عند الاستلام."],
      en: ["Shipping days: orders are shipped on Wednesday or Thursday of each week, so your order moves on the nearest shipping day after availability and deposit confirmation.", "Delivery is inside Egypt only, to all governorates. At checkout, choose your governorate and delivery area where available, and enter your detailed address.",
        "Shipping is shared: you pay 60% of the shipping fee and the store pays 40%. Your share is shown at checkout and included in the total and deposit. In Dakahlia, choose your delivery area at checkout to see its fee (Nabroh 15 EGP, neighbouring villages of Nabroh 30 EGP special price — before the 60/40 split); any fee not yet confirmed for your governorate is confirmed with you on WhatsApp before any payment — no unconfirmed figures are shown.",
        "Do not pay the deposit before availability is confirmed: after your order is registered, the store first confirms the items are available, and only then asks for the 50% deposit of the total including your shipping share, with the rest on delivery."] };
    case "/returns":
    case "/returns-warranty": return {
      ar: ["الاستبدال والاسترجاع — تغيير الرأي: تقدر تستبدل المنتج أو ترجّعه خلال 14 يوم من الاستلام، بشرط يكون بحالته الأصلية وبكامل ملحقاته وعلبته، وبيتخصم 10% من سعر المنتج. المنتجات المفتوحة اللي مينفعش تتباع تاني بحالتها الأصلية (زي اسكرينات الحماية المركّبة وسماعات الأذن المستخدمة لأسباب صحية) مستثناة من إرجاع تغيير الرأي.",
        "العيب أو عدم المطابقة: لو وصلك منتج معيب أو غير مطابق للي طلبته، تقدر تستبدله أو ترجّعه وتسترد قيمته كاملة خلال 30 يوم من الاستلام، من غير أي خصم ومن غير أي تكلفة إضافية عليك بما فيها شحن الإرجاع.",
        "رد المبلغ بيتم خلال 7 أيام من استلامنا المنتج المُرجع، بنفس وسيلة الدفع (فودافون كاش / إنستاباي) ما لم نتفق على وسيلة تانية. لبدء طلب استبدال أو إرجاع كلمنا على واتساب 201043374349 برقم الطلب وصورة المنتج.",
        "الشحن بالمشاركة: إنت تدفع 60% من رسوم الشحن والمتجر يدفع 40%. ومتدفعش العربون قبل ما المتجر يأكد إن المنتجات متاحة — هنسألك الأول هل المنتج متاح، وبعد التأكيد بس بييجي دور العربون.",
        "طلبات الجملة تخضع لاتفاق منفصل مع إدارة المتجر. وكل منتجات حراز ستور عليها ضمان سنتين ضد عيوب الصناعة (إصلاح أو استبدال)، ولا يشمل الكسر أو سوء الاستخدام أو تلف السوائل. الخط الساخن لحماية المستهلك: 19588."],
      en: ["Exchange & returns — change of mind: you may exchange or return an item within 14 days of delivery, provided it is in its original condition with all accessories and packaging; 10% of the item price is deducted. Opened items that cannot be resold in their original condition (such as installed screen protectors and used earphones, for hygiene reasons) are excluded from change-of-mind returns.",
        "Defect or non-conformity: if an item arrives defective or not as ordered, you may exchange or return it for a full refund within 30 days of delivery, with no deduction and no extra cost to you, including return shipping.",
        "Refunds are issued within 7 days of our receiving the returned item, via the original payment method (Vodafone Cash / InstaPay) unless agreed otherwise. To start a return, message WhatsApp 201043374349 with your order number and a photo of the item.",
        "Shipping is shared: you pay 60% of the shipping fee and the store pays 40%. And do not pay the deposit before the store confirms the items are available — we check availability first, and only then is the deposit due.",
        "Wholesale orders are subject to a separate agreement with the store administration. All HARRAZ STORE products carry a 2-year warranty against manufacturing defects (repair or replacement); accidental damage, misuse and liquid damage are not covered. Consumer Protection hotline: 19588."] };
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
        "الطلب يكتمل عبر واتساب: فتح واتساب أو إرسال الرسالة لا يعني الدفع ولا تأكيد الحجز. المتجر بيأكد الأول إن المنتجات متاحة، وبعدها بس بيُطلب عربون 50% من الإجمالي شاملًا نصيبك من الشحن (60%، والمتجر يدفع 40%)، والحجز يُؤكد بعد التحقق من العربون، والمتبقي يُدفع عند الاستلام. الدفع عند الاستلام متاح، وفوري غير مفعّلة حاليًا.",
        "أسعار الجملة متاحة فقط لحسابات تجار الجملة المعتمدة من إدارة المتجر، وتُطبق عند بلوغ كمية المنتج الواحد حدّه الأدنى (30 قطعة من نفس المنتج) — كميات منتجات مختلفة لا تُجمع. الإجمالي النهائي شاملًا الشحن يؤكده نظام المتجر عند تسجيل الطلب.",
        "كل المنتجات عليها ضمان سنتين ضد عيوب الصناعة. مواعيد الشحن: يوم الأربعاء أو الخميس من كل أسبوع بعد تأكيد التوفر والعربون. الاستبدال والاسترجاع: تغيير الرأي خلال 14 يومًا بخصم 10%، والعيب أو عدم المطابقة خلال 30 يومًا من غير خصم، ورد المبلغ خلال 7 أيام من استلامنا المُرجع — التفاصيل في صفحة الاستبدال والاسترجاع والضمان. الشروط والأحكام القانونية الكاملة ينشرها مالك المتجر، وما هو مكتوب هنا هو ملخص ما هو مطبق فعلًا في المتجر."],
      en: ["Prices are in Egyptian pounds, and sales and delivery are inside Egypt only. Products are mobile accessories, retail and wholesale — we do not sell phones.",
        "Orders are completed via WhatsApp: opening WhatsApp or sending the message does not mean payment or a confirmed reservation. The store first confirms the items are available, and only then is the 50% deposit of the total including your 60% shipping share (the store pays 40%) requested; a reservation is confirmed after the deposit is verified, with the rest paid on delivery. Cash on Delivery is available; Fawry is not activated yet.",
        "Wholesale prices are available only to wholesale accounts approved by the store administration and apply when a single product's quantity reaches its minimum (30 pieces of the same product) — quantities of different products never combine. The final total including shipping is confirmed by the store system when the order is placed.",
        "All products carry a 2-year warranty against manufacturing defects. Shipping days: Wednesday or Thursday of each week, after availability and deposit confirmation. Exchange & returns: change of mind within 14 days with a 10% deduction; defect or non-conformity within 30 days with no deduction; refunds within 7 days of our receiving the returned item — see the Exchange, Returns & Warranty page. The full legal Terms & Conditions are published by the store owner; what is written here summarises what actually applies in the store."] };
    case "/quality": return {
      ar: ["في حراز ستور بنعرض لكل منتج «فئة سعرية» مبنية على نطاق سعر شرائنا للمنتج من المورد مقارنة بباقي منتجات فئته: فئة سعرية متوسطة، أو فئة سعرية عالية، أو أقل من النطاق. هتلاقي فئة كل منتج جوه صفحته في قسم الفئة السعرية والضمان، ومش بتظهر على كروت المنتجات.",
        "مهم تعرف: الفئة السعرية دي تصنيف حسب سعر الشراء من المورد فقط، وهي ليست ضمانًا لجودة أعلى أو أقل. المنتج اللي لسه مفيش تكلفة شراء مسجلة ليه بيبقى غير مصنف ومش بنعرض ليه أي فئة لحد ما البيانات تكتمل.",
        "كل منتجاتنا عليها ضمان سنتين ضد عيوب الصناعة، وصور المنتجات صور توضيحية للمنتج. المواصفات المعروضة هي كما وردتنا من غير إضافة تقييمات أو أرقام مبيعات وهمية."],
      en: ["At HARRAZ STORE each product carries a price segment based on the price range at which we buy it from the supplier compared with the rest of its category: Mid Price Segment, High Price Segment, or Below Range. You will find each product's segment inside its page, in the price segment & warranty section — never on product cards.",
        "Important: this segment is a classification by supplier purchase price only; it is not a guarantee of higher or lower quality. A product with no recorded purchase cost yet stays unclassified, and we show no segment for it until the data is complete.",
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
      <h1>{pathname === "/quality" ? (ar ? "الفئة السعرية" : "Price segment") : t(KEYS[pathname] ?? "pages.about")}</h1>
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
            {PRICE_SEGMENT_FILTER_CLASSES.map((code) => (
              <article key={code} style={{ padding: "18px 16px", borderRadius: 16, background: "var(--surface, rgba(255,255,255,0.04))", border: "1px solid rgba(0,209,178,0.45)" }}>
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
        {(pathname === "/returns-warranty" || pathname === "/returns") && (
          <p style={{ marginTop: 18 }}>
            <a className="btn btn-primary btn-md" href={whatsappLink("HARRAZ STORE support")} target="_blank" rel="noreferrer">{t("footer.whatsappSupport")}</a>
          </p>
        )}
      </div>
    </section>
  );
}
