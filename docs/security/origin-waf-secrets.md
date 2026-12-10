# مراجعة قفل الـ Origin، قواعد WAF، عزل قاعدة البيانات، وتدوير الأسرار

- **المرجع التخطيطي:** `makani_master_plan.md` — `§19.1`، `§22.1–§22.4`، `§24 (المرحلة 5)`.
- **الحالة:** مراجعة كاملة على مستوى الإعدادات وخطة النشر؛ **التفعيل الفعلي على الخدمات السحابية مؤجل للتفويض وبيئة النشر** (انظر معايير الإثبات في القسم 5).

---

## 1. قفل الـ Origin (Origin Lock) وتمرير عنوان العميل

### الوضع الحالي في الكود (`2e5467d`)
- `apps/api/src/modules/identity/throttle.mjs` (`resolveClientIp`): يرفض ترويسات `CF-Connecting-IP` و`X-Forwarded-For` تمامًا ما لم يكن عنوان الـ peer المباشر ضمن `TRUSTED_PROXY_IPS`. تم التحقق من ذلك باختبار دفاعي في `apps/api/phase5-hardening.test.mjs`.
- `apps/api/src/main.mjs`: يستمع محليًا على `127.0.0.1:${PORT}` فقط.

### خطة النشر المطلوبة لقفل الـ Origin
1. **الخيار الموصى به (Cloudflare Tunnel / Zero-Exposure Origin):**
   - تشغيل `cloudflared` كـ sidecar أو خدمة معزولة تربط `api.makani.eg` و`admin.makani.eg` داخليًا بدون فتح أي منفذ عام على الإنترنت للـ API.
   - إلغاء أي عنوان عام (Public Ingress) مباشر لحاوية API أو تقييده بالشبكة الداخلية للمنصة.
2. **الخيار البديل (IP Allowlist + Authenticated Origin Pulls):**
   - السماح على جدار الحماية فقط بنطاقات IP الرسمية لـ Cloudflare (`https://www.cloudflare.com/ips-v4` و`ips-v6`) وتفعيل **Authenticated Origin Pulls (mTLS)** بشهادة Cloudflare على الوكيل العكسي.
3. **ضبط `TRUSTED_PROXY_IPS`:**
   - يقتصر فقط على عنوان الوكيل العكسي/النفق الداخلي للمنصة (وليس `0.0.0.0/0` أبدًا) لضمان عدم تزوير `CF-Connecting-IP` وتجاوز حدود المعدل.
4. **CORS Allowlist:**
   - تقييد `Access-Control-Allow-Origin` بالقائمة الصريحة فقط: `MAKANI_WEB_ORIGIN` و`MAKANI_ADMIN_ORIGIN` مع `credentials: true` وعدم استخدام `*` أبدًا.

---

## 2. قواعد Cloudflare WAF والحافة (Edge Security)

| الطبقة | القاعدة / الإعداد | النطاق | الإجراء |
|---|---|---|---|
| **Proxy & TLS** | Cloudflare Proxy (Orange Cloud) + TLS Full (Strict) + HSTS (`max-age=31536000; includeSubDomains`) + Min TLS 1.2 | جميع النطاقات (`makani.eg`, `api.*`, `admin.*`, `media.*`) | إلزامي |
| **WAF Managed Rules** | Cloudflare Managed Ruleset + OWASP Core Ruleset (وضع Block للثغرات عالية الثقة مثل SQLi/XSS/RCE) | `api.*`, `makani.eg`, `admin.*` | Block |
| **Rate Limiting (Edge)** | 1. `/v1/auth/*` (عدا `/v1/auth/refresh`): 20 طلب / دقيقة لكل IP<br>2. `/v1/search/*`: 90 طلب / دقيقة لكل IP (يسبق حد التطبيق 60/د)<br>3. `/v1/properties/*/contact-reveal` (م4): 10 طلبات / دقيقة لكل IP | `api.*` | Managed Challenge ← Block |
| **Bot Fight Mode / Turnstile** | Bot Fight Mode (أو Super Bot Fight Mode في الخطة المدفوعة) + Turnstile إلزامي لـ OTP ولإظهار الرقم بعد 10 إظهارات/يوم (§19.1) | مسارات المصادقة، OTP، وإظهار الرقم | Challenge |
| **حماية لوحة الأدمن** | **Cloudflare Access (Zero Trust)** أمام `admin.makani.eg` مع سياسة بريد معتمد + **2FA (TOTP) إلزامي** للأدمن والمراجعين | `admin.*` و`/v1/admin/*` | Require Identity + MFA |
| **حماية Staging** | حظر فهرسة Staging (`X-Robots-Tag: noindex, nofollow` + `robots.txt: Disallow: /` عبر `MAKANI_ENV=staging`) + قفل الوصول بـ Cloudflare Access | `staging.*` | Require Auth + Noindex |
| **حماية Webhook** | استثناء `/v1/webhooks/whatsapp` من Bot Challenge فقط، مع حذف query string من سجلات الوكيل العكسي (`hub.verify_token`) والاعتماد على تحقق HMAC-SHA256 في التطبيق | `api.*/v1/webhooks/whatsapp` | Allow (Log Scrubbed) |

---

## 3. عزل أدوار قاعدة البيانات وأمان PostgreSQL (§19.1، §20.2)

| الدور | الصلاحية | القيود المطلوبة في الإنتاج/Staging |
|---|---|---|
| `makani_migrator` | `DDL` + ملكية المخطط (يُستخدم فقط في خطوة الهجرة المنفصلة قبل النشر) | `lock_timeout = '5s'`؛ لا يُمنح لتطبيق الـ API أو العمال. |
| `makani_app` | `SELECT, INSERT, UPDATE, DELETE` على جداول التطبيق فقط + `USAGE` على التسلسلات (`property_ref`) | `statement_timeout = '5s'`، `idle_in_transaction_session_timeout = '60s'`؛ لا صلاحية `CREATE/DROP/ALTER`؛ يتصل عبر **PgBouncer** (`POOL_MODE=transaction`, TLS `require`/`verify-full`). |
| `makani_readonly` | `SELECT` فقط على الجداول غير الحساسة (للتحليلات/BI، يُفضّل عبر Read Replica لاحقًا) | `statement_timeout = '15s'`؛ لا وصول إلى `refresh_tokens`, `otp_challenges`, `users.password_hash`. |
| `makani_agent_ro` | قراءة فقط في بيئة التطوير المحلية فقط (غير موجود في Staging/Production) | محظور تمامًا خارج التطوير المحلي. |

- **إلغاء الوصول العام لقاعدة البيانات:** قاعدة البيانات في شبكة خاصة فقط، لا منفذ عام، وTLS إلزامي (`sslmode=verify-full`).

---

## 4. سياسة وإجراء تدوير الأسرار (Secret Rotation Policy)

### قواعد منع التسريب
- لا أسرار في المستودع (ملفات `.env.example` فقط).
- فحص آلي عبر `gitleaks` في CI (`.github/workflows/ci.yml`) وفحص محلي قبل فتح الـ PR.
- تخزين الأسرار الإنتاجية في مدير أسرار المنصة أو Doppler / Infisical مع فصل تام بين أسرار `staging` و`production`.

### جدول التدوير الدوري والطارئ

| السر | الدورية الموصى بها | أثر التدوير | إجراء التدوير الآمن |
|---|---|---|---|
| `AUTH_SIGNING_KEY` (64 hex / 256-bit) | كل 90 يومًا أو فورًا عند الاشتباه بتسريب | **في الكود الحالي (`access.mjs`):** التغيير الفوري يبطل Access JWT النشطة (15 دقيقة كحد أقصى) ويجبر العملاء على استخدام Refresh Token تلقائيًا.<br>**بعد تحسين `AUTH_SIGNING_KEY_PREVIOUS`:** تدوير صفري الانقطاع خلال 15 دقيقة. | 1. توليد مفتاح جديد: `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`<br>2. تحديث السر في مدير الأسرار وإعادة نشر API.<br>3. مراقبة معدل `401` و`POST /v1/auth/refresh` لـ 15 دقيقة.<br>4. في حالة تسريب مؤكد: تنفيذ تدوير فوري + إبطال الجلسات المشتبه بها عبر زيادة `token_version`. |
| كلمات مرور DB (`makani_app`, `makani_migrator`) | كل 90 يومًا | انقطاع إن لم يُطبّق التبديل المزدوج | استخدام دورين متناوبين أو تحديث PgBouncer + rolling restart لـ API/Workers ثم تعطيل الكلمة القديمة. |
| `VALKEY_URL` / كلمة مرور Valkey | كل 90 يومًا | إعادة اتصال سريعة؛ الكاش يُبنى تلقائيًا | تحديث ACL بمستخدم/كلمة جديدة → تحديث API/Workers → حذف الكلمة القديمة. |
| `MEILI_MASTER_KEY` وAPI keys | كل 90 يومًا | استخدام مفاتيح بحث/فهرسة مشتقة لا المفتاح الرئيسي في API | إنشاء مفتاح Meilisearch جديد → تحديث `MEILI_SEARCH_KEY`/`MEILI_INDEX_KEY` في API/Worker → إلغاء المفتاح القديم. |
| مفاتيح R2 (`PROPERTY_S3_ACCESS_KEY/SECRET`) | كل 90 يومًا | روابط presigned تستمر 5 دقائق فقط | إنشاء زوج مفاتيح R2 جديد بصلاحية bucket محددة → تفعيله → الانتظار 10 دقائق → حذف الزوج القديم. |
| `WHATSAPP_ACCESS_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_WEBHOOK_VERIFY_TOKEN`, مفاتيح SMS, `TURNSTILE_SECRET_KEY`, `SENTRY_DSN` | كل 90–180 يومًا أو عند تغيير الصلاحيات | حسب المزود | تدوير كل مزود عبر لوحة المزود + مدير الأسرار ثم فحص دخاني (smoke test) على Staging أولًا. |

---

## 5. معايير الإثبات المطلوبة في بيئة النشر (مؤجلة لحين التفويض)

1. **إثبات قفل الـ Origin:** طلب مباشر إلى عنوان/IP الـ Origin يرجع timeout أو `403`، بينما الطلب عبر النطاق خلف Cloudflare ينجح.
2. **إثبات WAF:** إرسال payload اختباري بسيط (مثل `?q=<script>alert(1)</script>` أو `' OR 1=1--`) إلى Staging عبر Cloudflare يرجع `403` من WAF.
3. **إثبات Cloudflare Access + 2FA:** محاولة فتح `admin.staging.makani.eg` بدون جلسة Access تحوّل تلقائيًا إلى صفحة مصادقة Zero Trust مع إلزام 2FA.
4. **إثبات عزل أدوار DB:** الاتصال بمستخدم `makani_app` ومحاولة `CREATE TABLE test_x(id int);` يرجع `permission denied`، والتحقق من `SHOW statement_timeout;` يعيد `5s`.
5. **إثبات تدوير السر على Staging:** تنفيذ تدوير `AUTH_SIGNING_KEY` على Staging وتوثيق استعادة الجلسات عبر `/v1/auth/refresh` دون أعطال.
