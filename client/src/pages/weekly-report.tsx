import { useState, useEffect, useCallback } from "react";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Printer, ArrowRight, FileText } from "lucide-react";
import { SCHOOL_LEVELS } from "@/lib/deployment";

const BASE = import.meta.env.BASE_URL;
const LEVELS = SCHOOL_LEVELS;

interface ResultRow {
  student: { id: string; nomPrenom: string; niveau: string; classe: string };
  annualAvg: number | null; t1Avg: number | null; t2Avg: number | null; t3Avg: number | null;
  passed: boolean;
}
interface AbsenceRow { studentId: string; justifiedHours: number; unjustifiedHours: number; }

function weekRange() {
  const now = new Date();
  const day = now.getDay(); // 0=Sun
  const start = new Date(now); start.setDate(now.getDate() - ((day + 1) % 7));
  const end = new Date(start); end.setDate(start.getDate() + 6);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  return { start: iso(start), end: iso(end) };
}

export default function WeeklyReportPage() {
  const [results, setResults] = useState<ResultRow[]>([]);
  const [absences, setAbsences] = useState<Map<string, { j: number; u: number }>>(new Map());
  const [schoolName, setSchoolName] = useState("");
  const [annee, setAnnee] = useState("2026-2027");
  const [loading, setLoading] = useState(true);
  const { start, end } = weekRange();

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const [schoolRes, resRes] = await Promise.all([
        fetch(`${BASE}api/school`, { credentials: "include" }),
        fetch(`${BASE}api/results?annee=${annee}`, { credentials: "include" }),
      ]);
      if (schoolRes.ok) {
        const d = await schoolRes.json();
        setSchoolName(d?.nom ?? ""); setAnnee(d?.annee ?? annee);
      }
      if (resRes.ok) setResults(await resRes.json());
      // absences per student — fetch stats which includes totals; for weekly we approximate via daily endpoint if available
      const absRes = await fetch(`${BASE}api/stats?annee=${annee}`, { credentials: "include" });
      if (absRes.ok) {
        const st = await absRes.json();
        // stats doesn't return per-student map publicly shaped; use topAbsent only for top list
        setAbsences(new Map());
      }
    } finally { setLoading(false); }
  }, [annee]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // Group by class
  const byClass = new Map<string, ResultRow[]>();
  for (const r of results) {
    const key = `${r.student.niveau}-${r.student.classe}`;
    (byClass.get(key) ?? byClass.set(key, []).get(key)!).push(r);
  }
  const levelOrder = new Map(LEVELS.map((l, i) => [l, i]));
  const classKeys = [...byClass.keys()].sort((a, b) => {
    const ia = a.indexOf("-"), ib = b.indexOf("-");
    const dl = (levelOrder.get(a.slice(0, ia)) ?? 99) - (levelOrder.get(b.slice(0, ib)) ?? 99);
    return dl !== 0 ? dl : a.slice(ia + 1).localeCompare(b.slice(ib + 1), "ar", { numeric: true });
  });

  const totalStudents = results.length;
  const passedCount = results.filter(r => r.passed).length;
  const rate = totalStudents ? ((passedCount / totalStudents) * 100).toFixed(1) : "0";

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 print:bg-white print:py-0 print:px-0">
      <div className="no-print max-w-5xl mx-auto mb-4 flex items-center justify-between">
        <button onClick={() => history.back()} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowRight className="w-4 h-4" /> رجوع
        </button>
        <Button onClick={() => window.print()} className="gap-2 bg-blue-600 hover:bg-blue-700">
          <Printer className="w-4 h-4" /> طباعة التقرير
        </Button>
      </div>

      <motion.div initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="max-w-5xl mx-auto bg-white rounded-2xl shadow-xl overflow-hidden print:shadow-none print:rounded-none">
        {/* Header */}
        <div className="bg-gradient-to-l from-emerald-700 to-teal-800 text-white px-8 py-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-black flex items-center gap-2"><FileText className="w-7 h-7" /> التقرير الأسبوعي</h1>
              <p className="text-emerald-200 text-sm mt-1">{schoolName || "المؤسسة"} · {annee}</p>
            </div>
            <p className="text-sm text-emerald-200">الأسبوع: {start} ← {end}</p>
          </div>
        </div>

        {/* Summary */}
        <div className="px-8 py-5 grid grid-cols-4 gap-4 border-b text-center">
          {[
            { label: "إجمالي التلاميذ", value: totalStudents },
            { label: "الناجحون", value: passedCount },
            { label: "الراسبون", value: totalStudents - passedCount },
            { label: "نسبة النجاح", value: `${rate}%` },
          ].map((k, i) => (
            <div key={i} className="rounded-xl bg-slate-50 p-3">
              <p className="text-2xl font-black text-slate-800">{k.value}</p>
              <p className="text-[10px] text-slate-500">{k.label}</p>
            </div>
          ))}
        </div>

        {/* Per-class tables */}
        {loading ? (
          <div className="p-10 text-center text-muted-foreground">جارٍ التحميل...</div>
        ) : classKeys.length === 0 ? (
          <div className="p-10 text-center text-muted-foreground">لا توجد بيانات</div>
        ) : (
          <div className="px-8 py-5 space-y-6">
            {classKeys.map(key => {
              const rows = byClass.get(key)!;
              const [niveau, classe] = [key.slice(0, key.indexOf("-")), key.slice(key.indexOf("-") + 1)];
              const passed = rows.filter(r => r.passed).length;
              const avg = rows.length ? (rows.reduce((s, r) => s + (r.annualAvg ?? 0), 0) / rows.filter(r => r.annualAvg !== null).length || 0) : 0;
              return (
                <div key={key} className="break-inside-avoid">
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="font-bold text-slate-700">قسم {classe} — {niveau}</h3>
                    <span className="text-xs text-slate-500">{rows.length} تلميذاً · ناجح {passed} · معدل {avg ? avg.toFixed(2) : "—"}</span>
                  </div>
                  <table className="w-full text-xs border">
                    <thead>
                      <tr className="bg-slate-100">
                        {["#", "الاسم واللقب", "ف1", "ف2", "ف3", "السنوي", "النتيجة"].map(h => (
                          <th key={h} className="px-2 py-1.5 border text-center font-bold">{h}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {rows.sort((a, b) => (b.annualAvg ?? -1) - (a.annualAvg ?? -1)).map((r, i) => (
                        <tr key={r.student.id} className="border-t">
                          <td className="px-2 py-1 text-center text-slate-400">{i + 1}</td>
                          <td className="px-2 py-1 font-medium">{r.student.nomPrenom}</td>
                          <td className="px-2 py-1 text-center">{r.t1Avg?.toFixed(1) ?? "—"}</td>
                          <td className="px-2 py-1 text-center">{r.t2Avg?.toFixed(1) ?? "—"}</td>
                          <td className="px-2 py-1 text-center">{r.t3Avg?.toFixed(1) ?? "—"}</td>
                          <td className="px-2 py-1 text-center font-bold">{r.annualAvg?.toFixed(2) ?? "—"}</td>
                          <td className={`px-2 py-1 text-center font-bold ${r.passed ? "text-emerald-600" : "text-red-500"}`}>
                            {r.passed ? "ناجح" : "راسب"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        )}

        <div className="px-8 py-4 bg-slate-50 border-t text-center">
          <p className="text-[10px] text-slate-400">أُنشئ هذا التقرير من منصة دليل الرقمنة</p>
        </div>
      </motion.div>
    </div>
  );
}
