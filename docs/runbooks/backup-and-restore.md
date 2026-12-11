# دليل النسخ الاحتياطي واستعادة قاعدة البيانات (Backup & Restore Runbook)

- **المرجع التخطيطي:** `makani_master_plan.md` — `§4.3 (NFR-05)`، `§22.1`، `§24 (المرحلة 5 — البوابة أ)`.
- **الأهداف الملزمة (NFR-05):**
  - **RPO ≤ 15 دقيقة** (عبر Point-in-Time Recovery / أرشفة WAL المستمرة في قاعدة البيانات المدارة بالإنتاج).
  - **RTO ≤ ساعتين (120 دقيقة)** (استعادة كاملة + تحقق من سلامة البيانات وإعادة تشغيل الخدمة).
  - **اختبار استعادة شهري** إلى قاعدة معزولة مع تسجيل الزمن وسلامة البيانات.

---

## 1. استراتيجية النسخ الاحتياطي حسب البيئة

| البيئة | النسخ الاحتياطي | الاحتفاظ | التحقق |
|---|---|---|---|
| **Local (Phase 5 Isolated Drill)** | `pg_dump --format=custom --compress=6` من حاوية `makani-p5-postgis-1` (`127.0.0.1:25432`) | فوري للتجربة ويُحذف بعد التحقق | `node scripts/phase5-backup-restore-drill.mjs` |
| **Staging** | لقطات يومية + WAL archiving (PITR) من مزود Postgres المُدار | 14 يومًا | تمرين استعادة شهري آلي قبل كل إصدار رئيسي |
| **Production** | **PITR مستمر** (RPO ≤ 15 دقيقة) + نسخة منطقية يومية مشفرة إلى R2/Object Storage منفصل جغرافيًا | 30 يومًا PITR + 12 نسخة شهرية | تنبيه فوري عند فشل أي نسخة (`ALT-05`) + تمرين استعادة شهري إلى قاعدة معزولة |

> **ملاحظة حول التخزين والبحث:**
> - **Meilisearch** فهرس مشتق بالكامل من PostgreSQL؛ لا حاجة لنسخه احتياطيًا كـ source of truth، ويُعاد بناؤه في أي وقت عبر `pnpm --filter @makani/api search:reindex`.
> - **Valkey** كاش وحدود معدل مؤقتة؛ يُعاد بناؤه تلقائيًا بعد الاستعادة.
> - **Cloudflare R2 (الوسائط)** يُفعّل له Versioning/Lifecycle للـ bucket الخاص `processed-private` وفق سياسة الاحتفاظ (§13 و§19.3).

---

## 2. أوامر التشغيل القياسية للنسخ والاستعادة

### أ. تنفيذ تمرين النسخ والاستعادة الآلي المعزول (المرحلة 5)
```powershell
docker compose -f infra/docker/compose.phase5.yml up -d --wait
$env:DATABASE_URL = "postgres://makani_p5:makani_p5_dev@127.0.0.1:25432/makani_p5_dev"
pnpm --filter @makani/database db:migrate
node scripts/phase5-backup-restore-drill.mjs
```

### ب. أوامر الاستعادة اليدوية من نسخة `pg_dump` إلى قاعدة معزولة
```bash
# 1. أخذ نسخة مضغوطة مخصصة
pg_dump "$SOURCE_DATABASE_URL" --format=custom --compress=6 --no-owner --file=makani_backup.dump

# 2. إنشاء قاعدة استعادة معزولة جديدة
psql "$ADMIN_DATABASE_URL" -c "CREATE DATABASE makani_restore_target OWNER makani_migrator;"

# 3. الاستعادة مع التوقف الفوري عند أي خطأ
pg_restore --dbname="$TARGET_DATABASE_URL" --no-owner --role=makani_migrator --exit-on-error makani_backup.dump

# 4. التحقق من PostGIS وعدد الصفوف
psql "$TARGET_DATABASE_URL" -c "SELECT postgis_lib_version(); SELECT count(*) FROM governorates; SELECT count(*) FROM properties;"
```

### ج. استعادة الإنتاج عبر PITR (مؤجلة للتحقق على الخدمة المدارة في بيئة النشر)
1. إيقاف عمال الكتابة (`property:worker`, `search:worker`, `otp:worker`) وتحويل API إلى وضع الصيانة إن كانت الاستعادة لإصلاح تلف بيانات عام.
2. إنشاء **فرع/مثيل استعادة معزول** لدى مزود PostgreSQL المُدار عند الطابع الزمني المستهدف (قبل الحادث بدقيقة، ضمن RPO ≤ 15 دقيقة).
3. التحقق من الجداول الحساسة (`users`, `properties`, `property_revisions`, `media_assets`, `outbox_events`, `audit_logs`) وPostGIS على المثيل المستعاد.
4. تبديل `DATABASE_URL` في PgBouncer، التحقق من `GET /health`، ثم تشغيل `pnpm --filter @makani/api search:reindex` لمزامنة Meilisearch مع النسخة المستعادة.

---

## 3. سجل تمارين الاستعادة الفعلية (Measured Drill Log)

| التاريخ (UTC) | SHA | البيئة / الحاوية | حجم النسخة (`pg_dump`) | زمن النسخ | زمن الاستعادة (`pg_restore`) | زمن التحقق | إجمالي RTO | سلامة البيانات | النتيجة |
|---|---|---|---|---|---|---|---|---|---|
| 2026-12-10 18:06Z | `2e5467d` | `makani-p5-postgis-1` (`makani_p5_dev` → `makani_p5_restore_drill_20261210180637`, PostgreSQL 18 + PostGIS `3.6.4`) | `147,985 bytes` (~144.5 KiB) | `355 ms` | `1,372 ms` | `66 ms` | **`1,438 ms` (1.44s)** ≪ `2h` | تطابق 100% لـ **26 جدولًا** و**2,650 صفًا** (منها 27 محافظة، 332 مدينة، 194 حيًا، 251 كمبوند، 1,681 اسمًا بديلًا، 11 فئة، صفوف مستخدمين وعقارات وسجل تدقيق)، فحص PostGIS (`cairo` = `POINT(31.551 30.023)`)، وبصمة SHA-256: `0559a4af6692ba486600d09ffa20d03f7722b6e5b6de9bb0dee42f24fb8c191a` | **PASS** (المرحلة 3 Baseline) |
| 2026-12-11 01:01Z | `8f634f4` + hardening (Phase 4 `#103` مدمجة) | `makani-p5-postgis-1` (`makani_p5_dev` → `makani_p5_restore_drill_20261211010120`, PostgreSQL 18 + PostGIS `3.6.4`, هجرات `0000`–`0017`) | `264,111 bytes` (~257.9 KiB) | `386 ms` | `1,409 ms` | `61 ms` | **`1,470 ms` (1.47s)** ≪ `2h` | تطابق 100% لـ **50 جدولًا** و**3,224 صفًا** بما فيها جداول المرحلة 4 غير فارغة (`admin_totp: 8`, `admin_step_up: 8`, `compound_leads: 1`, `contact_reveals: 4`, `favorites: 4`, `lead_events: 8`, `plan_requests: 1`, `plans: 6`, `reports: 2`, `saved_searches: 2`, `viewing_requests: 1`)، فحص PostGIS (`cairo` = `POINT(31.551 30.023)`)، وبصمة SHA-256: `6aecc6f21750b116696e3acf2a3cd08bf2aab141848919d21715adc2e80b4e30` | **PASS (موحد م4+م5)**؛ يُعاد على PITR المُدار عند النشر |
