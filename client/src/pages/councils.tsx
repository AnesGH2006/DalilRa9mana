import { useState, useEffect, useCallback } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { ClipboardList, Users, TrendingUp, Award, TrendingDown, Printer, BarChart3 } from "lucide-react";
import { SCHOOL_LEVELS } from "@/lib/deployment";

const BASE = import.meta.env.BASE_URL;
const LEVELS = SCHOOL_LEVELS;

interface ResultRow {
  student: { id: string; nomPrenom: string; niveau: string; classe: string; };
  annualAvg: number | null;
  t1Avg: number | null;
  t2Avg: number | null;
  t3Avg: number | null;
  passed: boolean;
  rank: number | null;
}

// Group results by class
function groupByClass(results: ResultRow[]) {
  const map: Record<string, ResultRow[]> = {};
  for (const r of results) {
    const key = `${r.student.niveau}-${r.student.classe}`;
    map[key] ??= [];
    map[key]!.push(r);
  }
  return map;
}

function ClassCouncilCard({ classKey, rows, trimestre, index }: {
  classKey: string; rows: ResultRow[]; trimestre: string; index: number;
}) {
  const dashIdx = classKey.indexOf("-");
  const niveau = classKey.slice(0, dashIdx);
  const classe = classKey.slice(dashIdx + 1);
  const withAvg = rows.filter(r => r.annualAvg !== null);
  const passed = rows.filter(r => r.passed).length;
  const sorted = [...withAvg].sort((a, b) => (b.annualAvg ?? 0) - (a.annualAvg ?? 0));
  const avg = sorted.length
    ? sorted.reduce((s, r) => s + (r.annualAvg ?? 0), 0) / sorted.length
    : null;
  const top = sorted[0];
  const bottom = sorted[sorted.length - 1];
  const median = sorted.length
    ? sorted[Math.floor(sorted.length / 2)]!.annualAvg
    : null;
  const passRate = withAvg.length ? Math.round((passed / withAvg.length) * 100) : 0;
  // Mention distribution buckets
  const buckets = { excellent: 0, bien: 0, assez: 0, passable: 0, insuffisant: 0 };
  for (const r of withAvg) {
    const v = r.annualAvg ?? 0;
    if (v >= 16) buckets.excellent++;
    else if (v >= 14) buckets.bien++;
    else if (v >= 12) buckets.assez++;
    else if (v >= 10) buckets.passable++;
    else buckets.insuffisant++;
  }
  const BUCKET_COLORS = ["#10b981", "#34d399", "#f59e0b", "#fb923c", "#ef4444"];

  const getTrimAvg = (r: ResultRow) => {
    if (trimestre === "1") return r.t1Avg;
    if (trimestre === "2") return r.t2Avg;
    if (trimestre === "3") return r.t3Avg;
    return r.annualAvg;
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ delay: index * 0.08, duration: 0.4 }}
      whileHover={{ y: -4, boxShadow: "0 8px 30px rgba(0,0,0,0.1)" }}
      className="rounded-2xl border bg-card overflow-hidden shadow-sm"
    >
      {/* Header */}
      <div className="bg-gradient-to-l from-violet-50 to-indigo-50 dark:from-violet-950/30 dark:to-indigo-950/20 px-5 py-4 border-b flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-violet-500 flex items-center justify-center shadow-md shadow-violet-200 dark:shadow-violet-900">
            <ClipboardList className="w-5 h-5 text-white" />
          </div>
          <div>
            <p className="font-bold text-foreground">قسم {classe}</p>
            <p className="text-xs text-muted-foreground">{niveau}</p>
          </div>
        </div>
        <motion.div
          className={`text-2xl font-extrabold ${avg !== null && avg >= 10 ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"}`}
          initial={{ scale: 0.5, opacity: 0 }} animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: index * 0.08 + 0.3, type: "spring", stiffness: 300 }}>
          {avg !== null ? avg.toFixed(2) : "—"}
        </motion.div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 divide-x rtl:divide-x-reverse divide-border">
        {[
          { icon: Users, label: "التلاميذ", value: rows.length, color: "text-blue-600" },
          { icon: Award, label: "نسبة النجاح", value: `${passRate}%`, color: passRate >= 50 ? "text-emerald-600" : "text-red-500" },
          { icon: TrendingUp, label: "الأفضل", value: top ? top.student.nomPrenom.split(" ")[0] : "—", color: "text-amber-600", sub: top?.annualAvg?.toFixed(2) },
          { icon: TrendingDown, label: "الأدنى", value: bottom && bottom !== top ? bottom.student.nomPrenom.split(" ")[0] : "—", color: "text-rose-600", sub: bottom !== top ? bottom?.annualAvg?.toFixed(2) : undefined },
        ].map((s, i) => (
          <motion.div key={i} className="p-2.5 text-center"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: index * 0.08 + 0.4 + i * 0.05 }}>
            <s.icon className={`w-4 h-4 mx-auto mb-0.5 ${s.color}`} />
            <p className={`font-bold text-sm ${s.color} truncate`}>{s.value}</p>
            <p className="text-[10px] text-muted-foreground">{s.label}{s.sub ? ` · ${s.sub}` : ""}</p>
          </motion.div>
        ))}
      </div>

      {/* Mention distribution bar */}
      {withAvg.length > 0 && (
        <div className="px-4 pt-2">
          <div className="flex h-2 rounded-full overflow-hidden bg-muted">
            {(["excellent", "bien", "assez", "passable", "insuffisant"] as const).map((k, i) =>
              buckets[k] > 0 ? (
                <motion.div key={k}
                  initial={{ width: 0 }} animate={{ width: `${(buckets[k] / withAvg.length) * 100}%` }}
                  transition={{ delay: index * 0.08 + 0.6 + i * 0.05, duration: 0.5 }}
                  style={{ background: BUCKET_COLORS[i] }}
                  title={`${k}: ${buckets[k]}`}
                />
              ) : null
            )}
          </div>
          <div className="flex justify-between mt-1 text-[9px] text-muted-foreground">
            <span>ممتاز {buckets.excellent}</span>
            <span>جيد {buckets.bien}</span>
            <span>كافٍ {buckets.assez}</span>
            <span>مقبول {buckets.passable}</span>
            <span className="text-red-500">ضعيف {buckets.insuffisant}</span>
          </div>
        </div>
      )}

      {/* Full ranked list */}
      <div className="p-3 border-t max-h-64 overflow-y-auto">
        <p className="text-[10px] font-bold text-muted-foreground mb-1.5 flex items-center gap-1">
          <BarChart3 className="w-3 h-3" /> الترتيب حسب {trimestre === "annual" ? "المعدل السنوي" : `الفصل ${trimestre}`}
          {median !== null && <span className="ms-auto">الوسيط: {median.toFixed(2)}</span>}
        </p>
        {rows
          .map(r => ({ ...r, tAvg: getTrimAvg(r) }))
          .sort((a, b) => (b.tAvg ?? -1) - (a.tAvg ?? -1))
          .map((r, i) => (
            <div key={r.student.id} className="flex items-center gap-2 text-xs py-0.5 rounded px-1 hover:bg-muted/40">
              <span className={`w-5 text-center tabular-nums font-bold text-[10px] ${i < 3 ? "text-amber-600" : "text-muted-foreground"}`}>{i + 1}</span>
              <span className="flex-1 truncate">{r.student.nomPrenom}</span>
              <span className="text-[10px] text-muted-foreground tabular-nums hidden sm:inline">
                {r.t1Avg?.toFixed(1) ?? "—"}/{r.t2Avg?.toFixed(1) ?? "—"}/{r.t3Avg?.toFixed(1) ?? "—"}
              </span>
              <span className={`tabular-nums font-bold w-10 text-center ${(r.tAvg ?? 0) >= 10 ? "text-emerald-600" : "text-red-500"}`}>
                {r.tAvg !== null ? r.tAvg.toFixed(2) : "—"}
              </span>
            </div>
          ))}
      </div>
    </motion.div>
  );
}

export default function CouncilsPage() {
  const [results, setResults] = useState<ResultRow[]>([]);
  const [niveau, setNiveau] = useState<string>("");
  const [trimestre, setTrimestre] = useState<string>("3");
  const [annee, setAnnee] = useState<string>("2026-2027");
  const [loading, setLoading] = useState(true);

  // Resolve the school's current academic year.
  useEffect(() => {
    fetch(`${BASE}api/school`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.annee) setAnnee(d.annee); })
      .catch(() => {});
  }, []);

  const fetchData = useCallback(async () => {
    setLoading(true);
    try {
      const p = new URLSearchParams({ annee });
      if (niveau) p.set("niveau", niveau);
      const res = await fetch(`${BASE}api/results?${p}`, { credentials: "include" });
      if (res.ok) setResults(await res.json());
    } finally { setLoading(false); }
  }, [niveau, annee]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const downloadPptx = async () => {
    try {
      const res = await fetch(`${BASE}api/stats/pptx?annee=${encodeURIComponent(annee)}`, { credentials: "include" });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `stats-${annee}.pptx`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch {
      // silent — button only shown when data exists
    }
  };

  const groups = groupByClass(results);
  const levelOrder = new Map(LEVELS.map((l, i) => [l, i]));
  const classKeys = Object.keys(groups).sort((a, b) => {
    const splitKey = (k: string) => {
      const i = k.indexOf("-");
      return [k.slice(0, i), k.slice(i + 1)];
    };
    const [na, ca] = splitKey(a);
    const [nb, cb] = splitKey(b);
    const levelDiff = (levelOrder.get(na) ?? 99) - (levelOrder.get(nb) ?? 99);
    if (levelDiff !== 0) return levelDiff;
    return ca.localeCompare(cb, "ar", { numeric: true });
  });

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
      className="p-6 space-y-6 max-w-6xl mx-auto"
    >
      <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
        <h1 className="text-2xl font-bold flex items-center gap-2">
          <ClipboardList className="w-6 h-6 text-violet-500" />
          مجالس الأقسام
        </h1>
        <p className="text-sm text-muted-foreground mt-0.5">
          ملخص كل قسم — النتائج والإحصائيات لكل مجلس · {annee}
        </p>
      </motion.div>

      <div className="flex gap-2 flex-wrap">
        <Button size="sm" variant="outline" onClick={() => window.print()} className="gap-1.5 h-8 text-xs no-print">
          <Printer className="w-3.5 h-3.5" /> طباعة
        </Button>
        <Button size="sm" variant="outline" onClick={() => void downloadPptx()} className="gap-1.5 h-8 text-xs no-print">
          <ClipboardList className="w-3.5 h-3.5" /> PowerPoint
        </Button>
      </div>

      <div className="flex gap-3 flex-wrap">
        <Select value={niveau || "__all__"} onValueChange={v => setNiveau(v === "__all__" ? "" : v)}>
          <SelectTrigger className="w-36"><SelectValue placeholder="كل المستويات" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">كل المستويات</SelectItem>
            {LEVELS.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={trimestre} onValueChange={setTrimestre}>
          <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="1">الفصل الأول</SelectItem>
            <SelectItem value="2">الفصل الثاني</SelectItem>
            <SelectItem value="3">الفصل الثالث</SelectItem>
            <SelectItem value="annual">السنوي</SelectItem>
          </SelectContent>
        </Select>
        {!loading && <span className="ms-auto text-sm text-muted-foreground self-center">{classKeys.length} قسم</span>}
      </div>

      <AnimatePresence mode="wait">
        {loading ? (
          <motion.div key="loading" className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {[...Array(4)].map((_, i) => (
              <motion.div key={i} className="h-64 rounded-2xl bg-muted"
                animate={{ opacity: [0.3, 0.6, 0.3] }} transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.15 }} />
            ))}
          </motion.div>
        ) : classKeys.length === 0 ? (
          <motion.div key="empty"
            initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }}
            className="rounded-2xl border border-dashed p-16 text-center text-muted-foreground">
            <motion.div animate={{ y: [0, -8, 0] }} transition={{ duration: 3, repeat: Infinity }}>
              <ClipboardList className="w-14 h-14 mx-auto mb-4 opacity-20" />
            </motion.div>
            <p className="font-semibold">لا توجد أقسام</p>
            <p className="text-sm mt-1">أضف تلاميذ وأدخل نتائجهم أولاً</p>
          </motion.div>
        ) : (
          <motion.div key="grid" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {classKeys.map((key, i) => (
              <ClassCouncilCard key={key} classKey={key} rows={groups[key]!}
                trimestre={trimestre} index={i} />
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
}
