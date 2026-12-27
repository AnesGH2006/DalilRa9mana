# Dalil Ra9mana — دليل العمل على المشروع

منصة إدارة مدارس جزائرية (SaaS): React + TypeScript + Tailwind + Vite (client)،
Node.js/Express + Drizzle ORM/PostgreSQL (server)، Wouter للراوتنق، Framer Motion للحركات.

## أوامر أساسية

- `npm run dev` — تشغيل كامل (سيرفر + عميل)
- `npm run build` — بناء production (client vite + server esbuild → `dist/`)
- `npm run typecheck` — فحص الأنواع (`tsc --noEmit`)
- `npm run db:push` — دفع تعديلات `shared/schema.ts` لقاعدة البيانات

البناء يأخذ 2–7 دقائق — شغّله في الخلفية (`timeout: 0`) وراقب الإخراج.

## سير العمل المتفق عليه

- بعد كل تعديل: `npm run build` للتأكد، ثم `git add -A && git commit && git push` على `master`
  (الريبو: `github.com/AnesGH2006/DalilRa9mana`).
- الرد على المستخدم **بالعربية** (الدارجة الجزائرية مقبولة).
- الـcommit message بالإنجليزية، مع سطر `Generated with Devin` و`Co-Authored-By`.

## أنماط مهمة في الكود

- **Auto-migrations**: أي عمود/جدول جديد في `shared/schema.ts` لازم يُضاف أيضاً كـ
  `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` في `server/index.ts` (دالة probeDb)
  عشان Render ينشئه تلقائياً بدون تدخل.
- **⚠️ فخ معروف**: أي حقل جديد يُضاف لمستخدم الـsession لازم يُضاف أيضاً في
  `GetCurrentAuthUserResponse` داخل `shared/schemas.ts` — وإلا `/api/auth/user`
  يرجع 500 وصفحة بيضاء.
- **الأدوار**: `users.role` (admin/owner) + `memberContext` (teacher/supervisor/
  counselor/parent) — الصلاحيات معرّفة في `shared/member-permissions.ts`.
- **الخطط**: free / basic / pro / institution + staff / parent — الحالة من
  `/api/payments/me`. الميزات المدفوعة تُفحص بـ`paymentInfo.active`.
- **عزل المدارس (tenant isolation)**: أي استعلام على جداول المدرسة استخدم
  `tenantId(req)` من `server/lib/tenant.js` — أبداً `req.user.id` مباشرة
  (يكسر حسابات الأعضاء teacher/parent). IDOR: أي lookup بـ`:id` لازم
  يتحقق `userId = tenantId(req)` في الـWHERE.
- **OCR**: `server/services/ocrService.ts` — Gemini/Groq vision + إعادة محاولة
  بصورة محسّنة. التقديرات التلقائية عبر `suggestAppreciation()`.
- **i18n**: النصوص في `client/src/i18n.ts` — الواجهة ثنائية (عربي/فرنسي).
- **التصميم**: بطاقات `rounded-2xl`، تدرجات لونية، framer-motion دخول متحرك،
  دعم dark mode عبر `dark:` classes.

## النشر

- Render: الدومين الجديد `dalilra9mana.onrender.com` — القديم
  `rafikra9mana.onrender.com` يحوّل 301 تلقائياً (middleware في `server/app.ts`).
- الجداول تُنشأ تلقائياً عند أول تشغيل — لا حاجة لخطوات يدوية.
