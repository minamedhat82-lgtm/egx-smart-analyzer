# EGX Smart Analyzer | محلل البورصة المصرية الذكي

تطبيق موبايل (**PWA + Android APK**) لتحليل سوق الأسهم المصرية (**EGX30 + EGX70 + EGX33 Shariah**) أساسي وفني مع حساب حجم الصفقة ورسوم **Thndr مصر** الرسمية، وتحديث تلقائي يومياً بعد إغلاق الجلسة (**الأحد – الخميس، 2:30 ظهراً بتوقيت القاهرة**) مع **تقرير يومي على تيليجرام**.

## التثبيت على الموبايل

### 1) تطبيق PWA (أندرويد وآيفون — بدون متجر)
1. افتح رابط **GitHub Pages** الخاص بالمشروع من متصفح الموبايل.
2. **أندرويد (Chrome):** اضغط زر **«📲 تثبيت التطبيق»** أو من القائمة اختر *Add to Home Screen / Install App*.
3. **آيفون (Safari):** اضغط أيقونة المشاركة ⬆️ ثم **Add to Home Screen**.

### 2) ملف APK (أندرويد)
- ادخل على صفحة **Releases** في GitHub وحمّل ملف `EGX-Analyzer.apk` من إصدار `latest-apk`.
- التطبيق يسحب أحدث بيانات وتقرير اليوم تلقائياً من رابط GitHub Pages كلما فتحته!

## تفعيل إشعارات تيليجرام اليومية (مجاني 100%)
1. افتح تيليجرام وابحث عن `@BotFather` واكتب `/newbot` ثم اتبع الخطوات لتحصل على **Bot Token**.
2. ابحث عن `@userinfobot` أو أرسل رسالة للبوت الجديد ثم افتح `https://api.telegram.org/bot<TOKEN>/getUpdates` للحصول على **Chat ID**.
3. من إعدادات المستودع على GitHub: **Settings → Secrets and variables → Actions → New repository secret**:
   - `TELEGRAM_BOT_TOKEN`
   - `TELEGRAM_CHAT_ID`

## التشغيل اليدوي محلياً
```bash
python3 scripts/update_egx_data.py --out-dir /tmp/egx_out --data-dir data --embed index.html
python3 scripts/daily_report.py --dry-run
```

> **تنبيه:** هذه الأداة تحليلية تعليمية لدعم القرار وليست توصية استثمارية مرخصة.
