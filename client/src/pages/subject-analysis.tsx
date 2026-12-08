import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { BarChart3, TrendingDown, TrendingUp, Users, Target } from "lucide-react";
import { SCHOOL_LEVELS } from "@/lib/deployment";

const BASE = import.meta.env.BASE_URL;

interface Analysis {
  distribution: { label: string; count: number }[];
  classes: { key: string; total: number; pass: number; avg: number; rate: number }[];
  weakest: { id: string; name: string; niveau: string; classe: string; avg: number }[];
  strongest: { id: string; name: string; niveau: string; classe: string; avg: number }[];
  overall: number | null;
}

const DIST_COLORS = ["bg-emerald-500", "bg-green-400", "bg-teal-400", "bg-amber-400", "bg-red-500"];

export default function SubjectAnalysisPage() {
  const [subjects, setSubjects] = useState<{ subject: string; arLabel: string }[]>([]);
  const [subject, setSubject] = useState("");
  const [annee, setAnnee] = useState("2026-2027");
  const [trimestre, setTrimestre] = useState("");
  const [data, setData] = useState<Analysis | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetch(`${BASE}api/school`, { credentials: "include" }).then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.annee) setAnnee(d.annee); });
    fetch(`${BASE}api/results/subjects?annee=${annee}`, { credentials: "include" })
      .then(r => r.ok ? r.json() : [])
      .then(rows => setSubjects(rows.map((r: { subject: string; arLabel: string }) => ({ subject: r.subject, arLabel: r.arLabel }))));
  }, []);

  const fetchAnalysis = useCallback(async () => {
    if (!subject) return;
    setLoading(true);
    try {
      const p = new URLSearchParams({ subject, annee });
      if (trimestre) p.set("trimestre", trimestre);
      const res = await fetch(`${BASE}api/subject-analysis?${p}`, { credentials: "include" });
      if (res.ok) setData(await res.json());
    } finally { setLoading(false); }
  }, [subject, annee, trimestre]);

  useEffect(() => { fetchAnalysis(); }, [fetchAnalysis]);

  const distMax = data ? Math.max(...data.distribution.map(d => d.count), 1) : 1;

  return (
    <div className="p-6 space-y-6 max-w-6xl mx-auto" dir="rtl">
      <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-2xl font-black flex items-center gap-2"><BarChart3 className="w-7 h-7 text-violet-500" /> تحليل نتائج المادة</h1>
        <p className="text-sm text-muted-foreground mt-1">تحليل معمّق لمادة واحدة: التوزيع، الأقسام، أضعف وأقوى التلاميذ</p>
      </motion.div>

      {/* Filters */}
      <div className="flex flex-wrap gap-3">
        <Select value={subject} onValueChange={setSubject}>
          <SelectTrigger className="w-56"><SelectValue placeholder="اختر المادة" /></SelectTrigger>
          <SelectContent>
            {subjects.map(s => <SelectItem key={s.subject} value={s.subject}>{s.arLabel}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={trimestre} onValueChange={setTrimestre}>
          <SelectTrigger className="w-40"><SelectValue placeholder="كل الفصول" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="">كل الفصول</SelectItem>
            <SelectItem value="1">الفصل الأول</SelectItem>
            <SelectItem value="2">الفصل الثاني</SelectItem>
            <SelectItem value="3">الفصل الثالث</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {!subject && <div className="text-center py-16 text-muted-foreground">اختر مادة لعرض التحليل</div>}
      {loading && <div className="text-center py-16 text-muted-foreground">جارٍ التحليل...</div>}

      {data && !loading && (
        <div className="grid gap-4 lg:grid-cols-2">
          {/* Overall + distribution */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base">نظرة عامة</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl bg-violet-50 p-4 text-center">
                  <p className="text-3xl font-black text-violet-600">{data.overall?.toFixed(2) ?? "—"}</p>
                  <p className="text-xs text-muted-foreground">المعدل العام</p>
                </div>
                <div className="rounded-xl bg-slate-50 p-4 text-center">
                  <p className="text-3xl font-black text-slate-700">{data.distribution.reduce((a, b) => a + b.count, 0)}</p>
                  <p className="text-xs text-muted-foreground">تلميذاً مقيّماً</p>
                </div>
              </div>
              <div className="space-y-2">
                {data.distribution.map((d, i) => (
                  <div key={d.label} className="flex items-center gap-2 text-xs">
                    <span className="w-20 shrink-0 text-slate-600">{d.label}</span>
                    <div className="flex-1 h-5 rounded-full bg-slate-100 overflow-hidden">
                      <motion.div initial={{ width: 0 }} animate={{ width: `${(d.count / distMax) * 100}%` }}
                        className={`h-full ${DIST_COLORS[i]}`} />
                    </div>
                    <span className="w-8 text-center font-bold">{d.count}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Per-class */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-1.5"><Users className="w-4 h-4" /> حسب القسم</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-1.5 max-h-72 overflow-y-auto">
                {data.classes.map(c => (
                  <div key={c.key} className="flex items-center gap-2 text-sm">
                    <span className="w-16 font-medium text-slate-700">{c.key}</span>
                    <div className="flex-1 h-4 rounded-full bg-slate-100 overflow-hidden">
                      <div className="h-full bg-blue-500" style={{ width: `${c.rate}%` }} />
                    </div>
                    <span className="w-20 text-xs text-muted-foreground">{c.pass}/{c.total} · {c.avg.toFixed(1)}</span>
                  </div>
                ))}
                {data.classes.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">لا توجد بيانات</p>}
              </div>
            </CardContent>
          </Card>

          {/* Weakest */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-1.5 text-red-600"><TrendingDown className="w-4 h-4" /> أضعف 10</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-1">
                {data.weakest.map((s, i) => (
                  <div key={s.id} className="flex items-center gap-2 text-sm">
                    <span className="w-5 text-xs text-red-400 font-bold">{i + 1}</span>
                    <span className="flex-1 truncate">{s.name}</span>
                    <span className="text-xs text-muted-foreground">{s.classe}</span>
                    <span className="font-bold text-red-600 w-12 text-left">{s.avg.toFixed(1)}</span>
                  </div>
                ))}
                {data.weakest.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">لا توجد بيانات</p>}
              </div>
            </CardContent>
          </Card>

          {/* Strongest */}
          <Card>
            <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-1.5 text-emerald-600"><TrendingUp className="w-4 h-4" /> أقوى 10</CardTitle></CardHeader>
            <CardContent>
              <div className="space-y-1">
                {data.strongest.map((s, i) => (
                  <div key={s.id} className="flex items-center gap-2 text-sm">
                    <span className="w-5 text-xs text-emerald-500 font-bold">{i + 1}</span>
                    <span className="flex-1 truncate">{s.name}</span>
                    <span className="text-xs text-muted-foreground">{s.classe}</span>
                    <span className="font-bold text-emerald-600 w-12 text-left">{s.avg.toFixed(1)}</span>
                  </div>
                ))}
                {data.strongest.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">لا توجد بيانات</p>}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
