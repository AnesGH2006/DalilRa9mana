---
name: new-page
description: Scaffold a new page following project conventions (route + nav + permissions)
argument-hint: "<page-name> <route>"
allowed-tools:
  - read
  - grep
  - glob
  - edit
  - exec
---

أنشئ صفحة جديدة في المشروع باتباع الأنماط الموجودة بالضبط:

1. اقرأ `client/src/App.tsx` — لاحظ كيف تُسجَّل الـroutes والـnav sections
   وكيف يُبنى `HomeRouter`.
2. اقرأ `shared/member-permissions.ts` — الصفحات الجديدة تحتاج صلاحية
   مرتبطة بدور العضو (teacher/supervisor/counselor/parent) أو للمدير فقط.
3. اقرأ صفحة مشابهة موجودة (مثلاً `announcements.tsx` أو
   `staff-attendance.tsx`) وقلّد: استيرادات framer-motion، بطاقات
   `rounded-2xl`، دعم `dark:` classes، Toast للأخطاء، fetch بـ
   `credentials: "include"` و`${import.meta.env.BASE_URL}api/...`.
4. أنشئ `client/src/pages/<name>.tsx`.
5. سجّل الـroute في `App.tsx` + أضف عنصر nav في القسم المناسب
   (تخطيط / نتائج / حياة مدرسية / إعدادات).
6. إذا الصفحة تحفظ بيانات: أنشئ/حدّث جدولاً في `shared/schema.ts` +
   أضف auto-migration `ALTER TABLE/CREATE TABLE IF NOT EXISTS` في
   `server/index.ts` + أنشئ route في `server/routes/` وسجّله.
7. **تذكير حرج**: إذا أضفت حقل للمستخدم في session، أضفه في
   `GetCurrentAuthUserResponse` في `shared/schemas.ts` وإلا صفحة بيضاء.
8. شغّل `/verify` بعد الانتهاء.
