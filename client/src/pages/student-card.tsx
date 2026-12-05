import { useState, useEffect, useCallback } from "react";
import { useRoute } from "wouter";
import { motion } from "framer-motion";
import { Button } from "@/components/ui/button";
import { Printer, ArrowRight, GraduationCap, CalendarOff, TrendingUp } from "lucide-react";

const BASE = import.meta.env.BASE_URL;

interface CardData {
  student: {
    id: string; nomPrenom: string; niveau: string; classe: string;
    sexe: string; dateNaissance: string | null; raqm: number | null;
    parentPhone: string | null; notes: string;
  };
  annee: string;
  trimAvgs: { trimestre: number; avg: number | null }[];
  annualAvg: number | null;
  absences: { justified: number; unjustified: number; total: number };
  passed: boolean | null;
}

const TRIM_LABELS = ["", "الفصل الأول", "الفصل الثاني", "الفصل الثالث"];

export default function StudentCardPage() {
  const [, params] = useRoute("/student-card/:id");
  const id = params?.id ?? "";
  const [data, setData] = useState<CardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchCard = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const res = await fetch(`${BASE}api/students/${id}/card`, { credentials: "include" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "خطأ");
      setData(await res.json());
    } catch (e) { setError(e instanceof Error ? e.message : "خطأ"); }
    finally { setLoading(false); }
  }, [id]);

  useEffect(() => { if (id) fetchCard(); }, [id, fetchCard]);

  if (loading) return <div className="p-10 text-center text-muted-foreground">جارٍ التحميل...</div>;
  if (error || !data) return <div className="p-10 text-center text-red-500">{error || "التلميذ غير موجود"}</div>;

  const { student: s, trimAvgs, annualAvg, absences, passed, annee } = data;

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4 print:bg-white print:py-0 print:px-0">
      <div className="no-print max-w-3xl mx-auto mb-4 flex items-center justify-between">
        <button onClick={() => history.back()} className="flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowRight className="w-4 h-4" /> رجوع
        </button>
        <Button onClick={() => window.print()} className="gap-2 bg-blue-600 hover:bg-blue-700">
          <Printer className="w-4 h-4" /> طباعة البطاقة
        </Button>
      </div>

      {/* Printable card */}
      <motion.div
        initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }}
        className="max-w-3xl mx-auto bg-white rounded-2xl shadow-xl overflow-hidden print:shadow-none print:rounded-none"
      >
        {/* Header */}
        <div className="bg-gradient-to-l from-blue-700 to-indigo-800 text-white px-8 py-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-2xl font-black">بطاقة التلميذ</h1>
              <p className="text-blue-200 text-sm mt-1">السنة الدراسية {annee}</p>
            </div>
            <GraduationCap className="w-14 h-14 opacity-30" />
          </div>
        </div>

        {/* Student info */}
        <div className="px-8 py-6 grid grid-cols-2 md:grid-cols-4 gap-4 border-b">
          {[
            { label: "الاسم واللقب", value: s.nomPrenom },
            { label: "المستوى", value: s.niveau },
            { label: "القسم", value: s.classe },
            { label: "الجنس", value: s.sexe === "M" ? "ذكر" : "أنثى" },
            { label: "تاريخ الميلاد", value: s.dateNaissance ?? "—" },
            { label: "رقم القيد", value: s.raqm?.toString() ?? "—" },
            { label: "هاتف الولي", value: s.parentPhone ?? "—" },
            { label: "المعدل السنوي", value: annualAvg !== null ? annualAvg.toFixed(2) : "—", highlight: true },
          ].map((f, i) => (
            <div key={i}>
              <p className="text-[10px] text-slate-400 font-semibold">{f.label}</p>
              <p className={`font-bold ${"highlight" in f && f.highlight ? (annualAvg !== null && annualAvg >= 10 ? "text-emerald-600" : "text-red-500") : "text-slate-800"}`}>
                {f.value}
              </p>
            </div>
          ))}
        </div>

        {/* Trimester averages */}
        <div className="px-8 py-5">
          <h2 className="text-sm font-bold text-slate-500 mb-3 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4" /> المعدلات الفصلية
          </h2>
          <div className="grid grid-cols-3 gap-3">
            {trimAvgs.map(t => (
              <div key={t.trimestre} className="rounded-xl border p-4 text-center">
                <p className="text-[10px] text-slate-400">{TRIM_LABELS[t.trimestre]}</p>
                <p className={`text-2xl font-black ${t.avg !== null && t.avg >= 10 ? "text-emerald-600" : t.avg !== null ? "text-red-500" : "text-slate-300"}`}>
                  {t.avg !== null ? t.avg.toFixed(2) : "—"}
                </p>
              </div>
            ))}
          </div>
          <div className="mt-3 text-center">
            <span className={`inline-block px-4 py-1.5 rounded-full text-sm font-bold ${
              passed === null ? "bg-slate-100 text-slate-500" : passed ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600"
            }`}>
              {passed === null ? "لم تُقيَّم بعد" : passed ? "ناجح" : "راسب"}
            </span>
          </div>
        </div>

        {/* Absences */}
        <div className="px-8 py-5 border-t">
          <h2 className="text-sm font-bold text-slate-500 mb-3 flex items-center gap-1.5">
            <CalendarOff className="w-4 h-4" /> الغيابات — {annee}
          </h2>
          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-emerald-50 p-3">
              <p className="text-xl font-black text-emerald-600">{absences.justified}</p>
              <p className="text-[10px] text-slate-500">مبررة (ساعة)</p>
            </div>
            <div className="rounded-xl bg-red-50 p-3">
              <p className="text-xl font-black text-red-500">{absences.unjustified}</p>
              <p className="text-[10px] text-slate-500">غير مبررة (ساعة)</p>
            </div>
            <div className="rounded-xl bg-slate-100 p-3">
              <p className="text-xl font-black text-slate-700">{absences.total}</p>
              <p className="text-[10px] text-slate-500">الإجمالي</p>
            </div>
          </div>
        </div>

        {/* Notes */}
        {s.notes && (
          <div className="px-8 py-5 border-t">
            <h2 className="text-sm font-bold text-slate-500 mb-2">ملاحظات</h2>
            <p className="text-sm text-slate-700 whitespace-pre-wrap bg-slate-50 rounded-xl p-4">{s.notes}</p>
          </div>
        )}

        {/* Footer */}
        <div className="px-8 py-4 bg-slate-50 border-t text-center">
          <p className="text-[10px] text-slate-400">أُنشئت هذه البطاقة من منصة دليل الرقمنة · {new Date().toLocaleDateString("ar-DZ")}</p>
        </div>
      </motion.div>
    </div>
  );
}
