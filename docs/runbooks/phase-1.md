# المرحلة 1 في مكاني

يغطي هذا السجل المواصفتين `001-foundation-auth-roles` و`002-egypt-locations-categories`. نطاق الإقفال الحالي يشمل الدخول الحي عبر Google وتوثيق الهاتف محليًا بطرفية خاصة. تفعيل WhatsApp وSMS واختبار التسليم الحي مؤجلان بقرار المالك إلى ما بعد الاشتراك.

تسجّل طلبات الدمج المتسلسلة تفاصيل تنفيذ المرحلة. يجمع [طلب الإقفال #41](https://github.com/mohamedalnajjar10/makani/pull/41) النسخة النهائية مقابل `main`، بما فيها نطاق المصادقة والتوثيق المعتمد، ويخضع للفحوص المطلوبة قبل الدمج.

## الأدلة حسب معيار القبول (ID-01 إلى ID-07 وREF-01 إلى REF-05)

| المعيار | الحالة | ما نُفّذ | الاختبار والدليل | الفرع / PR وCI | ما بقي ومن يتولاه |
|---|---|---|---|---|---|
| **ID-01** | مكتمل ومتحقق | التسجيل والدخول بالبريد، تخزين Argon2id، مفتاح `Idempotency-Key` في معاملة ذرية مع رفض تعارض المدخلات (`409`)، وتمرير عنوان العميل خلف الوكيل الموثوق. | [email-auth.test.mjs](../../apps/api/email-auth.test.mjs)، [privacy-redaction.test.mjs](../../apps/api/privacy-redaction.test.mjs)، [account.spec.mjs](../../tests/browser/account.spec.mjs) | [#26](https://github.com/mohamedalnajjar10/makani/pull/26), [#35](https://github.com/mohamedalnajjar10/makani/pull/35), [#39](https://github.com/mohamedalnajjar10/makani/pull/39) | لا شيء ضمن نطاق المرحلة 1. |
| **ID-02** | مكتمل محليًا / تحقق Google حيًا | التحقق الخادمي RS256 (JWKS، مُصدر، جمهور، صلاحية، `nonce` أحادي الاستخدام في Valkey)، ربط `oauth_accounts`، تكامل زر Google في `/[locale]/account` مع Server Actions (`requestOAuthChallenge` و`completeOAuthSignIn`) وكوكيز `HttpOnly`. | [oauth.test.mjs](../../apps/api/oauth.test.mjs) (وحدة + HTTP كامل)، [oauth.spec.mjs](../../tests/browser/oauth.spec.mjs) (Playwright RTL) | [#28](https://github.com/mohamedalnajjar10/makani/pull/28), [#40](https://github.com/mohamedalnajjar10/makani/pull/40) | تم إثبات الدخول الحي على localhost. |
| **ID-03** | مكتمل ومتحقق | بصمات SHA-256 لرموز التحديث، تدوير ذري ومنع نجاح طلبَين متزامنين، إبطال العائلة عند إعادة الاستخدام، قائمة الجلسات بـKeyset، الخروج الفردي والجماعي (`token_version++`)، إبطال رمز الوصول المنتهي/المزور/المسحوب فورًا، وتسلسل التزامن بين التحديث والترقية. | [sessions.test.mjs](../../apps/api/sessions.test.mjs)، [email-auth.test.mjs](../../apps/api/email-auth.test.mjs)، [authz-matrix.test.mjs](../../apps/api/authz-matrix.test.mjs) | [#24](https://github.com/mohamedalnajjar10/makani/pull/24), [#33](https://github.com/mohamedalnajjar10/makani/pull/33), [#39](https://github.com/mohamedalnajjar10/makani/pull/39) | لا شيء ضمن نطاق المرحلة 1. |
| **ID-04** | مكتمل محليًا / حي معلّق | تحديات OTP ذرية مع Outbox وجدول تتبّع `otp_deliveries` (`0004_otp_delivery_tracking.sql`)، محوّلات Meta وTwilio، الاحتياط التلقائي إلى SMS عند الرفض المباشر أو فشل التسليم بعد القبول أو مهلة 30 ثانية (بحد أقصى مرة واحدة حتى مع تكرار الإشعار أو تداخل العامل أو إعادة التشغيل أو الانتهاء)، نقطة `POST /v1/webhooks/whatsapp` بتوقيع HMAC-SHA256، حدود Valkey (الرقم 1/د و5/س، الحساب 5/س و3 أرقام/يوم، البادئة 20/س، IP 10/س مع `TRUSTED_PROXY_IPS`، والفشل المغلق `503` عند تعطل Valkey)، والتحقق من Turnstile في بيئته المخصصة. | [phone-flow.test.mjs](../../apps/api/phone-flow.test.mjs)، [otp-providers.test.mjs](../../apps/api/otp-providers.test.mjs)، [otp-fallback.test.mjs](../../apps/api/otp-fallback.test.mjs)، [account.spec.mjs](../../tests/browser/account.spec.mjs) | [#27](https://github.com/mohamedalnajjar10/makani/pull/27), [#29](https://github.com/mohamedalnajjar10/makani/pull/29), [#38](https://github.com/mohamedalnajjar10/makani/pull/38) | **المالك:** اعتماد قالب مصادقة Meta وبيانات Graph API للتحقق الحي من WhatsApp، واعتماد مزوّد ومرسل SMS لمصر وتجربة الاستلام والاحتياط الحي. |
| **ID-05** | مكتمل ومتحقق | الترقية إلى `LISTER` لأنواع `OWNER` و`BROKER` و`DEVELOPER` بعد توثيق الهاتف فقط، رفض ما قبل التوثيق (`409 PHONE_NOT_VERIFIED`)، إلزام `Idempotency-Key` ورفض التعارض (`409 IDEMPOTENCY_CONFLICT`)، سجل تدقيق واحد وزيادة `token_version` وتزامن آمن مع التحديث. | [phone-flow.test.mjs](../../apps/api/phone-flow.test.mjs)، [authz-matrix.test.mjs](../../apps/api/authz-matrix.test.mjs)، [account.spec.mjs](../../tests/browser/account.spec.mjs) | [#27](https://github.com/mohamedalnajjar10/makani/pull/27), [#39](https://github.com/mohamedalnajjar10/makani/pull/39) | لا شيء ضمن نطاق المرحلة 1. |
| **ID-06** | مكتمل ومتحقق | مصنع صلاحيات CASL مركزي (`ability.mjs`)، مصفوفة آلية تتحقق من تغطية كل مسار OpenAPI ومن الأدوار (`GUEST`/`SEEKER`/`LISTER`/`MODERATOR`/`ADMIN`/`SUSPENDED`/`BANNED`) و`404` للموارد الخاصة و`403` لغير الأدمن، توحيد RFC 9457 (`application/problem+json` + `code` ثابت + عربي/إنجليزي حسب `Accept-Language`) عالميًا عبر كل المسارات وتوثيقه في OpenAPI، وحجب Pino + فحص آلي لعدم تسرب الأسرار/OTP/الرموز/أرقام الهواتف في السجلات والردود. | [authz-matrix.md](../../tests/authz-matrix.md)، [authz-matrix.test.mjs](../../apps/api/authz-matrix.test.mjs)، [privacy-redaction.test.mjs](../../apps/api/privacy-redaction.test.mjs) | [#25](https://github.com/mohamedalnajjar10/makani/pull/25), [#39](https://github.com/mohamedalnajjar10/makani/pull/39) | لا شيء ضمن نطاق المرحلة 1. |
| **ID-07** | مكتمل ومتحقق | واجهة الويب العربية RTL (`/ar/account`) للتسجيل والدخول وتوثيق الهاتف والترقية ودخول Google والخروج مع كوكيز `HttpOnly; SameSite=Lax` وفحص `Origin`. وتطبيق الموبايل على Android API 35 مع Expo Go وMetro على **Node 26.14.0** (`apps/mobile/metro.config.js`): تحميل المحافظات من API، تسجيل الدخول، استئناف الجلسة من `expo-secure-store` بعد إغلاق التطبيق، وتسجيل الخروج + تصدير Android بنجاح. | [account.spec.mjs](../../tests/browser/account.spec.mjs)، [oauth.spec.mjs](../../tests/browser/oauth.spec.mjs)، [foundation.spec.mjs](../../tests/browser/foundation.spec.mjs)، فحص Android API 35 الحي على Node 26.14.0 | [#30](https://github.com/mohamedalnajjar10/makani/pull/30), [#31](https://github.com/mohamedalnajjar10/makani/pull/31), [#40](https://github.com/mohamedalnajjar10/makani/pull/40), [#41](https://github.com/mohamedalnajjar10/makani/pull/41) | لا شيء ضمن نطاق المرحلة 1. |
| **REF-01** | مكتمل ومتحقق | تثبيت Tech-Labs عند `b1afbfb` مع إشعار MIT وWikidata CC0 وGeoNames CC BY 4.0 وWikipedia CC BY-SA؛ مراجعة وتوثيق **75 قرار إعادة تصنيف ودمج** (6 تكرارات، 4 كمبوندات، 65 حيًا) مع تعطيل الصفوف القديمة (`is_active = false`) وحفظ المعرّفات؛ تطبيع عربي كامل (`أإآٱ→ا`، `ة→ه`، `ى→ي`، `ؤ→و`، `ئ→ي`، `٠-٩→0-9`). | [locations-curation.md](../architecture/locations-curation.md)، [THIRD_PARTY_NOTICES.md](../../THIRD_PARTY_NOTICES.md)، [reference.test.mjs](../../packages/validation/reference.test.mjs)، [integration.test.mjs](../../packages/database/integration.test.mjs) | [#20](https://github.com/mohamedalnajjar10/makani/pull/20), [#37](https://github.com/mohamedalnajjar10/makani/pull/37) | لا شيء ضمن نطاق المرحلة 1. |
| **REF-02** | مكتمل ومتحقق | توسيع الدفعة المنقّحة إلى **445 حيًا وكمبوندًا** (194 حيًا + 251 كمبوندًا) و11 مدينة مرجعية عبر المناطق الست المستهدفة: القاهرة الكبرى (141)، الجيزة وأكتوبر وزايد (92)، الإسكندرية (63)، الساحل الشمالي (57)، العين السخنة (36)، الغردقة (36)، بالإضافة إلى 20 حيًا مُعاد تصنيفها لمحافظات أخرى. الإحداثيات الموثّقة: 27/27 محافظة، 59/332 مدينة، 15/445 حيًا وكمبوندًا (430 معلّقة `null`). فصل كامل بين الأسماء البديلة والاحتواء الجغرافي وقيود PostGIS. | [curated-locations.json](../../packages/database/data/curated-locations.json)، [locations-curation.md](../architecture/locations-curation.md)، [integration.test.mjs](../../packages/database/integration.test.mjs)، [reference.test.mjs](../../apps/api/reference.test.mjs) | [#32](https://github.com/mohamedalnajjar10/makani/pull/32), [#37](https://github.com/mohamedalnajjar10/makani/pull/37) | توسيع الإحداثيات الموثّقة للكيانات المتبقية (430 سجلًا `null`) يُستكمل تدريجيًا عبر لوحة الإدارة أو دفعات موثّقة لاحقًا دون حجب المرحلة 1. |
| **REF-03** | مكتمل ومتحقق | 11 فئة عقارية و9 مرافق ثنائية اللغة مع مخططات Zod صارمة للمسودة والبيع والإيجار وثبات إعادة البذر. | [categories.test.mjs](../../packages/validation/categories.test.mjs)، [integration.test.mjs](../../packages/database/integration.test.mjs) | [#17](https://github.com/mohamedalnajjar10/makani/pull/17) | لا شيء ضمن نطاق المرحلة 1. |
| **REF-04** | مكتمل ومتحقق | 9 مسارات قراءة عامة تحت سياسة CASL، وتوليد `docs/api/openapi.json` و`packages/api-client/src/generated.ts` بلا فرق غير ملتزم به، واجتياز `oasdiff` مقابل `origin/main` دون كسر للعقد، وقراءة المحافظات عبر العميل المولّد في Expo. | [reference.test.mjs](../../apps/api/reference.test.mjs)، `oasdiff`، فحص Android API 35 على Node 26.14.0 | [#21](https://github.com/mohamedalnajjar10/makani/pull/21), [#22](https://github.com/mohamedalnajjar10/makani/pull/22), [#39](https://github.com/mohamedalnajjar10/makani/pull/39) | لا شيء ضمن نطاق المرحلة 1. |
| **REF-05** | مكتمل ومتحقق | واجهة إدارة `/ar/locations` و`PUT /v1/admin/locations/:kind/:id` مقيدين بالأدمن (`401` للزائر و`403` لغير الأدمن) مع تسجيل التدقيق وحفظ تعديلات المحرر (بما فيها حذف الإحداثيات) عند إعادة الاستيراد. | [reference-admin.test.mjs](../../apps/api/reference-admin.test.mjs)، [authz-matrix.test.mjs](../../apps/api/authz-matrix.test.mjs)، [locations-admin.spec.mjs](../../tests/browser/locations-admin.spec.mjs)، [integration.test.mjs](../../packages/database/integration.test.mjs) | [#34](https://github.com/mohamedalnajjar10/makani/pull/34), [#36](https://github.com/mohamedalnajjar10/makani/pull/36), [#37](https://github.com/mohamedalnajjar10/makani/pull/37), [#39](https://github.com/mohamedalnajjar10/makani/pull/39) | لا شيء ضمن نطاق المرحلة 1. |

## حسم نطاق المسارات بين المرحلة 1 وقائمة MVP الأوسع (القسم 11.1)

| المسار في قائمة MVP | القرار للمرحلة 1 | المبرر المعتمد من الخطة والمواصفة 001 |
|---|---|---|
| `POST /v1/me/phone/verify` | **مغطّى عبر `POST /v1/auth/otp/verify`** | القسم 14.2 من الخطة يحدد تدفق توثيق الهاتف عبر `POST /v1/auth/otp/verify` بحساب مصادَق، وهو منفّذ ومختبر في `phone-flow.test.mjs` و`account.spec.mjs`. لا داعي لتكرار مسار مرادف. |
| `POST /v1/auth/password/forgot` و`POST /v1/auth/password/reset` | **خارج المرحلة 1 (مؤجل لمرحلة البريد الإشعاري)** | غير مذكورين في نطاق المرحلة 1 (سطر 1624 من الخطة) ولا في معايير `ID-01`–`ID-07` في `specs/001`؛ يتطلبان بنية قوالب وإرسال البريد الإنتاجي. |
| `PATCH /v1/me` | **خارج المرحلة 1** | تعديل الملف الشخصي (`fullName`, `preferredLocale`, `lister_profiles`) غير مدرج في معايير قبول `ID-01`–`ID-07` وينتمي لإدارة الملف الشخصي في المراحل اللاحقة. |
| `DELETE /v1/me` | **خارج المرحلة 1 (مرتبط بالمرحلة 5 / ما قبل الإطلاق)** | القسم 19.3 يربط حذف الحساب بأرشفة `properties` وحذف `media_assets` مع CDN Purge وإلغاء `viewing_requests` و`saved_searches` — وهي جداول وعمال المراحل 2–4، ومُدرجة صراحةً في البوابة أ (المرحلة 5، سطر 1676). |

## التشغيل المحلي والهجرات والإعداد

استخدم **Node 26.14.0** و**pnpm 10.34.9** وDocker Desktop. أنشئ مفتاح اختبار عشوائيًا في الطرفية نفسها دون حفظ أي أسرار في المستودع:

```powershell
pnpm install --frozen-lockfile
pnpm setup:dev
$env:AUTH_SIGNING_KEY = (node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")
$env:OTP_LOCAL_ENABLED = "1"
$env:TRUSTED_PROXY_IPS = "127.0.0.1,::1"
pnpm dev
```

- واجهة الحساب: `http://localhost:3000/ar/account` (تدعم البريد، OTP المحلي، الترقية لمعلن، وزر Google عند تهيئة معرّفات العملاء).
- واجهة تنقيح المواقع (للأدمن): `http://localhost:3001/ar/locations`.
- الخادم: `http://localhost:3002/health`.
- في بيئة HTTPS اضبط `MAKANI_WEB_ORIGIN` و`MAKANI_ADMIN_ORIGIN` و`MAKANI_API_URL` و`TRUSTED_PROXY_IPS` (عناوين الوكيل العكسي الموثوق فقط).

### أوامر التحقق الكاملة على آخر commit

```powershell
pnpm install --frozen-lockfile
pnpm setup:dev
pnpm --filter @makani/database db:migrate
pnpm --filter @makani/database db:migrate
pnpm --filter @makani/database test:int
pnpm --filter @makani/validation test
pnpm --filter @makani/api test
pnpm --filter @makani/api api:openapi
pnpm --filter @makani/api-client generate
git diff --exit-code -- docs/api packages/api-client
pnpm lint
pnpm typecheck
pnpm build
pnpm boundaries
pnpm test:runtime
pnpm exec knip --include files
pnpm exec playwright test
pnpm --filter @makani/mobile exec expo install --check
pnpm --filter @makani/mobile exec expo export --platform android --max-workers 2 --output-dir dist
```

### استقبال رمز الهاتف في الطرفية

اضبط `OTP_LOCAL_ENABLED=1` و`OTP_DELIVERY_ENABLED=0` في `apps/api/.env`، وشغّل الـAPI من جذر المستودع باستخدام `node --env-file=apps/api/.env --watch apps/api/src/main.mjs`. في طرفية تفاعلية خاصة ثانية شغّل:

```powershell
pnpm --filter @makani/api otp:local
```

من `/ar/account` اطلب رمز التوثيق ثم أدخل الرمز الذي يظهر في الطرفية. يُعرض أحدث رمز حتى انتهاء صلاحيته أو وصول رمز أحدث. شاشة الرمز منفصلة عن مخرجات الخادم، ولا يظهر الرمز أو رقم الهاتف في سجلات التطبيق أو رد طلب التوثيق. طلبات الطرفية لها حدث Outbox مستقل عن الإرسال الخارجي. قناة IPC الخاصة باختبار المتصفح تستخدم قراءة Outbox المحلية نفسها.

## التحقق الخارجي المؤجل بقرار المالك

في 8 ديسمبر 2026، نجح التحقق المحلي على Node 26.14.0 بعد تعديل واجهة Google. غطّى Playwright ظهور زر Google وإتمام الدخول عندما لا تظهر نافذة One Tap ولا يصل إشعار منها. نجحت اختبارات المتصفح الخمسة، واختبارات API السبعة عشر، واختبارات التحقق الثلاثة، واختبار هجرة قاعدة البيانات، وفحوص Lint والأنواع والبناء. توثّق `T107` نتيجة Google وتحقق التوثيق المحلي، والإرسال الحي مؤجل إلى تفعيل الاشتراك.

في 8 ديسمبر 2026، نجح أيضًا تسجيل الدخول الحي عبر Google في Brave باستخدام مشروع Google Cloud `makani-local` وعميل التطوير `Makani Local Web`. اعتمد العميل الأصلين `http://localhost` و`http://localhost:3000`. بعد اختيار حساب الاختبار وإكمال الموافقة، عرض مكاني صفحة الحساب بدور باحث عن عقار واستمرت الجلسة بعد إعادة التحميل. لقراءة `apps/api/.env` عند تشغيل الخادم من جذر المستودع استخدم `node --env-file=apps/api/.env --watch apps/api/src/main.mjs`. يقرأ Next.js إعدادات الويب من `apps/web/.env.local` عند تشغيل `pnpm --filter @makani/web dev`.

في 9 ديسمبر 2026، اكتمل تطبيق مرجع التصميم المعتمد ([docs/design](../design/README.md)) على المرحلتين 0 و1 عبر `@makani/ui` و`apps/web` و`apps/admin` و`apps/mobile` (مع خطي `Cairo` و`IBM Plex Sans` و`IBM Plex Mono`، وهيدر الويب، وقالب الأدمن الداكن `AdminShell`، وتقسيم شاشة الدخول والترقية وإدارة الجلسات). كما تم تفعيل تحميل `apps/api/.env` تلقائياً في غير وضع الاختبار، وضبط ترويسة `Cross-Origin-Opener-Policy: same-origin-allow-popups` وإزالة تعارض FedCM لـ Google OAuth، وتطبيع أرقام الهواتف المصرية، وتقليص صلاحية رمز التوثيق إلى **60 ثانية** مع عدّاد تنازلي وزر إعادة الإرسال بعد 60 ثانية وحد أقصى 5 محاولات في الساعة و5 محاولات إدخال لكل رمز. اجتازت النسخة النهائية جميع الفحوصات المحلية: هجرات قاعدة البيانات (مرتين)، اختبار تكامل PostGIS (`1/1`)، اختبارات التحقق (`3/3`)، اختبارات API (`17/17`)، مطابقة OpenAPI وOrval بلا فرق، `lint` (`8/8`)، `typecheck` (`8/8`)، `build` (`2/2`)، `knip`، وجميع اختبارات Playwright الخمسة (`5/5`).

> لا تُعد أي خدمة خارجية «جاهزة للإنتاج» بناءً على المحاكاة المحلية أو CI فقط. لم يُفعّل `OTP_DELIVERY_ENABLED=1` في الوضع الحي ولم تُرسل أي رسالة مدفوعة في هذا العمل.

| المزوّد | التحقق المحلي المنجز | ما يلزم للتحقق الحي (مسؤولية المالك) |
|---|---|---|
| **WhatsApp** | اختبار عقد Meta Cloud API، واستلام `wamid`، وحالات القبول/التسليم/الفشل بعد القبول، ومهلة 30 ثانية، والتحقق من توقيع Webhook (`X-Hub-Signature-256`). نجاح رسالة رقم Meta التجريبي في التأسيس موثّق في `specs/000-foundation/spec.md`. | `WHATSAPP_GRAPH_VERSION`، `WHATSAPP_PHONE_NUMBER_ID`، `WHATSAPP_ACCESS_TOKEN`، `WHATSAPP_OTP_TEMPLATE`، `WHATSAPP_OTP_LANGUAGE`، `WHATSAPP_APP_SECRET`، ومستلم اختبار معتمد؛ ثم إثبات وصول القالب وإتمام `POST /v1/auth/otp/verify`. |
| **SMS** | اختبار عقد Twilio والاحتياط التلقائي عبر Outbox عند الرفض المباشر أو فشل التسليم أو انقضاء 30 ثانية مع منع التكرار. Twilio مرشح تقني وليس مزوّدًا معتمدًا للإنتاج بعد. | اعتماد مزوّد ومرسل مصرح بهما لمصر (`TWILIO_ACCOUNT_SID`, `TWILIO_API_KEY`, `TWILIO_API_SECRET`, `TWILIO_MESSAGING_SERVICE_SID` عند اعتماد Twilio)، ومستلم تجريبي، وإثبات الاستلام الحي ومسار الاحتياط. |
| **Google** | اختبار RS256 و`iss`/`aud`/`azp`/`exp`/`nonce` وHTTP وواجهة الويب عبر Playwright بمفاتيح اختبار. | **نجح التحقق الحي على localhost** بعميل OAuth مخصص للتطوير، مع استمرار الجلسة بعد إعادة التحميل. عند النشر، يُضبط عميل للنطاق الفعلي ويُعاد التحقق عليه. |

التشغيل الخارجي لـOTP يتطلب أيضًا إعداد Cloudflare Turnstile (`TURNSTILE_HOSTNAME`, `TURNSTILE_SECRET_KEY`, `TURNSTILE_SITE_KEY`)، وعدم تفعيل `OTP_DELIVERY_ENABLED=1` أو عامل `pnpm --filter @makani/api otp:worker` إلا بعد تفويض صريح عبر مسار إعداد آمن للأسرار (خارج المحادثة).

لتسجيل عنوان Webhook لدى Meta، أنشئ قيمة عشوائية لـ`WHATSAPP_WEBHOOK_VERIFY_TOKEN` في إعدادات الـAPI وأدخل القيمة نفسها في حقل Verify token في Meta. استخدم عنوان HTTPS العام المنتهي بـ`/v1/webhooks/whatsapp`. يرد `GET` على طلب الاشتراك بالقيمة النصية التي أرسلتها Meta، وتصل أحداث التسليم الموقّعة عبر `POST` على المسار نفسه. احذف استعلام طلب Webhook من سجلات الوكيل العكسي لأن Meta ترسل رمز التحقق ضمن الاستعلام. تم التحقق من مسار الاشتراك محليًا، ويُختبر تسجيل العنوان واستقبال حدث التسليم بعد تفعيل الاشتراك.

## التراجع عن الإصدار (Rollback)

1. أوقف عامل OTP (`pnpm --filter @makani/api otp:worker`) أولًا وأعد ضبط `OTP_DELIVERY_ENABLED=0` لوقف أي إرسال خارجي.
2. أعد نشر إصدار التطبيق السابق بعد موافقة المالك.
3. جميع الهجرات (`0000` إلى `0004_otp_delivery_tracking.sql`) توسعية فقط مع `SET LOCAL lock_timeout = '5s'`. احتفظ بالجداول والأعمدة الجديدة وبياناتها عند التراجع؛ أي إزالة تحتاج هجرة تعاقدية لاحقة بعد نسخة احتياطية ومراجعة.
4. لبيانات المواقع، لم تُحذف أي معرّفات منشورة (السجلات المُعاد تصنيفها معطّلة عبر `is_active = false` فقط)، ويمكن إعادة تفعيل أو تعديل أي سجل عبر لوحة الإدارة `/ar/locations` بتدقيق كامل.

## طلبات الدمج والفحوص

| النطاق | الفرع / طلب الدمج | فحص GitHub Actions |
|---|---|---|
| السلسلة الأساسية السابقة (المواصفات حتى واجهة الإدارة) | `#16`–`#36` (`codex/phase1-admin-locations` @ `58b625c`) | [CI](https://github.com/mohamedalnajjar10/makani/actions/runs/47681805752) |
| تنقيح تصنيف المواقع وتوسيع التغطية (REF-01/02) | [#37](https://github.com/mohamedalnajjar10/makani/pull/37) (`codex/phase1-locations-curation`) | [CI للفرع](https://github.com/mohamedalnajjar10/makani/actions?query=branch%3Acodex%2Fphase1-locations-curation) |
| احتياط تسليم OTP وحدود Valkey وTurnstile (ID-04) | [#38](https://github.com/mohamedalnajjar10/makani/pull/38) (`codex/phase1-otp-delivery-fallback`) | [CI للفرع](https://github.com/mohamedalnajjar10/makani/actions?query=branch%3Acodex%2Fphase1-otp-delivery-fallback) |
| توحيد RFC 9457 وحجب السجلات وCASL ومصفوفة الصلاحيات (ID-01/03/05/06) | [#39](https://github.com/mohamedalnajjar10/makani/pull/39) (`codex/phase1-problems-redaction-authz`) | [CI للفرع](https://github.com/mohamedalnajjar10/makani/actions?query=branch%3Acodex%2Fphase1-problems-redaction-authz) |
| تكامل واجهة Google OAuth واختبارات المتصفح (ID-02/07) | [#40](https://github.com/mohamedalnajjar10/makani/pull/40) (`codex/phase1-oauth-ui`) | [CI للفرع](https://github.com/mohamedalnajjar10/makani/actions?query=branch%3Acodex%2Fphase1-oauth-ui) |
| ضبط Metro لـNode 26.14.0 وتحديث السجل ومهام Spec Kit | [#41](https://github.com/mohamedalnajjar10/makani/pull/41) (`codex/phase1-closeout-evidence`) | [CI للفرع](https://github.com/mohamedalnajjar10/makani/actions?query=branch%3Acodex%2Fphase1-closeout-evidence) |
