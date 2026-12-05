# 🏠 منصة «مكاني» — الخطة الهندسية والتنفيذية الكاملة (من الصفر حتى الإنتاج)

> [!IMPORTANT]
> هذه وثيقة تخطيط فقط. لم يُنشأ أي ملف داخل مجلد المشروع `c:\Users\Pc\Desktop\منصة مكاني` (المجلد فارغ حالياً). التنفيذ يبدأ بعد موافقتك على القرارات في **القسم 1** والأسئلة المفتوحة في **القسم 25**.

---

## الفهرس

0. [الملخص التنفيذي](#0)
1. [رأيي في قراراتك — الحكم النهائي لكل قرار](#1)
2. [تصحيحات وتدقيق لادعاءات البحث المرجعي](#2)
3. [ربط الخطة بمنهج IBM الموجود عندك](#3)
4. [المتطلبات: الوظيفية وغير الوظيفية (NFRs) القابلة للقياس](#4)
5. [الحزمة التقنية النهائية والإصدارات](#5)
6. [المعمارية العامة](#6)
7. [هيكل المستودع الموحّد النهائي](#7)
8. [مخطط قاعدة البيانات الكامل](#8)
9. [دورة حياة الإعلان (State Machine)](#9)
10. [نظام الصلاحيات CASL (RBAC + ABAC)](#10)
11. [عقد الـ API (Contract-First)](#11)
12. [محرّك البحث Meilisearch + PostGIS + Outbox](#12)
13. [خط معالجة الوسائط (R2 + BullMQ)](#13)
14. [المصادقة، الترقية لمعلن، وOTP](#14)
15. [تطبيق الويب Next.js (SEO + RTL)](#15)
16. [لوحة الأدمن](#16)
17. [تطبيق الموبايل Expo](#17)
18. [نموذج العمل (Business Model)، الباقات داخل الموقع، عمولات المشاريع، والرعاية — بدون دفع عبر الموقع](#18)
19. [الأمن، الحماية من السحب، والامتثال القانوني المصري](#19)
20. [الأداء والتحمّل واختبارات k6](#20)
21. [استراتيجية الاختبارات](#21)
22. [البيئات، CI/CD، النشر، والمراقبة](#22)
23. [تدفق العمل بالذكاء الاصطناعي: Antigravity + Codex + Spec Kit](#23)
24. [خارطة الطريق التنفيذية أسبوعاً بأسبوع](#24)
25. [سجل المخاطر والأسئلة المفتوحة](#25)

---

<a id="0"></a>
## 0. الملخص التنفيذي

| البند | القرار |
|---|---|
| المنتج | سوق إعلانات عقارية مصري (بيع/إيجار) ثنائي اللغة (عربي RTL أساسي + إنجليزي) |
| المعمارية | **Modular Monolith** في NestJS + Fastify، مع عملية Worker منفصلة لنفس الكود |
| البيانات | PostgreSQL 18 + PostGIS، Drizzle ORM، Valkey، Meilisearch (فهرس مشتق قابل لإعادة البناء) |
| الواجهات | Next.js (ويب عام) + Next.js منفصل للأدمن + Expo للموبايل |
| العقد المشترك | Zod في `packages/validation` ← DTOs في Nest ← OpenAPI ← عميل TS + React Query مولّد |
| الإطلاق | **الويب + الأدمن أولاً (MVP خلال ~12 أسبوعاً)** ثم الموبايل فوق نفس الـ API (~5 أسابيع) |
| أسلوب التطوير | Spec-Driven عبر Spec Kit، تنفيذ محلي بـ Antigravity، مراجعة PR ومهام متوازية بـ Codex |

**المبدأ الحاكم للخطة:** ابنِ «بسيطاً وقابلاً للتوسّع» وليس «موزّعاً من اليوم الأول». كل مكوّن ثقيل (Workers/Durable Objects، Kubernetes، Terraform، Hexagonal كامل) له **نقطة دخول مؤجلة** واضحة في الخطة بدل أن يبطئ الـ MVP.

---

<a id="1"></a>
## 1. رأيي في قراراتك — الحكم النهائي لكل قرار

الرموز: ✅ موافق كما هو — 🟡 موافق مع تعديل — 🔄 أقترح تغييراً

| # | القرار | اختيارك/توصيتك | حكمي | السبب والتعديل |
|---|---|---|---|---|
| 1 | ORM | Drizzle | ✅ | الأنسب لـ PostGIS والفهارس الجزئية والـ Keyset Pagination. **تعديل:** استخدم `drizzle-kit generate` لتوليد ملفات SQL ومراجعتها يدوياً (ولا تستخدم `push` إلا محلياً)، واكتب أجزاء PostGIS (الفهارس `GIST`، الدوال) كهجرات SQL مخصصة `--custom`. |
| 2 | مدير الحزم والتشغيل | pnpm + Node 22 | 🔄 **Node 26 أو Node 24 (يُحسم باختبار توافق)** | **تصحيح:** في ديسمبر 2026، Node 26 هو الـ Active LTS (منذ أكتوبر 2026)، وNode 24 في مرحلة Maintenance LTS (منذ أكتوبر 2026 وحتى أبريل 2028)، وNode 22 ينتهي دعمه أبريل 2027 أي أثناء إطلاقك — لذا يُستبعد 22. **الحسم في اليوم 1 من المرحلة 0 عبر Spike توافق**: NestJS + Fastify، Next.js، Expo SDK وصورة بناء EAS، `sharp`، `@node-rs/argon2`، Drizzle، BullMQ. إن نجحت كلها على 26 نعتمده، وإلا 24 مع ترقية مخططة. pnpm مع `node-linker=hoisted` صحيح لـ Expo. ثبّت الإصدار عبر `.nvmrc` و`packageManager` و`engines` و`eas.json` (`build.*.node`). |
| 3 | استراتيجية MVP | مجلد mobile + OpenAPI من اليوم الأول، الويب أولاً | ✅ | ممتاز. **تعديل:** أنشئ `apps/mobile` كهيكل يعمل (تسجيل دخول + قائمة عقارات) في المرحلة 1 فقط للتأكد من أن العقد والمصادقة صالحان للموبايل، ثم جمّده حتى المرحلة 6. |
| 4 | المعرّفات | UUIDv7 + كود قصير | ✅ | **تعديل مهم:** PostgreSQL 18 يدعم `uuidv7()` أصلياً — استخدمه كـ `DEFAULT` بدل توليده في التطبيق. الكود القصير `EG-10492` يُولّد من `SEQUENCE` مستقل (لا يكشف عدد الإعلانات الحقيقي إن بدأت من 10000 وبخطوة عشوائية بسيطة). |
| 5 | اللغات | أعمدة مزدوجة | ✅ | صحيح لمحتوى ثابت ثنائي اللغة (مواقع، فئات). **تعديل:** للإعلان نفسه اجعل `title_ar` إلزامياً و`title_en` اختيارياً، وأضف عمود `original_locale`. لا تعتمد على ترجمة آلية في الـ MVP. |
| 6 | الأسعار | BIGINT جنيه | ✅ | `price_egp BIGINT` بالجنيه الكامل للإعلانات (ولا توجد عمليات دفع أو قروش داخل المنصة بعد إلغاء الدفع عبر الموقع). أضف `rent_period` (يومي/أسبوعي/شهري/سنوي) لأن «السعر» في الإيجار بلا فترة لا معنى له، و`price_per_sqm` كعمود محسوب `GENERATED`. |
| 7 | التسجيل | بريد/Google/Apple للباحث، OTP عند الترقية | ✅ | **تنبيه إلزامي:** إن أتحت Google Sign-In في تطبيق iOS فـ Apple تشترط إتاحة Sign in with Apple (إرشادات App Store 4.8). اجعل تسجيل الدخول بالهاتف (OTP) خياراً أيضاً لأن شريحة كبيرة من المعلنين المصريين لا تستخدم البريد. |
| 8 | قناة OTP | WhatsApp + SMS احتياطي | ✅ | **تعديل:** صمّمها كـ Port اسمه `OtpSender` مع محوّلين؛ قوالب WhatsApp للمصادقة (Authentication Templates) تتطلب حساب Meta Business موثّق — ابدأ إجراءاته من الأسبوع الأول لأنها تستغرق وقتاً. في التطوير استخدم محوّل `ConsoleOtpSender`. |
| 9 | إظهار الرقم | خلف تسجيل الدخول + Rate Limit عبر Durable Objects | 🟡 | الفكرة صحيحة، **الأداة مبالغ فيها للـ MVP**. Valkey واحد يعطيك اتساقاً صارماً بالفعل (عمليات ذرّية). ابدأ بـ: Cloudflare (Proxy + WAF Rate Limiting Rule) + محدد معدل في Nest مخزّن في Valkey + جدول `contact_reveals` للتدقيق. انقل إلى Workers/DO فقط عند ظهور سحب موزّع فعلي. |
| 10 | المراجعة | PENDING_REVIEW للجميع | ✅ | أضف حالة `CHANGES_REQUESTED` (طلب تعديل بدل الرفض النهائي) وعلم `trusted_publisher` على المستخدم للنشر الفوري لاحقاً، وكشف تكرار تلقائي (Perceptual Hash للصور + تطابق الهاتف/الموقع/السعر) يرفع أولوية المراجعة. |
| 11 | الصور | R2 + Presigned + BullMQ → WebP | ✅ | **تصحيح:** R2 **لا يدعم Presigned POST** (رفع النماذج)؛ نستخدم **Presigned PUT** موقّعاً مع `Content-Type` و`Content-Length` ضمن التوقيع وصلاحية 5 دقائق، ثم تحقق الخادم بعد الرفع (`HEAD` للحجم + **فك ترميز الصورة فعلياً** بـ sharp قبل اعتمادها). الأصل والمشتقات تبقى في buckets **خاصة**، ولا تُنسخ للـ bucket العام إلا عند اعتماد المراجع (القسم 13)، مع إزالة EXIF/GPS. |
| 12 | الدفع ونموذج العمل | إلغاء الدفع عبر الموقع بالكامل | ✅ **مُعتمد** | **لا يوجد أي دفع إلكتروني أو بوابة دفع أو رفع إيصالات داخل الموقع.** الباقات معروضة داخل الموقع مع تقديم طلب اشتراك/ترقية داخلي (`plan_requests`)، والاتفاق والتسوية خارج الموقع تماماً ثم التفعيل من لوحة الأدمن، إلى جانب عمولات مبيعات الكمبوندات/المشاريع الجديدة ورعاية المناطق (القسم 18). |
| 13 | الخرائط | MapLibre | ✅ | **ملاحظة:** في الموبايل `@maplibre/maplibre-react-native` يتطلب Development Build (لا يعمل في Expo Go) — مقبول. مصدر البلاطات: MapTiler (خطة مجانية للبداية) أو Protomaps مستضاف ذاتياً على R2 عند التوسع (تكلفة شبه صفرية). |
| 14 | التصميم | Tailwind + shadcn/ui | ✅ | استخدم الخصائص المنطقية (`ms-*`, `me-*`, `ps-*`, `start-*`) بدل `ml/mr` من اليوم الأول ليعمل RTL/LTR بلا تكرار. خط عربي: IBM Plex Sans Arabic أو Cairo عبر `next/font`. |
| 15 | التواصل | اتصال + واتساب + طلب معاينة | ✅ | صحيح تماماً للسوق المصري. سجّل كل نقرة كحدث (`lead_events`) لأنها أهم مقياس يبيع للمعلن الباقات لاحقاً. |

### قرارات إضافية لم تُذكر وأقترحها

| # | القرار | توصيتي |
|---|---|---|
| A | المعمارية السداسية (Hexagonal) | **براغماتية:** وحدات Nest بطبقات (Controller → Service → Repository). المنافذ والمحوّلات (Ports/Adapters) فقط للمزوّدين الخارجيين: `OtpSender`, `ObjectStorage`, `SearchIndex`, `Mailer`, `MapGeocoder`. السداسية الكاملة على كل كيان تضاعف الكود بلا عائد مع Drizzle. |
| B | مصدر الحقيقة للتحقق | **Zod** في `packages/validation` + `nestjs-zod` لتوليد DTOs وOpenAPI منها، ثم **Orval** لتوليد عميل React Query للويب والموبايل. مخطط واحد = تحقق الخادم + نماذج الواجهة + توثيق. |
| C | لوحة الأدمن | تطبيق Next.js **منفصل** `apps/admin` على `admin.` محمي بـ **Cloudflare Access** (مجاني حتى 50 مستخدماً) فوق صلاحيات CASL. يعزل الحزمة والـ CSP ويغلق سطح الهجوم. |
| D | مزامنة البحث | **Transactional Outbox** (جدول `outbox_events` يُكتب في نفس المعاملة) بدل «اكتب في DB ثم ادفع للطابور» — يمنع ضياع التحديثات. |
| E | البنية التحتية في البداية | لا Kubernetes ولا Terraform في الـ MVP. حاويات Docker على منصة مُدارة أو VPS + PostgreSQL مُدار يدعم PostGIS + Cloudflare أمام كل شيء. Terraform يدخل في المرحلة 7. |
| F | اسم المستودع | `makani` (بدل `egypt-estate-monorepo`) ونطاق الحزم `@makani/*`. |

---

<a id="2"></a>
## 2. تصحيحات وتدقيق لادعاءات البحث المرجعي

| الادعاء في بحثك | التدقيق | الأثر على الخطة |
|---|---|---|
| Fastify يرفع NestJS إلى ~50 ألف طلب/ثانية | أرقام «Hello World» على جهاز واحد. في تطبيق حقيقي، عنق الزجاجة هو قاعدة البيانات والشبكة والتسلسل (Serialization)، والفارق الفعلي غالباً 20–60%. | نستخدم Fastify (قرار صحيح) لكن **أهداف التحمّل تُبنى على قياس k6 فعلي** وليس على الرقم المرجعي. |
| PgBouncer Transaction Mode يتطلب تعطيل العبارات المحضّرة | صحيح جزئياً: PgBouncer ≥ 1.21 يدعم العبارات المحضّرة على مستوى البروتوكول عبر `max_prepared_statements`. مع `node-postgres` (برنامج `pg`) لا تُنشأ عبارات مسمّاة إلا إذا طلبتها. | نستخدم `pg` + Drizzle، ونفعّل `max_prepared_statements` في PgBouncer. إن اخترت مزوّداً مُداراً فغالباً لديه Pooler مدمج (لا حاجة لتشغيل PgBouncer بنفسك). |
| Meilisearch يستوعب «مليارات المستندات» وMIT بالكامل | النسخة المجتمعية (MIT) **عقدة واحدة بلا تكرار (Replication) أو تقسيم (Sharding)**؛ هذه الميزات في النسخة التجارية/السحابية. إعلانات مصر (مئات الآلاف إلى ملايين) مريحة جداً على عقدة واحدة. | Meilisearch = **فهرس مشتق** يُعاد بناؤه من Postgres في دقائق + Snapshots دورية + **مسار احتياطي** للبحث عبر Postgres إن تعطّل. |
| Meilisearch يدعم العربية تلقائياً | يدعم التقطيع العربي، لكن تطبيع الهمزات (أ/إ/آ→ا)، (ة→ه)، (ى→ي) وتهجئات أسماء المواقع (التجمع الخامس = Fifth Settlement = 5th Settlement) **مسؤوليتك**. ⚠️ **تصحيح:** «التجمع الخامس» ليس مرادفاً لـ «New Cairo»؛ الأول حي **داخل** الثانية (علاقة احتواء لا مساواة). | حقل `search_text_normalized` مُطبّع في الـ Worker + **أسماء بديلة لنفس الكيان فقط** في `location_aliases`، والاحتواء الجغرافي من الشجرة (القسم 12.6). مرادفات Meilisearch للمفردات العامة فقط (شقة = apartment = flat). |
| Typesense يعاني مع العربية | ادعاء غير دقيق بما يكفي ليكون معياراً؛ الفارق الحقيقي هو نموذج التخزين في الذاكرة (RAM) لدى Typesense. | القرار (Meilisearch) سليم لسبب التكلفة والترخيص، لا لسبب العربية. |
| Workers Rate Limit Binding «مجاني وزمنه صفر» | يعمل لكل موقع (Per-location) وباتساق تقريبي — مناسب للتصفح، غير مناسب للحدود الصارمة. | للـ MVP: WAF Rule + Valkey. Workers لاحقاً. |
| Tech-Labs: 27 محافظة + 396 مدينة | البيانات (محافظات + مدن/مراكز) مفيدة كبذرة، لكن **لا تحتوي أحياء ولا كمبوندات ولا إحداثيات دقيقة لكل مدينة**، وبعض «المدن» فيها أقسام إدارية لا تطابق ما يبحث عنه المستخدم (مثلاً التجمع الخامس). | مهمة مستقلة «تنقيح بيانات المواقع» في المرحلة 1: استيراد → مطابقة يدوية → إضافة الأحياء والكمبوندات الأكثر طلباً (≈ 300–500 سجل) من OpenStreetMap + عمل يدوي، مع CRUD في الأدمن. تحقق من رخصة MIT واذكرها في `THIRD_PARTY_NOTICES.md`. |
| Node 24 هو Active LTS في ديسمبر 2026 (وردت في نسختي الأولى) | **خطأ مني:** Node 24 دخل Maintenance في أكتوبر 2026، وNode 26 أصبح Active LTS في الشهر نفسه. | Spike توافق في المرحلة 0 يحسم بين 26 و24 (القسم 1، القرار 2). |
| Presigned POST على R2 (وردت في نسختي الأولى) | **خطأ مني:** R2 يدعم Presigned URLs لعمليات GET/HEAD/PUT/DELETE فقط وليس POST. [توثيق Cloudflare](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) | Presigned PUT + تحقق الحجم وفك الترميز بعد الرفع (القسم 13). |
| أوامر Spec Kit `/speckit-constitution` | الأوامر في Spec Kit تأتي بالصيغة `/speckit.constitution`, `/speckit.specify`, `/speckit.clarify`, `/speckit.plan`, `/speckit.tasks`, `/speckit.analyze`, `/speckit.implement` — تحقق من الصيغة حسب الإصدار والوكيل الذي تختاره عند `specify init`. | الخطة تستخدم صيغة النقطة، ونؤكدها عند التثبيت. |
| ربط Antigravity MCP بقاعدة Postgres | في Antigravity يُعرَّف MCP في `~/.gemini/config/mcp_config.json` (عام) أو داخل Plugin. خادم Postgres المرجعي القديم من `modelcontextprotocol` مؤرشف. | نستخدم خادماً مُصاناً بوضع القراءة/التقييد (مثل `postgres-mcp` بوضع `restricted`) ومستخدم DB مخصص `makani_agent_ro` على قاعدة التطوير فقط. |

---

<a id="3"></a>
## 3. ربط الخطة بمنهج IBM الموجود عندك

الملفات في `C:\Users\Pc\Desktop\IBM_AI_Engineer_Course` منهج هندسة برمجيات عام؛ استخدمتها كإطار منهجي للخطة كالتالي:

| مفهوم من المنهج | المرجع | كيف يُطبّق في «مكاني» |
|---|---|---|
| دورة حياة SDLC ومراحلها الست | [Stage1 — المحاضرة 3 و4](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage1_SE_Fundamentals.md#L468-L865) | كل مرحلة في خارطة الطريق (القسم 24) تمر بـ: تخطيط → تصميم → تطوير → اختبار → نشر → صيانة، وتنتهي بـ «تعريف الإنجاز» (DoD). |
| هندسة المتطلبات URS / SRS / SysRS | [Stage1 — المحاضرة 6](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage1_SE_Fundamentals.md#L1091-L1312) | `spec.md` في Spec Kit = URS (قصص المستخدم)، `plan.md` = SRS (السلوك التقني)، `docs/architecture/` = SysRS (البنية والبيئات). |
| منهجيات Agile وV-Shape | [Stage1 — المحاضرة 7](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage1_SE_Fundamentals.md#L1313-L1487) | تنفيذ Agile بسباقات أسبوعين، مع ربط V-Model: كل مستوى مواصفة يقابله مستوى اختبار (القسم 21). |
| الإصدارات وSemVer والتوافقية | [Stage1 — المحاضرة 8](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage1_SE_Fundamentals.md#L1488-L1663) | Changesets للحزم، إصدار `/v1` للـ API، وسياسة توافق عكسي لأن تطبيق الموبايل القديم سيبقى على هواتف المستخدمين أشهراً. |
| مستويات وأنواع الاختبار | [Stage1 — المحاضرة 9](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage1_SE_Fundamentals.md#L1664-L1857) | هرم الاختبارات في القسم 21. |
| التوثيق وإجراءات التشغيل SOPs | [Stage1 — المحاضرة 10](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage1_SE_Fundamentals.md#L1858-L2036) | `docs/runbooks/` (استعادة نسخة احتياطية، إعادة بناء فهرس البحث، تدوير المفاتيح، الاستجابة لحادث). |
| CI/CD ومديرو الحزم | [Stage2 — المحاضرة 9](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage2_Web_Cloud_Guide.md#L1733-L1970) | GitHub Actions + Turborepo Remote Cache (القسم 22). |
| حزم التقنيات Software Stacks | [Stage2 — المحاضرة 10](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage2_Web_Cloud_Guide.md#L1971-L2196) | القسم 5. |
| المتطلبات غير الوظيفية NFRs ومخرجات التصميم | [Stage4 — المحاضرة 1](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage4_Guide.md#L242-L327) | جدول NFRs قابل للقياس في القسم 4. |
| UML: الحالات والتسلسل | [Stage4 — المحاضرة 2](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage4_Guide.md#L526-L634) | State Machine للإعلان (القسم 9) ومخطط تسلسل OTP والرفع (القسمان 13 و14). |
| الأنماط المعمارية | [Stage4 — المحاضرة 5](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage4_Guide.md#L1593-L1943) | Modular Monolith (طبقات) + Event-Driven داخلي (Outbox/BullMQ) + Client-Server. |
| بيئات النشر | [Stage4 — المحاضرة 6](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage4_Guide.md#L1944-L2270) | local → preview → staging → production (القسم 22). |
| مكونات الإنتاج N-Tier | [Stage4 — المحاضرة 7](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage4_Guide.md#L2271-L2542) | CDN/WAF → Web/App Servers → Cache → DB → Object Storage → Monitoring. |
| Canary والتراجع التلقائي وTDD | [Stage4 — المحاضرة 8](file:///C:/Users/Pc/Desktop/IBM_AI_Engineer_Course/IBM_AI_Engineer_Stage4_Guide.md#L2643-L2706) | نشر تدريجي + Feature Flags + Rollback بضغطة (القسم 22). |

---

<a id="4"></a>
## 4. المتطلبات الوظيفية وغير الوظيفية

### 4.1 الأدوار (نهائية)

| الدور | الوصف |
|---|---|
| `GUEST` | زائر غير مسجّل (ليس دوراً في DB، بل غياب المستخدم) |
| `SEEKER` | الدور الافتراضي لأي حساب جديد |
| `LISTER` | مالك أو سمسار، بعد توثيق الهاتف. حقل فرعي `lister_type`: `OWNER` / `BROKER` / `DEVELOPER` |
| `MODERATOR` | **أقترح إضافته:** يراجع الإعلانات والبلاغات فقط دون إدارة الباقات والمستخدمين — ستحتاجه بمجرد أن يتجاوز الطابور طاقتك وحدك |
| `ADMIN` | تحكم كامل |

### 4.2 المتطلبات الوظيفية للـ MVP (مرقّمة للتتبّع في Spec Kit)

| الكود | المتطلب |
|---|---|
| FR-AUTH-01..08 | تسجيل بالبريد/Google/Apple/الهاتف، تسجيل دخول، Refresh، تسجيل خروج من كل الأجهزة، استعادة كلمة المرور، توثيق الهاتف بـ OTP، طلب الترقية لمعلن، إدارة الجلسات |
| FR-LOC-01..05 | شجرة المواقع 4 مستويات، بحث تلقائي (Autocomplete) للمواقع بالعربي والإنجليزي، Slugs، إحداثيات المركز، CRUD للأدمن |
| FR-CAT-01..04 | الفئات ومجموعاتها، مخطط خصائص ديناميكية لكل فئة، أغراض مسموحة لكل فئة (مثلاً الأراضي بيع غالباً)، CRUD للأدمن |
| FR-PROP-01..12 | إنشاء مسودة، رفع صور (حتى 20)، تحديد الموقع على الخريطة، إرسال للمراجعة، تعديل، أرشفة، تعليم كمباع/مؤجر، تجديد، انتهاء صلاحية تلقائي (60–90 يوماً)، كود مرجعي، عرض تفاصيل، إحصائيات |
| FR-SRCH-01..08 | بحث نصي، فلاتر (غرض، فئة، موقع، سعر، مساحة، غرف، حمامات، تشطيب، مفروش، طريقة دفع)، ترتيب (الأحدث، السعر، المساحة، المميز)، بحث بالخريطة (Bounding Box)، الأقرب لي (Radius)، Facets بالعدد، روابط SEO هرمية |
| FR-ENG-01..06 | المفضلة، البحث المحفوظ مع تنبيه، إظهار الرقم، واتساب، طلب معاينة، الإبلاغ |
| FR-ADM-01..10 | طابور المراجعة، البلاغات، المستخدمين (توثيق/حظر/ترقية)، المواقع، الفئات، المرادفات، الباقات وطلبات الاشتراك، طلبات استشارة المشاريع الجديدة (Compound Leads)، مساحات الرعاية، الإحصائيات، سجل التدقيق |
| FR-BIZ-01..06 | صفحة الباقات داخل الموقع، تقديم طلب باقة/ترقية/تمييز داخلياً، تفعيل الباقة والأرصدة من الأدمن، صفحات الكمبوندات مع زر «احجز استشارة / تواصل مع مستشار مكاني»، مساحات رعاية المناطق والبنرات الموجهة |

### 4.3 المتطلبات غير الوظيفية (أهداف قابلة للقياس)

| الكود | الفئة | الهدف |
|---|---|---|
| NFR-01 | زمن الاستجابة | البحث عبر API: p95 أقل من 150ms عند الخادم؛ تفاصيل العقار (من الكاش): p95 أقل من 50ms |
| NFR-02 | الويب | Core Web Vitals على 4G مصري متوسط: LCP أقل من 2.5s، INP أقل من 200ms، CLS أقل من 0.1 |
| NFR-03 | التحمّل (هدف الإطلاق) | 2,000 طلب/ثانية مختلطة (80% تصفح/بحث) بمعدل أخطاء أقل من 0.5% على بنية الإطلاق — ثم نرفع الهدف بالقياس |
| NFR-04 | التوفر | 99.5% في السنة الأولى (≈ 3.6 ساعة توقف/شهر)، ثم 99.9% |
| NFR-05 | البيانات | RPO ≤ 15 دقيقة (PITR)، RTO ≤ 2 ساعة، اختبار استعادة شهري |
| NFR-06 | الأمان | OWASP ASVS المستوى 2 للمسارات الحساسة، صفر IDOR (اختبارات ملكية آلية) |
| NFR-07 | تناسق البحث | ظهور الإعلان المعتمد في البحث خلال أقل من 10 ثوانٍ |
| NFR-08 | الوصولية | WCAG 2.2 AA للويب |
| NFR-09 | التكلفة | بنية الإطلاق أقل من ~150 دولار/شهر (تقديري، يُراجع في المرحلة 0) |

---

<a id="5"></a>
## 5. الحزمة التقنية النهائية

> [!NOTE]
> تُثبّت الأرقام الدقيقة للإصدارات يوم بدء المرحلة 0 عبر `pnpm-lock.yaml` (أحدث مستقر وقتها). الجدول يحدد الخط الرئيسي (Major).

| الطبقة | التقنية | ملاحظات |
|---|---|---|
| Runtime | Node.js 26 LTS (أو 24 حسب Spike التوافق) | `.nvmrc`، `engines`، `eas.json` |
| Monorepo | pnpm workspaces + Turborepo | `node-linker=hoisted` |
| API | NestJS 11 + `@nestjs/platform-fastify` | `@fastify/helmet`, `@fastify/cors`, `@fastify/cookie`, `@fastify/compress` |
| التحقق | Zod + `nestjs-zod` | DTOs من Zod |
| التوثيق | `@nestjs/swagger` → `openapi.json` | يُصدَّر في CI |
| ORM | Drizzle ORM + drizzle-kit + `pg` | مع `drizzle-zod` حيث يفيد |
| DB | PostgreSQL 18 + PostGIS 3.x + `pg_trgm` + `unaccent` | `uuidv7()` أصلي |
| Pooler | PgBouncer (أو Pooler المزوّد) | Transaction mode |
| Cache/Queue | Valkey 8 + BullMQ | نفس Valkey في البداية، فصل لاحقاً |
| Search | Meilisearch (أحدث v1) | `_geo`، Facets، Synonyms |
| Storage | Cloudflare R2 (S3 API عبر `@aws-sdk/client-s3`) | bucket خاص + bucket عام |
| الصور | `sharp` داخل Worker | WebP + AVIF |
| Auth | `@nestjs/jwt` + Argon2id (`@node-rs/argon2`) + OAuth (Google/Apple id_token verification) | بدون Passport sessions |
| الصلاحيات | `@casl/ability` | + `@casl/react` في الأدمن |
| i18n API | `nestjs-i18n` | رسائل الأخطاء بالعربي/الإنجليزي |
| Logs | `pino` (مدمج في Fastify) + `nestjs-pino` | JSON |
| Tracing | OpenTelemetry SDK | إلى Grafana Cloud أو أي OTLP |
| Errors | Sentry (API + Web + Mobile) | |
| Web | Next.js (App Router، أحدث مستقر) + React 19 + `next-intl` | SSR/ISR |
| UI | Tailwind CSS v4 + shadcn/ui + Radix | RTL |
| Data fetching | TanStack Query + عميل Orval | |
| Forms | React Hook Form + Zod resolver | |
| Maps | MapLibre GL JS / `react-map-gl` + MapTiler | |
| Mobile | Expo (أحدث SDK) + Expo Router + NativeWind + `expo-secure-store` + `expo-image` + MapLibre RN | EAS Build/Submit |
| Tests | Jest (Nest) + Vitest (packages/web) + Testcontainers + Supertest/`app.inject` + Playwright + Maestro (موبايل) + k6 | |
| جودة | ESLint (flat) + Prettier + dependency-cruiser + Knip + Changesets + Husky + lint-staged + commitlint | |
| Edge | Cloudflare (DNS, Proxy, WAF, Access, R2, Turnstile) | Turnstile على التسجيل وإظهار الرقم بعد تجاوز حد معين |

---

<a id="6"></a>
## 6. المعمارية العامة

```mermaid
flowchart TD
    U1["متصفح الويب"] --> CF["Cloudflare: DNS + WAF + CDN + Turnstile"]
    U2["تطبيق الموبايل Expo"] --> CF
    U3["الأدمن"] --> CFA["Cloudflare Access"]
    CFA --> ADMIN["apps/admin - Next.js"]
    CF --> WEB["apps/web - Next.js SSR/ISR"]
    CF --> API["apps/api - NestJS + Fastify (HTTP)"]
    WEB --> API
    ADMIN --> API
    API --> PGB["PgBouncer"]
    PGB --> PG[("PostgreSQL + PostGIS")]
    API --> VK[("Valkey: Cache + Rate Limit + Queues")]
    API --> MS[("Meilisearch")]
    API -- "Presigned URL" --> U1
    U1 -- "رفع مباشر" --> R2P[("R2 uploads-private")]
    U2 -- "رفع مباشر" --> R2P
    WK["apps/api - Worker process (BullMQ)"] --> VK
    WK --> PGB
    WK --> MS
    WK --> R2P
    WK --> R2C[("R2 public-media")]
    R2C --> CF
    WK --> EXT["WhatsApp / SMS / Email"]
    API --> OTEL["OpenTelemetry + Sentry"]
    WK --> OTEL
```

**قواعد المعمارية:**
1. `apps/api` له نقطتا دخول: `main.ts` (HTTP) و`worker.ts` (BullMQ). نفس الوحدات، تشغيل وتوسع مستقلان.
2. الوحدات تتواصل عبر **الواجهات المصدّرة** من `index.ts` لكل وحدة فقط؛ يمنع dependency-cruiser الاستيراد من `modules/x/internal/**` خارج الوحدة.
3. أي أثر جانبي خارج المعاملة (بحث، إشعار، صور) = حدث Outbox → طابور.
4. Meilisearch وValkey **قابلان للفقد**؛ Postgres هو مصدر الحقيقة الوحيد.

---

<a id="7"></a>
## 7. هيكل المستودع الموحّد النهائي

```text
makani/
├── .agents/
│   ├── rules/
│   │   ├── db-migrations.md          # trigger: model_decision — Expand/Contract, CONCURRENTLY
│   │   ├── authorization.md          # trigger: model_decision — CASL + ملكية + IDOR
│   │   ├── api-module-boundaries.md  # trigger: glob apps/api/src/modules/**
│   │   ├── web-rtl-seo.md            # trigger: glob apps/web/**
│   │   └── mobile.md                 # trigger: glob apps/mobile/**
│   └── skills/
│       ├── add-nest-module/SKILL.md
│       ├── add-db-migration/SKILL.md
│       ├── add-property-category/SKILL.md
│       ├── regenerate-api-client/SKILL.md
│       └── rebuild-search-index/SKILL.md
├── .github/
│   ├── workflows/ (ci.yml, preview.yml, deploy-staging.yml, deploy-prod.yml, k6-nightly.yml, codeql.yml)
│   ├── pull_request_template.md
│   └── CODEOWNERS
├── .specify/                          # Spec Kit (memory/constitution.md, templates, scripts)
├── specs/                             # 001-auth-roles ... 006-admin-commercial
├── AGENTS.md                          # الدستور المختصر (أقل من 150 سطراً)
├── apps/
│   ├── api/
│   │   ├── AGENTS.md
│   │   ├── src/
│   │   │   ├── main.ts                # Fastify bootstrap
│   │   │   ├── worker.ts              # BullMQ bootstrap
│   │   │   ├── app.module.ts
│   │   │   ├── common/                # filters, interceptors (idempotency, logging), pipes, decorators
│   │   │   ├── infra/                 # db (drizzle provider), cache, queue, storage, search, otel
│   │   │   └── modules/
│   │   │       ├── auth/  users/  casl/  locations/  categories/
│   │   │       ├── properties/  media/  search/  engagement/
│   │   │       ├── notifications/  plans/  commercial/  admin/  audit/  outbox/  health/
│   │   └── test/ (e2e, authz-matrix)
│   ├── web/                           # Next.js — makani.eg
│   │   ├── AGENTS.md
│   │   └── src/app/[locale]/...
│   ├── admin/                         # Next.js — admin.makani.eg
│   └── mobile/                        # Expo
│       └── AGENTS.md
├── packages/
│   ├── database/        # schema/*.ts, migrations/*.sql, seed/ (egypt-locations, categories), client.ts
│   ├── validation/      # Zod: property, filters, auth, category-attributes/*
│   ├── api-client/      # مولّد بـ Orval من openapi.json (لا يُعدّل يدوياً)
│   ├── domain/          # ثوابت وأنواع مشتركة: enums، حالات، دوال تنسيق السعر EGP، تطبيع العربية
│   ├── ui/              # مكوّنات shadcn مشتركة بين web وadmin
│   ├── i18n/            # ملفات الرسائل ar.json/en.json المشتركة
│   └── config/          # tsconfig, eslint, tailwind preset, dependency-cruiser
├── infra/
│   ├── docker/          # compose.dev.yml (postgis, pgbouncer, valkey, meilisearch, minio, mailpit)
│   ├── k6/              # browse.js, search.js, create-listing.js, spike.js
│   ├── observability/   # otel-collector.yaml, لوحات Grafana
│   └── terraform/       # (المرحلة 7)
├── docs/
│   ├── architecture/ (ADR-0001..)
│   ├── runbooks/
│   └── api/
├── turbo.json  pnpm-workspace.yaml  .npmrc  .nvmrc  package.json  THIRD_PARTY_NOTICES.md
```

> [!TIP]
> MinIO في بيئة التطوير يحاكي R2 (نفس S3 API)، وMailpit يلتقط رسائل البريد — لا حاجة لحسابات سحابية للتطوير المحلي.

**`.npmrc`:**
```ini
node-linker=hoisted
strict-peer-dependencies=false
auto-install-peers=true
```

**`turbo.json` (المهام):** `build`, `dev`, `lint`, `typecheck`, `test`, `test:e2e`, `db:generate`, `db:migrate`, `api:openapi` (يعتمد عليه `api-client#generate`).

---

<a id="8"></a>
## 8. مخطط قاعدة البيانات الكامل

> [!IMPORTANT]
> **قرارات حاسمة قبل كتابة أي هجرة (مضافة بعد المراجعة):**
> 1. **الإعلان ≠ محتواه:** جدول `properties` يحمل الهوية ودورة الحياة فقط، والمحتوى في **نسخ** `property_revisions`. النسخة المعتمدة تبقى معروضة بينما النسخة المقترحة قيد المراجعة (القسم 8.5).
> 2. **المسودة تُحفظ بأقل القليل** (الغرض + الفئة)، والقيود الكاملة تُفرض عند **الإرسال للمراجعة** فقط.
> 3. **سلسلة الموقع متسقة بقيود قاعدة البيانات** وليس بالكود فقط (مفاتيح أجنبية مركّبة).
> 4. **صفات الإيجار حقول مستقلة** (الدورية، التأثيث، الموسمية، نوع التعاقد).
> 5. **الأرصدة دفتر قيود (Ledger)** غير قابل للتعديل، والرصيد الحالي مشتق منه.

### 8.1 الامتدادات والأنواع (Enums)

```sql
CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE EXTENSION IF NOT EXISTS citext;

CREATE TYPE user_role          AS ENUM ('SEEKER','LISTER','MODERATOR','ADMIN');
CREATE TYPE user_status        AS ENUM ('ACTIVE','SUSPENDED','BANNED','PENDING_DELETION','DELETED');
CREATE TYPE lister_type        AS ENUM ('OWNER','BROKER','DEVELOPER');
CREATE TYPE listing_purpose    AS ENUM ('RENT','SALE');

-- صفات الإيجار المستقلة (بدل rent_type الواحد)
CREATE TYPE rent_period        AS ENUM ('DAILY','WEEKLY','MONTHLY','YEARLY');
CREATE TYPE rent_contract      AS ENUM ('NEW_LAW','OLD_LAW');           -- قانون جديد / قديم
CREATE TYPE furnishing         AS ENUM ('UNFURNISHED','SEMI_FURNISHED','FURNISHED'); -- يصلح للبيع والإيجار
CREATE TYPE sale_payment       AS ENUM ('CASH','INSTALLMENTS','MORTGAGE');
CREATE TYPE finishing_type     AS ENUM ('CORE_SHELL','SEMI_FINISHED','FULLY_FINISHED','SUPER_LUX','ULTRA_LUX');

-- دورة حياة الإعلان (الظهور) — منفصلة عن حالة كل نسخة
CREATE TYPE property_status    AS ENUM ('DRAFT','PENDING_REVIEW','CHANGES_REQUESTED','REJECTED',
                                        'PUBLISHED','SOLD','RENTED','EXPIRED','SUSPENDED','ARCHIVED');
CREATE TYPE revision_state     AS ENUM ('EDITING','SUBMITTED','APPROVED','CHANGES_REQUESTED','REJECTED','SUPERSEDED','WITHDRAWN');
CREATE TYPE location_precision AS ENUM ('EXACT','APPROXIMATE','AREA_ONLY');

CREATE TYPE media_status       AS ENUM ('PENDING_UPLOAD','UPLOADED','PROCESSING','READY','FAILED','REJECTED','DELETED');
CREATE TYPE media_visibility   AS ENUM ('PRIVATE','PUBLIC','REVOKED');
CREATE TYPE report_reason      AS ENUM ('FAKE','WRONG_PRICE','WRONG_LOCATION','DUPLICATE','ALREADY_TAKEN','SCAM','OFFENSIVE','PRIVACY','OTHER');
CREATE TYPE report_status      AS ENUM ('OPEN','IN_REVIEW','RESOLVED','DISMISSED');

CREATE TYPE plan_request_status AS ENUM ('NEW','CONTACTED','APPROVED','REJECTED','CANCELLED');
CREATE TYPE compound_lead_status AS ENUM ('NEW','CONTACTED','QUALIFIED','ASSIGNED_TO_PARTNER','CLOSED_WON','CLOSED_LOST','SPAM');
CREATE TYPE viewing_status     AS ENUM ('REQUESTED','ALTERNATIVE_PROPOSED','CONFIRMED','COMPLETED','CANCELLED','DECLINED','NO_SHOW','EXPIRED');
CREATE TYPE delivery_status    AS ENUM ('PENDING','SENDING','SENT','FAILED','SKIPPED');
```

> [!NOTE]
> إضافة قيمة لـ ENUM آمنة (`ALTER TYPE ... ADD VALUE`)، لكن حذفها صعب. للقيم المتغيرة كثيراً (مثل المرافق) نستخدم جداول مرجعية بدلاً من ENUM.

### 8.2 الهوية والمصادقة

| الجدول | الأعمدة الرئيسية | الفهارس/القيود |
|---|---|---|
| `users` | `id uuid PK DEFAULT uuidv7()`, `email citext NULL`, `phone_e164 text NULL`, `phone_verified_at`, `email_verified_at`, `password_hash NULL`, `full_name`, `avatar_media_id`, `role user_role DEFAULT 'SEEKER'`, `status`, `lister_type NULL`, `is_verified_badge bool`, `trusted_publisher bool`, `preferred_locale`, `token_version int` (لإبطال الجلسات), `deletion_requested_at NULL`, `deleted_at NULL`, `created_at`, `updated_at` | `UNIQUE(email) WHERE deleted_at IS NULL`, `UNIQUE(phone_e164) WHERE deleted_at IS NULL`, `CHECK(phone_e164 ~ '^\+20(10|11|12|15)[0-9]{8}$')` |
| `oauth_accounts` | `id`, `user_id FK`, `provider ('GOOGLE','APPLE')`, `provider_user_id`, `email` | `UNIQUE(provider, provider_user_id)` |
| `refresh_tokens` | `id`, `user_id`, `family_id uuid`, `token_hash`, `device_name`, `platform ('WEB','IOS','ANDROID')`, `ip`, `user_agent`, `expires_at`, `revoked_at`, `replaced_by` | `INDEX(user_id)`, `UNIQUE(token_hash)` — كشف إعادة الاستخدام يبطل العائلة كاملة |
| `otp_challenges` | `id`, `phone_e164`, `purpose ('VERIFY_PHONE','LOGIN')`, `code_hash`, `channel ('WHATSAPP','SMS')`, `attempts`, `expires_at`, `consumed_at`, `ip` | `INDEX(phone_e164, created_at DESC)` |
| `lister_profiles` | `user_id PK FK`, `display_name`, `agency_name`, `whatsapp_e164`, `bio_ar`, `bio_en`, `logo_media_id`, `commercial_register_no NULL`, `verified_at` | |
| `lister_upgrade_requests` | `id`, `user_id`, `lister_type`, `status`, `reviewed_by`, `note` | |
| `deleted_identity_hashes` | `hash` (HMAC للهاتف/البريد بمفتاح سري)، `reason`, `expires_at` | لمنع التحايل على الحظر بعد حذف الحساب فقط، ويُحذف بعد انتهاء المدة (القسم 19.3) |

### 8.3 المواقع (Egypt Location Engine)

| الجدول | الأعمدة | الفهارس والقيود |
|---|---|---|
| `governorates` | `id smallint PK`, `slug`, `name_ar`, `name_en`, `center geography(Point,4326)`, `sort_order`, `is_active` | `UNIQUE(slug)`, `GIST(center)` |
| `cities` | `id int PK`, `governorate_id FK`, `slug`, `name_ar`, `name_en`, `center`, `is_active` | `UNIQUE(governorate_id, slug)`, **`UNIQUE(id, governorate_id)`** (هدف للمفتاح المركّب)، GIST، trigram |
| `districts` | `id int PK`, `city_id FK`, `slug`, `name_ar`, `name_en`, `center`, `boundary geography(MultiPolygon) NULL` | `UNIQUE(city_id, slug)`, **`UNIQUE(id, city_id)`**، GIST، trigram |
| `compounds` | `id int PK`, `city_id FK`, `district_id FK NULL`, `slug`, `name_ar`, `name_en`, `developer_name`, `center`, `boundary NULL` | `UNIQUE(city_id, slug)`, **`UNIQUE(id, city_id)`**، GIST، trigram — وFK مركّب `(district_id, city_id) → districts(id, city_id)` لضمان أن حي الكمبوند داخل مدينته |
| `location_aliases` | `id`, `entity_type ('GOVERNORATE','CITY','DISTRICT','COMPOUND')`, `entity_id`, `alias`, `alias_normalized`, `locale`, `kind ('SPELLING','TRANSLATION','ABBREVIATION','COLLOQUIAL')` | `GIN(alias_normalized gin_trgm_ops)` — **أسماء أخرى لنفس الكيان فقط** |

> [!WARNING]
> **قاعدة الأسماء البديلة:** `location_aliases` يربط تهجئات وترجمات **نفس الكيان** فقط («التجمع الخامس» ↔ «Fifth Settlement» ↔ «5th Settlement» ↔ «التجمع»). أما «التجمع الخامس داخل القاهرة الجديدة» فهي علاقة **احتواء** تأتي من الشجرة (`districts.city_id`) ولا تُكتب كاسم بديل أبداً. التفاصيل وأثرها على البحث في القسم 12.6.

> المعرّفات هنا أرقام صغيرة عمداً: بيانات مرجعية ثابتة تتكرر في الفلاتر والكاش وMeilisearch. UUIDv7 للجداول التي ينشئها المستخدمون.

### 8.4 الفئات والخصائص

| الجدول | الأعمدة |
|---|---|
| `category_groups` | `id`, `slug ('residential','commercial','land')`, `name_ar`, `name_en`, `sort_order` |
| `categories` | `id smallint`, `group_id`, `slug ('apartments','villas','duplex-penthouse','studios','chalets','houses-buildings','shops','offices','clinics','warehouses','lands')`, `name_ar`, `name_en`, `allowed_purposes listing_purpose[]`, `allowed_rent_periods rent_period[]` (الشاليه: يومي/أسبوعي/شهري، المكتب: شهري/سنوي), `attributes_schema_version int`, `icon`, `is_active` |
| `amenities` | `id`, `slug ('elevator','parking','security','pool','garden','ac','gas','balcony','sea_view'...)`, `name_ar`, `name_en`, `applicable_category_ids smallint[]` |

**مخطط الخصائص الديناميكية** يعيش في الكود (`packages/validation/src/category-attributes/<slug>.ts`) كـ Zod بنسختين: **`draftSchema`** (كل الحقول اختيارية مع التحقق من نوعها فقط) و**`submitSchema`** (الحقول المطلوبة لهذه الفئة + هذا الغرض). مثال:
```ts
// chalets.ts
export const chaletAttributes = z.object({
  sea_view: z.boolean().default(false),
  distance_to_beach_m: z.number().int().min(0).max(20000).optional(),
  village_name: z.string().max(120).optional(),
}).strict();

// lands.ts
export const landAttributes = z.object({
  land_use: z.enum(['RESIDENTIAL','COMMERCIAL','AGRICULTURAL','INDUSTRIAL']),
  street_width_m: z.number().min(0).max(200).optional(),
  is_licensed: z.boolean().optional(),
  frontage_m: z.number().optional(),
}).strict();
```

### 8.5 العقارات: الإعلان + نسخ المحتوى

#### 8.5.1 النموذج

```mermaid
erDiagram
    properties ||--o{ property_revisions : "has versions"
    properties |o--o| property_revisions : "live_revision_id (المعروضة)"
    properties |o--o| property_revisions : "working_revision_id (قيد التحرير/المراجعة)"
    property_revisions ||--o{ revision_media : includes
    media_assets ||--o{ revision_media : "used in"
    property_revisions ||--o{ moderation_decisions : "reviewed by"
```

- **`properties`**: الهوية (الكود المرجعي، المالك، الغرض، الفئة) + دورة الحياة (`status`) + المؤشران `live_revision_id` و`working_revision_id` + العدادات والتمييز.
- **`property_revisions`**: لقطة كاملة للمحتوى (عنوان، وصف، سعر، موقع، خصائص، مرافق). **النسخة المعتمدة لا تُعدّل أبداً** (Immutable)؛ أي تعديل بعد الاعتماد يُنشئ نسخة جديدة `EDITING`.
- **`media_assets`**: الصورة ككيان مستقل؛ ترتبط بالنسخ عبر `revision_media` (الترتيب والغلاف لكل نسخة). صورة واحدة قد تكون في النسخة المعتمدة والمقترحة معاً بلا تكرار ملفات.
- **`moderation_decisions`**: قرار المراجعة مرتبط **بالنسخة** (`revision_id`) وبـ `content_hash` لها — يثبت بالضبط ما الذي اعتمده المراجع.

> **لماذا الغرض والفئة على `properties` لا على النسخة؟** لأنهما يحددان رابط SEO والإحصائيات. يمكن تغييرهما بحرية في `DRAFT`، ويُقفلان بعد أول اعتماد (تغيير «شقة للإيجار» إلى «فيلا للبيع» = إعلان جديد).

#### 8.5.2 جدول `properties`

```sql
CREATE SEQUENCE property_ref_seq START 10000;

CREATE TABLE properties (
  id                   uuid PRIMARY KEY DEFAULT uuidv7(),
  ref_code             text NOT NULL UNIQUE DEFAULT ('EG-' || nextval('property_ref_seq')),
  owner_id             uuid NOT NULL REFERENCES users(id),
  created_by_id        uuid NOT NULL REFERENCES users(id),     -- الأدمن قد ينشئ نيابةً عن معلن
  purpose              listing_purpose NOT NULL,
  category_id          smallint NOT NULL REFERENCES categories(id),
  status               property_status NOT NULL DEFAULT 'DRAFT',
  live_revision_id     uuid NULL,      -- النسخة المعروضة للعامة (NULL قبل أول اعتماد)
  working_revision_id  uuid NULL,      -- النسخة الجاري تحريرها أو مراجعتها
  slug                 text NULL,      -- يُولّد من النسخة المعتمدة
  is_featured          boolean NOT NULL DEFAULT false,  -- مشتق من feature_placements النشطة
  featured_until       timestamptz NULL,
  contact_enabled      boolean NOT NULL DEFAULT false,  -- يُطفأ فوراً عند السحب/الإيقاف/حذف الحساب
  suspension_reason    text NULL,
  views_count          int NOT NULL DEFAULT 0,
  leads_count          int NOT NULL DEFAULT 0,
  state_version        bigint NOT NULL DEFAULT 1,       -- يزيد مع كل تغيير حالة/نسخة حية (للبحث والكاش)
  first_published_at   timestamptz NULL,
  published_at         timestamptz NULL,
  expires_at           timestamptz NULL,
  last_availability_check_at timestamptz NULL,          -- «هل ما زال متاحاً؟» (القسم 24.5)
  created_at           timestamptz NOT NULL DEFAULT now(),
  updated_at           timestamptz NOT NULL DEFAULT now(),
  deleted_at           timestamptz NULL,
  CONSTRAINT published_needs_live CHECK (status NOT IN ('PUBLISHED','SOLD','RENTED') OR live_revision_id IS NOT NULL)
);

CREATE INDEX properties_owner_idx   ON properties (owner_id, created_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX properties_public_idx  ON properties (purpose, category_id, published_at DESC, id DESC) WHERE status = 'PUBLISHED';
CREATE INDEX properties_expiry_idx  ON properties (expires_at) WHERE status = 'PUBLISHED';
```

#### 8.5.3 جدول `property_revisions`

```sql
CREATE TABLE property_revisions (
  id                 uuid PRIMARY KEY DEFAULT uuidv7(),
  property_id        uuid NOT NULL REFERENCES properties(id),
  revision_no        int  NOT NULL,
  state              revision_state NOT NULL DEFAULT 'EDITING',
  based_on_revision_id uuid NULL,      -- النسخة المعتمدة التي بُنيت عليها
  edit_version       int  NOT NULL DEFAULT 1,  -- Optimistic lock للحفظ التلقائي من أكثر من جهاز

  -- المحتوى: كل الأعمدة NULL مسموحة أثناء EDITING
  title_ar text, title_en text, description_ar text, description_en text, original_locale text DEFAULT 'ar',

  price_egp          bigint CHECK (price_egp > 0),
  currency           char(3) NOT NULL DEFAULT 'EGP',
  is_negotiable      boolean,
  -- إيجار: صفات مستقلة قابلة للاجتماع
  rent_period        rent_period,
  rent_contract      rent_contract,
  is_seasonal        boolean,            -- مصيفي/موسمي
  season_months      smallint[],         -- مثلاً {6,7,8,9}
  min_stay_units     smallint,           -- أقل مدة بوحدة rent_period (مثلاً 3 ليالٍ)
  deposit_egp        bigint,
  monthly_equivalent_egp bigint GENERATED ALWAYS AS (
    CASE rent_period WHEN 'DAILY' THEN price_egp * 30
                     WHEN 'WEEKLY' THEN (price_egp * 30) / 7
                     WHEN 'MONTHLY' THEN price_egp
                     WHEN 'YEARLY' THEN price_egp / 12 END) STORED,
  -- بيع
  sale_payment       sale_payment[],
  down_payment_egp   bigint,
  installment_years  smallint,

  area_sqm           numeric(10,2) CHECK (area_sqm > 0),
  price_per_sqm      bigint GENERATED ALWAYS AS ((price_egp / NULLIF(area_sqm,0))::bigint) STORED,
  bedrooms           smallint CHECK (bedrooms BETWEEN 0 AND 20),
  bathrooms          smallint CHECK (bathrooms BETWEEN 0 AND 20),
  floor_number       smallint, total_floors smallint,
  finishing_type     finishing_type,
  furnishing         furnishing,
  delivery_year      smallint,
  attributes         jsonb NOT NULL DEFAULT '{}',

  -- الموقع: سلسلة متسقة بمفاتيح مركّبة
  governorate_id     smallint REFERENCES governorates(id),
  city_id            int,
  district_id        int,
  compound_id        int,
  address_line       text,                               -- خاص: لا يظهر للعامة
  location_precision location_precision,
  location_exact     geography(Point,4326),              -- خاص: المالك والمراجعون فقط (NULL في AREA_ONLY)
  location_public    geography(Point,4326),              -- الوحيدة التي تصل للمتصفح والبحث (القسم 8.5.6)

  content_hash       text,                               -- SHA-256 للمحتوى + قائمة الصور عند الإرسال
  submitted_at       timestamptz, decided_at timestamptz,
  created_by_id      uuid NOT NULL REFERENCES users(id),
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),

  UNIQUE (property_id, revision_no),
  FOREIGN KEY (city_id, governorate_id) REFERENCES cities (id, governorate_id),
  FOREIGN KEY (district_id, city_id)    REFERENCES districts (id, city_id),
  FOREIGN KEY (compound_id, city_id)    REFERENCES compounds (id, city_id),

  -- القيود الكاملة تُفرض عند مغادرة EDITING فقط
  CONSTRAINT submit_completeness CHECK (
    state = 'EDITING' OR (
      title_ar IS NOT NULL AND char_length(title_ar) BETWEEN 10 AND 120 AND
      description_ar IS NOT NULL AND char_length(description_ar) BETWEEN 30 AND 5000 AND
      price_egp IS NOT NULL AND area_sqm IS NOT NULL AND
      governorate_id IS NOT NULL AND city_id IS NOT NULL AND
      location_precision IS NOT NULL AND location_public IS NOT NULL AND
      (location_precision = 'AREA_ONLY' OR location_exact IS NOT NULL)
    )),
  CONSTRAINT rent_fields CHECK (state = 'EDITING' OR rent_period IS NULL OR price_egp IS NOT NULL)
);

-- نسخة واحدة قيد التحرير/المراجعة لكل إعلان
CREATE UNIQUE INDEX one_working_revision ON property_revisions (property_id) WHERE state IN ('EDITING','SUBMITTED','CHANGES_REQUESTED');
CREATE INDEX revisions_queue_idx   ON property_revisions (submitted_at) WHERE state = 'SUBMITTED';
CREATE INDEX revisions_live_geo    ON property_revisions USING GIST (location_public) WHERE state = 'APPROVED';
CREATE INDEX revisions_attrs_gin   ON property_revisions USING GIN (attributes jsonb_path_ops);
```

> **ملاحظات القيود:**
> - **اتساق السلسلة**: المفتاح المركّب `(city_id, governorate_id) → cities(id, governorate_id)` يجعل «الشيخ زايد + محافظة القاهرة» **مستحيلاً في قاعدة البيانات** نفسها، حتى لو تجاوز طلبٌ الـ API. وفي PostgreSQL المفتاح المركّب بنمط `MATCH SIMPLE` يُتجاهل إن كان أحد أعمدته NULL، فيسمح بمسودة بلا حي.
> - **الكمبوند والحي**: إن كان للكمبوند حي محدد فيجب أن يطابق `district_id` النسخة (أو يُملأ تلقائياً منه) — يُنفّذ في الخدمة + Trigger `check_compound_district` للحماية الأخيرة.
> - **قيد الإيجار مقابل البيع**: (`rent_period` مطلوب للإيجار وممنوع للبيع) يُفرض في `submitSchema` لأن الغرض على جدول `properties`، وتحرسه Trigger عند الإرسال.

#### 8.5.4 الحد الأدنى للمسودة مقابل متطلبات الإرسال

| المرحلة | الحقول المطلوبة | أين يُفرض |
|---|---|---|
| **إنشاء المسودة** (`POST /v1/my/properties`) | `purpose` + `category_id` فقط | Zod `createDraftSchema` + NOT NULL على `properties` |
| **الحفظ التلقائي** (`PATCH .../draft`) | لا شيء إلزامي؛ كل حقل مُرسل يُتحقق من **نوعه ومداه** فقط | `draftSchema` + `edit_version` (تعارض بين جهازين ← 409 مع آخر نسخة لدمجها في الواجهة) |
| **الإرسال للمراجعة** (`POST .../submit`) | العنوان العربي، الوصف العربي، السعر، المساحة، المحافظة + المدينة (الحي اختياري لكن موصى به)، دقة الموقع + نقطة (أو `AREA_ONLY`)، حقول الفئة المطلوبة (`bedrooms` للسكني، `land_use` للأراضي...)، `rent_period` للإيجار، **3 صور جاهزة كحد أدنى** | `submitSchema(category, purpose)` في الخدمة + `submit_completeness` CHECK في DB كخط دفاع أخير |

**الاستكمال من جهاز آخر:** المسودة تعيش في الخادم (ليست في `localStorage`)؛ لوحة المعلن تعرض «مسودات غير مكتملة» مع نسبة الاكتمال والخطوة التالية. الواجهة تحفظ محلياً أيضاً كاحتياط عند انقطاع الشبكة ثم تزامن.

> **معيار قبول (اختبار E2E):** معلن يختار «شقة للإيجار» على الموبايل ← يُغلق التطبيق قبل كتابة السعر ← يفتح الموقع من الكمبيوتر ← يجد المسودة في «مسوداتي» عند خطوة السعر بنفس البيانات ← يكملها ويرسلها. وإذا عدّل من الجهازين معاً يحصل الثاني على 409 وشاشة دمج بدل الكتابة فوق الأول.

#### 8.5.5 متى تبقى النسخة المعتمدة ظاهرة ومتى يختفي الإعلان فوراً

| الحدث | النسخة المعتمدة | الظهور في البحث والخريطة | صفحة التفاصيل | التواصل (رقم/واتساب/معاينة) |
|---|---|---|---|---|
| المالك يعدّل إعلاناً منشوراً (يُنشئ نسخة جديدة) | **تبقى معروضة** حتى اعتماد الجديدة | يبقى | يعرض المعتمدة | مفعّل |
| المراجع يرفض النسخة الجديدة | تبقى المعتمدة السابقة | يبقى | المعتمدة | مفعّل |
| المراجع يعتمد النسخة الجديدة | المعتمدة السابقة ← `SUPERSEDED` | يُحدّث (حدث Outbox) | الجديدة | مفعّل |
| المالك **يسحب** الإعلان (أرشفة) | تُحفظ للسجل فقط | **يختفي فوراً** | 410 «لم يعد متاحاً» + مشابهة | **يتوقف فوراً** |
| المالك يعلّم **تم البيع/التأجير** | تُحفظ | **يختفي فوراً** | تبقى بشارة «تم التأجير» (مفيد لـ SEO) | **يتوقف فوراً** |
| **إيقاف بسبب بلاغ** (`SUSPENDED`) من مراجع | تُحفظ | **يختفي فوراً** | 404 للعامة، ظاهرة للمالك مع السبب | **يتوقف فوراً** |
| بلاغ خصوصية على صورة بعينها | تُستبعد الصورة من العرض | يبقى | بدون الصورة | مفعّل |
| انتهاء الصلاحية `EXPIRED` | تُحفظ | يختفي | 410 + زر «تجديد» للمالك | يتوقف |
| حظر المالك أو حذف حسابه | تُحفظ (مقيدة) | **كل إعلاناته تختفي فوراً** | 410 | **يتوقف فوراً** |

«فوراً» هنا = في نفس المعاملة (`contact_enabled=false`، تغيير الحالة) + إبطال الكاش متزامناً؛ والبحث خلال SLO محدد في القسم 12.7.

#### 8.5.6 دلالة دقة الموقع (Location Precision)

| `location_precision` | ماذا يُدخل المعلن | `location_exact` | `location_public` (يصل للمتصفح والبحث) | العرض على الخريطة | المسافة المعروضة |
|---|---|---|---|---|---|
| `EXACT` | دبوس + يختار «إظهار الموقع الدقيق» | الدبوس | = الدبوس | دبوس | «1.2 كم» (مقربة لأقرب 100م) |
| `APPROXIMATE` (الافتراضي) | دبوس | الدبوس (خاص) | مركز خلية شبكة ~300م تحتوي الدبوس (**حتمي**: نفس النتيجة دائماً، لا عشوائية تتغير مع كل طلب يمكن حساب متوسطها) | دائرة نصف قطرها ~300م بدل الدبوس | «حوالي 1 كم» (مقربة لأقرب 500م) |
| `AREA_ONLY` | يعرف الحي/الكمبوند/المدينة فقط ولا يضع دبوساً | NULL | مركز أعمق مستوى مختار (كمبوند ← حي ← مدينة) | علامة منطقة مجمّعة عند المركز، لا دبوس | «داخل التجمع الخامس» بلا رقم مسافة |

- **لا يُطلب من المعلن اختراع دبوس**: خيار «لا أعرف الموقع بالضبط» صريح في الخطوة 2 ← `AREA_ONLY`.
- **بحث «الأقرب لي» (Radius)** يعمل على `location_public` دائماً. إعلانات `AREA_ONLY` تُضمّن إن وقع مركز منطقتها داخل النطاق، وتُرتّب بعد الإعلانات الأدق عند تساوي المسافة.
- **فلتر الحدود (Bounding Box)** على `location_public` كذلك.
- `location_exact` لا يُعاد في أي DTO عام، ولا يدخل Meilisearch، ولا يظهر في JSON-LD (نستخدم المدينة/الحي في `address`).
- **فحص منطقي**: إن بعُد الدبوس أكثر من نطاق معقول عن مركز المدينة المختارة ← علامة «موقع مشكوك» للمراجع (لا رفض تلقائي).

#### 8.5.7 الجداول التابعة

| الجدول | الأعمدة |
|---|---|
| `media_assets` | `id uuid`, `owner_id`, `property_id`, `kind ('IMAGE','FLOORPLAN')`, `status media_status`, `visibility media_visibility DEFAULT 'PRIVATE'`, `private_key`, `public_key NULL` (مفتاح عشوائي غير قابل للتخمين)، `variants jsonb`, `blurhash`, `phash bigint`, `width`, `height`, `bytes`, `mime`, `sha256`, `revoked_reason NULL`, `revoked_at NULL` |
| `revision_media` | `revision_id`, `media_id`, `sort_order`, `is_cover` — PK(`revision_id`,`media_id`) |
| `revision_amenities` | `revision_id`, `amenity_id` — PK مركّب |
| `moderation_decisions` | `id`, `revision_id`, `property_id`, `moderator_id`, `decision ('APPROVE','REJECT','REQUEST_CHANGES','SUSPEND','UNSUSPEND')`, `reason_code`, `note`, `content_hash` (للنسخة وقت القرار)، `created_at` |
| `property_status_history` | `id`, `property_id`, `from_status`, `to_status`, `revision_id NULL`, `actor_id`, `reason`, `created_at` |
| `moderation_locks` | `revision_id PK`, `moderator_id`, `expires_at` (قفل 10 دقائق) |

> سجل الأسعار لم يعد جدولاً مستقلاً: يُستنتج من النسخ المعتمدة المتتالية (`property_revisions WHERE state IN ('APPROVED','SUPERSEDED')`).

### 8.6 التفاعل والطلبات

| الجدول | الأعمدة / القيود |
|---|---|
| `favorites` | `user_id`, `property_id`, `created_at` — PK مركّب |
| `saved_searches` | `id`, `user_id`, `name`, `filters jsonb` (مُتحقق بـ Zod), `filters_hash`, `locale`, `notify_channel ('PUSH','EMAIL','NONE')`, `frequency ('INSTANT','DAILY','WEEKLY')`, `notify_price_drops bool DEFAULT true`, `last_run_at`, `is_active` |
| `saved_search_deliveries` | `id uuid`, `saved_search_id`, `user_id`, `property_id`, `trigger ('NEW_MATCH','PRICE_DROP')`, `dedupe_key` (`NEW_MATCH` ← معرّف الإعلان؛ `PRICE_DROP` ← `property_id:revision_id`)، `price_at_send`, `channel`, `digest_id NULL` (للرسائل المجمّعة)، `status delivery_status`, `provider_message_id`, `attempts`, `claimed_at`, `sent_at`, `last_error` — **`UNIQUE(saved_search_id, trigger, dedupe_key, channel)`** (التفاصيل في القسم 15.5) |
| `contact_reveals` | `id`, `property_id`, `viewer_id`, `ip_hash`, `channel ('PHONE','WHATSAPP')`, `created_at` — `INDEX(viewer_id, created_at)` |
| `viewing_requests` | `id`, `property_id`, `revision_id` (النسخة وقت الطلب)، `seeker_id`, `owner_id`, `message`, `contact_phone_e164`, `status viewing_status`, `confirmed_slot_id NULL`, `confirmed_by NULL`, `confirmed_at NULL`, `display_timezone text DEFAULT 'Africa/Cairo'`, `cancelled_by NULL`, `cancel_reason NULL`, `version int` (Optimistic lock)، `updated_by`, `updated_at`, `created_at` |
| `viewing_slots` | `id`, `request_id`, `starts_at timestamptz`, `duration_min smallint DEFAULT 30`, `proposed_by ('SEEKER','OWNER')`, `proposed_by_user_id`, `round smallint`, `withdrawn_at NULL` |
| `viewing_events` | `id`, `request_id`, `actor_id`, `action ('REQUESTED','PROPOSED','CONFIRMED','RESCHEDULED','CANCELLED','DECLINED','COMPLETED','NO_SHOW')`, `payload jsonb`, `created_at` — السجل الذي يجيب «من غيّر ماذا ومتى» |
| `lead_events` | `id`, `property_id`, `owner_id`, `type ('VIEW_PHONE','WHATSAPP_CLICK','CALL_CLICK','VIEWING_REQUEST','SHARE')`, `actor_id NULL`, `created_at` — **مقسّم شهرياً** |
| `property_views_daily` | `property_id`, `day date`, `views int` — PK مركّب |
| `reports` | `id`, `property_id`, `media_id NULL` (لبلاغ صورة بعينها)، `reporter_id`, `reason report_reason`, `details`, `status`, `handled_by`, `resolution_note` — `UNIQUE(property_id, reporter_id, media_id)` |
| `availability_checks` | `id`, `property_id`, `sent_at`, `channel`, `response ('STILL_AVAILABLE','TAKEN','NO_RESPONSE')`, `responded_at` (القسم 24.5) |

### 8.7 الباقات، الأرصدة، عمولات المشاريع، والرعاية (بدون دفع عبر الموقع)

| الجدول | الأعمدة |
|---|---|
| `plans` | `id`, `code ('FREE','BROKER_BASIC','BROKER_AGENCY','FEATURE_7D','FEATURE_30D')`, `name_ar`, `name_en`, `description_ar`, `description_en`, `display_price_egp bigint NULL` (سعر استرشادي للعرض فقط — لا يُدفع على الموقع), `duration_days`, `max_active_listings int`, `feature_credits int`, `refresh_credits int`, `includes_verified_badge bool`, `is_public bool`, `is_active bool`, `sort_order` |
| `plan_requests` | `id uuid`, `user_id`, `plan_id`, `property_id NULL` (إن كان طلب تمييز إعلان بعينه), `contact_phone_e164`, `agency_name NULL`, `note NULL`, `status plan_request_status DEFAULT 'NEW'`, `handled_by NULL`, `handled_at NULL`, `internal_note NULL`, `created_at` — **يُنشئه المعلن من داخل صفحة الباقات بالموقع** |
| `user_plan_assignments` | `id uuid`, `user_id`, `plan_id`, `request_id NULL`, **`plan_snapshot jsonb NOT NULL`** (نسخة كاملة لشروط الباقة وقت التفعيل: الحد الأقصى للإعلانات، رصيد التمييز، المدة، المزايا — حتى لا يؤثر تعديل الباقة لاحقاً على المشتركين الحاليين), `starts_at`, `ends_at`, `status ('ACTIVE','EXPIRED','REVOKED')`, `assigned_by` (الأدمن), `external_contract_ref NULL` (مرجع عقد/اتفاق خارجي اختياري), `revoked_reason NULL`, `created_at` |
| `entitlement_ledger` | `id bigserial`, `user_id`, `credit_type ('LISTING_SLOT','FEATURE_DAYS','REFRESH')`, `delta int` (موجب منح، سالب استهلاك), `entry_type ('GRANT','CONSUME','RELEASE','REVOKE','EXPIRE','ADJUST')`, `assignment_id NULL`, `property_id NULL`, `placement_id NULL`, `reverses_entry_id NULL`, `reason`, `actor_id`, `idempotency_key UNIQUE`, `created_at` — **إلحاق فقط**؛ أي تعديل أو سحب = قيد جديد |
| `user_entitlements` | `user_id`, `credit_type`, `balance int CHECK (balance >= 0)`, `updated_at` — **رصيد مشتق** يُحدّث في نفس معاملة القيد، ويُطابق ليلياً مع `SUM(delta)` |
| `feature_placements` | `id`, `property_id`, `assignment_id NULL`, `grant_entry_id`, `starts_at`, `ends_at`, `status ('SCHEDULED','ACTIVE','ENDED','REVOKED')`, `revoked_at`, `revoke_reason` |
| `compound_leads` | `id uuid`, `compound_id`, `seeker_id NULL`, `full_name`, `phone_e164`, `budget_egp bigint NULL`, `preferred_category_id smallint NULL`, `purpose listing_purpose`, `message NULL`, `source_url`, `status compound_lead_status DEFAULT 'NEW'`, `assigned_to_user_id NULL` (مستشار مكاني أو بروكر شريك), `partner_agency_name NULL`, `internal_notes NULL`, `created_at`, `updated_at` |
| `sponsored_slots` | `id uuid`, `slot_type ('AREA_FEATURED','CATEGORY_SPONSOR','HOME_BANNER')`, `governorate_id NULL`, `city_id NULL`, `district_id NULL`, `category_id NULL`, `compound_id NULL`, `sponsor_name_ar`, `sponsor_name_en`, `banner_media_id`, `target_url`, `starts_at`, `ends_at`, `priority smallint`, `is_active bool`, `impressions_count int`, `clicks_count int`, `created_by` |

> **معيار قبول:** تعديل باقة «الوكالة» لاحقاً لا يغيّر شروط المشتركين الحاليين؛ صفحة المعلن في الأدمن تعرض `plan_snapshot` + كل قيود `entitlement_ledger` (منح الباقة ← استهلاك تمييز إعلان EG-10492 ← انتهاء أو سحب) بلا أي بيانات دفع إلكتروني داخل النظام.

### 8.8 البنية التشغيلية

| الجدول | الغرض |
|---|---|
| `outbox_events` | `id bigserial`, `aggregate_type`, `aggregate_id`, `aggregate_version` (= `state_version`)، `event_type`, `priority ('HIGH','NORMAL')` (الإخفاء = HIGH)، `payload jsonb`, `created_at`, `processed_at NULL`, `attempts` — `INDEX(priority, created_at) WHERE processed_at IS NULL` |
| `idempotency_keys` | `key`, `user_id`, `route`, `request_hash`, `response_status`, `response_body jsonb`, `created_at` — PK(`user_id`,`key`)، تنظيف بعد 48 ساعة |
| `audit_logs` | `id bigserial`, `actor_id`, `actor_role`, `action`, `entity_type`, `entity_id`, `before jsonb`, `after jsonb`, `ip`, `user_agent`, `created_at` — مقسّم شهرياً، **إلحاق فقط** |
| `search_synonyms` | `id`, `terms text[]`, `locale` — **للمفردات العامة فقط** (شقة/apartment/flat)، ويرفض الأدمن إدخال أسماء مواقع هنا (تحقق مقابل جدول المواقع والأسماء البديلة) |
| `notifications` | `id`, `user_id`, `type`, `payload`, `read_at` |
| `push_tokens` | `user_id`, `expo_push_token`, `platform`, `last_seen_at` |
| `account_deletion_jobs` | `user_id`, `requested_at`, `execute_after`, `status`, `steps_done jsonb`, `completed_at` (القسم 19.3) |

### 8.9 مخطط العلاقات المختصر

```mermaid
erDiagram
    users ||--o{ properties : owns
    users ||--o| lister_profiles : has
    users ||--o{ favorites : saves
    users ||--o{ saved_searches : creates
    saved_searches ||--o{ saved_search_deliveries : sends
    users ||--o{ plan_requests : submits
    users ||--o{ user_plan_assignments : assigned
    users ||--o{ entitlement_ledger : "quota history"
    plans ||--o{ user_plan_assignments : "activated as (snapshot)"
    user_plan_assignments ||--o{ feature_placements : enables
    compounds ||--o{ compound_leads : generates
    compounds ||--o{ sponsored_slots : "may sponsor"
    governorates ||--o{ cities : contains
    cities ||--o{ districts : contains
    cities ||--o{ compounds : contains
    categories ||--o{ properties : classifies
    properties ||--o{ property_revisions : versions
    property_revisions ||--o{ revision_media : includes
    media_assets ||--o{ revision_media : "used in"
    property_revisions ||--o{ moderation_decisions : reviewed
    properties ||--o{ viewing_requests : receives
    viewing_requests ||--o{ viewing_slots : proposes
    viewing_requests ||--o{ viewing_events : logs
    properties ||--o{ reports : receives
```

### 8.10 قواعد الهجرات الآمنة (تُكتب كقاعدة Antigravity)

1. **Expand → Migrate → Contract**: أضف العمود NULL → املأه على دفعات → اجعل الكود يقرأ الجديد → احذف القديم في إصدار لاحق.
2. `CREATE INDEX CONCURRENTLY` دائماً على الجداول الكبيرة (في ملف هجرة منفصل بلا معاملة).
3. لا `ALTER COLUMN TYPE` على جدول كبير؛ استخدم عموداً جديداً.
4. `SET lock_timeout = '5s'` في بداية كل هجرة.
5. كل هجرة تُختبر على نسخة من بيانات Staging قبل الإنتاج.

---

<a id="9"></a>
## 9. دورة حياة الإعلان

### 9.1 حالة الإعلان (الظهور العام)

```mermaid
stateDiagram-v2
    [*] --> DRAFT : إنشاء (غرض + فئة فقط)
    DRAFT --> PENDING_REVIEW : إرسال أول نسخة مكتملة
    DRAFT --> PUBLISHED : نشر فوري (ناشر موثوق أو أدمن)
    PENDING_REVIEW --> PUBLISHED : اعتماد النسخة
    PENDING_REVIEW --> CHANGES_REQUESTED : طلب تعديل
    PENDING_REVIEW --> REJECTED : رفض
    CHANGES_REQUESTED --> PENDING_REVIEW : إعادة الإرسال
    PUBLISHED --> PUBLISHED : اعتماد نسخة معدّلة (تبديل live_revision_id)
    PUBLISHED --> SOLD : تم البيع
    PUBLISHED --> RENTED : تم التأجير
    PUBLISHED --> EXPIRED : انتهاء المدة
    PUBLISHED --> SUSPENDED : إيقاف بسبب بلاغ
    SUSPENDED --> PUBLISHED : رفع الإيقاف
    PUBLISHED --> ARCHIVED : سحب المالك / حذف الحساب
    EXPIRED --> PUBLISHED : تجديد (نسخة بلا تغيير جوهري)
    EXPIRED --> PENDING_REVIEW : تجديد مع تعديل جوهري
    RENTED --> PUBLISHED : إعادة العرض بعد تأكيد الإتاحة
    SOLD --> ARCHIVED
    REJECTED --> ARCHIVED
```

### 9.2 حالة النسخة (المحتوى)

```mermaid
stateDiagram-v2
    [*] --> EDITING : مسودة أو تعديل على منشور
    EDITING --> SUBMITTED : إرسال (submitSchema + content_hash)
    EDITING --> APPROVED : تعديل بسيط من ناشر موثوق (اعتماد آلي مسجّل)
    SUBMITTED --> APPROVED : اعتماد المراجع
    SUBMITTED --> CHANGES_REQUESTED : طلب تعديل
    SUBMITTED --> REJECTED : رفض
    CHANGES_REQUESTED --> EDITING : المالك يعدّل
    EDITING --> WITHDRAWN : المالك يلغي التعديل
    APPROVED --> SUPERSEDED : اعتماد نسخة أحدث
```

**التنفيذ:** خدمة `PropertyLifecycleService` بجدولي انتقالات صريحين (للإعلان وللنسخة). كل انتقال في **معاملة واحدة**: فحص CASL → قفل السطر (`SELECT ... FOR UPDATE`) → تحديث الحالة/المؤشرات → `state_version++` → `property_status_history` + `moderation_decisions` (عند القرار) + `audit_logs` (للأدمن) + `outbox_events` → بعد الـ COMMIT مباشرة: إبطال كاش التفاصيل متزامناً.

**التعديل الجوهري vs البسيط** (يحدد هل تحتاج النسخة مراجعة بشرية حتى للناشر الموثوق):

| جوهري (مراجعة دائماً) | بسيط (اعتماد آلي للموثوق، مراجعة لغيره) |
|---|---|
| السعر ±30% أو أكثر، الموقع، أي صورة جديدة، الفئة الفرعية/الخصائص الأساسية (غرف، مساحة ±10%) | الوصف، العنوان (مع فحص كلمات محظورة)، المرافق، إعادة ترتيب الصور أو حذف بعضها |

يمنع هذا حيلة «اعتمد إعلاناً سليماً ثم بدّله»، دون إخفاء الإعلان أثناء مراجعة التعديل.

---

<a id="10"></a>
## 10. نظام الصلاحيات CASL

### 10.1 الأفعال والمواضيع

- **Actions:** `manage`, `create`, `read`, `update`, `delete`, `submit`, `publish`, `moderate`, `reveal_contact`, `report`, `feature`, `export`.
- **Subjects:** `Property`, `PropertyMedia`, `ViewingRequest`, `Report`, `Favorite`, `SavedSearch`, `User`, `Location`, `Category`, `Plan`, `PlanRequest`, `CompoundLead`, `SponsoredSlot`, `AuditLog`, `Analytics`, `all`.

### 10.2 `AbilityFactory` (المنطق)

```ts
// apps/api/src/modules/casl/ability.factory.ts (مسودة)
defineAbilityFor(user?: AuthUser) {
  const { can, cannot, build } = new AbilityBuilder<AppAbility>(createMongoAbility);

  // GUEST
  can('read', 'Property', { status: 'PUBLISHED' });
  can('read', ['Location', 'Category', 'Package']);
  if (!user) return build();

  if (user.status !== 'ACTIVE') return build(); // المحظور = زائر

  // SEEKER (وكل من فوقه)
  can('reveal_contact', 'Property', { status: 'PUBLISHED' });
  can('create', ['ViewingRequest', 'Report', 'Favorite', 'SavedSearch']);
  can(['read', 'update', 'delete'], ['Favorite', 'SavedSearch'], { userId: user.id });
  can('read', 'ViewingRequest', { seekerId: user.id });
  can(['read', 'update'], 'User', { id: user.id });
  cannot('update', 'User', ['role', 'status', 'isVerifiedBadge', 'trustedPublisher']);

  if (user.role === 'LISTER' && user.phoneVerified) {
    can('create', 'Property');
    can(['read', 'update', 'delete', 'submit'], 'Property', { ownerId: user.id });
    cannot('update', 'Property', { ownerId: user.id, status: { $in: ['PENDING_REVIEW', 'ARCHIVED'] } });
    if (user.trustedPublisher) can('publish', 'Property', { ownerId: user.id });
    can(['create', 'read', 'delete'], 'PropertyMedia', { uploaderId: user.id });
    can(['read', 'update'], 'ViewingRequest', { ownerId: user.id });
    can('read', 'Analytics', { ownerId: user.id });
    can('create', 'PlanRequest');
    can('read', 'PlanRequest', { userId: user.id });
  }

  if (user.role === 'MODERATOR') {
    can('read', 'Property');
    can(['moderate', 'publish'], 'Property');
    can(['read', 'update'], 'Report');
    can('read', 'User', ['id', 'fullName', 'role', 'status', 'createdAt']);
  }

  if (user.role === 'ADMIN') can('manage', 'all');
  return build();
}
```

### 10.3 التطبيق في الطبقات (دفاع متعدد الطبقات ضد IDOR)

1. **`@CheckPolicies()` + `PoliciesGuard`** على كل Controller للفحص على مستوى النوع (`can('create','Property')`).
2. **فحص المستوى السطري (Row-level) داخل الخدمة**: تحميل المورد ثم `ForbiddenError.from(ability).throwUnlessCan('update', subject('Property', row))`. ملاحظة: الـ Guard وحده لا يرى المورد، لذا الفحص داخل الخدمة **إلزامي**.
3. **تصفية الاستعلامات:** قوائم «إعلاناتي» تُبنى دائماً بشرط `owner_id = :userId` في الـ Repository (لا يُقبل `ownerId` من العميل أبداً).
4. **تصفية الحقول عند الاستجابة:** مسلسِلات (Serializers) مختلفة: `PublicPropertyDto` (بدون رقم الهاتف، موقع مموّه)، `OwnerPropertyDto`، `AdminPropertyDto`.
5. **اختبار مصفوفة الصلاحيات الآلي** `test/authz-matrix.e2e-spec.ts`: يولّد تلقائياً كل تركيبة (دور × مسار × مالك/غير مالك) ويتوقع 200/403/404. أي مسار جديد بلا صف في المصفوفة **يفشل CI**.

> [!IMPORTANT]
> عند الوصول لمورد لا يملكه المستخدم، أرجع **404 وليس 403** لمسارات القراءة والتعديل الخاصة — لا تكشف وجود معرّفات الآخرين.

### 10.4 مصفوفة الصلاحيات النهائية (مع MODERATOR)

| الميزة | GUEST | SEEKER | LISTER | MODERATOR | ADMIN |
|---|---|---|---|---|---|
| تصفح المعتمد | ✅ | ✅ | ✅ | ✅ (+كل الحالات) | ✅ (+كل الحالات) |
| مفضلة / بحث محفوظ | ❌ | ✅ | ✅ | ✅ | ✅ |
| إظهار الرقم / واتساب | ❌ (يطلب تسجيل) | ✅ حد يومي | ✅ حد يومي | ✅ | ✅ + سجلات |
| طلب معاينة | ❌ | ✅ | ✅ | ✅ | ✅ |
| إبلاغ | ❌ | ✅ | ✅ | معالجة | معالجة |
| إنشاء إعلان | ❌ | ❌ (طلب ترقية) | ✅ → مراجعة | ❌ | ✅ فوري/نيابة |
| تعديل/حذف | ❌ | ❌ | ملكه فقط | ❌ | الكل |
| إحصائيات | ❌ | ❌ | ملكه فقط | طابور المراجعة | المنصة كاملة |
| طلب باقة / تمييز من داخل الموقع | ❌ | ❌ | ✅ (تفعيل عبر الأدمن) | ❌ | إدارة الباقات والتفعيل |
| طلب استشارة مشروع/كمبوند | ✅ | ✅ | ✅ | ❌ | متابعة وتوزيع Leads |
| المراجعة | ❌ | ❌ | ❌ | ✅ | ✅ |
| المواقع/الفئات/المرادفات | ❌ | ❌ | ❌ | ❌ | ✅ |
| المستخدمون والباقات والرعاية | ❌ | ❌ | ❌ | قراءة محدودة | ✅ + تدقيق |

---

<a id="11"></a>
## 11. عقد الـ API (Contract-First)

**المبادئ:** بادئة `/v1`، JSON بأسماء `camelCase`، أخطاء بصيغة RFC 9457 (`application/problem+json`) مع `code` ثابت و`message` مترجمة حسب `Accept-Language`، `Idempotency-Key` إلزامي على POST للإنشاء وطلبات الباقات وتفعيل الأرصدة، Keyset pagination (`cursor`, `limit`) للقوائم الخاصة.

**تدفق توليد العقد:**
```mermaid
flowchart LR
    Z["packages/validation (Zod)"] --> N["nestjs-zod DTOs"]
    N --> S["@nestjs/swagger"]
    S --> O["openapi.json (artifact في CI)"]
    O --> G["Orval"]
    G --> C["packages/api-client (fetch + React Query hooks)"]
    C --> W["apps/web"]
    C --> A["apps/admin"]
    C --> M["apps/mobile"]
    O --> D["فحص التغييرات الكاسرة (oasdiff) في كل PR"]
```

### 11.1 قائمة المسارات (MVP)

| المجموعة | المسار | الصلاحية |
|---|---|---|
| **Auth** | `POST /v1/auth/register` · `POST /v1/auth/login` · `POST /v1/auth/oauth/google` · `POST /v1/auth/oauth/apple` · `POST /v1/auth/otp/request` · `POST /v1/auth/otp/verify` · `POST /v1/auth/refresh` · `POST /v1/auth/logout` · `POST /v1/auth/logout-all` · `POST /v1/auth/password/forgot` · `POST /v1/auth/password/reset` | عام / مصادَق |
| **Me** | `GET/PATCH /v1/me` · `POST /v1/me/phone/verify` · `POST /v1/me/upgrade-to-lister` · `GET /v1/me/sessions` · `DELETE /v1/me/sessions/:id` · `DELETE /v1/me` (حذف الحساب — مطلوب في متاجر التطبيقات) | مصادَق |
| **Locations** | `GET /v1/locations/governorates` · `GET /v1/locations/governorates/:slug/cities` · `GET /v1/locations/cities/:id/districts` · `GET /v1/locations/cities/:id/compounds` · `GET /v1/locations/autocomplete?q=` · `GET /v1/locations/resolve?path=cairo/new-cairo` | عام (كاش طويل) |
| **Categories** | `GET /v1/categories` · `GET /v1/categories/:slug/attributes-schema` · `GET /v1/amenities` | عام |
| **Search** | `GET /v1/search/properties` (q, purpose, category, gov, city, district, compound, priceMin/Max, areaMin/Max, beds, baths, finishing, furnishing, rentPeriod, rentContract, isSeasonal, salePayment, amenities[], bbox, lat/lng/radiusKm, sort, page, limit) · `GET /v1/search/facets` · `GET /v1/search/map-clusters?bbox&zoom` | عام + Rate limit |
| **Properties (عام)** | `GET /v1/properties/:refCode` · `POST /v1/properties/:id/contact-reveal` · `POST /v1/properties/:id/viewing-requests` · `POST /v1/properties/:id/reports` · `POST /v1/properties/:id/lead-events` | متدرّج |
| **Properties (المعلن)** | `GET /v1/my/properties?status&cursor` · `POST /v1/my/properties` (مسودة بالحد الأدنى: الغرض + الفئة) · `GET /v1/my/properties/:id` · `POST /v1/my/properties/:id/revisions` (بدء تعديل على منشور) · `PATCH /v1/my/properties/:id/revisions/:revId` (حفظ تلقائي مع `editVersion`) · `POST .../revisions/:revId/submit` · `DELETE /v1/my/properties/:id` (سحب فوري) · `POST .../mark-sold` · `POST .../mark-rented` · `POST .../renew` · `GET .../stats` · `GET /v1/my/viewing-requests` · `POST /v1/viewing-requests/:id/(propose-slots|confirm|cancel|decline)` | LISTER + ملكية |
| **Media** | `POST /v1/media/upload-intents` (يرجع `presignedPutUrl` + `mediaId`) · `POST /v1/media/:id/complete` · `GET /v1/media/:id/private-url` (رابط مؤقت للمسودات والمراجعة) · `DELETE /v1/media/:id` · `PATCH /v1/my/properties/:id/revisions/:revId/media/order` | LISTER + ملكية |
| **Engagement** | `GET/PUT/DELETE /v1/me/favorites/:propertyId` · `GET /v1/me/favorites` · `CRUD /v1/me/saved-searches` · `GET /v1/me/viewing-requests` · `POST /v1/viewing-requests/:id/(confirm|cancel)` · `GET /v1/me/notifications` · `POST /v1/me/push-tokens` | SEEKER+ |
| **Plans & Commercial** | `GET /v1/plans` (صفحة الباقات داخل الموقع) · `POST /v1/plan-requests` (تقديم طلب باقة/ترقية/تمييز) · `GET /v1/me/plan-requests` · `GET /v1/me/entitlements` (حصتي الحالية) · `POST /v1/my/properties/:id/feature` (استهلاك رصيد تمييز مفعّل) · `GET /v1/compounds/:slug` · `POST /v1/compounds/:id/leads` (حجز استشارة مستشار مكاني) · `GET /v1/sponsored-slots?gov&city&district&category` · `POST /v1/sponsored-slots/:id/click` | عام / LISTER |
| **Admin** | `GET /v1/admin/moderation/queue` · `POST /v1/admin/revisions/:revId/(approve|reject|request-changes)` · `POST /v1/admin/properties/:id/(suspend|unsuspend)` · `POST /v1/admin/media/:id/revoke` · `CRUD /v1/admin/locations/*` · `CRUD /v1/admin/categories` · `CRUD /v1/admin/synonyms` · `GET/PATCH /v1/admin/users` · `POST /v1/admin/users/:id/(verify|ban|suspend|set-role)` · `GET/PATCH /v1/admin/reports` · `CRUD /v1/admin/plans` · `GET/PATCH /v1/admin/plan-requests` · `POST /v1/admin/users/:id/plan-assignments` (تفعيل/سحب باقة وأرصدة) · `GET/PATCH /v1/admin/compound-leads` · `CRUD /v1/admin/sponsored-slots` · `GET /v1/admin/analytics/*` · `GET /v1/admin/audit-logs` · `POST /v1/admin/search/reindex` | MODERATOR/ADMIN |
| **Ops** | `GET /health/live` · `GET /health/ready` (DB + Valkey + Meili) | داخلي |

> [!TIP]
> يمكن تمثيل هذا العقد كمجموعة Postman محفوظة محلياً داخل المستودع لاحقاً (اختبارات + Mock للموبايل قبل جاهزية الـ API). اختياري، ليس شرطاً للـ MVP.

---

<a id="12"></a>
## 12. محرّك البحث

### 12.1 تقسيم المسؤوليات

| نوع الاستعلام | المحرّك |
|---|---|
| البحث العام، الفلاتر، Facets، الترتيب، الخريطة، Radius | **Meilisearch** |
| «إعلاناتي»، طابور المراجعة، الأدمن، التقارير | **PostgreSQL** (Keyset) |
| Autocomplete المواقع | Postgres `pg_trgm` + كاش Valkey (البيانات صغيرة) |
| تجميع الخريطة (Clusters) عند Zoom منخفض | Meilisearch Facets على `city_id` / `district_id` مع مراكز المواقع، أو `ST_SnapToGrid` في Postgres مع كاش |
| احتياطي عند تعطل Meili | Postgres: فلاتر مفهرسة + `ILIKE` على trigram — أبطأ لكن يعمل |

### 12.2 مستند الفهرس `properties`

```json
{
  "id": "0193...", "refCode": "EG-10492", "revisionId": "0194...", "stateVersion": 7,
  "purpose": "RENT", "categoryId": 1, "categorySlug": "apartments",
  "titleAr": "...", "titleEn": "...", "searchText": "نص مطبع: العنوان + الوصف المختصر + أسماء المواقع + أسماءها البديلة فقط",
  "priceEgp": 25000, "rentPeriod": "MONTHLY", "monthlyEquivalentEgp": 25000,
  "rentContract": "NEW_LAW", "isSeasonal": false, "furnishing": "FURNISHED",
  "areaSqm": 180, "pricePerSqm": 139, "bedrooms": 3, "bathrooms": 2, "finishingType": "SUPER_LUX",
  "salePayment": [], "amenityIds": [1, 4, 7],
  "governorateId": 1, "cityId": 12, "districtId": 140, "compoundId": null,
  "locationNamesAr": ["القاهرة", "القاهرة الجديدة", "التجمع الخامس"],
  "locationNamesEn": ["Cairo", "New Cairo", "Fifth Settlement"],
  "locationAliases": ["التجمع", "5th settlement"],
  "locationPrecision": "APPROXIMATE",
  "_geo": { "lat": 30.0081, "lng": 31.4905 },
  "isFeatured": true, "featuredRank": 1, "publishedAt": 1764950400, "coverUrl": "...", "mediaCount": 12,
  "listerType": "OWNER", "isVerifiedLister": true
}
```
> `_geo` دائماً من `location_public` وليس `location_exact` أبداً.

### 12.3 إعدادات الفهرس وقواعد مقارنة أسعار الإيجار

- `searchableAttributes`: `titleAr`, `titleEn`, `locationNamesAr`, `locationNamesEn`, `locationAliases`, `searchText`, `refCode`
- `filterableAttributes`: `purpose`, `categoryId`, `governorateId`, `cityId`, `districtId`, `compoundId`, `priceEgp`, `monthlyEquivalentEgp`, `areaSqm`, `bedrooms`, `bathrooms`, `finishingType`, `furnishing`, `rentPeriod`, `rentContract`, `isSeasonal`, `salePayment`, `amenityIds`, `listerType`, `isFeatured`, `locationPrecision`, `_geo`
- `sortableAttributes`: `publishedAt`, `priceEgp`, `monthlyEquivalentEgp`, `areaSqm`, `pricePerSqm`, `featuredRank`, `_geo`
- `rankingRules`: الافتراضي مع وضع `featuredRank:desc` بعد `sort` لعرض المميز أولاً في الترتيب الافتراضي
- `pagination.maxTotalHits`: 1000 (لا أحد يتصفح الصفحة 60؛ يحمي الأداء ويصعّب السحب)
- `typoTolerance`: مفعّل، مع تعطيله على `refCode`
- `synonyms`: من جدول `search_synonyms` (**مفردات عامة فقط، بلا أسماء مواقع**)
- **مفتاح البحث العام لا يُعطى للعميل** — كل البحث يمر عبر الـ API (لإخفاء الحقول، Rate limit، وتسجيل التحليلات).

**قاعدة مقارنة السعر اليومي بالشهري في البحث والترتيب:**
1. إذا اختار الباحث **`rentPeriod` محدداً** (مثلاً `DAILY` أو `MONTHLY`): يعمل فلتر السعر والترتيب على `priceEgp` المباشر.
2. إذا لم يختر `rentPeriod` (بحث إيجار عام يجمع شققاً شهرية وشاليهات يومية):
   - يعمل فلتر نطاق السعر والترتيب حسب السعر على **`monthlyEquivalentEgp`** (اليومي × 30، الأسبوعي × 30/7، الشهري × 1، السنوي ÷ 12) حتى لا يظهر شاليه بـ 3,000 ج/يوم (90,000 ج/شهر) كأنه أرخص من شقة بـ 8,000 ج/شهر!
   - وتُظهر الواجهة بوضوح في بطاقة العقار «3,000 ج/يوم (≈ 90,000 ج/شهر)» مع تنبيه بسيط لاختيار دورية الإيجار إن أراد مقارنة دقيقة.
3. **اختبار قبول إلزامي:** شاليه مفروش ومصيفي بسعر 3,000 ج/يوم (`DAILY`, `FURNISHED`, `isSeasonal=true`) + شقة مفروشة بسعر 15,000 ج/شهر (`MONTHLY`, `FURNISHED`, `isSeasonal=false`):
   - فلتر `furnishing=FURNISHED` بدون `rentPeriod` وترتيب «الأقل سعراً» ← الشقة (15k) تظهر قبل الشاليه (90k مكافئ).
   - فلتر `rentPeriod=DAILY` + `isSeasonal=true` + `furnishing=FURNISHED` ← يرجع الشاليه فقط.

### 12.4 مسار المزامنة (Outbox)

```mermaid
sequenceDiagram
    participant API as NestJS API
    participant PG as PostgreSQL
    participant RELAY as Outbox Relay (Worker)
    participant Q as BullMQ
    participant IDX as Search Indexer (Worker)
    participant MS as Meilisearch
    API->>PG: BEGIN, UPDATE properties (status, state_version++), INSERT outbox_events (priority), COMMIT
    API-->>API: إبطال كاش Valkey لصفحة التفاصيل متزامناً
    loop كل 500ms أو عبر LISTEN/NOTIFY (HIGH قبل NORMAL)
        RELAY->>PG: SELECT ... ORDER BY priority, created_at FOR UPDATE SKIP LOCKED LIMIT 500
        RELAY->>Q: add job search.sync (jobId = propertyId:stateVersion)
        RELAY->>PG: UPDATE outbox_events SET processed_at=now()
    end
    Q->>IDX: job
    IDX->>PG: تحميل الحالة الحالية للإعلان + live_revision (مصدر الحقيقة)
    IDX->>MS: addDocuments أو deleteDocument حسب الحالة الحالية في DB
    IDX-->>API: revalidateTag في Next.js
```

- **تصميم حاسم ضد الأحداث المتأخرة (Out-of-Order):** العامل **لا يثق بحمولة الحدث للكتابة**؛ بل يقرأ الحالة الحالية للإعلان (`status`, `live_revision_id`, `state_version`) من PostgreSQL لحظة التنفيذ. إذا كان الإعلان في DB مسحوباً أو موقوفاً، يحذفه من Meilisearch حتى لو كان الحدث الذي وصل للتو هو `property.published` قديم! بالإضافة إلى ذلك، قبل التحديث يتحقق العامل من `stateVersion` المخزّن في المستند.
- **Reconciliation Job ليلي**: يقارن `(id, stateVersion)` بين Postgres (`status='PUBLISHED'`) وMeilisearch، ويحذف الأيتام ويفهرس الناقص/القديم.
- **إعادة بناء كاملة بلا توقف**: فهرسة إلى `properties_v2` ثم `swapIndexes` (Runbook).

### 12.5 تطبيع النص العربي (`packages/domain/normalize-ar.ts`)

إزالة التشكيل والتطويل (ـ)، توحيد `أ إ آ ٱ → ا`، `ة → ه`، `ى → ي`، `ؤ → و`، `ئ → ي`، تحويل الأرقام الهندية `٠-٩` إلى `0-9`، وطيّ المسافات. يُطبّق على النص المفهرس **وعلى استعلام المستخدم** بنفس الدالة (مشتركة بين الـ API والـ Worker).

### 12.6 التمييز بين الاسم البديل والاحتواء الجغرافي

| العلاقة | كيف تُمثّل | مثال |
|---|---|---|
| **اسم بديل / ترجمة / تهجئة لنفس الكيان** | `location_aliases` على نفس `(entity_type, entity_id)` | `التجمع الخامس` ↔ `Fifth Settlement` ↔ `5th Settlement` ↔ `التجمع` |
| **احتواء جغرافي (منطقة داخل منطقة أوسع)** | شجرة المواقع (`governorate_id` → `city_id` → `district_id` → `compound_id`) | `التجمع الخامس` (حي) ⊂ `القاهرة الجديدة` (مدينة) ⊂ `القاهرة` (محافظة) |
| **مرادف عام (ليس موقعاً)** | `search_synonyms` في Meilisearch | `شقة` ↔ `apartment` ↔ `flat` |

- في مستند البحث يحمل العقار في «التجمع الخامس» كل المستويات الأعلى في `locationNamesAr/En` (القاهرة، القاهرة الجديدة، التجمع الخامس) ومعرّفاتها (`governorateId`, `cityId`, `districtId`)، فيظهر تلقائياً عند البحث النصي عن «القاهرة الجديدة» أو `New Cairo`.
- أما **فلتر المنطقة** فيعتمد حصراً على المعرّف الصارم (`districtId = 140`) ولا يتوسّع نصياً أبداً.
- **اختبار قبول إلزامي:**
  - إعلان A في حي «التجمع الخامس» (القاهرة الجديدة)، وإعلان B في حي «الرحاب» (القاهرة الجديدة) ويكتب في وصفه «قريب من التجمع الخامس».
  - البحث النصي `q=New Cairo` ← يسترجع A وB.
  - اختيار فلتر الحي «التجمع الخامس» (`districtId=140`) ← يسترجع A **فقط** ولا يسترجع B رغم وجود عبارة «التجمع الخامس» في وصفه.

### 12.7 ضمان اتساق البحث وسلوك النظام أثناء الفجوة

| المقياس | الهدف (SLO) | الآلية |
|---|---|---|
| إزالة إعلان مسحوب/موقوف/مباع من البحث والخريطة | **≤ 5 ثوانٍ** (p99 ≤ 15 ثانية) | أولوية `HIGH` في Outbox + طابور حذف منفصل |
| ظهور إعلان جديد معتمد في البحث | **≤ 10 ثوانٍ** (p99 ≤ 30 ثانية) | أولوية `NORMAL` |
| سلوك صفحة التفاصيل والتواصل أثناء الفجوة | **0 مللي ثانية (فوري)** | مسارات `GET /v1/properties/:refCode` و`contact-reveal` و`viewing-requests` تقرأ الحالة من **PostgreSQL / كاش أُبطل متزامناً** ولا تعتمد على Meilisearch أبداً |

**اختبار قبول إلزامي (إيقاف عامل الفهرسة + حدث قديم متأخر):**
1. أوقف عملية Search Indexer.
2. اسحب إعلاناً منشوراً (أو أوقفه بسبب بلاغ) ← قد يظل مؤقتاً في نتائج البحث.
3. افتح رابطه المباشر ← يرجع `410` (أو `404` عند الإيقاف).
4. حاول `POST /contact-reveal` و`POST /viewing-requests` ← يرفضها الخادم فوراً (`410`/`404`).
5. شغّل عامل الفهرسة مجدداً + احقن حدث `property.published` قديماً بـ `stateVersion` أقل بعد حدث السحب ← يُزال الإعلان من القائمة والخريطة خلال ≤ 5 ثوانٍ، ولا يعيد الحدث القديم فهرسته أبداً.

---

<a id="13"></a>
## 13. خط معالجة الوسائط وخصوصية الصور

### 13.1 البنية (3 Buckets في R2)

| Bucket | الوصول | الغرض |
|---|---|---|
| `uploads-private` | خاص | الأصول الخام المرفوعة مؤقتاً قبل المعالجة (حذف تلقائي بعد 24 ساعة لغير المكتمل و30 يوماً للمعالج) |
| `processed-private` | خاص | المشتقات المعالجة (`thumb/md/lg` WebP) أثناء `DRAFT` و`PENDING_REVIEW` — تُعرض فقط بروابط موقّعة قصيرة (5 دقائق) للمالك والمراجعين |
| `public-media` | عام خلف CDN (`img.makani.eg`) | المشتقات للصور المعتمدة **فقط**، بمفاتيح عشوائية غير قابلة للتخمين (`<random-uuid>/<size>.webp`) |

### 13.2 تدفق الرفع والمعالجة والنشر

```mermaid
sequenceDiagram
    participant C as العميل (ويب/موبايل)
    participant API as API
    participant UP as R2 uploads-private
    participant W as Media Worker
    participant PR as R2 processed-private
    participant PUB as R2 public-media + CDN
    C->>API: POST /v1/media/upload-intents {propertyId, mime, bytes, sha256}
    API->>API: CASL ملكية + حد 20 صورة + نوع (jpeg/png/heic/webp) + حجم ≤ 15MB
    API-->>C: {mediaId, presignedPutUrl, requiredHeaders, expiresIn: 300}
    C->>UP: HTTP PUT مباشر (مع Content-Type و Content-Length)
    C->>API: POST /v1/media/:id/complete
    API->>UP: HEAD (تحقق الحجم الفعلي ≤ 15MB والمطابقة)
    API->>API: status=UPLOADED + outbox media.uploaded
    W->>UP: تنزيل الأصل
    W->>W: sharp: فك ترميز فعلي (يرفض الملفات المزورة/التالفة)، تدوير، حذف EXIF/GPS، thumb 400 / md 960 / lg 1600 WebP، blurhash، pHash، علامة مائية على lg
    W->>PR: رفع المشتقات (visibility=PRIVATE)
    W->>W: status=READY، فحص تكرار pHash ← علامة للمراجع
    Note over API,PUB: لا تصل الصورة إلى public-media إلا عند اعتماد المراجع للنسخة
    API->>W: حدث revision.approved
    W->>PUB: نسخ المشتقات من processed-private إلى public-media بمفتاح public_key جديد (visibility=PUBLIC)
```

> **تصحيح R2:** نستخدم **Presigned PUT** فقط (R2 لا يدعم Presigned POST). التوقيع يشمل `Content-Length` و`Content-Type`، والخادم يتحقق عبر `HEAD` ثم يفك ترميز الصورة فعلياً بـ `sharp` قبل اعتمادها (`READY`).

### 13.3 سحب الصورة وبلاغات الخصوصية

| الحالة | الإجراء على الملفات والـ CDN |
|---|---|
| مسودة أو قيد المراجعة (`DRAFT` / `PENDING_REVIEW`) | الصورة في `processed-private` فقط؛ لا رابط عام لها. فتحها يتطلب `GET /v1/media/:id/private-url` (CASL: المالك أو المراجع فقط، صلاحية 5 دقائق) |
| سحب الإعلان / إيقافه (`ARCHIVED` / `SUSPENDED`) | نقل الصور غير المستخدمة في إعلان آخر إلى `visibility=REVOKED`، حذفها من `public-media`، وإرسال **Cloudflare CDN Purge by URL** (أو استخدام `Cache-Control: public, max-age=3600, s-maxage=86400` بدل `immutable` سنة للصور التي قد تُسحب، أو مفاتيح مُدوَّرة + Purge فوري) |
| **بلاغ خصوصية على صورة بعينها** | إجراء إداري `POST /v1/admin/media/:id/revoke`: يزيل الصورة من النسخة الحية فوراً، يحذفها من `public-media` و`processed-private`، وينفذ **Cloudflare Purge by URL** خلال ≤ 60 ثانية، مع تسجيل في `audit_logs` |

- **اختبار قبول إلزامي (رابط الصورة المباشر):**
  1. صورة في مسودة لا يوجد لها ملف على `img.makani.eg`، ومحاولة مستخدم آخر طلب `private-url` ترجع `404`.
  2. بعد الاعتماد يعمل رابطها العام على `img.makani.eg`.
  3. بعد `revoke` بسبب بلاغ خصوصية، طلب **رابط الصورة المباشر** نفسه على `img.makani.eg` يرجع `404` (وليس فقط اختفاء بطاقة الإعلان).
- **HEIC من آيفون**: التحويل في الموبايل عبر `expo-image-manipulator` إلى JPEG قبل الرفع.
- **الخصوصية**: إزالة GPS وEXIF إلزامية قبل حفظ أي مشتق.

---

<a id="14"></a>
## 14. المصادقة والترقية وOTP

### 14.1 نموذج الرموز

| العنصر | القيمة |
|---|---|
| Access Token | JWT مدته 15 دقيقة، يحتوي `sub`, `role`, `tv` (token_version), `pv` (phone verified) |
| Refresh Token | عشوائي 256-bit، مدته 30 يوماً، يُخزّن مُجزّأً (SHA-256)، **تدوير مع كل استخدام** وكشف إعادة الاستخدام يبطل العائلة |
| الويب | الرموز في كوكيز `HttpOnly; Secure; SameSite=Lax; Domain=.makani.eg` — الـ API على `api.makani.eg`. حماية CSRF: SameSite + فحص `Origin` على الطلبات المغيّرة |
| الموبايل | `Authorization: Bearer` والـ Refresh في `expo-secure-store` |
| كلمات المرور | Argon2id |
| الإبطال الفوري | زيادة `token_version` عند الحظر/تغيير كلمة المرور؛ يُفحص من كاش Valkey (TTL 60 ثانية) |

### 14.2 تدفق الترقية لمعلن

```mermaid
sequenceDiagram
    participant U as SEEKER
    participant API as API
    participant RL as Valkey Rate Limiter
    participant OTP as OtpSender (WhatsApp ثم SMS)
    U->>API: POST /v1/auth/otp/request {phone:+2010..., purpose: VERIFY_PHONE} + Turnstile
    API->>RL: حدود: 1/دقيقة، 5/ساعة لكل رقم، 10/ساعة لكل IP، 3 أرقام مختلفة/يوم لكل حساب
    API->>API: توليد 6 أرقام، تخزين hash، صلاحية 5 دقائق
    API->>OTP: إرسال (Job في BullMQ) - WhatsApp أولاً
    OTP-->>API: فشل التسليم خلال 30 ثانية؟ ← SMS احتياطي
    U->>API: POST /v1/auth/otp/verify {code}
    API->>API: 5 محاولات كحد أقصى، مقارنة ثابتة الزمن، استهلاك الكود
    API->>API: phone_verified_at=now()
    U->>API: POST /v1/me/upgrade-to-lister {listerType}
    API->>API: OWNER: ترقية فورية | BROKER/DEVELOPER: ترقية فورية + شارة «موثّق» بعد مراجعة مستندات اختيارية
    API->>API: role=LISTER، token_version++ ← رموز جديدة
```

> [!WARNING]
> **ضخ الرسائل الاحتيالي (SMS Pumping / Toll Fraud)** هو أكبر خطر مالي على OTP: احصر الأرقام في `+20` فقط، Turnstile إلزامي، حدود لكل IP ولكل بادئة، وتنبيه عند تجاوز ميزانية يومية للرسائل.

---

<a id="15"></a>
## 15. تطبيق الويب Next.js

### 15.1 خريطة المسارات

```text
app/[locale]/                              # ar (افتراضي, dir=rtl) | en (dir=ltr)
├── page.tsx                               # الرئيسية: بحث سريع، فئات، محافظات، مميز (ISR 5 دقائق)
├── [purpose]/                             # rent | sale
│   ├── page.tsx                           # /ar/rent
│   └── [category]/                        # apartments ...
│       ├── page.tsx                       # /ar/rent/apartments
│       └── [...location]/page.tsx         # /ar/rent/apartments/cairo/new-cairo/fifth-settlement
├── property/[ref]/[[...slug]]/page.tsx    # /ar/property/EG-10492/3-bedroom-apartment-new-cairo
├── map/page.tsx                           # بحث بالخريطة (Client)
├── search/page.tsx                        # نتائج بمعاملات حرة (noindex)
├── compounds/[slug]/page.tsx              # صفحة الكمبوند/المشروع الجديد + زر «تواصل مع مستشار مكاني»
├── packages/page.tsx                      # صفحة الباقات داخل الموقع ومقارنة الخطط وطلب الاشتراك/الترقية
├── lister/[id]/page.tsx                   # صفحة المعلن/الوكالة
├── (auth)/login, register, verify-phone, forgot-password
├── (account)/favorites, saved-searches, settings, upgrade
├── (lister)/dashboard, properties, properties/new, properties/[id]/edit, leads, plans
└── (static)/about, terms, privacy, contact, how-it-works
```

### 15.2 قواعد SEO

| العنصر | التطبيق |
|---|---|
| الروابط | Slugs لاتينية في كلا اللغتين، حروف صغيرة، والمسار الهرمي يُحلّ عبر `GET /v1/locations/resolve` (مع كاش) |
| الصفحات الفئوية | SSR + ISR مع `revalidateTag('listing:cairo:new-cairo')`؛ تُفهرس فقط التركيبات التي فيها ≥ 3 إعلانات (وإلا `noindex` لتجنب Thin Content) |
| تفاصيل العقار | ISR + `revalidateTag('property:EG-10492')` عند أي تعديل؛ عند البيع/الأرشفة: صفحة 410 أو تبقى مع شارة «تم البيع» + عقارات مشابهة (أفضل للـ SEO من 404) |
| `hreflang` و`canonical` | لكل صفحة: `ar-EG`, `en`, `x-default` |
| البيانات المنظمة | JSON-LD: `RealEstateListing` + `Offer` + `Place`/`GeoCoordinates` + `BreadcrumbList` |
| Sitemaps | فهرس + خرائط مقسّمة (`sitemap-properties-[n].xml` كل 10k، `sitemap-locations.xml`) تُولّد من الـ API |
| OG Images | `next/og` تلقائي: صورة الغلاف + السعر + المنطقة |
| معاملات الفلاتر | `?price=...` → `canonical` للصفحة الأساسية |

### 15.3 الأداء والـ RTL

- Server Components افتراضياً؛ Client Components فقط للفلاتر والخريطة والمعرض.
- الخريطة `dynamic(() => import(...), { ssr: false })` + تحميلها عند الحاجة فقط.
- `next/image` بمُحمّل مخصص يشير إلى متغيرات R2 الجاهزة (بلا تحويل مزدوج) + `blurhash` كعنصر نائب.
- `<html lang="ar" dir="rtl">` ديناميكي حسب اللغة، خصائص Tailwind المنطقية، أيقونات الأسهم تنقلب عبر `rtl:rotate-180`.
- تنسيق الأسعار عبر `Intl.NumberFormat('ar-EG', {style:'currency', currency:'EGP', maximumFractionDigits:0})` + اختصارات «3.5 مليون».
- الأرقام: خيار للمستخدم بين أرقام عربية وهندية؛ الافتراضي حسب `ar-EG` (أرقام عربية مشرقية) — **قرار يحتاج رأيك** (القسم 25).

### 15.4 نموذج إضافة إعلان (Wizard)

1. الغرض والفئة (**إنشاء المسودة هنا بالحد الأدنى**) → 2. الموقع (اختيار هرمي + دبوس أو خيار «لا أعرف الموقع بالضبط» `AREA_ONLY` + خيار `EXACT`/`APPROXIMATE`) → 3. التفاصيل الأساسية (حقول ديناميكية حسب الفئة من `attributes-schema` وصفات الإيجار المستقلة) → 4. السعر وطريقة الدفع → 5. الصور (رفع PUT متوازٍ إلى `uploads-private`، إعادة ترتيب بالسحب، اختيار الغلاف) → 6. العنوان والوصف (مع عدّاد ونصائح) → 7. مراجعة وإرسال (`submitSchema`).
- الحفظ التلقائي كمسودة كل خطوة (`PATCH .../revisions/:revId` مع `editVersion`) والاستكمال من أي جهاز آخر.
- نفس مخطط Zod يتحقق في المتصفح والخادم.

### 15.5 تنبيهات البحث المحفوظ ومنع التكرار

- **سجل التسليم (`saved_search_deliveries`):** لكل تطابق (`saved_search_id`, `trigger`, `dedupe_key`, `channel`) قيد فريد `UNIQUE` يمنع إرسال نفس الإعلان لنفس البحث المحفوظ مرتين.
- **متى يُرسل تنبيه جديد؟**
  - `NEW_MATCH`: عند اعتماد إعلان جديد يطابق الفلاتر (`dedupe_key = property_id`).
  - `PRICE_DROP`: عند اعتماد نسخة جديدة ينخفض فيها السعر بنسبة **≥ 5%** عن `price_at_send` (ومفعّل `notify_price_drops=true`) ← `dedupe_key = property_id:revision_id`. لا يُرسل تنبيه لزيادة السعر أو تعديل الوصف.
- **حماية من توقف العامل بعد الإرسال وقبل تسجيل النجاح (At-Most-Once عملياً):**
  1. العامل يدرج السجل بحالة `SENDING` مع `claimed_at` (إن وُجد سجل مسبق ← تخطّي).
  2. يمرّر `delivery.id` كـ `Idempotency-Key` / `X-Entity-Ref-ID` لمزوّد البريد أو الإشعارات.
  3. بعد استجابة المزوّد يحدّث الحالة إلى `SENT` + `provider_message_id`.
  4. **اختبار قبول إلزامي:** محاكاة توقف العامل مباشرة بعد استلام المزوّد للرسالة وقبل كتابة `SENT` في DB ← عند إعادة التشغيل، Job الاسترداد يستعلم عن حالة الرسالة لدى المزوّد (أو يعيد الإرسال بنفس مفتاح الـ Idempotency لدى المزوّد) فلا تصل للمستخدم رسالتان مكررتان.

### 15.6 دورة مواعيد المعاينة المؤكدة

- **المنطقة الزمنية:** تُخزّن كل الأوقات `timestamptz` (UTC) وتُعرض بتوقيت `Africa/Cairo` (مع توضيح المنطقة الزمنية في الواجهة والبريد).
- **القواعد:**
  1. الباحث يقترح 1–3 مواعيد (`viewing_slots` بجولة `round=1`) ← حالة الطلب `REQUESTED`.
  2. المعلن إما **يؤكّد** أحد المواعيد المقترحة (`confirmed_slot_id`, `confirmed_by`, `confirmed_at` ← حالة `CONFIRMED`)، أو **يقترح مواعيد بديلة** (`round=2` ← حالة `ALTERNATIVE_PROPOSED`) ليؤكد الباحث أحدها، أو يرفض (`DECLINED`).
  3. أي طرف يمكنه الإلغاء (`CANCELLED` مع `cancelled_by` و`cancel_reason`) أو طلب إعادة الجدولة (بحد أقصى 3 جولات).
  4. كل خطوة تُكتب في `viewing_events` (الفاعل + الحدث + الوقت) وتُرسل إشعاراً فورياً للطرف الآخر.
- **معيار قبول إلزامي:** الباحث يقترح 3 مواعيد ← المعلن يختار الموعد الثاني ويؤكده ← يرى الطرفان نفس الموعد المؤكد بتوقيت القاهرة، مع سجل «أكّده المعلن في ...»، وإذا عدّله/ألغاه أحدهما يرى الآخر آخر تعديل ومن قام به.

---

<a id="16"></a>
## 16. لوحة الأدمن (`apps/admin`)

| الشاشة | الوظائف |
|---|---|
| لوحة المؤشرات | إعلانات جديدة/معتمدة/مرفوضة اليوم، زمن المراجعة الوسيط، المستخدمون الجدد، Leads، الإيرادات، توزيع حسب المحافظة والفئة |
| طابور المراجعة | قائمة FIFO مع أولويات (ناشر جديد، اشتباه تكرار، بلاغات)، عرض جنباً إلى جنب (البيانات + الصور + الخريطة + تاريخ المعلن)، اختصارات لوحة مفاتيح (A موافقة / R رفض / C طلب تعديل)، أسباب رفض جاهزة قابلة للتحرير، **قفل المراجعة** (Lease 10 دقائق) حتى لا يراجع شخصان نفس الإعلان |
| البلاغات | تجميع حسب الإعلان، إجراءات: إخفاء، تحذير المعلن، حظر |
| المستخدمون | بحث بالهاتف/البريد/الكود، توثيق، حظر، تعيين دور، ناشر موثوق، عرض الجلسات وإبطالها |
| المواقع | شجرة قابلة للتحرير، إضافة حي/كمبوند بدبوس على الخريطة، الأسماء البديلة، دمج مكررات |
| الفئات والمرافق | تفعيل/تعطيل، ترتيب، الأغراض المسموحة |
| مرادفات البحث | CRUD + زر «تطبيق على Meilisearch» |
| الباقات وطلبات الاشتراك | CRUD للباقات، طابور `plan_requests`، تفعيل/تمديد/سحب باقة المعلن (`user_plan_assignments`) ومنح الأرصدة بضغطة زر |
| استشارات المشاريع (`Compound Leads`) | طابور طلبات الكمبوندات والمشاريع الجديدة، التصفية حسب الكمبوند والميزانية، إسناد الطلب لمستشار مكاني أو بروكر شريك وتتبع الإغلاق |
| مساحات الرعاية (`Sponsored Slots`) | جدولة بنرات «المشروع المميز بالمنطقة» و«راعي القسم» بتواريخ بداية ونهاية وأولوية، مع إحصائيات الظهور والنقرات |
| سجل التدقيق | فلترة حسب الفاعل والكيان والتاريخ، عرض الفرق قبل/بعد |
| الأدوات | إعادة فهرسة، تنظيف الكاش، حالة الطوابير (Bull Board محمي) |

---

<a id="17"></a>
## 17. تطبيق الموبايل Expo

| الجانب | القرار |
|---|---|
| التنقل | Expo Router: Tabs (الرئيسية، البحث، الخريطة، المفضلة، حسابي) + Stack للتفاصيل |
| البيانات | نفس `@makani/api-client` (React Query) + `persistQueryClient` للتصفح بلا اتصال جزئياً |
| المصادقة | `expo-secure-store`، Google عبر `expo-auth-session` أو المكتبة الأصلية، Sign in with Apple عبر `expo-apple-authentication` |
| RTL | `I18nManager.forceRTL` يتطلب إعادة تشغيل التطبيق ← اجعل العربية الافتراضية واطلب إعادة التشغيل عند تغيير اللغة |
| الخرائط | `@maplibre/maplibre-react-native` (Development Build) |
| الصور | `expo-image` (كاش ذكي + blurhash)، `expo-image-picker` + `expo-image-manipulator` (ضغط وتحويل HEIC قبل الرفع) |
| الإشعارات | `expo-notifications` + Expo Push Service للبحث المحفوظ وحالة الإعلان |
| الروابط العميقة | Universal Links / App Links لـ `makani.eg/ar/property/*` ← تفتح التطبيق |
| التحديثات | EAS Update (OTA) للإصلاحات بدون مراجعة المتجر، مع `runtimeVersion` مرتبط بالعقد |
| البناء والنشر | EAS Build + EAS Submit عبر EAS Workflows (`.eas/workflows/`) |
| فرض التحديث | `GET /v1/app/config` يرجع `minSupportedVersion` لإجبار التحديث عند تغيير كاسر |
| متطلبات المتاجر | حذف الحساب داخل التطبيق، سياسة خصوصية، Data Safety (Google) و Privacy Nutrition Labels (Apple) |

---

<a id="18"></a>
## 18. نموذج العمل (Business Model)، الباقات داخل الموقع، عمولات المشاريع، والرعاية — بدون دفع عبر الموقع

> [!IMPORTANT]
> **قرار نهائي:** لا توجد أي عملية دفع إلكتروني، ولا بوابة دفع، ولا سلة مشتريات، ولا رفع إيصالات مالية داخل موقع أو تطبيق «مكاني». كل الاتفاقات المالية والتعاقدات والتحصيل تتم **خارج الموقع بالكامل**، بينما يدير الموقع عرض الباقات، استقبال الطلبات، تفعيل الحصص والأرصدة، وتوليد العملاء المؤهلين (Leads) ومساحات الرعاية.

### 18.1 الركيزة الأولى — الباقات داخل الموقع نفسه (للسماسرة والوكالات والمعلنين)

- **الباحث (`SEEKER`):** مجاني 100% دائماً.
- **المالك الفردي (`OWNER`):** مجاني (حد افتراضي مثلاً 2–3 إعلانات نشطة) لجذب عروض حقيقية غير مكررة.
- **السمسار / الوكالة (`BROKER`):**
  1. **صفحة الباقات داخل الموقع (`/ar/packages`) ولوحة «باقتي وحصتي» (`/lister/plans`):** تعرض الباقات المتاحة (مجانية، أساسية، وكالة، وباقات تمييز 7/30 يوماً) بمزاياها وأسعارها الاسترشادية ومقارنة واضحة + عرض حصة المعلن الحالية (`user_entitlements`).
  2. **تقديم الطلب داخل الموقع (بدون دفع):** يضغط المعلن **«اطلب الاشتراك / الترقية»** أو **«اطلب تمييز هذا الإعلان»** ← نموذج سريع داخل الموقع (`POST /v1/plan-requests`) يسجّل الباقة المطلوبة، رقم التواصل، اسم الوكالة، وملاحظة اختيارية (مع إمكانية زر واتساب إضافي للاستفسار السريع فقط).
  3. **التفعيل من لوحة الأدمن:** يظهر الطلب فوراً في طابور «طلبات الباقات» داخل `apps/admin` ← يتواصل فريقك مع المعلن ويتم الاتفاق والتحصيل خارج الموقع ← يفعّل الأدمن الباقة (`user_plan_assignments` مع حفظ `plan_snapshot`) فيُضاف الرصيد في `entitlement_ledger` (`GRANT`) وتُفعَّل شارة «معلن موثّق» أو `feature_placements` في معاملة واحدة مع سجل تدقيق (`audit_logs`).
  4. **الانتهاء والسحب:** Job يومي ينهي الباقات والتمييزات المنتهية صلاحيتها تلقائياً (`EXPIRED`/`ENDED`) ويُحدّث البحث؛ كما يمكن للأدمن سحب باقة أو تعديل رصيد بقيد عكسي (`REVOKE`/`ADJUST`) في `entitlement_ledger`.

### 18.2 الركيزة الثانية — عمولة مبيعات المشاريع الجديدة والكمبوندات (أعلى هامش ربح)

- المطورون العقاريون في مصر يدفعون عمولة **2% إلى 4%** على بيع الوحدات الجديدة (أو مقابل Leads مؤهلة).
- **كيف تعمل داخل المنصة (بدون دفع على الموقع):**
  1. **صفحات مخصصة للكمبوندات والمشاريع الجديدة (`/ar/compounds/[slug]`):** تعرض تفاصيل المشروع، المطور، الموقع، نطاقات الأسعار، والوحدات المتاحة.
  2. **زر بارز «احجز استشارة / تواصل مع مستشار مكاني»:** يفتح نموذجاً منظماً (`POST /v1/compounds/:id/leads`) يجمع: الاسم، رقم الهاتف، الميزانية التقريبية، نوع الوحدة، والغرض.
  3. **إدارة وإغلاق الصفقة خارج الموقع:** يدخل الطلب إلى طابور `compound_leads` في `apps/admin` ← يُسند لمستشار مبيعات داخلي أو لشركة بروكر شريكة (تقاسم عمولة) ← تُغلق الصفقة خارج الموقع مع تتبع الحالة في الأدمن (`NEW → CONTACTED → QUALIFIED → ASSIGNED_TO_PARTNER → CLOSED_WON / CLOSED_LOST`).

### 18.3 الركيزة الثالثة — رعاية المناطق والبنرات الموجهة (Geo-Targeted Sponsorships)

- مطوّر أو وكالة تحجز مساحة حصرية بعقد شهري خارج الموقع، مثل:
  - **«المشروع المميز في التجمع الخامس»** (`AREA_FEATURED` مرتبط بـ `district_id` أو `city_id`).
  - **«راعي قسم شاليهات الساحل»** (`CATEGORY_SPONSOR` مرتبط بـ `category_id` + `city_id`).
  - **بنر الصفحة الرئيسية** (`HOME_BANNER`).
- **التنفيذ:** جدول `sponsored_slots` يُدار من لوحة الأدمن بتواريخ `starts_at` / `ends_at` وأولوية، مع عدّاد خفيف في Valkey (يُدفع دفعياً لـ Postgres) لحساب الظهور والنقرات وتقديم تقرير أداء للراعي بنهاية الشهر.

### 18.4 التدرج الزمني لتحقيق الدخل

| المرحلة | السياسة | الهدف |
|---|---|---|
| **الأشهر 1–4 (بناء العرض)** | الباقات الأساسية مجانية للملاك والسماسرة الأوائل، مع إظهار **لوحة إحصائيات Leads واضحة** لكل معلن (مكالمات + واتساب + معاينات) | إثبات القيمة بالأرقام قبل بدء الاشتراكات |
| **الأشهر 5–8** | تفعيل باقات السماسرة والتمييز داخل الموقع في المناطق النشطة + إطلاق صفحات الكمبوندات واستشارات المشاريع الجديدة | بدء دخل شهري متكرر + عمولات مبيعات |
| **الشهر 9+** | تفعيل مساحات رعاية المناطق والأقسام (`sponsored_slots`) للمطورين والوكالات الكبرى | تعظيم الربحية مع نمو الزيارات |

---

<a id="19"></a>
## 19. الأمن والحماية والامتثال

### 19.1 قائمة الضوابط

| المجال | الضابط |
|---|---|
| الحافة | Cloudflare Proxy لكل النطاقات، WAF Managed Rules، قاعدة Rate Limiting على `/v1/auth/*` و`/v1/search/*`، Bot Fight Mode، **قفل الـ Origin** (يقبل فقط IPs كلاودفلير أو Cloudflare Tunnel) |
| التطبيق | `@fastify/helmet` + CSP صارم في Next.js، CORS بقائمة سماح، حد حجم الجسم 1MB (الصور لا تمر بالخادم أصلاً)، تحقق Zod على كل مدخل، `whitelist` للحقول |
| Rate limiting | `@nestjs/throttler` بتخزين Valkey بمفاتيح حسب (المستخدم أو IP) والمسار: البحث 60/دقيقة لكل IP، إظهار الرقم 30/يوم لكل مستخدم و5/دقيقة، إنشاء إعلان 10/يوم، OTP كما في القسم 14 |
| السحب الآلي للأرقام | الرقم لا يظهر في HTML أبداً؛ يُجلب عبر POST مصادق؛ Turnstile بعد 10 إظهارات/يوم؛ كشف أنماط (مستخدم يكشف أرقام 100 إعلان متتالٍ ← تعليق تلقائي)؛ `maxTotalHits` في البحث |
| الأسرار | لا أسرار في المستودع؛ `.env.example` فقط؛ مدير أسرار المنصة أو Doppler/Infisical؛ `gitleaks` في CI |
| التبعيات | Dependabot/Renovate + `pnpm audit` + CodeQL |
| DB | مستخدمون منفصلون: `makani_app` (DML)، `makani_migrator` (DDL)، `makani_agent_ro` (قراءة على التطوير فقط)، `makani_readonly` للتحليلات؛ لا وصول عام للـ DB؛ TLS |
| السجلات | لا تسجيل لكلمات المرور أو OTP أو الرموز أو الأرقام الكاملة (Pino redaction) |
| الأدمن | Cloudflare Access + 2FA (TOTP) إلزامي للأدمن والمراجعين |

### 19.2 الامتثال المصري

- **قانون حماية البيانات الشخصية المصري رقم 151 لسنة 2020** ولائحته التنفيذية: سياسة خصوصية واضحة، موافقة صريحة، حق الحذف والوصول، تقليل البيانات. استشر محامياً بخصوص متطلبات الترخيص/التسجيل لدى مركز حماية البيانات قبل الإطلاق التجاري.
- **شروط الاستخدام**: إخلاء مسؤولية المنصة عن صحة الإعلانات، منع الإعلانات المضللة، توضيح أن التعاقدات والاتفاقات المالية للباقات والوساطة تتم خارج المنصة.
- **حماية المستهلك**: بيانات الكيان المسؤولة عن المنصة ووسائل التواصل الرسمية واضحة في الموقع.
- **الإيجار بالقانون الجديد**: استخدم مصطلحات صحيحة، ولا تقدم «نصائح قانونية».

### 19.3 أثر حذف الحساب على البيانات التابعة له (`DELETE /v1/me`)

عند طلب المستخدم حذف حسابه (فوراً مع إنهاء الجلسات، أو بمهلة تراجع اختيارية 14 يوماً قبل الإزالة النهائية؛ **الإخفاء وإيقاف التواصل فوريان من لحظة الطلب**):

| نوع البيانات | الإجراء | المدة | المسؤول |
|---|---|---|---|
| الجلسات و`refresh_tokens` و`push_tokens` | **حذف وإبطال فوري** (`token_version++` + حذف كل التوكنات) | فوري (< ثانية) | Auth service |
| بيانات الحساب (`users`, `oauth_accounts`, `lister_profiles`) | **إخفاء هوية (Anonymize)** الاسم/البريد/الهاتف/كلمة المرور (`status='DELETED'`, `deleted_at=now()`) | بعد مهلة التراجع (إن وُجدت) أو فوري | Account deletion worker |
| رقم الهاتف/البريد لمستخدم **محظور** فقط | حفظ HMAC غير قابل للعكس في `deleted_identity_hashes` لمنع التحايل على الحظر | 12 شهراً ثم حذف | Security job |
| الإعلانات (`properties` + `property_revisions`) | **إخفاء فوري** (`status='ARCHIVED'`, `contact_enabled=false` + حذف من Meilisearch)؛ تبقى مؤرشفة بلا بيانات تعريفية للمالك للأغراض التشغيلية/البلاغات | إخفاء فوري، إزالة العنوان الدقيق و`location_exact` بعد 30 يوماً | Property + Search workers |
| صور العقارات (`media_assets`) | إزالة من `public-media` + Purge من CDN فوراً؛ حذف من `processed-private` و`uploads-private` | إزالة عامة فورية، حذف نهائي خلال 30 يوماً | Media worker |
| المفضلة، البحث المحفوظ، `saved_search_deliveries` | **حذف كامل** وإيقاف كل التنبيهات فوراً | فوري | Engagement worker |
| طلبات المعاينة (`viewing_requests`) | إلغاء المواعيد المفتوحة فوراً وإشعار الطرف الآخر؛ إخفاء رقم هاتف وهوية المحذوف في السجلات المنتهية | إلغاء فوري، إخفاء هوية بعد 30 يوماً | Viewing service |
| `contact_reveals` و`lead_events` | **إخفاء هوية** (`viewer_id`/`actor_id` يصبح مجهولاً) مع الإبقاء على الأرقام الإحصائية المجمّعة | خلال 30 يوماً | Analytics job |
| `plan_requests` و`user_plan_assignments` و`entitlement_ledger` و`compound_leads` | إنهاء التمييزات النشطة فوراً + إخفاء بيانات الاتصال الشخصية من الطلبات المنتهية مع الاحتفاظ بسجل الأرصدة والعقود المرجعية مقيّد الوصول للأدمن | إنهاء فوري، احتفاظ مقيّد 3 سنوات للتدقيق | Admin / Compliance job |
| البلاغات (`reports`) و`audit_logs` | **احتفاظ مقيّد** مع إخفاء بيانات الاتصال الشخصية للسلامة والتدقيق | 3–5 سنوات حسب السياسة القانونية | Compliance job |

> **اختبار قبول إلزامي:** بعد `DELETE /v1/me`: (1) أي طلب بـ Access أو Refresh token قديم يرجع `401` فوراً، (2) إعلانات المستخدم تُزال من البحث وترفض `contact-reveal` و`viewing-requests` فوراً، (3) المواعيد المفتوحة تُلغى ويُشعر الطرف الآخر، (4) البحث المحفوظ يتوقف عن إرسال أي بريد أو Push.

---

<a id="20"></a>
## 20. الأداء والتحمّل

### 20.1 استراتيجية الكاش

| الطبقة | المحتوى | المدة | الإبطال |
|---|---|---|---|
| Cloudflare CDN | الصور (immutable)، الأصول الثابتة، صفحات ISR | سنة / حسب ISR | أسماء مُجزّأة + `revalidateTag` |
| CDN على API | `GET /v1/locations/*`, `/v1/categories` | 1 ساعة + `stale-while-revalidate` | Purge عند تعديل الأدمن |
| Valkey L2 | تفاصيل العقار (`property:EG-10492`)، شجرة المواقع، الفئات، نتائج البحث الأكثر تكراراً (مفتاح = hash الفلاتر) | 5 دقائق / ساعة / 60 ثانية | حدث Outbox |
| في الذاكرة L1 | الفئات والمحافظات داخل كل عملية Nest (`lru-cache`) | 60 ثانية | TTL قصير |

**منع التدافع (Stampede):** Singleflight داخل العملية (Map من الوعود) + قفل Valkey قصير `SET NX PX` + TTL مع عشوائية (Jitter) ±10%.

**عدّاد المشاهدات:** `INCR` في Valkey + `PFADD` (HyperLogLog لكل يوم لعدّ الفريد) ← Job كل 5 دقائق يدفعها لـ Postgres دفعياً. لا `UPDATE` على Postgres لكل مشاهدة أبداً.

### 20.2 قاعدة البيانات

- حجم المجمع: لكل عملية API ~10 اتصالات إلى PgBouncer، وPgBouncer إلى Postgres بحجم `(cores*2)+1` كبداية ثم يُضبط بالقياس.
- `pg_stat_statements` مفعّل + لوحة لأبطأ 20 استعلاماً.
- `statement_timeout = 5s` لمستخدم التطبيق، و`idle_in_transaction_session_timeout`.
- نسخة قراءة (Read Replica) لاحقاً للتحليلات والأدمن.
- منع N+1: كل قائمة تُحمّل علاقاتها باستعلام واحد (`inArray`) أو `JOIN`؛ فحص آلي في الاختبارات بعدّ الاستعلامات لكل طلب (Query counter عبر Drizzle logger).

### 20.3 سيناريوهات k6

| السيناريو | المزيج | المعيار |
|---|---|---|
| `browse.js` | الرئيسية + صفحات فئوية + تفاصيل | p95 أقل من 300ms من الطرف، أخطاء أقل من 0.5% |
| `search.js` | فلاتر عشوائية واقعية (توزيع مستمد من سجلات حقيقية لاحقاً) + خريطة | p95 أقل من 150ms عند الـ API |
| `create-listing.js` | تسجيل دخول + مسودة + 8 صور + إرسال | لا أخطاء، الصور جاهزة خلال 30 ثانية |
| `spike.js` | قفزة ×10 خلال 30 ثانية (إعلان فيروسي) | لا انهيار، الكاش يمتص |
| `soak.js` | حمل متوسط ساعتين | لا تسرب ذاكرة، اتصالات ثابتة |

بيانات الاختبار: Seed اصطناعي بـ 500 ألف إعلان موزعة واقعياً على المدن (مولّد بـ faker بأسماء عربية). تشغيل ليلي على Staging + قبل كل إصدار كبير.

### 20.4 جدول تكلفة السعة المستهدفة (Capacity & Cost Benchmark Ledger)

لا قيمة لهدف مثل `p95 < 150ms` بمعزل عن حجم الموارد والتكلفة والحمل ونسبة إصابة الكاش. نُبقي ملفاً حياً `docs/benchmarks/capacity-ledger.md` يُضاف إليه صف لكل تشغيل k6 رسمي:

| التاريخ / الإصدار | حجم البيانات | الحمل (VUs / RPS) | نسبة إصابة الكاش (CDN / Valkey) | الموارد (API / Worker / PG / Meili / Valkey) | النتيجة (p50 / p95 / أخطاء%) | التكلفة الشهرية التقديرية | القرار (يكفي / يحتاج تحسين كود / يحتاج ترقية) |
|---|---|---|---|---|---|---|---|
| *المستهدف للـ MVP* | 500k إعلان، 4M صورة | 200 VU / ~500 RPS بحث+تصفح | CDN ≥ 70%، Valkey ≥ 60% | 2× API (1 vCPU/1GB)، 1× Worker (2 vCPU/2GB)، PG (2 vCPU/4GB)، Meili (2 vCPU/4GB)، Valkey (512MB) | p95 < 150ms، أخطاء < 0.5% | ~$110–150/شهر | خط الأساس |
| *مستهدف الذروة (2,000 RPS)* | 500k–1M إعلان | 800 VU / 2,000 RPS (80% قراءة) | CDN ≥ 80%، Valkey ≥ 75% | يُقاس ويُملأ بعد المرحلة 5 | p95 < 150ms، أخطاء < 0.5% | يُسجّل الفعلي | مقارنة عائد التحسين مقابل التكلفة |

**القاعدة:** أي تحسين أداء أو ترقية موارد تُقارَن بالتكلفة الشهرية في هذا الجدول قبل اعتمادها.

---

<a id="21"></a>
## 21. استراتيجية الاختبارات (مرتبطة بنموذج V)

| مستوى المواصفة | مستوى الاختبار | الأداة | ما يُغطّى |
|---|---|---|---|
| الكود | Unit | Jest / Vitest | State machine، AbilityFactory، تطبيع العربية، حساب الأسعار، مخططات Zod |
| تصميم الوحدة | Integration | Jest + **Testcontainers (PostGIS + Valkey + Meili حقيقية)** | Repositories، استعلامات PostGIS، Outbox، الهجرات |
| العقد | Contract | oasdiff + اختبارات استجابة مقابل المخطط | لا تغيير كاسر غير معلن |
| النظام | API E2E | `app.inject` على Fastify | التدفقات الكاملة + **مصفوفة الصلاحيات** |
| متطلبات المستخدم | E2E UI | Playwright (ويب: عربي/إنجليزي، موبايل الويب) + Maestro (موبايل) | تسجيل، بحث، إضافة إعلان، مراجعة، إظهار رقم |
| NFR | Performance / Security | k6، OWASP ZAP baseline، Lighthouse CI | الأهداف في القسم 4 |

**عتبات CI:** تغطية ≥ 80% للوحدات الحساسة (`auth`, `casl`, `properties`, `plans`)، Lighthouse ≥ 90 للأداء والـ SEO على الصفحات الرئيسية، صفر ثغرات High.

---

<a id="22"></a>
## 22. البيئات وCI/CD والنشر والمراقبة

### 22.1 البيئات

| البيئة | الغرض | البيانات |
|---|---|---|
| `local` | Docker Compose: PostGIS, PgBouncer, Valkey, Meilisearch, MinIO, Mailpit | Seed |
| `preview` | لكل PR: الويب (معاينة) يشير إلى API الـ Staging | — |
| `staging` | نسخة مطابقة للإنتاج بحجم أصغر | Seed + 500k اصطناعي |
| `production` | حي | حقيقية، PITR |

### 22.2 خيارات الاستضافة (قرار يحتاج رأيك)

| الخيار | المكونات | المزايا | العيوب |
|---|---|---|---|
| **أ (موصى به للبداية)** — منصة مُدارة | الويب والأدمن على Vercel، API + Worker + Meili حاويات على منصة مُدارة (مثل Railway/Render/Fly/Cloud Run)، Postgres مُدار يدعم PostGIS، Valkey/Redis مُدار | أسرع إطلاق، صفر إدارة خوادم | تكلفة أعلى مع النمو |
| ب — VPS | 2–3 خوادم (مثل Hetzner) + Docker Compose/Coolify + Postgres مُدار أو ذاتي | أرخص بكثير | إدارة أكثر (تحديثات، نسخ احتياطي) |
| ج — سحابة كبرى | AWS/GCP منطقة الشرق الأوسط + Terraform + K8s | أقل زمن للمستخدم المصري، توسع لا محدود | تعقيد وتكلفة كبيرة للمرحلة الحالية |

**موقع الخوادم:** أقرب منطقة لمصر متاحة لدى المزوّد (فرانكفورت أو منطقة خليجية). Cloudflare يخدم الأصول من نقاط داخل/قرب مصر على أي حال، فالأثر يقتصر على طلبات الـ API.

### 22.3 خط CI (`ci.yml`) لكل PR

```text
install (pnpm, cache) → turbo lint typecheck (affected فقط)
→ unit tests → integration (Testcontainers) → build
→ api:openapi → oasdiff (breaking?) → api-client generate → git diff --exit-code (العميل محدّث؟)
→ dependency-cruiser (حدود الوحدات) → knip → gitleaks → CodeQL
→ Playwright smoke على preview → Lighthouse CI
→ مراجعة Codex الآلية (@codex review) + مراجعة بشرية (CODEOWNERS)
```

### 22.4 النشر

- `main` ← نشر تلقائي إلى Staging + E2E + k6 مختصر.
- إنتاج عبر Tag `vX.Y.Z` (Changesets) + موافقة يدوية في GitHub Environments.
- الهجرات تُطبّق كخطوة منفصلة **قبل** نشر الكود (وبفضل Expand/Contract الكود القديم يعمل مع المخطط الجديد).
- Canary: 10% من الترافيك لـ 15 دقيقة مع مراقبة معدل الأخطاء ← 100% أو تراجع تلقائي (حين تدعمه المنصة المختارة؛ وإلا Blue/Green).
- Feature Flags (جدول بسيط + كاش، أو أداة جاهزة) لتشغيل الميزات تدريجياً.

### 22.5 المراقبة (Observability)

| الإشارة | الأداة |
|---|---|
| Logs | Pino JSON → Grafana Loki (Grafana Cloud مجاني للبداية) |
| Metrics | OpenTelemetry metrics → Prometheus/Mimir: معدل الطلبات، الأخطاء، الزمن (RED)، أطوال الطوابير، Lag الـ Outbox، اتصالات DB |
| Traces | OpenTelemetry auto-instrumentation (Fastify, pg, ioredis, fetch) → Tempo |
| Errors | Sentry (مع Source maps و Release tracking) |
| Uptime | فحص خارجي على `/health/ready` والصفحة الرئيسية |
| تنبيهات (SLO) | p95 > 500ms لـ 5 دقائق، أخطاء > 1%، Outbox lag > 60 ثانية، فشل OTP > 20%، فشل نسخ احتياطي |
| تحليلات المنتج | PostHog أو Plausible (لا يتعارض مع قانون البيانات بإعداد مناسب) |

---

<a id="23"></a>
## 23. تدفق العمل بالذكاء الاصطناعي: Antigravity + Codex + Spec Kit

### 23.1 توزيع الأدوار بين الأدوات

| الأداة | الدور |
|---|---|
| **Spec Kit** | مصدر المواصفات: الدستور + 6 مواصفات + الخطط + المهام في `specs/` (تُراجع وتُدمج كأي كود) |
| **Antigravity** | المنفّذ الرئيسي محلياً: تنفيذ المهام، تشغيل الاختبارات، استخدام المهارات والقواعد، الوصول المحدود لقاعدة التطوير عبر MCP |
| **Codex (CLI + Cloud)** | 1) مراجعة كل PR (`@codex review`) كمراجع ثانٍ مستقل. 2) مهام متوازية معزولة (مثل: كتابة اختبارات مصفوفة الصلاحيات، ترجمة ملفات i18n، سكربتات k6، بيانات البذور) |
| **أنت** | قرارات المنتج، مراجعة المواصفات، اعتماد كل PR، اختبار يدوي للتدفقات |

> [!IMPORTANT]
> قاعدة ذهبية: **وكيل واحد يكتب في فرع واحد**. لا يعمل Antigravity وCodex على نفس الملفات في نفس الوقت. Codex Cloud يعمل على فروع مستقلة ويفتح PR.

### 23.2 الإعداد (يُنفذ في المرحلة 0 — لا تنفذه الآن)

```powershell
# الأدوات الأساسية
winget install OpenJS.NodeJS.LTS          # Node 26 LTS (أو 24 حسب Spike التوافق في المرحلة 0)
corepack enable; corepack prepare pnpm@latest --activate
winget install Docker.DockerDesktop
winget install Git.Git; winget install GitHub.cli
winget install astral-sh.uv

# Codex CLI
npm install -g @openai/codex
codex login

# Spec Kit
uv tool install specify-cli --from git+https://github.com/github/spec-kit.git
specify check
```

### 23.3 تسلسل Spec Kit

1. `specify init makani` (اختر الوكيل المناسب، ويمكن تهيئته لأكثر من وكيل).
2. `/speckit.constitution` — المحتوى في 23.4.
3. لكل مواصفة من الست: `/speckit.specify` → `/speckit.clarify` → `/speckit.plan` → `/speckit.tasks` → `/speckit.analyze` → `/speckit.implement` (على مراحل وبـ PRs صغيرة).

| المواصفة | النطاق | يعتمد على |
|---|---|---|
| `001-foundation-auth-roles` | المونوريبو، البنية، المصادقة، OTP، الأدوار، CASL، التدقيق | — |
| `002-egypt-locations-categories` | شجرة المواقع، البذور، الفئات، الخصائص الديناميكية | 001 |
| `003-property-lifecycle-media` | العقار، State machine، الرفع، المعالجة، المراجعة (API) | 001, 002 |
| `004-search-maps-seo` | Meilisearch، Outbox، الخريطة، صفحات SEO | 003 |
| `005-seeker-engagement` | المفضلة، البحث المحفوظ، الإشعارات، الأرقام، المعاينة، البلاغات | 003, 004 |
| `006-admin-commercial` | لوحة الأدمن، الإحصائيات، صفحة الباقات وطلبات الاشتراك، تفعيل الأرصدة، استشارات الكمبوندات (`compound_leads`)، ورعاية المناطق (`sponsored_slots`) — بدون دفع عبر الموقع | 003, 005 |
| `007-mobile-app` | تطبيق Expo الكامل | 001–005 |

### 23.4 محتوى الدستور (`.specify/memory/constitution.md`) — المبادئ

1. **العربية أولاً**: كل واجهة RTL افتراضياً، كل نص عبر i18n، لا نصوص ثابتة في المكوّنات.
2. **Postgres مصدر الحقيقة**: Meili وValkey مشتقان وقابلان لإعادة البناء.
3. **الصلاحيات في الخادم**: كل مسار له سياسة CASL + اختبار مصفوفة؛ الملكية تُفحص على مستوى السطر.
4. **العقد أولاً**: Zod ← OpenAPI ← عميل مولّد؛ ممنوع كتابة أنواع API يدوياً في الواجهات.
5. **لا N+1، لا OFFSET** في القوائم الخاصة؛ كل استعلام جديد على جدول كبير له فهرس مبرر.
6. **Idempotency-Key** إلزامي على الإنشاء وطلبات الباقات وتفعيل الأرصدة.
7. **آثار جانبية عبر Outbox** فقط.
8. **هجرات Expand/Contract** فقط، `CONCURRENTLY` للفهارس.
9. **اختبار قبل الدمج**: لا PR بلا اختبارات تغطي السلوك الجديد.
10. **الخصوصية افتراضياً**: لا GPS في الصور، موقع مموّه للعامة، الأرقام خلف تسجيل الدخول.
11. **البساطة**: لا خدمة/بنية جديدة بدون ADR يبرر الحاجة بقياس.

### 23.5 مسودة `AGENTS.md` الجذري (تُكتب في المرحلة 0)

```markdown
# Makani — Egyptian Real-Estate Platform

## Stack
pnpm + Turborepo monorepo. Node 26 LTS (or 24 per Phase 0 spike). NestJS 11 on Fastify (apps/api), Next.js App Router (apps/web, apps/admin),
Expo (apps/mobile). PostgreSQL 18 + PostGIS via Drizzle (packages/database). Meilisearch. Valkey + BullMQ. Cloudflare R2.

## Commands
- Install: `pnpm install`
- Dev infra: `docker compose -f infra/docker/compose.dev.yml up -d`
- Dev all: `pnpm turbo run dev`
- Test one package: `pnpm turbo run test --filter=@makani/api`
- Integration: `pnpm turbo run test:int --filter=@makani/api` (needs Docker)
- Migrations: `pnpm --filter @makani/database db:generate` then `db:migrate`
- Regenerate client after API change: `pnpm turbo run api-client#generate`
- Before PR: `pnpm turbo run lint typecheck test --affected`

## Non-negotiables
1. Validation schemas live in packages/validation (Zod). Never hand-write API types in apps.
2. Every endpoint: CASL policy + row-level ownership check in service + authz-matrix test row.
3. Return 404 (not 403) for private resources the user does not own.
4. No cross-module imports except from `modules/<name>/index.ts`.
5. Side effects (search, media, notifications) only via outbox_events in the same transaction.
6. No OFFSET pagination on private lists; use keyset (cursor).
7. Migrations: expand/contract, `CREATE INDEX CONCURRENTLY`, `lock_timeout`. Never edit applied migrations.
8. All user-facing strings via i18n (ar default, RTL). Use Tailwind logical properties (ms/me/ps/pe/start/end).
9. Prices: `price_egp` bigint whole pounds (no in-site payments).
10. Never log secrets, OTPs, tokens, full phone numbers.

## PR rules (also for Codex review)
- Small PRs (< 400 changed lines excluding generated code).
- Flag: missing authz test, N+1 risk, missing index, breaking OpenAPI change, untranslated strings, secrets.
- Conventional Commits.

## Docs
Architecture ADRs: docs/architecture. Runbooks: docs/runbooks. Specs: specs/.
```

### 23.6 قواعد `.agents/rules/` (أمثلة)

```markdown
---
trigger: model_decision
description: Apply when creating or editing database schema, Drizzle schema files, or SQL migrations.
---
# Safe PostgreSQL migrations
- Generate with drizzle-kit, review SQL, never edit an applied migration.
- Expand → migrate (batched backfill ≤ 5k rows/tx) → contract in a later release.
- Indexes on large tables: separate migration file, `CREATE INDEX CONCURRENTLY`, no transaction.
- Start each migration with `SET lock_timeout = '5s';`.
- PostGIS: geography(Point,4326) + GIST; validate lat/lng ranges for Egypt (lat 22–31.7, lng 24.7–37).
- Add/adjust seed + integration test for every schema change.
```

```markdown
---
trigger: glob
globs: apps/api/src/modules/**
---
# API module boundaries & authorization
- Controller → Service → Repository. Repositories are module-private.
- Import other modules only via their index.ts public API.
- Each controller method: @CheckPolicies(...). Each mutation service method: load row → ability.throwUnlessCan(action, subject(...)).
- Add a row to test/authz-matrix for every new route.
```

### 23.7 المهارات `.agents/skills/` (عناوين ومحتوى مختصر)

| المهارة | الخطوات |
|---|---|
| `add-nest-module` | إنشاء المجلد بالقالب (controller/service/repository/index/dto) ← تسجيله في `app.module` ← سياسات CASL ← صف في مصفوفة الصلاحيات ← اختبار وحدة + تكامل ← إعادة توليد العقد |
| `add-db-migration` | تعديل `schema/*.ts` ← `db:generate` ← مراجعة SQL مقابل قاعدة الهجرات ← تطبيق محلياً ← تحديث البذور ← اختبار تكامل |
| `add-property-category` | ملف Zod للخصائص ← سجل البذرة ← ترجمات ← حقول النموذج الديناميكي ← إعدادات Meili إن احتاج فلتر جديد |
| `regenerate-api-client` | `api:openapi` ← oasdiff ← Orval ← typecheck لكل التطبيقات |
| `rebuild-search-index` | فهرسة إلى `_v{n+1}` ← تحقق الأعداد ← `swapIndexes` ← حذف القديم |

### 23.8 MCP لقاعدة التطوير (آمن)

- مستخدم Postgres مخصص `makani_agent_ro` بصلاحية `SELECT` فقط على قاعدة `makani_dev` المحلية (+ `EXPLAIN`).
- خادم MCP مُصان لـ Postgres بوضع مقيد (Restricted/Read-only)، يُعرّف في `~/.gemini/config/mcp_config.json` أو داخل Plugin خاص بالمشروع، مع سلسلة اتصال تشير لـ `localhost` فقط.
- **ممنوع** أي سلسلة اتصال لـ Staging أو Production على جهاز التطوير في إعدادات الوكيل.

---

<a id="24"></a>
## 24. خارطة الطريق التنفيذية (أسبوعاً بأسبوع)

> افتراض: مطوّر واحد (أنت) + وكلاء AI بدوام كامل. إن كان الوقت جزئياً، اضرب المدد في ~1.8.

```mermaid
flowchart LR
    P0["المرحلة 0: التأسيس - أسبوع 1"] --> P1["1: المصادقة والمواقع - أسابيع 2-3"]
    P1 --> P2["2: دورة العقار والوسائط - أسابيع 4-5"]
    P2 --> P3["3: البحث والويب العام وSEO - أسابيع 6-8"]
    P3 --> P4["4: التفاعل والأدمن - أسابيع 9-10"]
    P4 --> P5["5: التقوية والإطلاق التجريبي - أسابيع 11-12"]
    P5 --> P6["6: الموبايل - أسابيع 13-17"]
    P6 --> P7["7: التوسع والنمو - أسبوع 18+"]
```

### المرحلة 0 — التأسيس (الأسبوع 1)

| اليوم | المهام | المخرجات |
|---|---|---|
| 1 | تثبيت الأدوات (23.2)، **Spike توافق Node 26 vs 24** (Nest+Fastify، Next، Expo/EAS، sharp، argon2)، إنشاء مستودع GitHub خاص `makani`، حماية `main`، تفعيل Codex على المستودع، **بدء إجراءات خارجية طويلة**: Meta Business (WhatsApp)، حساب Apple Developer وGoogle Play، تسجيل الدومين، Cloudflare، MapTiler | مستودع محمي + قرار Node موثّق |
| 2 | `specify init` + الدستور + `AGENTS.md` + القواعد + ADRs الأولى (ADR-0001 Modular Monolith، 0002 Drizzle، 0003 Meilisearch، 0004 Outbox، 0005 Auth tokens) | `specs/`, `docs/architecture/` |
| 3 | هيكل Turborepo: `apps/api` (Nest+Fastify مع `/health`)، `apps/web` و`apps/admin` (Next.js + next-intl + RTL + shadcn)، `apps/mobile` (Expo Router شاشة واحدة)، `packages/*`، `.npmrc` | `pnpm turbo run dev` يشغل الأربعة |
| 4 | `compose.dev.yml` (postgis, pgbouncer, valkey, meilisearch, minio, mailpit)، `packages/database` مع Drizzle + أول هجرة (الامتدادات)، OTel + Pino + Sentry هيكلياً | `docker compose up` + هجرة ناجحة |
| 5 | CI كامل (22.3) بصيغته الأولى، Husky + commitlint، dependency-cruiser، Renovate، قالب PR، تجربة `@codex review` على PR تجريبي | CI أخضر |

**DoD:** مطوّر جديد (أو وكيل) يستنسخ المستودع ويشغل كل شيء بثلاثة أوامر موثقة في README.

### المرحلة 1 — المصادقة، الصلاحيات، المواقع، الفئات (الأسبوعان 2–3) — مواصفتا 001 و002

- **API:** جداول الهوية، تسجيل/دخول بالبريد، Google/Apple (تحقق `id_token`)، Refresh مع التدوير، OTP مع `ConsoleOtpSender` + محوّل WhatsApp/SMS خلف Port، الترقية لمعلن، `token_version`، CASL + Guards + Decorators، `audit_logs`، Throttler على Valkey، Idempotency interceptor، معالج أخطاء RFC 9457 مترجم.
- **المواقع:** استيراد Tech-Labs ← سكربت مطابقة وتنظيف ← توليد Slugs ← إضافة المراكز (Geocoding لمرة واحدة من OSM Nominatim مع احترام سياسة الاستخدام، أو يدوياً للمدن الكبرى) ← إضافة أهم الأحياء والكمبوندات في: القاهرة الكبرى، الجيزة (أكتوبر/زايد)، الإسكندرية، الساحل الشمالي، العين السخنة، الغردقة ← `location_aliases`.
- **الفئات:** البذور + مخططات Zod للخصائص لكل فئة من الإحدى عشرة + المرافق.
- **الويب:** صفحات الدخول/التسجيل/توثيق الهاتف/الترقية، middleware اللغة، إدارة الجلسة بالكوكيز.
- **الموبايل (هيكل):** تسجيل دخول + قائمة المحافظات من العميل المولّد ← إثبات أن العقد يعمل.
- **اختبارات:** مصفوفة صلاحيات أولية، تكامل للمواقع (استعلامات PostGIS)، E2E لتدفق الترقية.

**DoD:** مستخدم يسجل، يوثق هاتفه (OTP في سجل التطوير)، يصبح LISTER؛ API المواقع والفئات موثقة في Swagger ومولّدة في العميل.

### المرحلة 2 — دورة حياة العقار والوسائط (الأسبوعان 4–5) — مواصفة 003

- جدول `properties` وكل الجداول التابعة، State Machine، Optimistic locking، `status_history`.
- مسارات المعلن (CRUD، إرسال، بيع/تأجير، تجديد، إحصائيات أساسية).
- الوسائط: Upload intents ← MinIO محلياً/R2 ← Worker sharp ← متغيرات + blurhash + pHash + إزالة EXIF.
- Outbox table + Relay (حتى قبل وجود البحث، للتحقق من الآلية).
- API المراجعة الأساسي (approve/reject/request-changes) + قفل المراجعة.
- Jobs مجدولة: انتهاء الصلاحية، تنظيف الرفع المعلق، تنظيف idempotency.
- **الويب:** لوحة المعلن، Wizard الإضافة/التعديل (7 خطوات)، إدارة الصور بالسحب والإفلات، صفحة التفاصيل (نسخة أولية).

**DoD:** معلن ينشئ إعلاناً كاملاً بصور ← أدمن يعتمده عبر API ← يظهر في صفحة التفاصيل العامة.

### المرحلة 3 — البحث، الخرائط، الويب العام، SEO (الأسابيع 6–8) — مواصفة 004

- Meilisearch: إعدادات الفهرس، Indexer من Outbox، Reconciliation، إعادة البناء، المرادفات، التطبيع العربي.
- API البحث بكل الفلاتر + Facets + bbox + radius + clusters + الاحتياطي عبر Postgres.
- **الويب:** الرئيسية، صفحات الغرض/الفئة/الموقع الهرمية، صفحة النتائج بالفلاتر (حالة الفلاتر في الـ URL)، الخريطة (MapLibre + تجميع + مزامنة القائمة مع حدود الخريطة)، صفحة التفاصيل النهائية (معرض صور، خريطة مموّهة، مشابهة)، JSON-LD، hreflang، sitemaps، OG images، ISR + revalidateTag.
- كاش Valkey للتفاصيل والبحث + Singleflight.
- Seed اصطناعي 500k + أول تشغيل k6 لـ browse/search.

**DoD:** بحث «شقة إيجار التجمع» بالعربي أو «apartment new cairo» يعطي نتائج صحيحة خلال أقل من 150ms (مع نجاح اختباري `New Cairo` مقابل فلتر «التجمع الخامس»، والشاليه اليومي مقابل الشقة الشهرية، واختبار إيقاف عامل الفهرسة)؛ Lighthouse ≥ 90؛ التحقق الآلي واليدوي في Staging من صحة الـ HTML المُصدَّر والروابط الهرمية و`canonical`/`hreflang` و`sitemaps` وصحة البيانات المنظمة (JSON-LD Rich Results) — مع **منع فهرسة Staging (`noindex` + `robots.txt`)** ومتابعة الفهرسة الفعلية في Google Search Console على نطاق **الإنتاج** بعد فتحه للجمهور.

### المرحلة 4 — تفاعل الباحث، لوحة الأدمن، والمنظومة التجارية (الأسبوعان 9–10) — مواصفتا 005 و006

- المفضلة، البحث المحفوظ + Job التنبيهات (فوري/يومي) عبر البريد (والـ Push لاحقاً) مع `saved_search_deliveries`، إظهار الرقم مع الحدود و`contact_reveals`، زر واتساب برسالة جاهزة، طلب المعاينة بدورة المواعيد المؤكدة (`viewing_slots` + `viewing_events`)، البلاغات، `lead_events` + لوحة Leads للمعلن.
- `apps/admin`: كل الشاشات في القسم 16 + Cloudflare Access + 2FA.
- المنظومة التجارية (بدون دفع عبر الموقع): صفحة الباقات داخل الموقع (`/packages`) + لوحة «باقتي وحصتي» + تقديم طلب باقة/تمييز (`plan_requests`) + تفعيل الباقة والأرصدة من الأدمن (`user_plan_assignments` + `entitlement_ledger` + `feature_placements`) + Job إنهاء الصلاحية + صفحات الكمبوندات مع نموذج «تواصل مع مستشار مكاني» (`compound_leads`) + إدارة `sponsored_slots`.

**DoD:** الدورة الكاملة: زائر ← يسجل ← يحفظ بحثاً ← يصله تنبيه بإعلان جديد معتمد ← يكشف الرقم ← يطلب معاينة وتُؤكَّد ← المعلن يرى الطلب ويطلب باقة/تمييزاً من صفحة الباقات داخل الموقع ← الأدمن يفعّل الباقة والأرصدة دون أي دفع إلكتروني؛ وباحث في صفحة كمبوند يحجز استشارة فتصل طابور `compound_leads`.

### المرحلة 5 — التقوية والإطلاق التجريبي (الأسبوعان 11–12)

- أمن: مراجعة OWASP ASVS للمسارات الحساسة، ZAP baseline، اختبار IDOR يدوي، تدوير الأسرار، قفل الـ Origin، قواعد WAF.
- أداء: k6 كامل (القسم 20.3) + إصلاح الاختناقات + ضبط PgBouncer والفهارس من `pg_stat_statements`.
- تشغيل: النسخ الاحتياطي + **اختبار استعادة فعلي**، Runbooks، التنبيهات، صفحة حالة.
- قانوني: سياسة الخصوصية والشروط (مراجعة محامٍ)، موافقة الكوكيز إن لزم.
- محتوى: إدخال 200–500 إعلان حقيقي من معلنين أوائل (Onboarding يدوي لسماسرة في منطقة أو منطقتين) — **السوق ذو الوجهين يحتاج عرضاً قبل الطلب**.
- **إطلاق تجريبي مغلق (Beta)** في منطقتين (مثلاً القاهرة الجديدة و6 أكتوبر) ← جمع ملاحظات ← إصلاحات ← **إطلاق عام للويب**.

**بوابات الإطلاق (مفصولة عمداً لأن لكل منها قراراً مختلفاً):**
- **البوابة أ — الجاهزية التقنية (شرط فتح التجربة المغلقة Beta):**
  1. تحقيق أهداف NFR على جدول تكلفة السعة (20.4) بالقياس الفعلي.
  2. اختبار استعادة فعلي ناجح من نسخة احتياطية خلال RTO ≤ ساعتين.
  3. صفر ثغرات High، ونجاح مصفوفة الصلاحيات، ونجاح اختبارات خصوصية الصور وحذف الحساب واتساق البحث أثناء إيقاف العامل.
  4. الجاهزية القانونية والتشغيلية (Runbooks، تنبيهات، صفحة حالة، سياسة خصوصية).
- **البوابة ب — جودة السوق (شرط التوسّع من Beta إلى الإطلاق العام وتوسيع المناطق):**
  1. **نسبة الإعلانات المتاحة فعلياً** (عبر فحص دوري `availability_checks` «هل ما زال العقار متاحاً؟» وعينة تحقق) ≥ 85%.
  2. **نسبة استجابة المعلنين** لطلبات المعاينة خلال 24 ساعة ≥ 60%.
  3. **معدل تحويل طلبات المعاينة إلى مواعيد مؤكدة (`CONFIRMED`)** ≥ 30%.
  4. معدل البلاغات المؤكدة عن إعلانات وهمية/مكررة < 3% من المنشور.
  *(عدد الحسابات المسجّلة مؤشر مساعد فقط، وليس شرط توسّع بمفرده.)*

### المرحلة 6 — تطبيق الموبايل (الأسابيع 13–17) — مواصفة 007

| الأسبوع | المهام |
|---|---|
| 13 | Development Build، التنقل، المصادقة (بريد/Google/Apple/هاتف)، SecureStore، RTL، الثيم |
| 14 | الرئيسية، البحث والفلاتر، النتائج، التفاصيل (معرض، مشاركة، اتصال، واتساب) |
| 15 | الخريطة (MapLibre RN)، المفضلة، البحث المحفوظ، الإشعارات Push، الروابط العميقة |
| 16 | تدفق المعلن: إضافة إعلان مع الكاميرا/المعرض والضغط، إدارة إعلاناتي، Leads |
| 17 | Maestro E2E، Sentry، EAS Workflows، TestFlight + Internal Testing، متطلبات المتاجر، الإرسال للمراجعة |

**DoD:** التطبيق منشور في App Store وGoogle Play، يعمل بنفس الحسابات والبيانات، ومعدل الأعطال (Crash-free) ≥ 99.5%.

### المرحلة 7 — التوسع والنمو (الأسبوع 18 فما بعد)

- Terraform للبنية، Read Replica، فصل Valkey للكاش عن الطوابير.
- Cloudflare Workers/Durable Objects إن أظهرت البيانات سحباً موزعاً.
- ميزات نمو وتوسيع الإيرادات (خارج الموقع): توسيع صفحات الكمبوندات والمطورين وتقارير أداء الرعاة، مقارنة العقارات، مؤشر الأسعار حسب المنطقة (من النسخ المعتمدة المتتالية في `property_revisions`)، نشر فوري للموثوقين، محادثة داخلية إن طلبها السوق، تقييم المعلنين.
- AI: كشف الإعلانات المكررة/الاحتيالية، اقتراح السعر، توليد وصف من الخصائص، ترجمة تلقائية للإنجليزية بمراجعة المعلن.

---

<a id="25"></a>
## 25. سجل المخاطر والأسئلة المفتوحة

### 25.1 سجل المخاطر

| الخطر | الاحتمال | الأثر | التخفيف |
|---|---|---|---|
| مشكلة «البيضة والدجاجة» (لا إعلانات ← لا باحثين) | عالٍ | حرج | تركيز جغرافي ضيق في البداية، Onboarding يدوي للسماسرة، إدخال نيابةً عنهم من الأدمن، فترة مجانية |
| تأخر توثيق WhatsApp Business | عالٍ | متوسط | البدء من الأسبوع 1، SMS كبديل احتياطي |
| جودة بيانات المواقع (أحياء/كمبوندات ناقصة) | عالٍ | عالٍ | مهمة تنقيح مخصصة + CRUD أدمن + طلب «أضف منطقتي» من المعلن يذهب للمراجعة |
| إعلانات وهمية ومكررة | عالٍ | عالٍ | المراجعة، pHash، OTP للمعلن، البلاغات، حدود الإنشاء اليومية |
| احتيال ضخ OTP | متوسط | عالٍ (مالي) | القسم 14 + ميزانية يومية وتنبيه |
| تضخم النطاق (Scope creep) | عالٍ | عالٍ | الالتزام بقائمة MVP؛ أي ميزة جديدة = مواصفة جديدة بعد الإطلاق |
| أخطاء الوكلاء في الصلاحيات/الهجرات | متوسط | حرج | مصفوفة الصلاحيات الآلية، قواعد الهجرات، مراجعة Codex + مراجعتك لكل PR |
| تعطل Meilisearch (عقدة واحدة) | منخفض | متوسط | مسار احتياطي عبر Postgres + Snapshots + إعادة بناء سريعة |
| تكاليف السحابة غير المتوقعة | متوسط | متوسط | تنبيهات ميزانية، R2 بلا رسوم نقل، MapLibre، قياس قبل التوسع |

### 25.2 أسئلة أحتاج إجابتك عليها قبل البدء

1. **Node 26 LTS (مع Spike توافق في اليوم 1 والرجوع لـ 24 Maintenance LTS إن تعارضت حزمة/EAS) بدلاً من Node 22** — هل توافق؟ (توصيتي: نعم)
2. **إضافة دور MODERATOR** و**فصل `apps/admin`** كتطبيق مستقل محمي بـ Cloudflare Access — هل توافق؟
3. **الاستضافة:** الخيار أ (منصات مُدارة) أم ب (VPS أرخص) — وما الميزانية الشهرية التقريبية المقبولة للسنة الأولى؟
4. **الدومين واسم العلامة:** «مكاني» / `makani` — هل الدومين محجوز؟ (مثلاً `makani.eg` أو `.com`)
5. **منطقة الإطلاق التجريبي:** أي منطقتين تعرف فيهما سماسرة أو ملاك يمكن ضمهم أولاً؟
6. **شكل الأرقام في الواجهة العربية:** أرقام عربية مشرقية (١٢٣) أم غربية (123)؟ (السوق المصري الرقمي يميل للغربية في الأسعار)
7. **الوقت المتاح:** دوام كامل أم جزئي؟ (يغيّر الجدول الزمني ×1.8)
8. **هل يعمل معك أي مطوّر آخر** (لتحديد CODEOWNERS وتقسيم المهام)؟
9. **الإيجار اليومي/المصيفي:** هل تريده في الـ MVP (يتطلب تقويم إتاحة لاحقاً) أم كإعلان عادي بسعر يومي فقط؟ (توصيتي: إعلان عادي بسعر يومي الآن، والتقويم لاحقاً)

---

> **الخطوة التالية بعد موافقتك:** أبدأ بالمرحلة 0 – اليوم 2 و3 (الدستور، `AGENTS.md`، القواعد، وهيكل Turborepo) داخل `c:\Users\Pc\Desktop\منصة مكاني`، ثم أعرض عليك أول PR للمراجعة قبل الانتقال لأي خطوة لاحقة.
