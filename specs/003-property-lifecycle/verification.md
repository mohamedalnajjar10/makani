# التشغيل والتحقق للمرحلة الثانية

## تشغيل localhost

من جذر المستودع، مع تشغيل Docker وNode وفق `.nvmrc` وpnpm، نفّذ:

```powershell
pnpm install --frozen-lockfile
pnpm setup:dev
pnpm --filter @makani/api property:worker --init-storage
```

أضف إلى `apps/api/.env` إعدادات التطوير المحلي. احتفظ بالمفتاح الموجود إذا كان مهيأً بالفعل واستخدم مفتاحًا محليًا عشوائيًا بطول 32 بايت عند إنشاء الملف.

```powershell
if (-not (Test-Path apps/api/.env)) {
  $makaniLocalKey = node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
  @("AUTH_SIGNING_KEY=$makaniLocalKey", "OTP_LOCAL_ENABLED=1") | Set-Content -Encoding utf8 apps/api/.env
  Remove-Variable makaniLocalKey
}
```

شغّل الأوامر التالية في نوافذ طرفية مستقلة. تعرض النافذة الرابعة رمز الاختبار المحلي لحساب المعلن.

```powershell
pnpm --filter @makani/api dev
pnpm --filter @makani/api property:worker
pnpm --filter @makani/web dev
pnpm --filter @makani/api otp:local
```

| الخدمة | العنوان |
| --- | --- |
| موقع مكاني | [127.0.0.1:3000/ar](http://127.0.0.1:3000/ar) |
| API | [127.0.0.1:3002/health](http://127.0.0.1:3002/health) |
| MinIO | [127.0.0.1:19000](http://127.0.0.1:19000) |

يحجز العامل أحداث العقارات فقط من جدول `outbox_events`. يستخدم عامل OTP وناقل التطوير أوامرهما الحالية. تستعمل عملية الرفع دلوًا خاصًا للأصول ودلوًا خاصًا للمشتقات، ويفحص API النسخة الحية عند كل طلب صورة عامة. للتشغيل على R2، اضبط `PROPERTY_S3_ENDPOINT` و`PROPERTY_S3_REGION=auto` و`PROPERTY_S3_ACCESS_KEY` و`PROPERTY_S3_SECRET_KEY` واسمَي الدلوَين `PROPERTY_UPLOAD_BUCKET` و`PROPERTY_PROCESSED_BUCKET`. اسمح للويب في CORS برفع `PUT` إلى دلو الأصول وبمعاينة المشتقات الموقّعة. احتفظ بالدلوين بوصول خاص.

## التحقق اليدوي

1. افتح [الحساب](http://127.0.0.1:3000/ar/account) وسجّل حسابًا تجريبيًا. وثّق الهاتف بالرمز من طرفية OTP وارفع الحساب إلى معلن. افتح [لوحة المعلن](http://127.0.0.1:3000/ar/lister/dashboard).
2. أضف إعلان إيجار لشقة. اختر المحافظة والمدينة و«المنطقة فقط» أو «موقع تقريبي». أضف المساحة والغرف والسعر وفترة الإيجار. ارفع صورتين JPEG أو PNG. انتظر «جاهزة»، وغيّر الترتيب بأزرار التقديم والتأخير أو بالسحب. احفظ المسودة، ثم افتحها مجددًا من اللوحة. تحقق من أول صورة وبيانات الخطوات المحفوظة.
3. أرسل المسودة قبل كتابة العنوان للتحقق من العودة إلى خانة العنوان وتنبيه المستخدم. أكمل العنوان والوصف ثم أرسل للمراجعة. افتح نسخة المعلن الخاصة وتأكد من ظهور شريط المعاينة والصور. من جلسة زائر افتح `http://127.0.0.1:3000/ar/property/{ref}` وتحقق من `404`. جرّب كذلك رابط الصورة العامة المباشر قبل الاعتماد، ثم كرّر اختبار الملكية بحساب معلن آخر.
4. سجّل حساب مراجعة اصطناعيًا منفصلًا ببريد `phase2-admin@example.test` في قاعدة التطوير، ثم نفّذ أمر الترقية المحلي التالي. استخدم تسجيل الدخول عبر API بعد تغيير الدور للحصول على جلسة المراجع. استبدل القيم بين القوسين المعقوفين في مثال PowerShell.

```powershell
docker compose -f infra/docker/compose.dev.yml exec -T postgis psql -U makani -d makani_dev -c "UPDATE users SET role='ADMIN' WHERE email='phase2-admin@example.test';"
$api = 'http://127.0.0.1:3002/v1'
$password = Read-Host 'كلمة مرور حساب المراجعة المحلي'
$login = Invoke-RestMethod -Method Post -Uri "$api/auth/login" -ContentType 'application/json' -Body (@{
  email = 'phase2-admin@example.test'
  password = $password
  platform = 'WEB'
} | ConvertTo-Json)
Remove-Variable password
$reviewHeaders = @{ Authorization = "Bearer $($login.accessToken)" }
$propertyId = '{uuid من مسار صفحة تعديل الإعلان}'
$review = Invoke-RestMethod -Uri "$api/admin/properties/$propertyId" -Headers $reviewHeaders
$revisionId = $review.editor.id
$imageId = $review.editor.photos[0]
$publicImage = "$api/public/property-media/$imageId/lg"
$lock = Invoke-RestMethod -Method Post -Uri "$api/admin/properties/$propertyId/revisions/$revisionId/lock" -Headers $reviewHeaders -ContentType 'application/json' -Body (@{
  version = $review.version
} | ConvertTo-Json)
$approved = Invoke-RestMethod -Method Post -Uri "$api/admin/properties/$propertyId/review" -Headers $reviewHeaders -ContentType 'application/json' -Body (@{
  version = $review.version
  revisionId = $revisionId
  decision = 'APPROVE'
} | ConvertTo-Json)
```

5. كزائر، أعد فتح صفحة `/ar/property/{ref}` وتحقق من العنوان والسعر وفترة الإيجار والصورتين. افحص `GET /v1/public/properties/{ref}` للتأكد من الحقول العامة، وافتح رابط الصورة `$publicImage`. يفشل رابط كائن MinIO الخاص بلا توقيع. جرّب إرسال طلب الاعتماد مجددًا بالإصدار السابق، أو احفظ مسودة من نافذتين مفتوحتين على الإصدار نفسه، وتحقق من `409`.
6. عدّل عنوان الإعلان المنشور، ثم أعد إرساله. كزائر، تحقق من بقاء العنوان السابق حتى الاعتماد. اسحب الإعلان المنشور أو سجّل تأجيره وتحقق من أن صفحة الحالة تستجيب بـ `410` وأن رابط الصورة يستجيب بـ `404`. يعيد أمر «إعادة العرض» نشر آخر نسخة معتمدة لإعلان مؤجّر.
7. للتحقق من الانتهاء، استخدم إعلانًا اصطناعيًا ما زال منشورًا. عدّل `expires_at` له فقط كما في المثال، وافتح الصفحة قبل تشغيل المعالجة للتحقق من `410` ومن حجب الصور. بعد المعالجة، يظهر «منتهي» في اللوحة. جرّب التجديد مع النسخة المعتمدة، ثم كرّر الاختبار بعد حفظ تغيير جوهري مثل زيادة السعر بأكثر من 30%.

```powershell
docker compose -f infra/docker/compose.dev.yml exec -T postgis psql -U makani -d makani_dev -c "UPDATE properties SET expires_at = now() - interval '1 minute' WHERE id = '$propertyId';"
pnpm --filter @makani/api property:worker --once
```

## أوامر الفحوصات

```powershell
node specs/003-property-lifecycle/contracts/verify.mjs
pnpm lint
pnpm typecheck --concurrency=1
pnpm boundaries
pnpm build
pnpm --filter @makani/database test:int
pnpm --filter @makani/validation test
pnpm --filter @makani/api exec node --test --test-concurrency=1
pnpm exec playwright install chromium
pnpm exec playwright test --workers=1
```

يستعمل Playwright منافذ `3100` للويب و`3101` للأدمن و`3102` للـ API. يولّد اختبار العقارات صورًا وحسابات اصطناعية ويختبر المراجع عبر API. يُنشئ اختبار API بيانات اصطناعية ويفحص الرفع الموقّع على MinIO والخصوصية والتزامن قبل اختبار الإخفاء وإعادة تشغيل الأحداث. ملف `tests/authz-matrix.md` يغطي كل المسارات الجديدة.

## النتائج مقابل الخطة الرئيسية

| المهمة | ما نُفّذ | الفحص والنتيجة |
| --- | --- | --- |
| T01 | الهجرات والنسخ المستقلة، قفل الصف، إصدار تفاؤلي وسجل قرارات وحالات | نجحت هجرة التطوير واختبار API للتعديل المتزامن، واحتفظ الإعلان بالنسخة المعتمدة أثناء مراجعة تعديل. |
| T02 | دورة المعلن والملكية وإحصاءات الحالة، البيع والتأجير والتجديد وإعادة العرض والسحب | تحقق API من الملكية والبيع والتجديد المباشر والجوهري. تحقق المتصفح من التأجير وإعادة العرض والسحب. |
| T03 | رفع S3 موقّع إلى MinIO، فك HEIC/HEVC ومعالجة بثلاثة أحجام WebP، blurhash وpHash ومشتقات بلا EXIF | تحقق API من JPEG وPNG وWebP وملف HEIC فعلي مع GPS اصطناعي. تحقّق من رفض التالف والكبير، وخصوصية الأصول، ومحو EXIF، وحجب الصورة الملغاة. نجح رفع JPEG وHEIC من Chrome ومعاينتهما ونشرهما بعد الاعتماد. |
| T04 | أحداث نشر وتحديث وإخفاء داخل المعاملة، Relay مستقل للعقارات مع حد إصدار دائم | نجحت عينات العقد واختبار إعادة أحداث قديمة بعد الإخفاء. نجحت اختبارات رجوع OTP ضمن حزمة API. |
| T05 | قفل المراجعة والقبول والرفض وطلب التغيير، وتعليق الظهور وسحب الصور للمراجعين | تحقق API من سبب القرار وقفل المراجع، ونتج قرار اعتماد واحد عن طلبين متزامنين. عند فشل آخر تحقق قبل الاعتماد بقيت النسخة قيد المراجعة وبقي القفل صالحًا. |
| T06 | تشغيل الصيانة دوريًا وتنفيذ لمرة واحدة، وانتهاء فوري في القراءة وتنظيف سجلات قديمة | تحقق API ببيانات مؤرّخة اصطناعيًا من اختفاء الإعلان وصوره قبل الصيانة ومن تكرار الصيانة بأمان. |
| T07 | لوحة المعلن ومعالج من سبع خطوات ومعاينة وترتيب الصور وصفحة تفاصيل أولية | نجح Chrome في الحفظ والاستئناف والترتيب، وتحديد الحقل الناقص، والتحويل إلى الرابط الأساسي. تظهر المعاينة للمعلن بينما ترد صفحة الزائر بـ `404` قبل الاعتماد وبـ `410` بعد توقف إعلان سبق اعتماده. |
| T08 | إنشاء، إرسال، اعتماد ومشاهدة عامة | نجح الاختبار الحقيقي عبر Next.js وAPI وPostgreSQL وMinIO محليًا. |

نجحت محليًا فحوصات العقد والتدقيق والأنواع وحدود الوحدات والبناء، إلى جانب 18 اختبار API و3 اختبارات تحقق واختبار الهجرة من قاعدة جديدة وإعادة تشغيلها و6 اختبارات Chrome. تشمل نتائج المتصفح تسجيل الحساب وOTP وترقية المعلن وOAuth بمحاكاة موفّر الاختبار.

## حدود التسليم

- شُغلت فحوصات المشروع على Node `26.14.0` المتاح محليًا. يطلب المستودع `26.15.x`.
- اختُبر مسار التخزين على MinIO محليًا، بما فيه HEIC/HEVC الاصطناعي الموجود في `apps/api/test-support/property-hevc.heic`. يؤجّل تجهيز R2 وCDN والتحقق على الخدمة المستضافة إلى مرحلة النشر.
- الروابط العامة تمر بفحص صلاحية على كل طلب وتستخدم `no-store`. صورتا المسودة والإعلان المخفي تستجيبان بـ `404`. تحافظ المعاينة الخاصة على صلاحيات المالك والمراجع.
- تعيد صفحة التفاصيل `410` مع رسالة الحالة للعرض المباع والمؤجّر والمنتهي والمسحوب. تبقى الخرائط وSEO الموسع ضمن استكمال الويب العام.
- يحتفظ التعديل بالغرض والفئة المختارين عند إنشاء الإعلان. يعتمد النشر على المراجع. النشر الفوري للموثوقين ضمن المرحلة 7.
