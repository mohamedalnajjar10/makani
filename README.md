# منصة مكاني

يتطلب التطوير Docker Desktop في وضع Linux وNode.js 26.15.0 وpnpm 10.34.9. من جذر المستودع:

```powershell
pnpm install
pnpm setup:dev
$env:AUTH_SIGNING_KEY = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
$env:OTP_LOCAL_ENABLED = '1'
pnpm dev
```

يفتح الموقع على http://localhost:3000 ولوحة الإدارة على http://localhost:3001. مسار صحة الخادم هو http://localhost:3002/health. يعرض Expo عنوان اتصال تطبيق الموبايل في الطرفية.

يشغّل `pnpm dev` عمّال الوسائط والبحث والتنبيهات وصيانة الباقات. افتح Mailpit على http://localhost:18025 لفحص رسائل البريد. لتوثيق رقم الهاتف محليًا، شغّل طرفية OTP الخاصة بنفس مفتاح الجلسات كما هو موضح في [دليل المرحلة الأولى](docs/runbooks/phase-1.md).

يشغّل `pnpm lint` و`pnpm typecheck` فحوص مجلدات العمل التي تحتوي على كود. في طلبات الدمج يحدد Turborepo مجلدات العمل المتأثرة بالفرق عن الفرع الأساسي، ويستمر فحص الأدوات والاختبارات المشتركة في جذر المشروع.

تقتصر منافذ خدمات Compose على الجهاز المحلي. لإيقافها مع الاحتفاظ بالبيانات:

```powershell
docker compose -f infra/docker/compose.dev.yml down
```

| الخدمة | منفذ الجهاز |
|---|---|
| PostgreSQL / PgBouncer | 15432 / 16432 |
| Valkey / Meilisearch | 16379 / 17700 |
| MinIO API / Console | 19000 / 19001 |
| Mailpit SMTP / Web | 11025 / 18025 |

لتفعيل إرسال الأخطاء للخادم اضبط `SENTRY_DSN`. يستخدم التتبّع `OTEL_EXPORTER_OTLP_ENDPOINT` عند توفيره. يعمل الخادم محلياً دون حساب مراقبة.

الخطة المعتمدة في [makani_master_plan.md](makani_master_plan.md)، والقرارات في [docs/architecture](docs/architecture).

## تفعيل المستودع البعيد

المستودع البعيد لـ«مكاني» عام بقرار مالك المشروع، والفرع الأساسي هو `main`. افتح طلب دمج لأي تغيير وتابع نتيجة مسار `Foundation` في GitHub Actions. يعيّن `CODEOWNERS` حساب `@mohamedalnajjar10` لمراجعة تغييرات المشروع. عند تفعيل مراجعة Codex على المستودع يمكن طلبها من صفحة طلب الدمج.

نجح [بناء Android التجريبي على EAS](https://expo.dev/accounts/mohamedalnajjar10s-team/projects/makani/builds/1a73c3c9-21c2-4bdd-89c2-a8519f07d1fa)، وظهرت شاشة «مكاني» عند تشغيل ملف APK على محاكي Android API 35. اختبار Expo المحلي يصدّر حزمة Android إلى `apps/mobile/dist`. إذا كان منفذ Expo الافتراضي `8081` مشغولًا، استخدم المنفذ البديل الذي يعرضه Expo.

تتضمن [مواصفة المرحلة 0](specs/000-foundation/spec.md) حالة التحقق والبنود الخارجية المؤجلة.

تحتاج شاشة المحافظات إلى تشغيل خادم الـAPI بعد `pnpm setup:dev`. في وضع التطوير تتصل الشاشة بالمنفذ 3002 على المضيف من محاكي Android أو iOS. اضبط `EXPO_PUBLIC_API_URL` عند استخدام عنوان مختلف يمكن للجهاز الوصول إليه.
