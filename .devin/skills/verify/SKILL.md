---
name: verify
description: Quick typecheck + build verification without committing
allowed-tools:
  - exec
  - read
---

تحقق من سلامة الكود بدون commit:

1. `npm run typecheck` — يجب أن يمر بدون أخطاء. أصلح أي خطأ TypeScript.
2. `npm run build` — انتظر اكتماله وأكد exit code 0.
3. إذا كلشي تمام: أخبر المستخدم «التحقق نجح» باختصار.
4. إذا فشل: اذكر الملف والسطر والسبب، واقترح الإصلاح — لا تصلّح تلقائياً
   إلا إذا كان خطأً بسيطاً وواضحاً.
