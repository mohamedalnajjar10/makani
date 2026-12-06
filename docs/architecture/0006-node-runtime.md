# إصدار Node للتأسيس

اعتمد الاختبار المحلي Node 26.14.0 عبر نسخة معزولة على جهاز Windows. نجح بناء تطبيقي Next.js وطلب HTTP لمسار الصحة، وتطبيق هجرة Drizzle على PostgreSQL 18 مع PostGIS، وقراءة مهمة BullMQ من Valkey، وترميز صورة WebP وفكها، وتوليد بصمة Argon2 والتحقق منها.

نجح تصدير حزمة Android مع Expo SDK 58. استخدم اختبار التصدير عاملَي Metro على Windows بعد توقف المحاولة بعدد العمال الافتراضي عن إحراز تقدم.

تحقّقنا أيضاً من فتح شاشة مكاني في Expo Go على محاكي Android API 35 ومن ظهور النص العربي في الواجهة.

تتبع إعدادات EAS إصدار Node نفسه. نجح [بناء Android باستخدام ملف التعريف `preview` على EAS](https://expo.dev/accounts/mohamedalnajjar10s-team/projects/makani/builds/1a73c3c9-21c2-4bdd-89c2-a8519f07d1fa). فتحنا ملف APK الناتج على محاكي Android API 35 وتحققنا من ظهور شاشة «مكاني».

يستخدم تطبيق الموبايل React وReact DOM بالإصدار `19.3.0` وفق إصدار Expo SDK المثبّت. يشغّل فحص Foundation أمر `expo install --check` قبل تصدير حزمة Android للتحقق من توافق الاعتماديات.
