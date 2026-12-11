# تقرير فحص OWASP ZAP Baseline السلبي على Localhost (المرحلة 5)

- **الأداة والصورة:** `ghcr.io/zaproxy/zaproxy:stable` (`zap-baseline.py` — فحص سلبي فقط: Spider + Passive Scan بدون هجمات نشطة)
- **التاريخ (UTC):** `2026-12-10` (المرحلة 3) و**`2026-12-11` (النسخة الموحّدة بعد دمج المرحلة 4 وتطبيق التقوية)**
- **نقطة البداية (Phase 3 Baseline):** `2e5467dac0ca1d522112a124848ac562d02dd2a3`
- **نقطة الفحص الموحّدة (Phase 4+5 Unified):** مدمج مع `origin/main` (`6412cfe` / merge `8f634f4`) + حزمة تقوية المرحلة 5 (`@fastify/helmet`, `CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Permissions-Policy`, `poweredByHeader: false`).
- **البيئة:** معزولة بالكامل على `makani-p5` ومنافذ مخصصة (`API :3502`, `Web :3500`, `Admin :3501`).

---

## 1. ملخص النتائج الموحّدة بعد دمج المرحلة 4 وتطبيق تقوية المرحلة 5 (`2026-12-11`)

| الهدف | العنوان المفحوص | High | Medium | Low | Informational | التحسن عن Baseline (`2e5467d`) | الحكم |
|---|---|---|---|---|---|---|---|
| **API (`apps/api`)** | `http://host.docker.internal:3502/v1/search/properties?limit=5` | **0** | **0** | 2 | 2 | إغلاق `[10021] X-Content-Type-Options` بفضل `@fastify/helmet` | **PASS (0 High / 0 Medium)** |
| **Web (`apps/web`)** | `http://host.docker.internal:3500/ar` | **0** | **4** *(مصنّفة أدناه)* | 4 | 7 | إغلاق **كامل** لـ `[10038] CSP Not Set`، `[10020] Anti-clickjacking`، `[10021] X-Content-Type-Options`، `[10037] X-Powered-By`، `[10063] Permissions-Policy` (خفض Low من 7 إلى 4) | **PASS محليًا (0 High)**؛ تنبيهات Medium المتبقية مقصودة/مخفّفة معماريًا |
| **Admin (`apps/admin`)** | `http://host.docker.internal:3501/ar` | **0** | **4** *(مصنّفة أدناه)* | 3 | 6 | إغلاق **كامل** لـ `[10024] Sensitive Info in URL`، `[10038] CSP Not Set`، `[10020] Anti-clickjacking`، `[10021]`، `[10037]`، `[10063]` (خفض Low من 6 إلى 3) | **PASS محليًا (0 High)**؛ تنبيهات Medium المتبقية مقصودة/مخفّفة معماريًا |

> **تصنيف التنبيهات المتبقية على النسخة الموحّدة (`2026-12-11`):**
> - **API (`zap-api.json`):** `0 High`, `0 Medium`. التنبيهان المنخفضان هما `Cross-Origin-Resource-Policy [90004]` (`same-site` مقصود لواجهة API المشتركة بين نطاقات makani) و`Timestamp Disclosure [10096]` (حميد: حقل `publishedAt` في استجابة البحث العامة).
> - **Web & Admin (`zap-web.json` / `zap-admin.json`):** `0 High`. التنبيهات الأربعة Medium هي:
>   1. `Absence of Anti-CSRF Tokens [10202]`: مُخفّف معماريًا عبر فحص Next.js Server Actions لترويسة `Origin` مقابل `Host` وكوكيز `HttpOnly; SameSite=Lax`.
>   2. `CSP: Wildcard Directive / script-src unsafe-inline / style-src unsafe-inline [10055]` (3 تنبيهات فرعية): ترويسة `CSP` مفعّلة بالكامل الآن؛ وجود `'unsafe-inline'` للأنماط وسكربتات التهيئة في Next.js/MapLibre/Google OAuth معروف وموثّق، ويوصى بترقيته إلى `nonce`-based CSP عبر `proxy.ts`/Middleware في مرحلة ما بعد الإطلاق.
> - **لا توجد أي ثغرات High أو ثغرات ترويسات مفقودة عبر الأهداف الثلاثة.**

---

## 1.أ. سجل Baseline السابق (قبل دمج المرحلة 4 — SHA `2e5467d`, `2026-12-10`)

| الهدف | العنوان المفحوص | High | Medium | Low | Informational | PASS Rules | الحكم |
|---|---|---|---|---|---|---|---|
| **API (`apps/api`)** | `http://host.docker.internal:3502/v1/search/properties?limit=5` | **0** | **0** | 3 | 2 | 64 | **PASS (0 High / 0 Medium)** |
| **Web (`apps/web`)** | `http://host.docker.internal:3500/ar` | **0** | **3** | 7 | 7 | 55 | **0 High** (3 Medium لترويسات الأمان/CSRF؛ مُصنّفة أدناه) |
| **Admin (`apps/admin`)** | `http://host.docker.internal:3501/ar` | **0** | **2** | 6 | 7 | 56 | **0 High** (2 Medium لترويسات الأمان + ملاحظة نموذج الدخول أدناه) |

> **الخلاصة مقارنة بالبوابة أ (§21، §24):** **صفر ثغرات High** عبر جميع الأهداف الثلاثة. جميع التنبيهات المتوسطة والمنخفضة القابلة للمعالجة تتعلق بترويسات الأمان HTTP (`Helmet`, `CSP`, `X-Frame-Options`, `X-Content-Type-Options`, `Permissions-Policy`, `poweredByHeader: false`) ومُسجّلة في `docs/phase-5/coordination-notes.md` لتطبيقها دون تعارض مع فرع المرحلة 4.

---

## 2. تصنيف التنبيهات وخطة المعالجة (Alert Triage)

### أ. API (`zap-api.json` — 0 High, 0 Medium)
| معرّف ZAP | الخطورة | التنبيه | التكرار | التصنيف وخطة المعالجة |
|---|---|---|---|---|
| `10021` | Low | X-Content-Type-Options Header Missing | 1 | **حقيقي (إعداد ناقص):** إضافة `@fastify/helmet` في `apps/api/src/app.mjs` (`nosniff`). |
| `90004` | Low | Cross-Origin-Resource-Policy Header Missing or Invalid | 1 | **حقيقي (إعداد ناقص):** يُعالج تلقائيًا عبر `@fastify/helmet`. |
| `10096` | Low | Timestamp Disclosure - Unix | 5 | **حميد (False Positive):** حقل `publishedAt` في استجابة البحث العامة هو تاريخ نشر الإعلان عمدًا. |
| `10049` | Info | Non-Storable / Storable and Cacheable Content | 5 | **مقصود:** ردود الخطأ RFC 9457 تستخدم `Cache-Control: no-store` عمدًا. |

### ب. Web (`zap-web.json` — 0 High, 3 Medium)
| معرّف ZAP | الخطورة | التنبيه | التكرار | التصنيف وخطة المعالجة |
|---|---|---|---|---|
| `10038` | **Medium** | Content Security Policy (CSP) Header Not Set | 5 | **حقيقي (فجوة م5):** إضافة CSP في `apps/web/next.config.mjs` (مسجّل في `coordination-notes.md`). |
| `10020` | **Medium** | Missing Anti-clickjacking Header | 5 | **حقيقي (فجوة م5):** إضافة `X-Frame-Options: DENY` و`frame-ancestors 'none'` في `apps/web/next.config.mjs`. |
| `10202` | **Medium** | Absence of Anti-CSRF Tokens | 5 | **مُخفّف معماريًا:** Next.js Server Actions تتحقق من ترويسة `Origin` مقابل `Host` مع كوكيز `HttpOnly; SameSite=Lax` (لا تستخدم حقول CSRF خفية تقليدية في HTML، لذا يرفع ZAP تنبيهًا سلبيًا). |
| `10037` | Low | Server Leaks Information via `X-Powered-By` | 5 | **حقيقي (بسيط):** إضافة `poweredByHeader: false` في `apps/web/next.config.mjs`. |
| `10021` / `10063` / `90004` | Low | `X-Content-Type-Options`, `Permissions-Policy`, `COEP/COOP/CORP` | 5–11 | **حقيقي (ترويسات):** تُضاف ضمن حزمة ترويسات الأمان في `apps/web/next.config.mjs` مع الحفاظ على `COOP: same-origin-allow-popups` اللازم لـ Google OAuth. |

### ج. Admin (`zap-admin.json` — 0 High, 2 Medium)
| معرّف ZAP | الخطورة | التنبيه | التكرار | التصنيف وخطة المعالجة |
|---|---|---|---|---|
| `10038` | **Medium** | Content Security Policy (CSP) Header Not Set | 5 | **حقيقي (فجوة م5):** إضافة CSP صارم في `apps/admin/next.config.mjs` (مسجّل في `coordination-notes.md`). |
| `10020` | **Medium** | Missing Anti-clickjacking Header | 5 | **حقيقي (فجوة م5):** إضافة `X-Frame-Options: DENY` و`frame-ancestors 'none'` في `apps/admin/next.config.mjs`. |
| `10024` | Info (مهم دفاعيًا) | Sensitive Information in URL (`?action=login&email=...&password=ZAP`) | 4 | **ملاحظة حقيقية من عنكبوت ZAP:** عند إرسال نموذج الدخول في `/[locale]/locations` بدون JS (HTML افتراضي)، أرسل العنكبوت الحقول عبر GET query؛ يُوصى بتثبيت `method="post"` صراحةً على كل نماذج المصادقة في `apps/admin` (وعدم قراءة `password` من query أبدًا) — مسجّل في `coordination-notes.md`. |
| `10037` / `10021` / `10063` / `90004` | Low | `X-Powered-By`, `X-Content-Type-Options`, `Permissions-Policy`, `COEP/COOP/CORP` | 3–11 | **حقيقي (ترويسات):** إضافة `poweredByHeader: false` وحزمة ترويسات الأمان في `apps/admin/next.config.mjs`. |

---

## 3. أوامر إعادة التشغيل (بما فيها بعد دمج المرحلة 4)
```powershell
docker run --rm --memory=1024m -e JAVA_TOOL_OPTIONS=-Xmx512m `
  --add-host=host.docker.internal:host-gateway `
  -v "${PWD}/tmp/zap:/zap/wrk:rw" `
  ghcr.io/zaproxy/zaproxy:stable zap-baseline.py `
  -t "http://host.docker.internal:3502/v1/search/properties?limit=5" -m 1 -J zap-api.json -I
```
*(يُكرر الأمر ذاته على `http://host.docker.internal:3500/ar` و`http://host.docker.internal:3501/ar`، ويُعاد تشغيله على الـ SHA الموحّد بعد دمج المرحلة 4 ثم على بيئة Staging قبل فتح Beta.)*
