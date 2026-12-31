# إعداد Cloudflare Worker الخاص (خيار أ — مجاني \$0/شهر)

هذا المجلد يتيح لك تشغيل **التنبيهات المخصصة (6)** و**تحذيرات الأحداث (8)** و**الملخص الصباحي (9)** على تيليجرام والتطبيق مغلق، **بدون رفع محفظتك أو أي مفاتيح سرية على GitHub**.

## لماذا هذه الطريقة آمنة؟
- بيانات صفقاتك وقواعد التنبيه تُحفظ فقط في **KV خاص بحسابك على Cloudflare**.
- أي اتصال بين التطبيق والـ Worker محمي بمفتاح سري شخصي (`AUTH_TOKEN`) محفوظ في متصفحك فقط (ولا يُصدَّر حتى في ملف النسخة الاحتياطية).
- التطبيق يستدعي `POST /sync` فقط عند ضغطك على زر **«مزامنة القواعد الآن»**.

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
   - اضغط **«حفظ الإعدادات محلياً»** ثم **«مزامنة القواعد الآن»**.
3. اضغط **«اختبار الاتصال /status»** للتأكد من عدد التنبيهات والصفقات المتزامنة.

### 6. اختبار فوري لإرسال تيليجرام (اختياري)
```bash
curl -X POST https://egx-private-alerts.<your-subdomain>.workers.dev/run-morning \
  -H "Authorization: Bearer YOUR_AUTH_TOKEN"

curl -X POST https://egx-private-alerts.<your-subdomain>.workers.dev/run-alerts \
  -H "Authorization: Bearer YOUR_AUTH_TOKEN"
```

## ملاحظات مهمة
- الباقة المجانية في Cloudflare تسمح بـ **100,000 طلب يومياً** — استخدامنا اليومي أقل من **30 طلب/يوم**.
- الأسعار من TradingView قد تكون متأخرة (ليست بثاً لحظياً بالثانية)، والتنبيهات توضح ذلك صراحة.
- يمكنك تغيير وقت الملخص الصباحي أو تكرار الفحص في `wrangler.toml` (توقيت UTC — القاهرة شتاءً `UTC+2` وصيفاً `UTC+3`).
