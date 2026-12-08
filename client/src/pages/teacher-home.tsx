import { useState, useEffect } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { useAuth } from "@/hooks/use-auth";
import { Card, CardContent } from "@/components/ui/card";
import {
  Users, ClipboardList, CalendarOff, Upload, BookOpen, Calendar,
  BarChart3, FileText, GraduationCap, Megaphone, ArrowLeft, School,
} from "lucide-react";
import { STAFF_PERMISSION_LABELS, appPathForPermission, type StaffPermission } from "@shared/member-permissions";

const BASE = import.meta.env.BASE_URL;

const PERMISSION_META: Record<StaffPermission, { icon: typeof Users; desc: string; gradient: string }> = {
  dashboard: { icon: School, desc: "نظرة عامة على يومك وأقسامك", gradient: "from-blue-500 to-indigo-600" },
  students: { icon: Users, desc: "عرض التلاميذ والبحث عنهم", gradient: "from-cyan-500 to-blue-600" },
  results: { icon: ClipboardList, desc: "الدرجات والمعدلات ونتائج الأقسام", gradient: "from-violet-500 to-purple-600" },
  absences: { icon: CalendarOff, desc: "تسجيل ومتابعة غيابات التلاميذ", gradient: "from-red-500 to-rose-600" },
  yearend: { icon: GraduationCap, desc: "قوائم الناجحين والراسبين والمستدركين", gradient: "from-emerald-500 to-green-600" },
  orientation: { icon: GraduationCap, desc: "التوجيه والمجالس والنتائج", gradient: "from-amber-500 to-orange-600" },
  analytics: { icon: BarChart3, desc: "إحصائيات وتحليلات المؤسسة", gradient: "from-teal-500 to-cyan-600" },
  reports: { icon: FileText, desc: "التقارير القابلة للطباعة والتحميل", gradient: "from-slate-500 to-slate-600" },
  imports: { icon: Upload, desc: "استيراد Excel وOCR للدرجات والغيابات", gradient: "from-fuchsia-500 to-pink-600" },
  planning: { icon: Calendar, desc: "الجداول وتخطيط الأقسام والامتحانات", gradient: "from-indigo-500 to-blue-600" },
  pedagogy: { icon: BookOpen, desc: "المركز التربوي وخطط الدروس", gradient: "from-emerald-500 to-teal-600" },
};

export default function TeacherHome() {
  const { user } = useAuth();
  const ctx = user?.memberContext;
  const permissions = ctx?.permissions ?? [];
  const assignedClasses = ctx?.assignedClasses ?? [];

  const featureCards = permissions
    .filter(p => p !== "dashboard")
    .map(p => ({ permission: p, ...PERMISSION_META[p], href: appPathForPermission(p) }));

  return (
    <div className="p-4 md:p-6 space-y-6 max-w-5xl mx-auto">
      {/* Welcome header */}
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}
        className="rounded-2xl bg-gradient-to-l from-blue-600 to-indigo-700 text-white p-6">
        <h1 className="text-2xl font-black">مرحباً {ctx?.name ?? user?.firstName ?? ""} 👋</h1>
        <p className="text-blue-100 text-sm mt-1">هذه هي المهام المتاحة لك في المنصة — اختر ما تريد</p>
        {assignedClasses.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {assignedClasses.map(c => (
              <span key={c} className="px-3 py-1 rounded-full bg-white/20 text-xs font-bold">قسم {c}</span>
            ))}
          </div>
        )}
      </motion.div>

      {/* Features grid */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {featureCards.map((f, i) => {
          const Icon = f.icon;
          return (
            <motion.div key={f.permission}
              initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}>
              <Link href={f.href}>
                <Card className="h-full hover:shadow-lg transition-shadow cursor-pointer border-0">
                  <CardContent className="p-5">
                    <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${f.gradient} flex items-center justify-center mb-3`}>
                      <Icon className="w-5 h-5 text-white" />
                    </div>
                    <h3 className="font-bold text-slate-800 mb-1">{STAFF_PERMISSION_LABELS[f.permission]}</h3>
                    <p className="text-xs text-muted-foreground leading-5">{f.desc}</p>
                    <span className="inline-flex items-center gap-1 text-xs text-blue-600 font-medium mt-3">
                      فتح <ArrowLeft className="w-3 h-3" />
                    </span>
                  </CardContent>
                </Card>
              </Link>
            </motion.div>
          );
        })}
      </div>

      {featureCards.length === 0 && (
        <Card><CardContent className="p-8 text-center text-muted-foreground">
          لم تُسند إليك أي صلاحيات بعد — تواصل مع مدير مؤسستك
        </CardContent></Card>
      )}

      {/* Announcements */}
      <AnnouncementsWidget />
    </div>
  );
}

function AnnouncementsWidget() {
  const [items, setItems] = useState<{ id: string; title: string; content: string; pinned: boolean }[]>([]);
  useEffect(() => {
    fetch(`${BASE}api/announcements?limit=5`, { credentials: "include" })
      .then(r => r.ok ? r.json() : [])
      .then(setItems).catch(() => {});
  }, []);
  if (!items.length) return null;
  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }}>
      <Card className="border-0">
        <CardContent className="p-5">
          <h3 className="font-bold text-slate-800 flex items-center gap-2 mb-3">
            <Megaphone className="w-4 h-4 text-amber-500" /> إعلانات المؤسسة
          </h3>
          <div className="space-y-2">
            {items.map(a => (
              <div key={a.id} className="flex items-start gap-2 text-sm">
                {a.pinned && <span className="text-amber-500">📌</span>}
                <div>
                  <p className="font-medium text-slate-700">{a.title}</p>
                  <p className="text-xs text-muted-foreground line-clamp-2">{a.content}</p>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
    </motion.div>
  );
}
