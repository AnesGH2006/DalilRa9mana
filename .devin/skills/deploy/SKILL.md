---
name: deploy
description: Build, commit, and push all changes to master
argument-hint: "[commit message]"
allowed-tools:
  - exec
  - read
  - grep
  - glob
---

انشر آخر التعديلات على `master`:

1. شغّل `npm run build` في جذر المشروع وانتظر اكتماله (قد يأخذ 2–7 دقائق —
   استخدم timeout طويل أو شغّله بالخلفية وراقب الإخراج).
2. إذا فشل البناء: اقرأ الخطأ، أصلحه، وأعد البناء. لا تكمل بـcommit فاشل.
3. راجع `git status` و`git diff` سريعاً — تأكد أنه لا توجد أسرار أو ملفات
   غير مرغوبة (مثل `.env`, `node_modules`, `dist/`).
4. اكتب commit message مختصر بالإنجليزية يركّز على «لماذا» لا «ماذا».
5. نفّذ:
   ```
   git add -A
   git commit -m "<message>\n\nGenerated with [Devin](https://devin.ai)\n\nCo-Authored-By: Devin <158243242+devin-ai-integration[bot]@users.noreply.github.com>"
   git push
   ```
6. إذا فشل الـpush بخطأ صلاحيات (403 / idkghalem-lab): أخبر المستخدم أن
   Git Credential Manager مسجّل بحساب خاطئ ويحتاج إعادة تسجيل دخول
   بحساب AnesGH2006 — لا تحاول تجاوزها.
7. أخبر المستخدم بالـcommit hash ورابط النشر.
