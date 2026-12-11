# دليل التشغيل، المراقبة، التنبيهات، صفحة الحالة، والرجوع عند الفشل (Operations & Incident Runbook)

- **المرجع التخطيطي:** `makani_master_plan.md` — `§4.3 (NFR-04, NFR-05, NFR-07)`، `§22.4`، `§22.5`، `§24 (المرحلة 5)`.
- **الحالة:** جاهز للتطبيق التشغيلي؛ ربط الحسابات المستضافة (Grafana Cloud, Sentry, Uptime/Status Page) مؤجل إلى تهيئة بيئة النشر بتفويض المالك.

---

## 1. المراقبة والإشارات (Observability Stack — §22.5)

| الإشارة | التطبيق في الكود (`2e5467d`) | الوجهة في بيئة النشر | ملاحظات الخصوصية |
|---|---|---|---|
| **Logs** | Pino JSON مع `redact` و`scrubSensitiveText` (`apps/api/src/app.mjs`) | Grafana Loki (Grafana Cloud) | لا تسجيل لكلمات المرور، OTP، الرموز، أرقام الهواتف الكاملة، أو استعلام `webhooks/whatsapp`. |
| **Metrics** | OpenTelemetry SDK (`apps/api/src/observability.mjs` عبر `OTEL_EXPORTER_OTLP_ENDPOINT`) | Prometheus / Grafana Mimir | مقاييس RED (Rate, Errors, Duration)، أطوال الطوابير، Outbox lag، اتصالات PgBouncer/Postgres، نسبة إصابة كاش Valkey. |
| **Traces** | `@opentelemetry/auto-instrumentations-node` (Fastify, pg, ioredis, fetch) | Grafana Tempo | ربط `trace_id` مع سجلات Pino لتتبع أي طلب بطيء. |
| **Errors** | `@sentry/node` مع `sendDefaultPii: false` (`apps/api/src/observability.mjs`) | Sentry (مع Source Maps وRelease tracking) | تعطيل PII الافتراضي إجباري. |

---

## 2. عتبات التنبيهات (SLO Alert Rules — §22.5)

| معرّف التنبيه | الشرط (Condition) | النافذة | الأولوية | الإجراء الأولي (First Responder) |
|---|---|---|---|---|
| **ALT-01** | `API p95 latency > 500ms` | 5 دقائق متواصلة | Sev-2 (Warning → Critical بعد 15د) | فحص `pg_stat_statements`، اتصالات PgBouncer، نسبة إصابة Valkey، وزمن استجابة Meilisearch. |
| **ALT-02** | `HTTP 5xx error rate > 1%` | 5 دقائق متواصلة | **Sev-1 (Critical)** | فحص Sentry + Loki لآخر نشر؛ تفعيل إجراء التراجع (القسم 5) إن ارتبط بإصدار جديد. |
| **ALT-03** | `Outbox lag > 60s` (`max(now() - created_at)` لصفوف `processed_at IS NULL`) | 3 دقائق | Sev-2 | فحص صحة `property:worker` و`search:worker` و`otp:worker` وحالة Meilisearch/MinIO/R2. |
| **ALT-04** | `OTP delivery failure rate > 20%` (من `otp_deliveries`) | 10 دقائق (≥ 10 محاولات) | Sev-2 | فحص لوحة Meta Cloud API ومزود SMS الاحتياطي؛ التحقق من تفعيل fallback وعدم انتهاء صلاحية Token. |
| **ALT-05** | `Backup job failed` أو عدم اكتمال نسخة يومية | فوري | **Sev-1 (Critical)** | التحقق من مزود Postgres المُدار / مساحة التخزين وتنفيذ نسخة يدوية فورية قبل نهاية اليوم. |
| **ALT-06** | `Uptime probe failed` على `/health` أو `/health/ready` أو `GET /ar` | فحصان متتاليان (≥ 2 دقيقة) | **Sev-1 (Critical)** | إعلان حادث على صفحة الحالة، فحص Cloudflare وOrigin وحالة الحاويات وقاعدة البيانات. |
| **ALT-07** | `DB connections > 80%` من حد PgBouncer أو `Valkey unavailable` (`503` من `IdentityThrottle`) | 3 دقائق | **Sev-1 (Critical)** | فحص الاستعلامات المعلقة (`pg_stat_activity`) وإعادة تشغيل/توسيع Valkey أو PgBouncer. |
| **ALT-08** | `Meilisearch unavailable` (تفعيل احتياطي Postgres في البحث) | 5 دقائق | Sev-2 | مراقبة حمل Postgres الاحتياطي؛ إصلاح/إعادة تشغيل Meilisearch ثم تشغيل `search:reconcile`. |

---

## 3. صفحة الحالة وفحوص الجاهزية (Status Page & Health Probes)

### المكونات المعروضة للجمهور (`status.makani.eg`)
- **الموقع العام (`Web — makani.eg`):** فحص HTTP كل 60 ثانية على `GET /ar` (توقع `200` + زمن `< 2s`).
- **واجهة برمجة التطبيقات (`API — api.makani.eg`):** فحص `GET /health` (Liveness) و`GET /health/ready` (Readiness — مسجّل في `coordination-notes.md` لفحص Postgres + Valkey + Meilisearch).
- **محرك البحث (`Search & Maps`):** فحص `GET /v1/search/properties?limit=1` (توقع `200`).
- **معالجة الصور والوسائط (`Media Pipeline`):** فحص صحة R2 + Outbox lag `< 60s`.
- **توثيق الهاتف والإشعارات (`OTP & Notifications`):** مراقبة داخلية لحالة مزود WhatsApp/SMS والبريد.

### معايير النشر لصفحة الحالة (مؤجلة لبيئة النشر)
- استضافة صفحة الحالة **خارج** بنية مكاني الأساسية (مثل Better Stack / Upptime / Instatus) حتى تظل متاحة أثناء انقطاع مكاني.
- ربط تنبيهات Sev-1 بقناة إشعارات المالك (بريد + Telegram/Slack/SMS) مع اختبار تنبيه تجريبي موثّق قبل Beta.

---

## 4. استجابة الحوادث التشغيلية (Incident Playbooks)

### أ. تعطل أو بطء محرك البحث (Meilisearch Degradation)
1. **التحقق:** `apps/api` يدعم التراجع التلقائي إلى مصدر Postgres (`SearchService` fallback) دون توقف الموقع.
2. **الفحص:** راقب استهلاك CPU لـ Postgres وحالة حاوية Meilisearch (`/health`).
3. **الاستعادة:** بعد عودة Meilisearch، شغّل المطابقة:
   ```bash
   pnpm --filter @makani/api search:reconcile
   ```
   أو عند تلف الفهرس الكامل، نفّذ إعادة بناء بلا توقف (Zero-Downtime Index Swap):
   ```bash
   pnpm --filter @makani/api search:reindex
   # أو عبر API الأدمن: POST /v1/admin/search/reindex
   ```

### ب. تراكم Outbox Lag > 60 ثانية
1. الاستعلام التشخيصي (قراءة فقط):
   ```sql
   SELECT event, count(*), min(created_at), now() - min(created_at) AS max_lag
   FROM outbox_events
   WHERE processed_at IS NULL
   GROUP BY event
   ORDER BY max_lag DESC;
   ```
2. التحقق من حالة العمال الثلاثة: `property:worker`، `search:worker`، `otp:worker`.
3. فحص الخدمة التابعة المتعطلة (R2 / Meilisearch / WhatsApp) وإعادة تشغيل العامل المتوقف؛ جميع المستهلكين مصممون ليكونوا Idempotent.

### ج. اشتباه بتسريب سر أو اختراق حساب أدمن
1. إيقاف فوري للجلسات المشتبه بها عبر زيادة `token_version` وإبطال `refresh_tokens` للمستخدم.
2. تدوير السر المسرب فورًا وفق `docs/security/origin-waf-secrets.md`.
3. مراجعة `audit_logs` وسجلات Cloudflare Access خلال النافذة الزمنية وتوثيق الحادث.

### د. سحب صورة عاجل لبلاغ خصوصية (§13.3)
1. استخدام مسار الأدمن `POST /v1/admin/properties/:id/photos/revoke` مع سبب موثّق.
2. التحقق من إرجاع `404` فوريًا على `/v1/public/property-media/:id/:size` وتنفيذ CDN Purge على Cloudflare إن كانت الصورة مخزنة في الحافة.

---

## 5. إجراءات التراجع عند فشل النشر (Rollback Runbook — §22.4)

> **المبدأ الأساسي:** الهجرات تُطبّق قبل نشر الكود وتتبع قاعدة **Expand/Contract** (`lock_timeout = '5s'`, `CREATE INDEX CONCURRENTLY`)، مما يتيح تراجع الكود فورًا دون الحاجة لتراجع مدمّر لقاعدة البيانات.

1. **إيقاف النشر التدريجي (Canary / Blue-Green):**
   - عند تجاوز `5xx > 1%` أو `p95 > 500ms` خلال نافذة Canary (10% لمدة 15 دقيقة)، حوّل 100% من الترافيك فورًا إلى الإصدار المستقر السابق.
2. **إيقاف العمال المتأثرين أولًا (عند وجود أثر خارجي):**
   - في حال مشكلة في الإرسال الخارجي أو التنبيهات: أوقف `otp:worker` واضبط `OTP_DELIVERY_ENABLED=0` (وكذلك عامل التنبيهات بعد دمج المرحلة 4) قبل التراجع.
3. **إعادة نشر الإصدار السابق (Tag `vX.Y.Z-prev`):**
   - Web & Admin (Vercel): **Instant Rollback** إلى الـ Deployment السابق.
   - API & Workers: إعادة نشر صورة الحاوية السابقة الموقّعة بـ Tag السابق.
4. **قاعدة البيانات (عدم حذف الهجرات التوسعية):**
   - **لا تشغّل `DROP TABLE` أو `DROP COLUMN` أثناء التراجع الطارئ.** الهجرات التوسعية متوافقة مع الإصدار السابق؛ أي تنظيف يتم عبر هجرة تعاقدية (Contract Migration) لاحقًا بعد نسخة احتياطية ومراجعة.
   - في حالة تلف بيانات كارثي فقط: استخدم إجراء الاستعادة (PITR / `pg_restore`) الموثّق في `docs/runbooks/backup-and-restore.md`.
5. **التحقق بعد التراجع:**
   - التحقق من `GET /health` و`GET /v1/search/properties?limit=1` وعودة معدل `5xx < 0.5%` وانخفاض Outbox lag `< 60s`.
   - تحديث صفحة الحالة وكتابة تقرير ما بعد الحادث (Postmortem) خلال 48 ساعة.
