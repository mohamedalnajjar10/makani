# مراجعة OWASP ASVS المستوى 2 — المسارات الحساسة (المرحلة 5)

- **المرجع التخطيطي:** `makani_master_plan.md` — `§4.3 (NFR-06)`، `§10`، `§13`، `§14`، `§19`، `§24`.
- **نقطة المراجعة (Baseline SHA):** `2e5467dac0ca1d522112a124848ac562d02dd2a3` (المدمج حتى المرحلة 3).
- **النطاق المغطى حاليًا:** الهوية والمصادقة والجلسات، الصلاحيات (CASL)، المواقع والفئات، دورة حياة العقار والوسائط، البحث العام والفهرسة.
- **نطاق مؤجل لإعادة المراجعة بعد دمج المرحلة 4:** لوحة الأدمن (`apps/admin` + 2FA + Cloudflare Access)، إظهار الرقم (Turnstile + كشف السحب الآلي)، المواعيد، تنبيهات البحث، الباقات، البلاغات، وحذف الحساب `DELETE /v1/me`.

---

## 1. ملخص الضوابط الحساسة وفق OWASP ASVS v4.0.3 (المستوى 2)

| الفئة | الضابط (ASVS) | التطبيق الفعلي في مكاني (`2e5467d`) | الحالة | ملاحظات / فجوات |
|---|---|---|---|---|
| **V2 المصادقة** | V2.1 / V2.4 تخزين كلمات المرور | `apps/api/src/modules/identity/accounts.mjs`: Argon2id (`memoryCost: 19456, timeCost: 2, parallelism: 1`) + حساب dummy hash عند عدم وجود المستخدم لمنع timing oracle لتعداد البريد. | **PASS** | مطابق للمستوى 2. |
| **V2 المصادقة** | V2.2 الحماية من التخمين (Brute Force) | `apps/api/src/modules/identity/http.mjs` + `throttle.mjs`: Valkey Lua atomic `INCR+EXPIRE` على `register` (5/د)، `login` (10/د)، `refresh` (60/د)، `otp-ip` (10/س)، `otp-account-hour` (5/س)، `otp-prefix-hour` (20/س)، `otp-phone-hour` (5/س)، `otp-phone-minute` (1/د)، `otp-verify` (20/د)؛ فشل مغلق `503` عند تعطل Valkey؛ `attempts BETWEEN 0 AND 5` في DB. | **PASS** | متوافق؛ يُضاف فحص `TRUSTED_PROXY_IPS` في بيئة النشر. |
| **V2 المصادقة** | V2.5 / V2.8 OAuth & OTP | `oauth.mjs`: تحقق RS256 عبر JWKS مع `iss`/`aud`/`azp`/`exp` و`nonce` أحادي الاستخدام في Valkey. `phone.mjs`: صلاحية OTP 60 ثانية، بصمة مخزنة، حد محاولات 5. | **PASS** | التسليم الحي لـ WhatsApp/SMS مؤجل للتفويض. |
| **V2 المصادقة** | V2.7 المصادقة متعددة العوامل للأدمن | 2FA (TOTP) + Cloudflare Access إلزاميان للأدمن والمراجعين (§19.1). | **DEFERRED (P4 + Deploy)** | يكتمل عند دمج المرحلة 4 وتهيئة Cloudflare Access في بيئة النشر. |
| **V3 الجلسات** | V3.2 / V3.3 / V3.5 إدارة الرموز والتدوير | `access.mjs` + `sessions.mjs`: Access JWT (`HS256`, TTL 15m, `iss='makani'`, `aud='makani-api'`, `maxTokenAge: '15m'`) + فحص حي في DB لـ `token_version`, `status='ACTIVE'`, `deleted_at IS NULL`, وصلاحية `family_id`. Refresh tokens عشوائية 256-bit مخزنة كـ SHA-256، تدوير ذري بقفل صف المستخدم، إبطال كامل العائلة فورًا عند إعادة الاستخدام (`replaced_by`). | **PASS** | مطابق تمامًا؛ يوصى بدعم مفتاح سابق `AUTH_SIGNING_KEY_PREVIOUS` لتدوير المفتاح بلا انقطاع (انظر `coordination-notes.md`). |
| **V3 الجلسات** | V3.4 أمان الكوكيز في الويب | `apps/web`: كوكيز `HttpOnly; SameSite=Lax` وفحص `Origin` في Server Actions؛ `Secure` عند HTTPS. | **PASS (محليًا)** | يُتحقق من تفعيل `Secure` الإلزامي في Staging/Production HTTPS. |
| **V4 التحكم بالوصول** | V4.1 / V4.2 منع IDOR ورفع الصلاحيات | `ability.mjs`: CASL مركزي + حجب الحقول الحساسة (`cannot('update','User',['role','status','isVerifiedBadge','trustedPublisher'])`) + قفل صفوف ومطابقة `owner_id` في الخدمة + إرجاع `404` (وليس `403`) للموارد الخاصة غير المملوكة + `403` لغير الأدمن. | **PASS (م1–م3)** | أعيد التحقق آليًا في `apps/api/phase5-hardening.test.mjs` و`authz-matrix.test.mjs`. تُوسّع بعد دمج م4. |
| **V4 التحكم بالوصول** | V4.3 حدود المعدل لإنشاء الموارد | §19.1 ينص على حد إنشاء الإعلانات `10/يوم` لكل مستخدم. `POST /v1/me/properties` حاليًا بدون حد يومي في Valkey. | **GAP (Medium)** | مسجّل في `docs/phase-5/coordination-notes.md` لإضافة `IdentityThrottle` بعد التنسيق مع Codex. |
| **V5 التحقق من المدخلات** | V5.1 / V5.2 / V5.3 Zod وSQL Injection | جميع المدخلات تمر عبر Zod في `@makani/validation` مع استعلامات SQL مُعاملَة بالكامل (`$1, $2...`)؛ لا تجميع نصي لقيم المستخدم في SQL. استعلام `publication.mjs` يستخدم معاملًا منطقيًا ثابتًا `byRef ? 'p.ref' : 'p.id'` فقط. | **PASS** | لم تُرصد أي ثغرات حقن SQL أو NoSQL. |
| **V5 التحقق من المدخلات** | V5.1 حد حجم الطلب (Body Limit) | Fastify يفرض افتراضيًا `1 MiB` (1048576 بايت)؛ الصور تُرفع مباشرة إلى S3/MinIO/R2 عبر presigned PUT ولا تمر عبر API. | **PASS (ضمني)** | يُوصى بتثبيت `bodyLimit: 1024 * 1024` صراحةً في `apps/api/src/app.mjs` (مسجّل في ملاحظات التنسيق). |
| **V7 السجلات وحماية البيانات** | V7.1 / V7.2 عدم تسجيل الأسرار والبيانات الحساسة | `apps/api/src/app.mjs`: حجب Pino `redact` للمسارات الحساسة + `scrubSensitiveText` لحذف استعلام webhook والهواتف المصرية وJWT وBearer + إخفاء `err.message`/`stack`. | **PASS** | متحقق بـ `privacy-redaction.test.mjs` و`phase5-hardening.test.mjs`. |
| **V8 حماية البيانات** | V8.2 / V8.3 خصوصية الموقع والوسائط | `publication.mjs` و`meilisearch.mjs`: لا يُصدر `locationExact` أبدًا؛ فقط `public_location` المُقرّب. `image.mjs`: إعادة ترميز كاملة عبر Sharp إلى WebP (إزالة EXIF/GPS)، حد `36,000,000` بكسل ضد decompression bombs، تحقق سحري للـ MIME، علامة مائية على `lg`. السحب الفوري للصور يعيد `404`. | **PASS** | متحقق آليًا في `phase5-hardening.test.mjs`. |
| **V8 حماية البيانات** | V8.3 حذف الحساب `DELETE /v1/me` (§19.3) | المسار مؤجل إلى ما بعد دمج جداول م4 (المواعيد، البحث المحفوظ، المفضلة، الباقات) كما وُثّق في `docs/runbooks/phase-1.md`. | **DEFERRED (P4)** | شرط إلزامي في البوابة أ؛ يُنفّذ ويُختبر فور دمج م4 في `main`. |
| **V12 الملفات والموارد** | V12.1 / V12.3 / V12.5 رفع ومعالجة الصور | رفع مباشر إلى bucket خاص (`uploads-private`) بتوقيع `content-type` و`content-length` لمدة 300s، تحقق `HeadObject` و`sha256`، معالجة إلى `processed-private`، ومفاتيح UUID فقط (لا أسماء ملفات من المستخدم). | **PASS** | لا مسار traversal، ولا تخزين مباشر في bucket عام قبل المعالجة والمراجعة. |
| **V13 الـ API والويب** | V13.1 / V13.2 أمان الـ API وRFC 9457 | معالج أخطاء موحّد `application/problem+json` بـ `Cache-Control: no-store`، رموز ثابتة مترجمة عربي/إنجليزي، ولا تسريب لـ stack trace. | **PASS** | متحقق في `authz-matrix.test.mjs`. |
| **V14 الإعداد والتكوين** | V14.4 ترويسات الأمان HTTP وCSP وCORS | 1. `apps/api/src/app.mjs`: يفتقد `@fastify/helmet` وCORS allowlist.<br>2. `apps/web/next.config.mjs`: يضبط `COOP` فقط (ينقصه `CSP`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `HSTS`).<br>3. `apps/admin/next.config.mjs`: بدون ترويسات أمان. | **GAP (Medium)** | مسجّل في `docs/phase-5/coordination-notes.md` ومؤكّد بنتائج ZAP Baseline في `docs/security/zap-baseline-report.md`. لا يوجد High؛ يُعالج قبل Beta. |
| **V14 الإعداد والتكوين** | V14.2 التبعيات والأسرار في المستودع | CI يشغل `CodeQL` و`gitleaks` وRenovate. تشغيل محلي على `2e5467d`: `gitleaks v8.24.2` مسح 2.98MB بـ **0 تسريب أسرار**، و`pnpm audit --audit-level=high` أعاد **0 ثغرات High / Critical** (9 moderate فقط). | **PASS** | يظل الفحص الآلي مستمرًا في كل PR. |

---

## 2. خلاصة التقييم الأمني على SHA `2e5467d`

- **ثغرات حرجة / عالية (Critical / High):** **0**
- **فجوات متوسطة (Medium — مؤثرة على البوابة أ قبل Beta):**
  1. غياب ترويسات الأمان HTTP وCSP وCORS allowlist في `apps/api/src/app.mjs` و`apps/web/next.config.mjs` و`apps/admin/next.config.mjs` (مسجّل للتنسيق مع Codex).
  2. عدم ربط حد معدل إنشاء الإعلان (`10/يوم`) في `POST /v1/me/properties` (مسجّل للتنسيق).
  3. مسار حذف الحساب `DELETE /v1/me` (§19.3) مؤجل إلى ما بعد دمج جداول المرحلة 4.
- **عناصر بيئة النشر (لا تُغلق محليًا):** قفل Origin، WAF/Bot Fight Mode، Cloudflare Access + 2FA للأدمن، عزل أدوار DB (`makani_app`/`makani_migrator`/`makani_readonly`) وTLS الإلزامي، وتدوير الأسرار الفعلي في مدير الأسرار.
