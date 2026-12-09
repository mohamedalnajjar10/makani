# Makani Design System & UI Reference (Phases 0–7)

> **مصدر الحقيقة البصري (UI/UX Source of Truth):**
> يُلزم هذا المجلد جميع مطوّري ووكلاء المشروع بتطبيق **100% من الهوية البصرية ونظام التصميم والشاشات المعتمدة في ملف Figma** للويب (`apps/web`)، ولوحة الأدمن (`apps/admin`)، وتطبيق الموبايل (`apps/mobile`) عبر جميع المراحل (المرحلة 0 حتى المرحلة 7).

- **ملف Figma المعتمد:** `https://www.figma.com/design/h7QmRon5GTBqlGJmvdcF08/Untitled` (`figmaDocumentId: h7QmRon5GTBqlGJmvdcF08`)
- **إضافة البناء والتنظيم المحلية:** [design/makani-figma-plugin/code.js](../../design/makani-figma-plugin/code.js)
- **الخطة الهندسية الرئيسية:** [makani_master_plan.md](../../makani_master_plan.md)

---

## محتويات المرجع

| الملف | الوصف |
| :--- | :--- |
| [tokens.json](./tokens.json) | جميع الرموز التصميمية بدقة 100%: `38` لوناً أساسياً (`01 Primitives`)، `30` متغيراً دلالياً للوضع الفاتح والداكن (`02 Semantic Color`)، `15` متغير مسافات وحواف (`03 Spacing & Radii`)، `15` نمط خط (`Cairo`, `IBM Plex Sans`, `IBM Plex Mono`)، و`3` درجات ظلال (`Elevation`). |
| [components.md](./components.md) | المواصفات الكاملة لمكتبة المكونات القابلة لإعادة الاستخدام (`Section 02`)، الشعار SVG، الأيقونات السبعة، الأزرار، الشارات، حقول الإدخال، الهاتف المصري `+20`، خلايا `OTP` الست، بطاقات الصور والعقارات، وقوالب التطبيقات (`Web Header`, `Admin Sidebar`, `Mobile 5-Tab Bar`). |
| [phases-0-7-screens.md](./phases-0-7-screens.md) | الخريطة الكاملة لكل شاشة في المشروع من **المرحلة 0 حتى المرحلة 7** للويب والأدمن والموبايل (`M01`–`M12`) مع رقم القسم/العقدة في Figma، المسار (Route)، نقاط الـ API، الحالات (States)، والنصوص المعتمدة. |

---

## خريطة صفحات وأقسام ملف Figma

| الصفحة في Figma | الأقسام (`Sections`) | المراحل المغطاة |
| :--- | :--- | :--- |
| **`00 — Foundations & Design System`** (`0:1`) | `00` Cover & 5 CASL Roles • `01` Foundations & Design Tokens (`7:35`) • `02` Design System Components (`7:176`) | المرحلة 0 (التأسيس ونظام التصميم) |
| **`01 — Batch 1: Auth, Lister & Wizard`** (`4:139`) | `03` Auth, Phone `+20 OTP` & Account (`8:10`) • `04` Lister Portal & 7-Step Wizard (`10:38`) • `05` Property Details Active & Sold `410` (`11:71`) | المرحلة 1 (الهوية) + المرحلة 2 (دورة العقار والوسائط) |
| **`02 — Batch 2: Web, Admin & Mobile`** (`4:140`) | `06` Public Home, SEO & MapLibre (`15:10`) • `07` Engagement, Packages & Compounds (`16:158`) • `07B` Remaining Flows (`1.4, 3.4, 4.4, 5.7`) • `08` Admin & Moderation Console (6 شاشات) • `09` Expo Mobile App (`M01`–`M12`) • `10` Agency Profile, Legal (`151/2020`), English LTR & Mobile Web • `11` Phase 7 Growth & Scale | المراحل 1، 3، 4، 5، 6، 7 |

---

## قواعد تصميم وهندسة واجهات غير قابلة للتفاوض

1. **العربية أولاً (`RTL-First`):** الاتجاه الافتراضي `<html lang="ar" dir="rtl">` و`dir="ltr"` لـ `/en`؛ يُمنع استخدام `ml-*`/`mr-*`/`pl-*`/`pr-*`/`left-*`/`right-*` في Tailwind — استخدم الخصائص المنطقية فقط (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`).
2. **الخطوط والأرقام:** خط **`Cairo`** للعربية، **`IBM Plex Sans`** للإنجليزية، **`IBM Plex Mono`** للأكواد المرجعية (`EG-10492`) وأرقام الهاتف (`+20`) ورموز `OTP`. الأرقام الافتراضية غربية (`1,250,000 ج.م`) مع خيار تفضيل في إعدادات الحساب.
3. **صفر دفع إلكتروني داخل الموقع:** لا بوابات دفع، لا سلة مشتريات، لا بطاقات ائتمان، ولا رفع إيصالات داخل الموقع؛ الباقات تعمل بنظام طلب داخلي (`plan_requests`) وتفعيل يدوي عبر الأدمن + دفتر أرصدة (`entitlement_ledger`).
4. **خصوصية الوسائط والموقع والهاتف:**
   - الصور تمر عبر 3 حاويات (`uploads-private` → `processed-private` → `public-media`) مع حذف `EXIF/GPS` وروابط خاصة مؤقتة للمسودات والمراجعة.
   - الخريطة العامة تعرض نطاقاً تقريبياً `~300m` أو `AREA_ONLY` فقط، ولا تُكشف الإحداثيات الدقيقة أبداً.
   - رقم هاتف المعلن يظهر خلف تسجيل الدخول وبحد يومي (`30/يوم`) مع Turnstile وتسجيل `contact_reveals`.
5. **المكافئ الشهري للإيجار (`monthlyEquivalentEgp`):** عند مقارنة الإيجار العام بدون تحديد دورية، تُعرض بطاقة الإيجار اليومي بالمكافئ الشهري بوضوح (مثال: `3,000 ج.م / يوم` + شارة `المكافئ ≈ 90,000 ج.م / شهر`).
6. **توقيت القاهرة والامتثال القانوني:** مواعيد المعاينة بتوقيت `Africa/Cairo` (1–3 مواعيد، حتى 3 جولات)، والخصوصية وحذف الحساب (`DELETE /v1/me`) وفق **قانون حماية البيانات الشخصية المصري 151/2020** ومتطلبات متاجر التطبيقات.
7. **الوصولية والأداء (`WCAG 2.2 AA`):** تباين ألوان مطابق للمتغيرات المعتمدة، `Lighthouse Accessibility ≥ 0.90`، وتوافق كامل مع اختبارات Playwright (`tests/browser/*.mjs`).
