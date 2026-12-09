# Makani Reusable Component Library Specification

> مرجع تنفيذ مكتبة المكونات المشتركة (`packages/ui`) وتطبيقات الويب والأدمن والموبايل مطابقةً بنسبة 100% للقسم **`02 — Design System Components`** (`nodeId: 7:176`) في ملف Figma.

---

## 1. العلامة التجارية والشعار (`MakaniLogo`)

- **الهوية:** دبوس موقع جغرافي داخله بيت ذهبي على خلفية `pine/800` (`#115E59`) بحدود `pine/100` (`#CCFBF1`) ومنزل `gold/300` (`#FCD34D`).
- **SVG المعتمد (`36×36` في شريط التنقل، `64×64` في الغلاف):**

```svg
<svg width="36" height="36" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect width="64" height="64" rx="16" fill="#115E59"/>
  <path d="M32 12C22.6 12 15 19.6 15 29C15 41.2 32 53 32 53C32 53 49 41.2 49 29C49 19.6 41.4 12 32 12Z" stroke="#CCFBF1" stroke-width="3.5"/>
  <path d="M24 31L32 24L40 31V39H35V33H29V39H24V31Z" fill="#FCD34D"/>
</svg>
```

---

## 2. الأيقونات المتجهة الأساسية (`20px`, `strokeWidth: 1.8`)

| اسم المكوّن في Figma | اللون الافتراضي | الاستخدام |
| :--- | :--- | :--- |
| `Icon/Home` | `#115E59` (`--primary`) | الرئيسية / العقارات / الفئات |
| `Icon/MapPin` | `#115E59` (`--primary`) | المواقع المصرية والخريطة |
| `Icon/Phone` | `#115E59` (`--primary`) | إظهار الهاتف والاتصال |
| `Icon/Heart` | `#193831` (`--foreground`) | المفضلة وحفظ العقار |
| `Icon/Camera` | `#115E59` (`--primary`) | رفع الصور والكاميرا (معالج الـ 7 خطوات) |
| `Icon/ShieldCheck` | `#065F46` (`--status-published-fg`) | شارة معلن موثّق / خصوصية |
| `Icon/Calendar` | `#115E59` (`--primary`) | مواعيد المعاينة (`Africa/Cairo`) |

---

## 3. الأزرار — `Makani/Button` (`nodeId: 7:229`)

- **الأحجام (`Size`):**
  - `md`: ارتفاع `40px`، حشوة `10px 16px`، نصف قطر `8px` (`--radius-md`)، خط `AR / UI Label Bold` (`14px SemiBold`).
  - `lg`: ارتفاع `48px`، حشوة `14px 22px`، نصف قطر `8px` (`--radius-md`)، خط `AR / UI Label Bold` (`14px SemiBold`).
- **المتغيرات (`Style`):**

| Style | الخلفية | الحدود | لون النص |
| :--- | :--- | :--- | :--- |
| `Primary` | `var(--primary)` (`#115E59`)، hover: `var(--primary-hover)` (`#0F4C48`) | بدون | `var(--primary-foreground)` (`#FFFFFF`) |
| `Secondary` | `var(--accent)` (`#E6F2F0`) | بدون | `var(--primary)` (`#115E59`) |
| `Outline` | `var(--card)` (`#FFFFFF`) | `1px solid var(--input)` (`#D6D3D1`) | `var(--foreground)` (`#193831`) |
| `WhatsApp` | `var(--whatsapp)` (`#15803D`) | بدون | `var(--primary-foreground)` (`#FFFFFF`) |
| `Destructive` | `var(--status-rejected-bg)` (`#FEF2F2`) | `1px solid var(--status-rejected-border)` (`#FECACA`) | `var(--status-rejected-fg)` (`#991B1B`) |

- **حالة التعطيل والتركيز:** `focus-visible:ring-2 focus-visible:ring-[var(--ring)]`، `disabled:opacity-60 disabled:cursor-not-allowed`.

---

## 4. شارات الحالة — `Makani/StatusBadge` (`nodeId: 7:244`)

- **الهندسة:** `rounded-full` (`9999px`)، حشوة `5px 12px`، خط `AR / Badge` (`12px SemiBold`).

| Status | الخلفية | الحدود | النص | النص الافتراضي |
| :--- | :--- | :--- | :--- | :--- |
| `Published` | `var(--status-published-bg)` | `var(--status-published-border)` | `var(--status-published-fg)` | منشور ومعتمد |
| `Pending` | `var(--status-pending-bg)` | `var(--status-pending-border)` | `var(--status-pending-fg)` | قيد المراجعة |
| `Changes` | `var(--status-changes-bg)` | `var(--status-changes-border)` | `var(--status-changes-fg)` | مطلوب تعديل |
| `Rejected` | `var(--status-rejected-bg)` | `var(--status-rejected-border)` | `var(--status-rejected-fg)` | مرفوض |
| `Featured` | `var(--featured-bg)` | بدون | `var(--featured)` | إعلان مميز |
| `Sold` | `var(--muted)` | `var(--border)` | `var(--status-archived-fg)` | تم البيع (`410`) |

---

## 5. حقول الإدخال والهوية (`7:263`, `7:265`, `7:272`)

### 5.1 `Makani/InputField` (`7:263`)
- ارتفاع الحقل `44px`، نصف قطر `8px`، حشوة أفقية `14px`، خلفية `var(--card)`، تباعد داخلي `6px` بين التسمية (`AR / UI Label`) والحقل والتلميح (`AR / Caption`).
- الحالات:
  - `Default`: حدود `1px solid var(--input)` (`#D6D3D1`).
  - `Focus`: حدود `2px solid var(--ring)` (`#0D9488`).
  - `Error`: حدود `1.5px solid var(--status-rejected-border)` + نص خطأ `var(--status-rejected-fg)` متوافق مع رسائل Zod.

### 5.2 `Makani/PhoneEgyptInput` (`7:265`)
- صندوق موحّد `dir="ltr"` بارتفاع `44px` ونصف قطر `8px` (`border: 1px solid var(--input)`):
  - بادئة ثابتة بعرض `74px` بلون `var(--muted)` تحتوي `+20` بخط `IBM Plex Mono`.
  - حقل الرقم المحلي (`100 456 7890`) بنمط `^\+20(10|11|12|15)[0-9]{8}$` وبخط `IBM Plex Mono`.

### 5.3 `Makani/OtpGroup6` (`7:272`)
- 6 خانات مستقلة (`dir="ltr"`) بمقاس `44×48px`، فاصل `8px`، نصف قطر `8px`، خط `IBM Plex Mono` في المنتصف، الخلية النشطة بحد `2px solid var(--ring)`.
- يُعرض فوقها تنبيه قناة التسليم (`color/status/published-bg`): *"تم إرسال رمز مكوّن من 6 أرقام عبر WhatsApp — إن لم يصلك خلال 30 ثانية سيتم التحويل تلقائياً إلى رسالة SMS"*.

---

## 6. بطاقات الوسائط والعقارات (`7:304`, `7:308`, `7:338`)

### 6.1 `Makani/MediaUploadTile` (`7:304`)
- مقاس `210×155px`، نصف قطر `12px`، خلفية `var(--muted)`:
  - `CoverReady`: حد `2px solid var(--primary)`، شارة `صورة الغلاف ★`، حالة `processed-private`.
  - `Processing`: شارة زرقاء `جاري حذف EXIF...`، وصف `تحويل WebP (400/960/1600)`.
  - `Uploading`: شارة `رفع 68%`، وصف `PUT مباشر إلى R2`.
  - `DuplicateFlag`: شارة برتقالية `تشابه pHash`، وصف `علامة تنبيه للمراجع`.

### 6.2 `Makani/PropertyCard/Grid` (`7:308`) و `Makani/PropertyCard/SeasonalChalet` (`7:338`)
- عرض بطاقة الشبكة `370px` (أو `w-full` داخل Grid)، نصف قطر `16px` (`--radius-xl`)، ظل `Elevation / Card`، حد `1px solid var(--border)`.
- منطقة الصورة `210px` ارتفاع مع زر قلب المفضلة، شارة الغرض/التمييز، وشارة عدد الصور `12 صورة • خريطة`.
- جسم البطاقة:
  1. السعر بخط `AR / Price Card` (`20px Bold`) بالأرقام الغربية (`4,850,000 ج.م`).
  2. في الإيجار اليومي/المصيفي (`SeasonalChalet`): شارة `color/status/changes-bg` تعرض **`المكافئ للترتيب ≈ 90,000 ج.م / شهر`**.
  3. العنوان (`AR / Heading H3`) + المسار الجغرافي الهرمي مع `Icon/MapPin`.
  4. شريط المواصفات المختصر (`3 غرف • 2 حمام • 185 م² • الدور 4`) بخلفية `var(--background)`.
  5. التذييل: الكود المرجعي `EG-10492` (`IBM Plex Mono`) + شارة `معلن موثّق` مع `Icon/ShieldCheck`.

---

## 7. قوالب التطبيقات (`App Shells`)

1. **شريط التنقل العام (`apps/web`):**
   - ارتفاع `72px`، خلفية `var(--card)`، حد سفلي `1px solid var(--border)`، حشوة أفقية `16px–64px`.
   - في `RTL`: الشعار + اسم `مكاني` في البداية (`start`)، الروابط الرئيسية في الوسط (`للبيع`، `للإيجار`، `الخريطة`، `الكمبوندات`، `الباقات`، `حسابي`)، ومبدّل اللغة (`EN`/`AR`) + زر `+ أضف عقارك` في النهاية (`end`).
2. **قالب لوحة الأدمن (`apps/admin`):**
   - شريط جانبي داكن بعرض `240px–260px` بخلفية `pine/900` (`#193831`) أو `pine/950` (`#0C1715`) مع عنصر نشط `pine/800` (`#115E59`)، ومحتوى رئيسي على `var(--background)` (`#F7F7F3`).
3. **قالب تطبيق الموبايل (`apps/mobile` — Expo `390px`):**
   - خلفية `var(--background)` (`#F7F7F3`)، شريط علوي `var(--card)`، وشريط تبويبات سفلي من **5 تبويبات RTL**: `الرئيسية` • `بحث` • `الخريطة` • `المفضلة` • `حسابي`.
