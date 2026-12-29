# Khafagy Tools — تسجيل دخول حقيقي واشتراكات

## التشغيل
1. اعمل مشروع في Google Cloud Console وفعّل OAuth، وخد Client ID وSecret.
2. ضيف Redirect URI: `https://YOUR-DOMAIN/auth/google/callback`
3. شغّل السيرفر على أي استضافة (Railway / Render / VPS):
   `GOOGLE_CLIENT_ID=... GOOGLE_CLIENT_SECRET=... BASE_URL=https://YOUR-DOMAIN JWT_SECRET=سر-طويل node server.js`
4. لرسائل SMS الحقيقية ضيف حساب Twilio: `TWILIO_SID TWILIO_TOKEN TWILIO_FROM`.
5. في البلاجن حط رابط السيرفر في خانة «رابط سيرفر تسجيل الدخول».

## الاشتراكات
كل مستخدم عنده `plan`: free أو pro في users.json. البلاجن بيقرأ الخطة من `/me`
ويقدر يقفل المميزات المدفوعة على free. الدفع يتربط بعدين بـ Stripe أو Paymob
ويحدّث الخطة تلقائيًا عند نجاح الدفع.
