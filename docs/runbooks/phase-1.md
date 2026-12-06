# المرحلة 1 في مكاني

يغطي هذا السجل المواصفتين 001 و002. يثبت اختبار HTTP المسار المحلي من التسجيل إلى الترقية إلى مُعلن. تبقى المرحلة مفتوحة لأعمال التغطية والاختبارات المدرجة أدناه. جميع طلبات الدمج مسودّات مبنية فوق بعضها. يبدأ دمجها من أول طلب بعد مراجعة المالك ونجاح فحوصه.

## الأدلة حسب معيار القبول

| المعيار | الدليل والحالة |
|---|---|
| ID-01 | يسجل اختبار [email-auth](../../apps/api/email-auth.test.mjs) الطلب نفسه بالتزامن ويقارن معرّفي الحساب، ويتحقق من التعارض عند تغيير المدخلات ومن تخزين Argon2id. يؤكد [Playwright](../../tests/browser/account.spec.mjs) التسجيل والدخول والخروج من الويب. |
| ID-02 | يغطي [oauth.test](../../apps/api/oauth.test.mjs) لكل مزوّد قبول توقيع صحيح ورفض توقيع آخر أو مُصدر أو جمهور أو مهلة أو nonce غير صالح. التبادل الحي وتكامل واجهة تسجيل الدخول بالمزوّدين معلقان. |
| ID-03 | يغطي [sessions.test](../../apps/api/sessions.test.mjs) طلبَي تحديث متزامنين وكشف إعادة الاستخدام وإبطال العائلة وانتهاء رمز التحديث والخروج. يغطي [email-auth](../../apps/api/email-auth.test.mjs) الخروج من كل الجلسات ورفض إبطال جلسة مستخدم آخر بـ404. |
| ID-04 | يغطي [phone-flow](../../apps/api/phone-flow.test.mjs) طلب الإرسال وإعادة الطلب، وملكية التحدي، وخمس محاولات خاطئة، وانتهاء الصلاحية، واستهلاك الرمز مرة واحدة. يحفظ Outbox مرجع التحدي من دون الهاتف أو الرمز. يغطي [otp-providers](../../apps/api/otp-providers.test.mjs) عقود الطلبات. التسليم الحي معلق. |
| ID-05 | يغطي [phone-flow](../../apps/api/phone-flow.test.mjs) رفض الترقية قبل التوثيق، وتسجيل حدث تدقيق واحد عند تزامنها، ومصفوفة OWNER وBROKER وDEVELOPER. يتيح تبديل رمز التحديث الحصول على رمز وصول بالدور الجديد. |
| ID-06 | تسجل [مصفوفة الصلاحيات](../../tests/authz-matrix.md) المسارات المضافة. تغطي اختبارات الهوية 404 في الموارد الخاصة، و429 في إعادة إرسال OTP، وRFC 9457 للهوية. تبقى تغطية جميع أخطاء API المترجمة وفحص السجلات آليًا عبر جميع المسارات. |
| ID-07 | يثبت [اختبار المتصفح](../../tests/browser/account.spec.mjs) العربية وRTL والتسجيل والدخول وتوثيق الهاتف بالرمز التجريبي والترقية والخروج وخصائص الكوكيز. على Android API 35 وExpo Go ظهرت المحافظات من الخدمة، ونجح الدخول واستئناف الجلسة بعد إغلاق التطبيق وإعادة فتحه ثم الخروج. نجح تصدير Android على Node 26.14.0. استُخدم Node 23.11.0 لتشغيل Metro في الفحص التفاعلي فقط. |
| REF-01 | يثبت [اختبار قاعدة البيانات](../../packages/database/integration.test.mjs) هجرة قاعدة فارغة وإعادتها وثبات المعرّفات والروابط البديلة. المصدر مثبت عند b1afbfb ويحمل [إشعار MIT](../../THIRD_PARTY_NOTICES.md). صُنّفت سموحة حيًا في الإسكندرية مع الاحتفاظ بأي صف قديم معطّل. مراجعة بقية التصنيف الإداري ما زالت مطلوبة. |
| REF-02 | تتضمن [الدفعة المنقحة](../../packages/database/curated-locations.mjs) مدينتين مرجعيتين وأربعة أحياء وسبعة مجتمعات عقارية تشمل المناطق المستهدفة. يختبر التكامل مسافة القاهرة الجديدة والتجمع الخامس وقيد الحي والمدينة. يعيد [اختبار API](../../apps/api/reference.test.mjs) التجمع الخامس حيًا داخل القاهرة الجديدة. الهدف التقريبي في الخطة هو 300–500 سجل. بقية التغطية والإحداثيات الموثقة معلقة. |
| REF-03 | يجري [اختبار Zod](../../packages/validation/categories.test.mjs) التحقق من الفئات الإحدى عشرة لكل من المسودة والبيع والإيجار، ويتحقق من المرافق التسعة ومن رفض الحقول والمدد غير الصالحة. يعيد اختبار قاعدة البيانات تشغيل البذور ويقارن الصفوف. |
| REF-04 | يختبر [reference.test](../../apps/api/reference.test.mjs) المسارات العامة التسعة. عقد [OpenAPI](../api/openapi.json) وعميل [Orval](../../packages/api-client/src/generated.ts) مولّدان. لم يجد oasdiff تغييرات كاسرة مقابل origin/main. |
| REF-05 | يثبت [اختبار API](../../apps/api/reference-admin.test.mjs) رفض غير الأدمن وتسجيل التعديل. يثبت [اختبار المتصفح](../../tests/browser/locations-admin.spec.mjs) إنشاء حي من تطبيق الإدارة وظهوره في البحث ثم إخفاءه. يحافظ اختبار قاعدة البيانات على اسم وحالة الظهور اللذين عدّلهما محرر عند إعادة الاستيراد. |

## التشغيل المحلي

استخدم Node 26.14.0 وpnpm 10.10.0. أنشئ مفتاح اختبار عشوائيًا في الطرفية نفسها التي ستشغل API. تستخدم الاختبارات مفاتيحها المؤقتة. تجنّب وضع الإعدادات السرية في ملفات المستودع.

```powershell
pnpm install --frozen-lockfile
pnpm setup:dev
$env:AUTH_SIGNING_KEY = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(32))
pnpm dev
```

واجهة الحساب على `http://localhost:3000/ar/account`. يعمل API على منفذ 3002. للمحاكي استخدم عنوان المضيف المناسب أو ضع `EXPO_PUBLIC_API_URL`. في تشغيل HTTPS اضبط `MAKANI_WEB_ORIGIN` على أصل الويب المعتمد و`MAKANI_API_URL` على أصل API الذي يصل إليه خادم الويب. كوكيز الويب خاصة بالمضيف ويضيف التطبيق خاصية Secure عندما يكون الأصل المعتمد HTTPS.

واجهة تنقيح المواقع على `http://localhost:3001/ar/locations` لحساب يحمل دور ADMIN. في تشغيل HTTPS اضبط `MAKANI_ADMIN_ORIGIN` على أصل لوحة الإدارة المعتمد.

```powershell
pnpm --filter @makani/database db:migrate
pnpm --filter @makani/database db:migrate
pnpm --filter @makani/database test:int
pnpm --filter @makani/validation test
pnpm --filter @makani/api test
pnpm --filter @makani/api api:openapi
pnpm --filter @makani/api-client generate
pnpm lint
pnpm typecheck
pnpm build
pnpm boundaries
pnpm exec playwright test
pnpm --filter @makani/mobile exec expo install --check
pnpm --filter @makani/mobile exec expo export --platform android --max-workers 2 --output-dir dist
```

مسارا OTP القابلان لإعادة الاختبار هما `phone-flow.test.mjs` و`account.spec.mjs`. يستدعي اختبار HTTP محوّلًا محقونًا يستلم الرمز في الذاكرة. يمرر اختبار المتصفح الرمز من محوّل مستقل عبر قناة IPC الخاصة بالاختبار. استُبدل بذلك بند `ConsoleOtpSender` في الخطة امتثالًا لمنع تسجيل الرموز في AGENTS.md. تفعيل `OTP_LOCAL_ENABLED=1` خارج الإنتاج يفتح طلب التحديات المحلية، ويظل استلام الرمز مسؤولية محوّل الاختبار.

## التحقق الخارجي المؤجل بقرار المالك

| المزوّد | التحقق المحلي | ما يلزم للتحقق الحي |
|---|---|---|
| WhatsApp | اختبار عقد Meta Cloud API لمحاكاة إرسال قالب مصادقة وزر نسخ الرمز. نجاح رسالة رقم Meta التجريبي في المرحلة السابقة مسجل في مواصفة التأسيس. | نسخة Graph API في `WHATSAPP_GRAPH_VERSION`، ومعرّف الرقم في `WHATSAPP_PHONE_NUMBER_ID`، ورمز الوصول في `WHATSAPP_ACCESS_TOKEN`، وقالب مصادقة مُعتمد في `WHATSAPP_OTP_TEMPLATE` ولغته في `WHATSAPP_OTP_LANGUAGE`، ومستلم اختبار مصرح له. يجب إثبات وصول الرسالة ثم التحقق من الرمز. [Meta WhatsApp Cloud API](https://www.postman.com/meta/whatsapp-business-platform/documentation/wlk6lh4/whatsapp-cloud-api) |
| SMS | اختبار عقد Twilio كمرشح تقني احتياطي عند رفض طلب WhatsApp بشكل صريح. | اعتماد المزوّد والمرسل المصرح به للاختبار في مصر. عند اختيار Twilio يلزم `TWILIO_ACCOUNT_SID` و`TWILIO_API_KEY` و`TWILIO_API_SECRET` و`TWILIO_MESSAGING_SERVICE_SID` ومستلم تجريبي. إثبات الاستلام واختبار فشل التسليم بعد قبول Meta عبر حالات التسليم ما زالا مطلوبين. [Twilio Messages](https://www.twilio.com/docs/messaging/api/message-resource) |
| Google | توقيعات اختبار ومُصدر وجمهور وصلاحية وnonce. | معرّفات OAuth المعتمدة للبيئات في `GOOGLE_CLIENT_IDS`، وتسجيل دخول بحساب اختبار عبر العميل المقصود مع nonce من API، ثم التحقق من إنشاء الجلسة. [Google Identity](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) |
| Apple | اختبار محلي لرمز RS256 ومُصدر Apple وجمهورها وصلاحيته وnonce. | معرّف الخدمة أو حزمة التطبيق في `APPLE_CLIENT_IDS`، وإعداد Sign in with Apple لدى حساب Apple Developer المعتمد، وإتمام تمرير الرمز الفعلي من العميل. يبقى قرار تأجيل الحساب قائمًا. [Apple Sign in](https://developer.apple.com/documentation/signinwithapple/verifying-a-user) |

التشغيل الخارجي للرسائل يتطلب إعداد Turnstile بعنوان `TURNSTILE_HOSTNAME` ومفتاح `TURNSTILE_SECRET_KEY` للخادم ومفتاح `TURNSTILE_SITE_KEY` للويب. يُستعمل `OTP_DELIVERY_ENABLED=1` فقط بعد إذن التشغيل، مع عامل `pnpm --filter @makani/api otp:worker` واتصال PostgreSQL محدد في `DATABASE_URL`. لم تُفعّل خدمة مدفوعة أو تُرسل رسالة حية في هذا العمل.

## التراجع عن الإصدار

أوقف عامل OTP أولًا عند التراجع عن تغييرات الهوية، ثم أعد نشر إصدار التطبيق السابق بعد الموافقة على النشر. الهجرات توسعية. احتفظ بالجداول الجديدة وبياناتها عند إعادة إصدار التطبيق السابق. إزالة الأعمدة أو الجداول تحتاج هجرة تعاقدية لاحقة بعد مراجعة البيانات والنسخة الاحتياطية. في بيئة اختبار محلية قابلة للتخلص منها، أنشئ قاعدة منفصلة لإعادة اختبار التثبيت من الصفر.

## طلبات الدمج والفحوص

| النطاق | طلب الدمج | فحص GitHub Actions |
|---|---|---|
| المواصفات | [#16](https://github.com/mohamedalnajjar10/makani/pull/16) | [CI](https://github.com/mohamedalnajjar10/makani/actions/runs/47676757953) |
| الفئات | [#17](https://github.com/mohamedalnajjar10/makani/pull/17) | [CI](https://github.com/mohamedalnajjar10/makani/actions/runs/47677025269) |
| الاستيراد وAPI القراءة | [#20](https://github.com/mohamedalnajjar10/makani/pull/20)، [#21](https://github.com/mohamedalnajjar10/makani/pull/21) | [الاستيراد](https://github.com/mohamedalnajjar10/makani/actions/runs/47677467582)، [API](https://github.com/mohamedalnajjar10/makani/actions/runs/47677648204) |
| المحافظات والمصادقة في الموبايل | [#22](https://github.com/mohamedalnajjar10/makani/pull/22)، [#31](https://github.com/mohamedalnajjar10/makani/pull/31) | [المحافظات](https://github.com/mohamedalnajjar10/makani/actions/runs/47677892610)، [الدخول](https://github.com/mohamedalnajjar10/makani/actions/runs/47679756214) |
| التخزين والجلسات | [#23](https://github.com/mohamedalnajjar10/makani/pull/23)، [#24](https://github.com/mohamedalnajjar10/makani/pull/24)، [#33](https://github.com/mohamedalnajjar10/makani/pull/33) | [الهجرة](https://github.com/mohamedalnajjar10/makani/actions/runs/47678084616)، [التدوير](https://github.com/mohamedalnajjar10/makani/actions/runs/47678353215)، [الإدارة](https://github.com/mohamedalnajjar10/makani/actions/runs/47680147861) |
| الأخطاء ومصادقة البريد | [#25](https://github.com/mohamedalnajjar10/makani/pull/25)، [#26](https://github.com/mohamedalnajjar10/makani/pull/26) | [النقل](https://github.com/mohamedalnajjar10/makani/actions/runs/47678777608)، [الدخول](https://github.com/mohamedalnajjar10/makani/actions/runs/47678781997) |
| الهاتف والمزوّدون | [#27](https://github.com/mohamedalnajjar10/makani/pull/27)، [#28](https://github.com/mohamedalnajjar10/makani/pull/28)، [#29](https://github.com/mohamedalnajjar10/makani/pull/29) | [الهاتف](https://github.com/mohamedalnajjar10/makani/actions/runs/47678963996)، [الهوية الخارجية](https://github.com/mohamedalnajjar10/makani/actions/runs/47679111701)، [الرسائل](https://github.com/mohamedalnajjar10/makani/actions/runs/47679298946) |
| الويب والمواقع المنقحة والإدارة | [#30](https://github.com/mohamedalnajjar10/makani/pull/30)، [#32](https://github.com/mohamedalnajjar10/makani/pull/32)، [#34](https://github.com/mohamedalnajjar10/makani/pull/34) | [الويب](https://github.com/mohamedalnajjar10/makani/actions/runs/47679430565)، [التنقيح](https://github.com/mohamedalnajjar10/makani/actions/runs/47679920210)، [الإدارة](https://github.com/mohamedalnajjar10/makani/actions/runs/47680268167) |
| اختبار مسار الويب وإثبات القبول | [#35](https://github.com/mohamedalnajjar10/makani/pull/35) | [CI](https://github.com/mohamedalnajjar10/makani/actions/runs/47681204209) |
| واجهة إدارة المواقع وإثبات الحفاظ على تعديلات المحرر | [#36](https://github.com/mohamedalnajjar10/makani/pull/36) | [CI للفرع](https://github.com/mohamedalnajjar10/makani/actions?query=branch%3Acodex%2Fphase1-admin-locations) |
