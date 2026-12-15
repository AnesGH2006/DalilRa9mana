import { useState, useEffect, useCallback, useMemo } from "react";
import { motion } from "framer-motion";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  ClipboardList, Users, TrendingUp, Award, TrendingDown, Printer, BarChart3,
  LayoutGrid, Layers, Trophy, Mars, Venus, BookOpen, GraduationCap, FileBarChart,
} from "lucide-react";
import { SCHOOL_LEVELS } from "@/lib/deployment";

const BASE = import.meta.env.BASE_URL;
const LEVELS = SCHOOL_LEVELS;

interface ResultRow {
  student: { id: string; nomPrenom: string; niveau: string; classe: string; sexe?: string };
  annualAvg: number | null;
  t1Avg: number | null;
  t2Avg: number | null;
  t3Avg: number | null;
  passed: boolean;
  rank: number | null;
}

interface StatsResp {
  total: number; boys: number; girls: number;
  admis: number; nonAdmis: number; mustarrak: number;
  averageGrade: number | null; boysAvgGrade: number | null; girlsAvgGrade: number | null;
  justifiedHours?: number; unjustifiedHours?: number;
  topAbsentStudents?: { id: string; nomPrenom: string; niveau: string; classe: string; justifiedHours: number; unjustifiedHours: number; totalHours: number }[];
  gradesByTrimester?: { trimestre: number; average: number; count: number }[];
  gradesBySubject: { subject: string; average: number; count: number; passed: number }[];
  byLevel: { niveau: string; total: number; boys: number; girls: number; admis: number; nonAdmis: number; mustarrak: number; averageGrade: number | null }[];
  byClass: { niveau: string; classe: string; total: number; boys: number; girls: number; admis: number; nonAdmis: number; mustarrak: number; averageGrade: number | null }[];
}

const TRIM_LABEL: Record<string, string> = {
  "1": "الفصل الأول", "2": "الفصل الثاني", "3": "الفصل الثالث", annual: "السنوي",
};

const periodAvg = (r: ResultRow, t: string) =>
  t === "1" ? r.t1Avg : t === "2" ? r.t2Avg : t === "3" ? r.t3Avg : r.annualAvg;

function computeStats(rows: ResultRow[], t: string) {
  const scored = rows
    .map(r => ({ r, v: periodAvg(r, t) }))
    .filter((x): x is { r: ResultRow; v: number } => x.v !== null)
    .sort((a, b) => b.v - a.v);
  const total = scored.length;
  const passed = scored.filter(x => x.v >= 10).length;
  return {
    scored, total, passed, failed: total - passed,
    rate: total ? (passed / total) * 100 : 0,
    avg: total ? scored.reduce((s, x) => s + x.v, 0) / total : null,
  };
}
type Stats = ReturnType<typeof computeStats>;

/* ───────── Section wrapper ───────── */

function Section({ id, icon: Icon, title, subtitle, children, delay = 0 }: {
  id?: string; icon: React.ElementType; title: string; subtitle?: string; children: React.ReactNode; delay?: number;
}) {
  return (
    <motion.section
      id={id}
      initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: "-40px" }}
      transition={{ duration: 0.5, delay }}
      className="rounded-3xl border bg-card shadow-sm overflow-hidden scroll-mt-40"
    >
      <div className="px-5 py-4 border-b bg-gradient-to-l from-violet-50 to-indigo-50 dark:from-violet-950/30 dark:to-indigo-950/20 flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-violet-500 flex items-center justify-center shadow-md shadow-violet-200 dark:shadow-violet-900">
          <Icon className="w-5 h-5 text-white" />
        </div>
        <div>
          <h2 className="font-bold text-foreground">{title}</h2>
          {subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      <div className="p-5">{children}</div>
    </motion.section>
  );
}

/* ───────── 1. نظرة عامة ───────── */

function KpiCard({ icon: Icon, value, label, grad, delay }: {
  icon: React.ElementType; value: string | number; label: string; grad: string; delay: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.96 }} whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ once: true }}
      transition={{ delay, duration: 0.4 }}
      whileHover={{ y: -4, boxShadow: "0 8px 30px rgba(0,0,0,0.12)" }}
      className={`rounded-2xl text-white text-center py-5 px-3 shadow-sm bg-gradient-to-br ${grad}`}
    >
      <div className="w-10 h-10 rounded-full bg-white/20 mx-auto flex items-center justify-center">
        <Icon className="w-5 h-5" />
      </div>
      <p className="text-4xl font-extrabold mt-2 tabular-nums">{value}</p>
      <p className="text-xs opacity-80 mt-0.5">{label}</p>
    </motion.div>
  );
}

function OverviewKpis({ rows, t }: { rows: ResultRow[]; t: string }) {
  const s = computeStats(rows, t);
  const kpis = [
    { icon: Users, value: rows.length, label: "إجمالي التلاميذ", grad: "from-emerald-700 to-emerald-600" },
    { icon: TrendingUp, value: s.passed, label: "الناجحون", grad: "from-emerald-600 to-emerald-500" },
    { icon: TrendingDown, value: s.failed, label: "الراسبون", grad: "from-red-500 to-rose-500" },
    { icon: Award, value: `${s.rate.toFixed(1)}%`, label: "نسبة النجاح", grad: "from-teal-600 to-emerald-600" },
    { icon: BarChart3, value: s.avg !== null ? s.avg.toFixed(2) : "—", label: "المعدل العام", grad: "from-violet-500 to-indigo-500" },
  ];
  return (
    <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
      {kpis.map((k, i) => <KpiCard key={k.label} {...k} delay={i * 0.07} />)}
    </div>
  );
}

/* ───────── 2. حسب الجنس ───────── */

function GenderSection({ rows, t, stats }: { rows: ResultRow[]; t: string; stats: StatsResp | null }) {
  const mk = (sex: string) => {
    const g = rows.filter(r => r.student.sexe === sex);
    const s = computeStats(g, t);
    return { count: g.length, ...s };
  };
  const boys = mk("M");
  const girls = mk("F");
  const max = Math.max(boys.rate, girls.rate, 1);
  const cards = [
    { label: "الذكور", icon: Mars, color: "sky", data: boys, avg: stats?.boysAvgGrade },
    { label: "الإناث", icon: Venus, color: "rose", data: girls, avg: stats?.girlsAvgGrade },
  ];
  return (
    <div className="grid md:grid-cols-2 gap-4">
      {cards.map((c, i) => (
        <motion.div key={c.label}
          initial={{ opacity: 0, x: i === 0 ? -20 : 20 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }}
          transition={{ delay: i * 0.1 }}
          className="rounded-2xl border bg-card p-5 shadow-sm">
          <div className="flex items-center gap-3 mb-4">
            <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${c.color === "sky" ? "bg-sky-100 text-sky-600" : "bg-rose-100 text-rose-500"}`}>
              <c.icon className="w-6 h-6" />
            </div>
            <div>
              <p className="font-bold">{c.label}</p>
              <p className="text-xs text-muted-foreground">{c.data.count} تلميذاً</p>
            </div>
            <div className="ms-auto text-left">
              <p className="text-2xl font-extrabold tabular-nums">{c.data.rate.toFixed(1)}%</p>
              <p className="text-[10px] text-muted-foreground">نسبة النجاح</p>
            </div>
          </div>
          <div className="h-3 rounded-full bg-muted overflow-hidden mb-1">
            <motion.div
              initial={{ width: 0 }} whileInView={{ width: `${(c.data.rate / max) * 100}%` }} viewport={{ once: true }}
              transition={{ duration: 0.8, delay: 0.2 + i * 0.1 }}
              className={`h-full rounded-full ${c.color === "sky" ? "bg-sky-500" : "bg-rose-400"}`}
            />
          </div>
          <div className="flex justify-between text-xs text-muted-foreground mt-3">
            <span>ناجح: <b className="text-emerald-600">{c.data.passed}</b></span>
            <span>راسب: <b className="text-red-500">{c.data.failed}</b></span>
            <span>معدل: <b>{c.avg?.toFixed(2) ?? c.data.avg?.toFixed(2) ?? "—"}</b></span>
          </div>
        </motion.div>
      ))}
    </div>
  );
}

/* ───────── 3. حسب المستوى ───────── */

function LevelBars({ rows, t }: { rows: ResultRow[]; t: string }) {
  const data = LEVELS.map(l => ({ l, s: computeStats(rows.filter(r => r.student.niveau === l), t) })).filter(x => x.s.total > 0);
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm space-y-3">
      {data.map(({ l, s }, i) => (
        <div key={l} className="flex items-center gap-3">
          <span className="w-28 font-bold text-sm">{l}</span>
          <div className="flex-1 h-7 rounded-full bg-muted overflow-hidden">
            <motion.div className="h-full bg-emerald-600 flex items-center px-3 text-white text-xs font-bold"
              initial={{ width: 0 }} whileInView={{ width: `${s.rate}%` }} viewport={{ once: true }}
              transition={{ delay: i * 0.08, duration: 0.6 }}>
              {Math.round(s.rate)}%
            </motion.div>
          </div>
          <span className="w-28 text-xs text-muted-foreground tabular-nums">{s.passed}/{s.total} · {s.avg?.toFixed(2)}</span>
        </div>
      ))}
      {data.length === 0 && <p className="text-sm text-muted-foreground text-center py-4">لا توجد بيانات</p>}
    </div>
  );
}

/* ───────── 4. حسب الأفواج (class cards) ───────── */

const BUCKET_COLORS = ["#10b981", "#34d399", "#f59e0b", "#fb923c", "#ef4444"];
const BUCKET_LABELS = ["ممتاز", "جيد", "كافٍ", "مقبول", "ضعيف"];

function ClassCouncilCard({ classKey, rows, trimestre, index }: {
  classKey: string; rows: ResultRow[]; trimestre: string; index: number;
}) {
  const dashIdx = classKey.indexOf("-");
  const niveau = classKey.slice(0, dashIdx);
  const classe = classKey.slice(dashIdx + 1);
  const s = computeStats(rows, trimestre);
  const withAvg = s.scored;
  const avg = s.avg;
  const top = withAvg[0];
  const bottom = withAvg[withAvg.length - 1];
  const median = withAvg.length ? withAvg[Math.floor(withAvg.length / 2)]!.v : null;
  const buckets = [0, 0, 0, 0, 0];
  for (const { v } of withAvg) {
    if (v >= 16) buckets[0]!++;
    else if (v >= 14) buckets[1]!++;
    else if (v >= 12) buckets[2]!++;
    else if (v >= 10) buckets[3]!++;
    else buckets[4]!++;
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 20, scale: 0.96 }} whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ once: true }}
      transition={{ delay: index * 0.06, duration: 0.4 }}
      whileHover={{ y: -4, boxShadow: "0 8px 30px rgba(0,0,0,0.12)" }}
      className="rounded-2xl border bg-card overflow-hidden shadow-sm"
    >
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
          initial={{ scale: 0.5, opacity: 0 }} whileInView={{ scale: 1, opacity: 1 }} viewport={{ once: true }}
          transition={{ delay: index * 0.06 + 0.3, type: "spring", stiffness: 300 }}>
          {avg !== null ? avg.toFixed(2) : "—"}
        </motion.div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 divide-x rtl:divide-x-reverse divide-border">
        {[
          { icon: Users, label: "التلاميذ", value: rows.length, color: "text-blue-600" },
          { icon: Award, label: "نسبة النجاح", value: `${Math.round(s.rate)}%`, color: s.rate >= 50 ? "text-emerald-600" : "text-red-500" },
          { icon: TrendingUp, label: "الأفضل", value: top ? top.r.student.nomPrenom.split(" ")[0] : "—", color: "text-amber-600", sub: top?.v.toFixed(2) },
          { icon: TrendingDown, label: "الأدنى", value: bottom && bottom !== top ? bottom.r.student.nomPrenom.split(" ")[0] : "—", color: "text-rose-600", sub: bottom !== top ? bottom?.v.toFixed(2) : undefined },
        ].map((st, i) => (
          <motion.div key={i} className="p-2.5 text-center"
            initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} transition={{ delay: index * 0.06 + 0.4 + i * 0.05 }}>
            <st.icon className={`w-4 h-4 mx-auto mb-0.5 ${st.color}`} />
            <p className={`font-bold text-sm ${st.color} truncate`}>{st.value}</p>
            <p className="text-[10px] text-muted-foreground">{st.label}{st.sub ? ` · ${st.sub}` : ""}</p>
          </motion.div>
        ))}
      </div>

      {withAvg.length > 0 && (
        <div className="px-4 pt-2">
          <div className="flex h-2 rounded-full overflow-hidden bg-muted">
            {buckets.map((n, i) => n > 0 ? (
              <motion.div key={i}
                initial={{ width: 0 }} whileInView={{ width: `${(n / withAvg.length) * 100}%` }} viewport={{ once: true }}
                transition={{ delay: index * 0.06 + 0.6 + i * 0.05, duration: 0.5 }}
                style={{ background: BUCKET_COLORS[i] }} title={`${BUCKET_LABELS[i]}: ${n}`}
              />
            ) : null)}
          </div>
          <div className="flex justify-between mt-1 text-[9px] text-muted-foreground">
            {BUCKET_LABELS.map((l, i) => <span key={l} className={i === 4 ? "text-red-500" : ""}>{l} {buckets[i]}</span>)}
          </div>
        </div>
      )}

      <div className="p-3 border-t max-h-64 overflow-y-auto">
        <p className="text-[10px] font-bold text-muted-foreground mb-1.5 flex items-center gap-1">
          <BarChart3 className="w-3 h-3" /> الترتيب حسب {trimestre === "annual" ? "المعدل السنوي" : `الفصل ${trimestre}`}
          {median !== null && <span className="ms-auto">الوسيط: {median.toFixed(2)}</span>}
        </p>
        {withAvg.map(({ r, v }, i) => (
          <div key={r.student.id} className="flex items-center gap-2 text-xs py-0.5 rounded px-1 hover:bg-muted/40">
            <span className={`w-5 text-center tabular-nums font-bold text-[10px] ${i < 3 ? "text-amber-600" : "text-muted-foreground"}`}>{i + 1}</span>
            <span className="flex-1 truncate">{r.student.nomPrenom}</span>
            <span className="text-[10px] text-muted-foreground tabular-nums hidden sm:inline">
              {r.t1Avg?.toFixed(1) ?? "—"}/{r.t2Avg?.toFixed(1) ?? "—"}/{r.t3Avg?.toFixed(1) ?? "—"}
            </span>
            <span className={`tabular-nums font-bold w-10 text-center ${v >= 10 ? "text-emerald-600" : "text-red-500"}`}>
              {v.toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </motion.div>
  );
}

/* ───────── 5. توزيع الشهادات ───────── */

function CertificatesDist({ rows, t }: { rows: ResultRow[]; t: string }) {
  const s = computeStats(rows, t);
  const buckets = [0, 0, 0, 0, 0];
  for (const { v } of s.scored) {
    if (v >= 16) buckets[0]!++;
    else if (v >= 14) buckets[1]!++;
    else if (v >= 12) buckets[2]!++;
    else if (v >= 10) buckets[3]!++;
    else buckets[4]!++;
  }
  const total = s.scored.length || 1;
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm">
      <h3 className="text-center text-lg font-bold mb-5 flex items-center justify-center gap-2">
        <Award className="w-5 h-5 text-amber-500" /> توزيع الشهادات والمدائح
      </h3>
      <div className="space-y-3">
        {BUCKET_LABELS.map((label, i) => {
          const n = buckets[i]!;
          const pct = (n / total) * 100;
          return (
            <div key={label} className="flex items-center gap-3">
              <span className="w-16 text-xs font-bold">{label}</span>
              <div className="flex-1 h-6 rounded-full bg-muted overflow-hidden">
                <motion.div
                  initial={{ width: 0 }} whileInView={{ width: `${pct}%` }} viewport={{ once: true }}
                  transition={{ duration: 0.7, delay: i * 0.08 }}
                  className="h-full rounded-full flex items-center justify-end pr-2"
                  style={{ background: BUCKET_COLORS[i] }}
                >
                  {pct > 12 && <span className="text-[10px] text-white font-bold">{n}</span>}
                </motion.div>
              </div>
              <span className="w-20 text-xs text-muted-foreground tabular-nums text-left">{n} · {pct.toFixed(0)}%</span>
            </div>
          );
        })}
      </div>
      <p className="text-[10px] text-muted-foreground text-center mt-4">ممتاز ≥16 · جيد ≥14 · كافٍ ≥12 · مقبول ≥10 · ضعيف &lt;10</p>
    </div>
  );
}

/* ───────── 5b. تطور الفصول ───────── */

function TrimesterTrend({ rows }: { rows: ResultRow[] }) {
  const data = (["1", "2", "3", "annual"] as const).map(t => {
    const vals = rows.map(r => periodAvg(r, t)).filter((v): v is number => v !== null);
    return { t, label: TRIM_LABEL[t]!, avg: vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null, n: vals.length };
  });
  const max = Math.max(...data.map(d => d.avg ?? 0), 1);
  const colors = ["#6366f1", "#8b5cf6", "#a855f7", "#059669"];
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm">
      <h3 className="text-center text-lg font-bold mb-5 flex items-center justify-center gap-2">
        <TrendingUp className="w-5 h-5 text-indigo-500" /> تطور المعدل عبر الفصول
      </h3>
      <div className="flex items-end justify-center gap-6 h-44">
        {data.map((d, i) => (
          <div key={d.t} className="flex flex-col items-center gap-1 flex-1 max-w-28">
            <span className="text-sm font-extrabold tabular-nums">{d.avg !== null ? d.avg.toFixed(2) : "—"}</span>
            <motion.div
              initial={{ height: 0 }} whileInView={{ height: `${((d.avg ?? 0) / max) * 100}%` }} viewport={{ once: true }}
              transition={{ duration: 0.7, delay: i * 0.12, ease: "easeOut" }}
              className="w-full rounded-t-xl min-h-2"
              style={{ background: `linear-gradient(to top, ${colors[i]}, ${colors[i]}88)` }}
            />
            <span className="text-[11px] text-muted-foreground text-center leading-tight">{d.label}</span>
            <span className="text-[9px] text-muted-foreground">{d.n} تلميذاً</span>
          </div>
        ))}
      </div>
      {/* deltas */}
      {data[0]!.avg !== null && data[2]!.avg !== null && (
        <p className={`text-center text-xs mt-4 font-bold ${data[2]!.avg! >= data[0]!.avg! ? "text-emerald-600" : "text-red-500"}`}>
          {data[2]!.avg! >= data[0]!.avg! ? "↗" : "↘"} تطور من الفصل الأول إلى الثالث:{" "}
          {(data[2]!.avg! - data[0]!.avg!) >= 0 ? "+" : ""}{(data[2]!.avg! - data[0]!.avg!).toFixed(2)} نقطة
        </p>
      )}
    </div>
  );
}

/* ───────── 5c. تحليل الغيابات ───────── */

function AbsenceAnalysis({ stats }: { stats: StatsResp | null }) {
  const just = stats?.justifiedHours ?? 0;
  const unj = stats?.unjustifiedHours ?? 0;
  const total = just + unj || 1;
  const top = (stats?.topAbsentStudents ?? []).slice(0, 6);
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm space-y-4">
      <h3 className="text-center text-lg font-bold flex items-center justify-center gap-2">
        <Users className="w-5 h-5 text-red-500" /> تحليل الغيابات
      </h3>
      {/* justified vs unjustified bar */}
      <div>
        <div className="flex h-8 rounded-full overflow-hidden bg-muted">
          <motion.div initial={{ width: 0 }} whileInView={{ width: `${(just / total) * 100}%` }} viewport={{ once: true }}
            transition={{ duration: 0.8 }} className="bg-emerald-500 flex items-center justify-center text-white text-xs font-bold" >
            {just > 0 && `${just}س مبرر`}
          </motion.div>
          <motion.div initial={{ width: 0 }} whileInView={{ width: `${(unj / total) * 100}%` }} viewport={{ once: true }}
            transition={{ duration: 0.8, delay: 0.15 }} className="bg-red-500 flex items-center justify-center text-white text-xs font-bold">
            {unj > 0 && `${unj}س غير مبرر`}
          </motion.div>
        </div>
        <div className="flex justify-between mt-1.5 text-[10px] text-muted-foreground">
          <span>مبرر {((just / total) * 100).toFixed(0)}%</span>
          <span className="text-red-500">غير مبرر {((unj / total) * 100).toFixed(0)}%</span>
        </div>
      </div>
      {/* top absent mini list */}
      {top.length > 0 && (
        <div className="border-t pt-3 space-y-1.5">
          <p className="text-[10px] font-bold text-muted-foreground mb-1">أكثر التلاميذ غياباً:</p>
          {top.map((a, i) => (
            <div key={a.id} className="flex items-center gap-2 text-xs">
              <span className={`w-5 text-center font-bold ${i < 3 ? "text-red-500" : "text-muted-foreground"}`}>{i + 1}</span>
              <span className="flex-1 truncate">{a.nomPrenom}</span>
              <span className="text-muted-foreground text-[10px]">{a.classe}</span>
              <span className="font-bold tabular-nums text-red-500 w-14 text-left">{a.totalHours}س</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/* ───────── 5d. المتحسنون والمتراجعون ───────── */

function ProgressLeaders({ rows }: { rows: ResultRow[] }) {
  const prog = rows
    .map(r => ({ r, d: r.t3Avg !== null && r.t1Avg !== null ? r.t3Avg - r.t1Avg : null }))
    .filter((x): x is { r: ResultRow; d: number } => x.d !== null)
    .sort((a, b) => b.d - a.d);
  const gainers = prog.slice(0, 5);
  const decliners = prog.slice(-5).reverse();
  const Row = ({ x, i, up }: { x: { r: ResultRow; d: number }; i: number; up: boolean }) => (
    <div key={x.r.student.id} className="flex items-center gap-2 text-xs py-1">
      <span className="w-5 text-center font-bold text-muted-foreground">{i + 1}</span>
      <span className="flex-1 truncate">{x.r.student.nomPrenom}</span>
      <span className="text-[10px] text-muted-foreground tabular-nums">{x.r.t1Avg?.toFixed(1)}→{x.r.t3Avg?.toFixed(1)}</span>
      <span className={`font-bold tabular-nums w-14 text-left ${up ? "text-emerald-600" : "text-red-500"}`}>
        {up ? "+" : ""}{x.d.toFixed(2)}
      </span>
    </div>
  );
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm">
      <h3 className="text-center text-lg font-bold mb-4 flex items-center justify-center gap-2">
        <TrendingUp className="w-5 h-5 text-emerald-600" /> تطور التلاميذ (ف1 ← ف3)
      </h3>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <p className="text-xs font-bold text-emerald-600 mb-2 flex items-center gap-1">▲ أكبر المتحسنين</p>
          {gainers.length ? gainers.map((x, i) => <Row key={x.r.student.id} x={x} i={i} up />) : <p className="text-xs text-muted-foreground">لا توجد بيانات</p>}
        </div>
        <div>
          <p className="text-xs font-bold text-red-500 mb-2 flex items-center gap-1">▼ أكبر المتراجعين</p>
          {decliners.length ? decliners.map((x, i) => <Row key={x.r.student.id} x={x} i={i} up={false} />) : <p className="text-xs text-muted-foreground">لا توجد بيانات</p>}
        </div>
      </div>
    </div>
  );
}

/* ───────── 6. نتائج المواد ───────── */

function SubjectsChart({ stats }: { stats: StatsResp | null }) {
  const subs = (stats?.gradesBySubject ?? []).filter(s => s.average > 0).sort((a, b) => b.average - a.average);
  if (!subs.length) return null;
  const max = Math.max(...subs.map(s => s.average), 1);
  return (
    <div className="rounded-2xl border bg-card p-5 shadow-sm">
      <h3 className="text-center text-lg font-bold mb-5 flex items-center justify-center gap-2">
        <BookOpen className="w-5 h-5 text-emerald-600" /> نتائج المواد — متوسط الدرجات
      </h3>
      <div className="space-y-2 max-h-96 overflow-y-auto pe-1">
        {subs.map((s, i) => (
          <div key={s.subject} className="flex items-center gap-3">
            <span className="w-36 truncate text-xs font-medium" title={s.subject}>{s.subject}</span>
            <div className="flex-1 h-5 rounded-full bg-muted overflow-hidden">
              <motion.div
                initial={{ width: 0 }} whileInView={{ width: `${(s.average / max) * 100}%` }} viewport={{ once: true }}
                transition={{ duration: 0.6, delay: i * 0.04 }}
                className={`h-full rounded-full ${s.average >= 10 ? "bg-emerald-500" : "bg-red-400"}`}
              />
            </div>
            <span className={`w-14 text-xs font-bold tabular-nums text-left ${s.average >= 10 ? "text-emerald-600" : "text-red-500"}`}>
              {s.average.toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/* ───────── 7. المتفوقين ───────── */

function HonorsList({ s }: { s: Stats }) {
  return (
    <div className="rounded-2xl border bg-card p-3 shadow-sm divide-y">
      {s.scored.slice(0, 10).map(({ r, v }, i) => (
        <motion.div key={r.student.id}
          initial={{ opacity: 0, x: -12 }} whileInView={{ opacity: 1, x: 0 }} viewport={{ once: true }}
          transition={{ delay: i * 0.05 }}
          className="flex items-center gap-3 py-2 px-1 text-sm hover:bg-muted/40 rounded">
          <span className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-extrabold ${i < 3 ? "bg-amber-100 text-amber-600" : "bg-muted text-muted-foreground"}`}>
            {i + 1}
          </span>
          <span className="flex-1 truncate font-medium">{r.student.nomPrenom}</span>
          <span className="text-xs text-muted-foreground">{r.student.niveau} · {r.student.classe}</span>
          <span className={`w-14 text-center font-bold tabular-nums ${v >= 10 ? "text-emerald-600" : "text-red-500"}`}>{v.toFixed(2)}</span>
        </motion.div>
      ))}
      {s.scored.length === 0 && <p className="text-sm text-muted-foreground text-center py-6">لا توجد درجات بعد</p>}
    </div>
  );
}

/* ───────── 8. قائمة التلاميذ ───────── */

function StudentRoster({ rows, t }: { rows: ResultRow[]; t: string }) {
  const [sortKey, setSortKey] = useState<"avg" | "name">("avg");
  const [sortDir, setSortDir] = useState<-1 | 1>(-1);
  const data = useMemo(() => {
    const arr = rows.map(r => ({ r, v: periodAvg(r, t) }));
    arr.sort((a, b) => {
      if (sortKey === "name") return sortDir * a.r.student.nomPrenom.localeCompare(b.r.student.nomPrenom, "ar");
      return sortDir * (((a.v ?? -1) - (b.v ?? -1)));
    });
    return arr;
  }, [rows, t, sortKey, sortDir]);

  const toggle = (k: "avg" | "name") => {
    if (sortKey === k) setSortDir(d => (d === -1 ? 1 : -1));
    else { setSortKey(k); setSortDir(k === "avg" ? -1 : 1); }
  };

  return (
    <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
      <div className="overflow-x-auto max-h-[32rem] overflow-y-auto">
        <table className="w-full text-sm">
          <thead className="sticky top-0 bg-muted/80 backdrop-blur z-10">
            <tr className="text-xs text-muted-foreground">
              <th className="px-4 py-2.5 text-right font-bold">#</th>
              <th className="px-4 py-2.5 text-right font-bold cursor-pointer select-none" onClick={() => toggle("name")}>
                التلميذ {sortKey === "name" && (sortDir === -1 ? "↓" : "↑")}
              </th>
              <th className="px-4 py-2.5 text-center font-bold">المستوى</th>
              <th className="px-4 py-2.5 text-center font-bold">القسم</th>
              <th className="px-4 py-2.5 text-center font-bold">ف1</th>
              <th className="px-4 py-2.5 text-center font-bold">ف2</th>
              <th className="px-4 py-2.5 text-center font-bold">ف3</th>
              <th className="px-4 py-2.5 text-center font-bold cursor-pointer select-none" onClick={() => toggle("avg")}>
                {TRIM_LABEL[t]} {sortKey === "avg" && (sortDir === -1 ? "↓" : "↑")}
              </th>
              <th className="px-4 py-2.5 text-center font-bold">النتيجة</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {data.map(({ r, v }, i) => (
              <tr key={r.student.id} className="hover:bg-muted/30 transition-colors">
                <td className="px-4 py-2 text-muted-foreground tabular-nums text-xs">{i + 1}</td>
                <td className="px-4 py-2 font-medium">{r.student.nomPrenom}</td>
                <td className="px-4 py-2 text-center text-xs">{r.student.niveau}</td>
                <td className="px-4 py-2 text-center text-xs">{r.student.classe}</td>
                <td className="px-4 py-2 text-center tabular-nums text-xs">{r.t1Avg?.toFixed(2) ?? "—"}</td>
                <td className="px-4 py-2 text-center tabular-nums text-xs">{r.t2Avg?.toFixed(2) ?? "—"}</td>
                <td className="px-4 py-2 text-center tabular-nums text-xs">{r.t3Avg?.toFixed(2) ?? "—"}</td>
                <td className={`px-4 py-2 text-center font-bold tabular-nums ${v !== null && v >= 10 ? "text-emerald-600" : v !== null ? "text-red-500" : "text-muted-foreground"}`}>
                  {v !== null ? v.toFixed(2) : "—"}
                </td>
                <td className="px-4 py-2 text-center">
                  {v !== null && (
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${v >= 10 ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-600"}`}>
                      {v >= 10 ? "ناجح" : "راسب"}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-[10px] text-muted-foreground text-center py-2 border-t">{data.length} تلميذاً · اضغط على «التلميذ» أو المعدل للفرز</p>
    </div>
  );
}

/* ───────── Page ───────── */

export default function CouncilsPage() {
  const [results, setResults] = useState<ResultRow[]>([]);
  const [statsResp, setStatsResp] = useState<StatsResp | null>(null);
  const [niveau, setNiveau] = useState<string>("");
  const [classe, setClasse] = useState<string>("");
  const [trimestre, setTrimestre] = useState<string>("annual");
  const [annee, setAnnee] = useState<string>("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${BASE}api/school`, { credentials: "include" })
      .then(r => r.ok ? r.json() : null)
      .then(d => { if (d?.annee) setAnnee(d.annee); })
      .catch(() => {});
  }, []);

  // Available years: current school year + 4 previous
  const yearOptions = useMemo(() => {
    const cur = parseInt(annee.slice(0, 4), 10);
    if (!cur) return annee ? [annee] : [];
    return Array.from({ length: 5 }, (_, i) => `${cur - i}-${cur - i + 1}`);
  }, [annee]);

  const fetchData = useCallback(async () => {
    if (!annee) return;
    setLoading(true);
    try {
      const p = new URLSearchParams({ annee });
      if (niveau) p.set("niveau", niveau);
      const [r1, r2] = await Promise.all([
        fetch(`${BASE}api/results?${p}`, { credentials: "include" }),
        fetch(`${BASE}api/stats?${p}`, { credentials: "include" }),
      ]);
      if (r1.ok) setResults(await r1.json());
      if (r2.ok) setStatsResp(await r2.json());
    } finally { setLoading(false); }
  }, [niveau, annee]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const downloadPptx = async () => {
    try {
      const p = new URLSearchParams({ annee, trimestre });
      if (niveau) p.set("niveau", niveau);
      if (classe) p.set("classe", classe);
      const res = await fetch(`${BASE}api/stats/pptx?${p}`, { credentials: "include" });
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `councils-${annee}.pptx`;
      a.click();
      URL.revokeObjectURL(a.href);
    } catch { /* silent */ }
  };

  const classOptions = useMemo(
    () => [...new Set(results.map(r => r.student.classe))].sort((a, b) => a.localeCompare(b, "ar", { numeric: true })),
    [results],
  );
  const rows = useMemo(() => (classe ? results.filter(r => r.student.classe === classe) : results), [results, classe]);
  const stats = useMemo(() => computeStats(rows, trimestre), [rows, trimestre]);
  const groups = useMemo(() => {
    const map: Record<string, ResultRow[]> = {};
    for (const r of rows) {
      const key = `${r.student.niveau}-${r.student.classe}`;
      (map[key] ??= []).push(r);
    }
    const levelOrder = new Map(LEVELS.map((l, i) => [l, i]));
    return Object.entries(map).sort(([a], [b]) => {
      const ia = a.indexOf("-"), ib = b.indexOf("-");
      const dl = (levelOrder.get(a.slice(0, ia)) ?? 99) - (levelOrder.get(b.slice(0, ib)) ?? 99);
      if (dl !== 0) return dl;
      return a.slice(ia + 1).localeCompare(b.slice(ib + 1), "ar", { numeric: true });
    });
  }, [rows]);

  const curStats = computeStats(rows, trimestre);

  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
      transition={{ duration: 0.35 }}
      className="p-6 space-y-6 max-w-7xl mx-auto"
    >
      {/* Sticky header + filters */}
      <div className="sticky top-0 z-30 -mx-6 px-6 py-3 bg-background/85 backdrop-blur-md border-b">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <motion.div initial={{ opacity: 0, x: -20 }} animate={{ opacity: 1, x: 0 }}>
            <h1 className="text-2xl font-bold flex items-center gap-2">
              <ClipboardList className="w-6 h-6 text-violet-500" />
              مجالس الأقسام
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5">عرض تحليلي شامل للنتائج · {annee}</p>
          </motion.div>
          <div className="flex gap-2 flex-wrap no-print">
          <Select value={annee} onValueChange={setAnnee}>
            <SelectTrigger className="w-32"><SelectValue placeholder="السنة" /></SelectTrigger>
            <SelectContent>
              {yearOptions.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={trimestre} onValueChange={setTrimestre}>
            <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(TRIM_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={niveau || "__all__"} onValueChange={v => { setNiveau(v === "__all__" ? "" : v); setClasse(""); }}>
            <SelectTrigger className="w-36"><SelectValue placeholder="كل المستويات" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">كل المستويات</SelectItem>
              {LEVELS.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={classe || "__all__"} onValueChange={v => setClasse(v === "__all__" ? "" : v)}>
            <SelectTrigger className="w-36"><SelectValue placeholder="كل الأفواج" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">كل الأفواج</SelectItem>
              {classOptions.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="w-4 h-4 ms-1" /> طباعة
          </Button>
          <Button size="sm" className="bg-emerald-600 hover:bg-emerald-700" onClick={downloadPptx}>
            <FileBarChart className="w-4 h-4 ms-1" /> PowerPoint
          </Button>
          </div>
        </div>
        {/* Quick-jump nav */}
        <nav className="flex gap-1.5 mt-2 overflow-x-auto pb-1 no-print">
          {[
            ["overview", "نظرة عامة"], ["gender", "الجنس"], ["levels", "المستويات"],
            ["classes", "الأفواج"], ["certs", "الشهادات"], ["subjects", "المواد"],
            ["analysis", "التحليلات"], ["honors", "المتفوقون"], ["roster", "التلاميذ"],
          ].map(([id, label]) => (
            <a key={id} href={`#${id}`}
              className="shrink-0 px-3 py-1 rounded-full text-xs font-medium bg-muted/70 hover:bg-violet-100 hover:text-violet-700 dark:hover:bg-violet-950/40 transition">
              {label}
            </a>
          ))}
        </nav>
      </div>

      {loading ? (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-32 rounded-2xl bg-muted animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* 1 — نظرة عامة */}
          <div id="overview" className="scroll-mt-40"><OverviewKpis rows={rows} t={trimestre} /></div>

          {/* 2+3 — الجنس والمستوى */}
          <div className="grid lg:grid-cols-2 gap-6">
            <Section id="gender" icon={Users} title="حسب الجنس" subtitle="مقارنة بين الذكور والإناث">
              <GenderSection rows={rows} t={trimestre} stats={statsResp} />
            </Section>
            <Section id="levels" icon={Layers} title="حسب المستوى" subtitle="نسبة النجاح لكل مستوى">
              <LevelBars rows={rows} t={trimestre} />
            </Section>
          </div>

          {/* 4 — الأقسام */}
          <Section id="classes" icon={LayoutGrid} title="حسب الأفواج" subtitle={`${groups.length} قسماً — اضغط على أي قسم لعرض الترتيب`}>
            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {groups.map(([key, classRows], i) => (
                <ClassCouncilCard key={key} classKey={key} rows={classRows} trimestre={trimestre} index={i} />
              ))}
            </div>
          </Section>

          {/* 5+6 — الشهادات والمواد */}
          <div className="grid lg:grid-cols-2 gap-6">
            <Section id="certs" icon={GraduationCap} title="توزيع الشهادات" subtitle="توزيع المعدلات على فئات الشهادات">
              <CertificatesDist rows={rows} t={trimestre} />
            </Section>
            <Section id="subjects" icon={BookOpen} title="نتائج المواد" subtitle="متوسط كل مادة على مستوى المؤسسة">
              <SubjectsChart stats={statsResp} />
            </Section>
          </div>

          <div id="analysis" className="scroll-mt-40">{/* 5e — تحليلات متقدمة: تطور الفصول + الغيابات + المتحسنون */}
          <div className="grid lg:grid-cols-3 gap-6">
            <TrimesterTrend rows={rows} />
            <AbsenceAnalysis stats={statsResp} />
            <ProgressLeaders rows={rows} />
          </div>
          </div>

          {/* 7+8 — المتفوقون وقائمة التلاميذ */}
          <div className="grid lg:grid-cols-3 gap-6">
            <Section id="honors" icon={Trophy} title="المتفوقون" subtitle="أعلى 10 معدلات">
              <HonorsList s={curStats} />
            </Section>
            <div className="lg:col-span-2">
              <Section id="roster" icon={Users} title="قائمة التلاميذ" subtitle="جميع التلاميذ مع معدلات الفصول">
                <StudentRoster rows={rows} t={trimestre} />
              </Section>
            </div>
          </div>
        </>
      )}
    </motion.div>
  );
}
