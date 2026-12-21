import { useState, useEffect, useCallback } from "react";
import { Link } from "wouter";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import {
  CheckCircle2, Circle, Sparkles, Megaphone, Users, BarChart3,
  MessageCircle, Printer, FileText, Loader2, X, GraduationCap, Crown, Zap,
} from "lucide-react";

const BASE = import.meta.env.BASE_URL;
const SEEN_KEY = "dalil.onboarding_v1";

interface SchoolStats { totalStudents?: number; byLevel?: unknown[]; topAbsent?: unknown[] }
interface Announce { id: string; title: string; content: string; audience: string; pinned: boolean; createdAt: string }

const STEPS = [
  { key: "school", label: "أكمل بيانات مؤسستك", href: "/settings", icon: GraduationCap },
  { key: "students", label: "أضف التلاميذ أو استوردهم", href: "/import", icon: Users },
  { key: "results", label: "سجّل الدرجات الأولى", href: "/results", icon: BarChart3 },
  { key: "announce", label: "انشر أول إعلان", href: "/announcements", icon: Megaphone },
  { key: "notify", label: "جرّب إرسال إشعار لولي", href: "/whatsapp", icon: MessageCircle },
];

export function DashboardExtras({ stats, school }: { stats: SchoolStats | null; school: { nom?: string; annee?: string } | null }) {
  const { toast } = useToast();
  const [announcements, setAnnouncements] = useState<Announce[]>([]);
  const [seeding, setSeeding] = useState(false);
  const [dismissed, setDismissed] = useState(() => localStorage.getItem(SEEN_KEY) === "done");
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [paymentInfo, setPaymentInfo] = useState<{ active?: boolean; plan?: string; role?: string; trialAvailable?: boolean } | null>(null);

  useEffect(() => {
    fetch(`${BASE}api/payments/me`, { credentials: "include" })
      .then(r => (r.ok ? r.json() : null))
      .then(setPaymentInfo)
      .catch(() => {});
  }, []);

  const fetchAnnouncements = useCallback(async () => {
    try {
      const res = await fetch(`${BASE}api/announcements?limit=3`, { credentials: "include" });
      if (res.ok) setAnnouncements(await res.json());
    } catch { /* silent */ }
  }, []);

  useEffect(() => { fetchAnnouncements(); }, [fetchAnnouncements]);

  // compute which steps are done
  useEffect(() => {
    const d: Record<string, boolean> = {
      school: !!(school?.nom && school?.annee),
      students: (stats?.totalStudents ?? 0) > 0,
      results: (stats?.totalStudents ?? 0) > 0 && (stats as { avgOverall?: number | null })?.avgOverall != null,
      announce: announcements.length > 0,
      notify: true, // can't verify; treat as always available
    };
    setDone(d);
  }, [stats, school, announcements]);

  const completedCount = STEPS.filter(s => done[s.key]).length;
  const allDone = completedCount === STEPS.length;

  const dismissChecklist = () => { setDismissed(true); localStorage.setItem(SEEN_KEY, "done"); };

  const seedDemo = async () => {
    setSeeding(true);
    try {
      const res = await fetch(`${BASE}api/demo/seed`, { method: "POST", credentials: "include" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "فشل");
      toast({ title: `تم تحميل البيانات التجريبية: ${data.students} تلميذاً، ${data.grades} درجة` });
      window.location.reload();
    } catch (e) {
      toast({ title: e instanceof Error ? e.message : "فشل", variant: "destructive" });
    } finally { setSeeding(false); }
  };

  if (dismissed && !allDone) return null;

  return (
    <div className="space-y-4">
      {/* Onboarding checklist — only while incomplete */}
      {!allDone && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border border-amber-200 bg-gradient-to-l from-amber-50 to-orange-50 p-5 relative">
          <button onClick={dismissChecklist} className="absolute top-3 left-3 text-amber-400 hover:text-amber-600">
            <X className="w-4 h-4" />
          </button>
          <div className="flex items-center justify-between mb-3">
            <h3 className="font-bold text-amber-800 flex items-center gap-2">
              <Sparkles className="w-5 h-5" /> ابدأ رحلتك — {completedCount}/{STEPS.length}
            </h3>
            <div className="w-32 h-2 rounded-full bg-amber-100 overflow-hidden">
              <div className="h-full bg-amber-500 transition-all" style={{ width: `${(completedCount / STEPS.length) * 100}%` }} />
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {STEPS.map(s => (
              <Link key={s.key} href={s.href}
                className={`flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition ${
                  done[s.key] ? "bg-emerald-100 text-emerald-700" : "bg-white/70 text-amber-800 hover:bg-white"
                }`}>
                {done[s.key] ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <Circle className="w-4 h-4 shrink-0" />}
                <span className="truncate">{s.label}</span>
              </Link>
            ))}
          </div>
          {(stats?.totalStudents ?? 0) === 0 && (
            <div className="mt-3 flex items-center gap-3 rounded-xl bg-white/70 px-4 py-3">
              <p className="text-sm text-amber-800 flex-1">لا تملك بيانات؟ حمّل بيانات تجريبية لتستكشف المنصة فوراً.</p>
              <Button size="sm" onClick={seedDemo} disabled={seeding} className="bg-amber-600 hover:bg-amber-700 gap-1.5">
                {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                بيانات تجريبية
              </Button>
            </div>
          )}
        </motion.div>
      )}

      {/* Upgrade plan card — only for inactive/free plans */}
      {paymentInfo && !paymentInfo.active && paymentInfo.role !== "admin" && paymentInfo.role !== "parent" && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl bg-gradient-to-l from-violet-50 to-indigo-50 dark:from-violet-950/30 dark:to-indigo-950/30 border border-violet-200/60 dark:border-violet-800/50 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div className="flex-1">
              <h3 className="font-bold text-violet-800 dark:text-violet-300 flex items-center gap-2 mb-1">
                <Crown className="w-5 h-5" /> طوّر باقتك وافتح الميزات الكاملة
              </h3>
              <p className="text-sm text-violet-700/80 dark:text-violet-400/80 leading-6">
                أنت حالياً على الباقة المجانية.
                {paymentInfo.trialAvailable
                  ? " جرّب باقة أساسي أو Pro مجاناً لمدة 15 يوماً، أو اشترك مباشرة عبر CCP/Chargily."
                  : " اشترك في باقة أساسي أو Pro عبر CCP/Chargily لفتح OCR، الإعلانات، الحضور، والتقارير المتقدمة."}
              </p>
            </div>
            <div className="flex gap-2 shrink-0">
              {paymentInfo.trialAvailable && (
                <Link href="/subscription">
                  <Button size="sm" className="bg-gradient-to-r from-emerald-500 to-teal-600 hover:from-emerald-600 hover:to-teal-700 text-white border-0 gap-1.5">
                    <Zap className="w-3.5 h-3.5" /> جرّب مجاناً 15 يوم
                  </Button>
                </Link>
              )}
              <Link href="/subscription">
                <Button size="sm" variant={paymentInfo.trialAvailable ? "outline" : "default"}
                  className={paymentInfo.trialAvailable ? "gap-1.5" : "bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-700 hover:to-indigo-700 text-white border-0 gap-1.5"}>
                  <Crown className="w-3.5 h-3.5" /> طوّر الباقة
                </Button>
              </Link>
            </div>
          </div>
        </motion.div>
      )}

      {/* Latest announcements */}
      {announcements.length > 0 && (
        <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl border bg-white p-4">
          <div className="flex items-center justify-between mb-2">
            <h3 className="font-bold text-slate-800 flex items-center gap-2"><Megaphone className="w-4 h-4 text-blue-500" /> آخر الإعلانات</h3>
            <Link href="/announcements" className="text-xs text-blue-600 hover:underline">عرض الكل</Link>
          </div>
          <div className="space-y-1.5">
            {announcements.map(a => (
              <div key={a.id} className="flex items-start gap-2 text-sm">
                {a.pinned && <span className="text-amber-500">📌</span>}
                <span className="font-medium text-slate-700 truncate">{a.title}</span>
              </div>
            ))}
          </div>
        </motion.div>
      )}

      {/* Quick print/report shortcuts */}
      <div className="flex flex-wrap gap-2">
        <Link href="/student-card" className="hidden" />{/* placeholder — card needs id */}
        <Link href="/weekly-report">
          <Button variant="outline" size="sm" className="gap-1.5"><FileText className="w-3.5 h-3.5" /> التقرير الأسبوعي</Button>
        </Link>
        <Link href="/staff-attendance">
          <Button variant="outline" size="sm" className="gap-1.5"><Users className="w-3.5 h-3.5" /> حضور الطاقم</Button>
        </Link>
      </div>
    </div>
  );
}
