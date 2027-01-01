# إعداد Cloudflare Worker الخاص (خيار أ — مجاني \$0/شهر)

هذا المجلد يتيح لك تشغيل **التنبيهات المخصصة (6)** و**تحذيرات الأحداث (8)** و**الملخص الصباحي (9)** على تيليجرام والتطبيق مغلق، **بدون رفع محفظتك أو أي مفاتيح سرية على GitHub**.

## لماذا هذه الطريقة آمنة؟
- بيانات صفقاتك وقواعد التنبيه تُحفظ فقط في **KV خاص بحسابك على Cloudflare**.
- أي اتصال بين التطبيق والـ Worker محمي بمفتاح سري شخصي (`AUTH_TOKEN`) محفوظ في متصفحك فقط (ولا يُصدَّر حتى في ملف النسخة الاحتياطية).
- التطبيق يزامن قواعدك تلقائياً عبر `POST /sync` بعد حفظ الإعدادات وبعد كل شراء أو بيع أو تعديل أو حذف، مع توفر زر **«مزامنة القواعد الآن»** للمزامنة اليدوية الفورية عند الحاجة.

## خطوات التثبيت (5 دقائق — مرة واحدة)

### 1. تثبيت Wrangler وتسجيل الدخول بحساب Cloudflare مجاني
```bash
npm install -g wrangler
wrangler login
```

### 2. إنشاء مساحة KV مجانية
```bash
cd worker
wrangler kv namespace create EGX_KV
```
انسخ الـ `id` الذي سيظهر لك وضعه في `worker/wrangler.toml` مكان `REPLACE_WITH_YOUR_KV_NAMESPACE_ID`.

### 3. ضبط الأسرار (Secrets) — تُخزَّن مشفّرة لدى Cloudflare فقط
```bash
wrangler secret put AUTH_TOKEN          # اختر كلمة مرور طويلة وعشوائية لك وحدك
wrangler secret put TELEGRAM_BOT_TOKEN  # توكن البوت من @BotFather
wrangler secret put TELEGRAM_CHAT_ID    # رقم الشات الخاص بك
```

### 4. النشر
```bash
wrangler deploy
```
سيطبع لك رابطاً مثل:
`https://egx-private-alerts.<your-subdomain>.workers.dev`

### 5. الربط داخل تطبيق EGX Phoenix
1. افتح تبويب **«الأدوات»** في التطبيق.
2. في قسم **«مزامنة التنبيهات والملخص الصباحي مع Cloudflare Worker الخاص بك»**:
   - الصق رابط الـ Worker.
   - الصق نفس الـ `AUTH_TOKEN`.
   - اضغط **«حفظ الإعدادات محلياً»** (ستتم المزامنة التلقائية فوراً، وبعدها بعد كل شراء أو بيع أو تعديل أو حذف مع إعادة محاولة تلقائية وشريط واضح لحالة آخر مزامنة).
3. اضغط **«اختبار الاتصال /status»** للتأكد من عدد التنبيهات والصفقات وحالة مصدر الأسعار.

### 6. اختبار فوري للـ Worker وإرسال رسالة تيليجرام حقيقية
```bash
# 1) فحص الحالة
curl -s https://egx-private-alerts.<your-subdomain>.workers.dev/status \
  -H "Authorization: Bearer YOUR_AUTH_TOKEN"

# 2) اختبار إرسال الملخص الصباحي الحقيقي على تيليجرام
curl -s -X POST https://egx-private-alerts.<your-subdomain>.workers.dev/run-morning \
  -H "Authorization: Bearer YOUR_AUTH_TOKEN"

# 3) اختبار فحص التنبيهات والوقف الآن
curl -s -X POST https://egx-private-alerts.<your-subdomain>.workers.dev/run-alerts \
  -H "Authorization: Bearer YOUR_AUTH_TOKEN"
```

## ملاحظات مهمة
- **الباقة المجانية في Cloudflare:** تسمح بـ **100,000 طلب/يوم** و**1,000 كتابة KV/يوم**. الفحص كل **5 دقائق** أثناء الجلسة (`10:00–14:45` القاهرة) يستهلك ~57 تشغيلاً/يوم (~60 كتابة KV كحد أقصى — أقل من 6% من الحد المجاني).
- **التوقيت الصيفي والشتوي:** `wrangler.toml` يغطي اتحاد الصيف (`UTC+3`) والشتاء (`UTC+2`)، والـ Worker يقرر وقت الملخص الصباحي والجلسة بتوقيت `Africa/Cairo` تلقائياً.
- **الإجازات المشتركة:** الـ Worker يقرأ `data/egx_holidays.json` المشترك مع التطبيق ويمنع الإرسال في أيام الإجازات، ويحذرك قبل انتهاء صلاحية القائمة.
- **تأخر الأسعار:** أسعار TradingView للبورصة المصرية متأخرة ~15 دقيقة (`delayed_streaming_900`) وليست بثاً لحظياً بالثانية.

