# ربط باك إند HARRAZ STORE (Render + Neon — مجاني)

الواجهة حية على https://harraz-store.vercel.app والباك إند (Django)
في مجلد `backend/` وملف `render.yaml` جاهز للنشر. خطوات المالك:

## 1) قاعدة البيانات — Neon (مجاني)
1. اعمل حساب على https://neon.tech (تسجيل بـ GitHub).
2. Create project باسم `harraz-store` واختر أقرب Region (Frankfurt).
3. انسخ **Connection string** (يبدأ بـ `postgresql://` وينتهي غالبًا
   بـ `?sslmode=require`). ده قيمة `DATABASE_URL` — سر، ما يتبعتش في الشات.

## 2) الباك إند — Render (مجاني)
1. اعمل حساب على https://render.com (تسجيل بـ GitHub).
2. **New → Blueprint** واختر ريبو `aboharraz/harraz-store` — هيقرأ
   `render.yaml` ويعمل خدمة `harraz-store-api`.
3. قبل/أثناء الإنشاء املأ المتغيرات السرية (sync: false):
   - `DATABASE_URL` = رابط Neon من الخطوة 1.
   - `DJANGO_SECRET_KEY` = قيمة عشوائية طويلة تولّدها بنفسك
     (50+ حرف) وما تستخدمهاش في أي مكان تاني.
   - `DJANGO_SUPERUSER_EMAIL` = إيميلك اللي هتسجل بيه دخول الأدمن.
   - `DJANGO_SUPERUSER_PASSWORD` = كلمة سر قوية فريدة (12+ حرف،
     مش مستخدمة في أي حساب تاني). دي كلمة سر حساب المالك،
     بتتكتب في لوحة Render بس ومش بتتمرر في الشات أبدًا.
4. Deploy. أمر البدء بينفّذ migrate ثم `ensure_owner` (بينشئ/يحدّث
   حساب المالك من المتغيرات) ثم gunicorn.
5. لما الخدمة تبقى Live افتح `https://harraz-store-api.onrender.com/api/v1/health/`
   لازم يرجع `{"status": "ok", ...}`. (أول طلب بعد خمول الخطة
   المجانية ممكن ياخد ~50 ثانية صحيان.)

## 3) حساب الأدمن — فين تسجل دخول؟
- **Django admin** (إدخال المنتجات والأسعار والشحن والمخزون):
  `https://harraz-store-api.onrender.com/admin/`
  بالإيميل وكلمة السر من متغيرات Render.
- **واجهة إدارة المتجر** `/store-ops` على الواجهة هتشتغل بعد خطوة
  الربط التالية (تفعيل `VITE_API_BASE_URL` + Vercel rewrite) لما
  الباك إند يبقى حي ونتأكد منه.
- تغيير كلمة سر المالك لاحقًا: عدّل `DJANGO_SUPERUSER_PASSWORD`
  في Render واعمل redeploy — الأمر بيحدّثها تلقائيًا.

## 4) الفترة التجريبية
- المحافظات والمدن بتتزرع تلقائيًا من migration (أسماء فقط، بدون رسوم).
- مفيش كتالوج تجريبي بيتحقن في الإنتاج. ادخل منتجاتك الحقيقية من
  Django admin، وظبّط رسوم الشحن لكل محافظة هتوصّل لها (أو جرّب
  الاستلام Pickup بدون رسوم).
- الطلب التجريبي الكامل من الواجهة بيتم بعد خطوة الربط التالية.

## تأمين مطبّق
HTTPS + HSTS، كوكيز Secure/HttpOnly، CSRF، CORS مقيد بأصل الواجهة
ومعايناتها فقط، كلمات سر 12+ حرف في الإنتاج، قفل تخمين دخول الأدمن
(5 محاولات فاشلة = حظر 15 دقيقة)، حد دخول API ‏5/دقيقة، لا DEBUG،
لا أسرار في الريبو، صلاحيات الإدارة للـ staff/owner فقط.
اللي عليك: كلمة سر فريدة قوية + تفعيل 2FA على حسابات GitHub وRender
وNeon نفسها (دي أهم طبقة حماية).
