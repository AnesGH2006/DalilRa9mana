import { useState, useEffect, useCallback, useMemo } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import {
  ChevronLeft, ChevronRight, LayoutGrid, Layers, Trophy, Users, Target, TrendingUp,
  UserCheck, UserMinus, Printer, Presentation, Calendar, ListChecks,
} from "lucide-react";
import { SCHOOL_LEVELS } from "@/lib/deployment";

const BASE = import.meta.env.BASE_URL;
const LEVELS = SCHOOL_LEVELS;

interface ResultRow {
  student: { id: string; nomPrenom: string; niveau: string; classe: string };
  annualAvg: number | null;
  t1Avg: number | null;
  t2Avg: number | null;
  t3Avg: number | null;
  passed: boolean;
  rank: number | null;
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
  const avg = total ? scored.reduce((s, x) => s + x.v, 0) / total : null;
  return { scored, total, passed, failed: total - passed, rate: total ? (passed / total) * 100 : 0, avg };
}
type Stats = ReturnType<typeof computeStats>;

/* ───────────── Slides ───────────── */

function Kpi({ icon: Icon, value, label, className, i }: {
  icon: React.ElementType; value: string | number; label: string; className: string; i: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.07 }}
      className={`rounded-3xl text-white text-center py-6 px-4 shadow-lg ${className}`}
    >
      <div className="w-12 h-12 rounded-full bg-white/20 mx-auto flex items-center justify-center">
        <Icon className="w-6 h-6" />
      </div>
      <p className="text-5xl font-extrabold mt-3 tabular-nums">{value}</p>
      <p className="text-sm opacity-80 mt-1">{label}</p>
    </motion.div>
  );
}

function ResultsChart({ s }: { s: Stats }) {
  const pct = (n: number) => (s.total ? (n / s.total) * 100 : 0);
  const bars = [
    { label: "إجمالي التلاميذ", count: s.total, p: 100, color: "#1f7a4a" },
    { label: "الناجحون", count: s.passed, p: pct(s.passed), color: "#2d7d4d" },
    { label: "الراسبون", count: s.failed, p: pct(s.failed), color: "#b9525b" },
  ];
  const colsCls = "grid grid-cols-3 gap-[10%] px-[4%]";
  return (
    <div className="rounded-[2rem] border bg-card p-6 shadow-sm">
      <h3 className="text-center text-2xl font-extrabold mb-6">توزيع النتائج</h3>
      <div dir="ltr">
        <div className="flex gap-2">
          <div className="relative h-64 w-10 text-[11px] text-muted-foreground">
            {[100, 75, 50, 25, 0].map(t => (
              <span key={t} className="absolute right-1 -translate-y-1/2" style={{ top: `${100 - t}%` }}>{t}%</span>
            ))}
          </div>
          <div className="relative h-64 flex-1">
            {[100, 75, 50, 25, 0].map(t => (
              <div key={t} className="absolute inset-x-0 border-t border-dashed border-border" style={{ top: `${100 - t}%` }} />
            ))}
            <div className="absolute inset-x-0 border-t-2 border-dotted border-red-400/80" style={{ top: "50%" }} />
            <div className={`absolute inset-0 items-end ${colsCls}`}>
              {bars.map((b, i) => (
                <div key={b.label} className="relative h-full flex items-end">
                  <motion.div
                    className="relative w-full rounded-t-xl flex items-center justify-center text-white font-extrabold text-xl"
                    style={{ background: b.color }}
                    initial={{ height: 0 }} animate={{ height: `${b.p}%` }}
                    transition={{ delay: 0.2 + i * 0.1, duration: 0.6 }}
                  >
                    <span className="tabular-nums">{b.count}</span>
                    <span className="absolute -top-7 left-1/2 -translate-x-1/2 text-foreground text-base">{Math.round(b.p)}%</span>
                  </motion.div>
                </div>
              ))}
            </div>
          </div>
        </div>
        <div className={`ml-12 mt-2 text-sm text-muted-foreground text-center ${colsCls}`} dir="rtl">
          {bars.map(b => <span key={b.label}>{b.label}</span>)}
        </div>
      </div>
    </div>
  );
}

function OverviewSlide({ s }: { s: Stats }) {
  const kpis = [
    { icon: Users, value: s.total, label: "إجمالي التلاميذ", className: "bg-[#1f7a4a]" },
    { icon: UserCheck, value: s.passed, label: "الناجحون", className: "bg-[#2d7d4d]" },
    { icon: UserMinus, value: s.failed, label: "الراسبون", className: "bg-[#b9525b]" },
    { icon: TrendingUp, value: `${s.rate.toFixed(1)}%`, label: "نسبة النجاح", className: "bg-[#3f7f6b]" },
    { icon: Target, value: s.avg !== null ? s.avg.toFixed(2) : "—", label: "المعدل العام", className: "bg-[#6b5bcd]" },
  ];
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {kpis.map((k, i) => <Kpi key={k.label} {...k} i={i} />)}
      </div>
      <ResultsChart s={s} />
    </div>
  );
}

function LevelSlide({ rows, t }: { rows: ResultRow[]; t: string }) {
  const data = LEVELS.map(l => ({ l, s: computeStats(rows.filter(r => r.student.niveau === l), t) })).filter(x => x.s.total > 0);
  return (
    <div className="rounded-[2rem] border bg-card p-6 space-y-4">
      {data.map(({ l, s }, i) => (
        <div key={l} className="flex items-center gap-4">
          <span className="w-28 font-bold text-sm">{l}</span>
          <div className="flex-1 h-8 rounded-full bg-muted overflow-hidden">
            <motion.div className="h-full bg-[#2d7d4d] flex items-center px-3 text-white text-xs font-bold"
              initial={{ width: 0 }} animate={{ width: `${s.rate}%` }} transition={{ delay: i * 0.08, duration: 0.6 }}>
              {Math.round(s.rate)}%
            </motion.div>
          </div>
          <span className="w-24 text-xs text-muted-foreground tabular-nums">{s.passed}/{s.total} · {s.avg?.toFixed(2)}</span>
        </div>
      ))}
      {data.length === 0 && <p className="text-center text-muted-foreground">لا توجد بيانات</p>}
    </div>
  );
}

function RankList({ s, limit }: { s: Stats; limit?: number }) {
  const list = limit ? s.scored.slice(0, limit) : s.scored;
  return (
    <div className="rounded-[2rem] border bg-card p-4 divide-y">
      {list.map(({ r, v }, i) => (
        <div key={r.student.id} className="flex items-center gap-3 py-2 px-2 text-sm">
          <span className={`w-7 text-center font-extrabold tabular-nums ${i < 3 ? "text-amber-600" : "text-muted-foreground"}`}>{i + 1}</span>
          <span className="flex-1 truncate">{r.student.nomPrenom}</span>
          <span className="text-xs text-muted-foreground">{r.student.niveau} · {r.student.classe}</span>
          <span className={`w-14 text-center font-bold tabular-nums ${v >= 10 ? "text-emerald-600" : "text-red-500"}`}>{v.toFixed(2)}</span>
        </div>
      ))}
    </div>
  );
}

/* ───────────── Page ───────────── */

const TABS = [
  { id: "overview", label: "نظرة عامة", title: "نظرة عامة على النتائج", icon: LayoutGrid, tone: "bg-[#2f6fcb] text-white border-transparent" },
  { id: "level", label: "حسب المستوى", title: "النتائج حسب المستوى", icon: Layers, tone: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  { id: "honors", label: "المتفوقون", title: "قائمة المتفوقين", icon: Trophy, tone: "bg-emerald-50 text-emerald-800 border-emerald-200" },
  { id: "students", label: "قائمة التلاميذ", title: "قائمة التلاميذ", icon: ListChecks, tone: "bg-stone-50 text-stone-700 border-stone-200" },
] as const;

export default function CouncilsPage() {
  const [results, setResults] = useState<ResultRow[]>([]);
  const [niveau, setNiveau] = useState("");
  const [classe, setClasse] = useState("");
  const [trimestre, setTrimestre] = useState("1");
  const [annee, setAnnee] = useState("2026-2027");
  const [tab, setTab] = useState(0);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`${BASE}api/school`, { credentials: "include" })
      .then(r => (r.ok ? r.json() : null))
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
  useEffect(() => { void fetchData(); }, [fetchData]);

  const classes = useMemo(
    () => [...new Set(results.map(r => r.student.classe))].sort((a, b) => a.localeCompare(b, "ar", { numeric: true })),
    [results],
  );
  const rows = useMemo(() => (classe ? results.filter(r => r.student.classe === classe) : results), [results, classe]);
  const stats = useMemo(() => computeStats(rows, trimestre), [rows, trimestre]);

  const downloadPptx = async () => {
    const p = new URLSearchParams({ annee, trimestre });
    if (niveau) p.set("niveau", niveau);
    if (classe) p.set("classe", classe);
    const res = await fetch(`${BASE}api/stats/pptx?${p}`, { credentials: "include" });
    if (!res.ok) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = `stats-${annee}.pptx`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const cur = TABS[tab]!;
  const sel = "h-10 rounded-full bg-card text-sm";

  return (
    <div className="min-h-screen bg-[#fbfaf5]">
      {/* Top bar: filters */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3 px-6 py-3 border-b bg-white/70 backdrop-blur">
        <div>
          <h1 className="text-xl font-extrabold">مجالس الأقسام</h1>
          <p className="text-xs text-muted-foreground">عرض تحليلي للنتائج</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Calendar className="w-4 h-4 text-muted-foreground" />
          <span className={`${sel} px-4 inline-flex items-center border`}>{annee}</span>
          <Select value={trimestre} onValueChange={setTrimestre}>
            <SelectTrigger className={`${sel} w-36 border-emerald-400`}><SelectValue /></SelectTrigger>
            <SelectContent>
              {Object.entries(TRIM_LABEL).map(([k, v]) => <SelectItem key={k} value={k}>{v}</SelectItem>)}
            </SelectContent>
          </Select>
          <Layers className="w-4 h-4 text-muted-foreground" />
          <Select value={niveau || "__all__"} onValueChange={v => { setNiveau(v === "__all__" ? "" : v); setClasse(""); }}>
            <SelectTrigger className={`${sel} w-36`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">كل المستويات</SelectItem>
              {LEVELS.map(l => <SelectItem key={l} value={l}>{l}</SelectItem>)}
            </SelectContent>
          </Select>
          <Users className="w-4 h-4 text-muted-foreground" />
          <Select value={classe || "__all__"} onValueChange={v => setClasse(v === "__all__" ? "" : v)}>
            <SelectTrigger className={`${sel} w-32`}><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">كل الأفواج</SelectItem>
              {classes.map(c => <SelectItem key={c} value={c}>{c}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Tab pills + prev/next (RTL: previous on the right) */}
      <div className="no-print flex flex-wrap items-center gap-2 px-6 py-3 border-b bg-white/50">
        <Button className="rounded-full bg-[#1d7a4f] hover:bg-[#186a43] text-white gap-1 h-10 px-5"
          disabled={tab === 0} onClick={() => setTab(t => Math.max(0, t - 1))}>
          السابق <ChevronRight className="w-4 h-4" />
        </Button>
        {TABS.map((t, i) => (
          <button key={t.id} onClick={() => setTab(i)}
            className={`h-10 px-4 rounded-full border text-sm font-semibold inline-flex items-center gap-2 transition
              ${t.tone} ${i === tab ? "ring-2 ring-offset-1 ring-emerald-400" : "opacity-80 hover:opacity-100"}`}>
            {t.label} <t.icon className="w-4 h-4" />
          </button>
        ))}
        <Button className="rounded-full bg-gradient-to-l from-[#b0424d] to-[#6b5bcd] text-white gap-1 h-10 px-5 ms-auto"
          disabled={tab === TABS.length - 1} onClick={() => setTab(t => Math.min(TABS.length - 1, t + 1))}>
          <ChevronLeft className="w-4 h-4" /> التالي
        </Button>
      </div>

      {/* Slide */}
      <div className="max-w-6xl mx-auto px-6 py-8 space-y-6">
        <div className="text-center">
          <h2 className="text-3xl font-extrabold">{cur.title}</h2>
          <p className="text-muted-foreground mt-1">{TRIM_LABEL[trimestre]} ▪ {classe ? `${niveau || ""} ${classe}` : niveau || "كل المستويات"}</p>
        </div>

        <div className="flex gap-2 no-print">
          <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => window.print()}>
            <Printer className="w-3.5 h-3.5" /> طباعة
          </Button>
          <Button size="sm" variant="outline" className="gap-1.5 h-8 text-xs" onClick={() => void downloadPptx()}>
            <Presentation className="w-3.5 h-3.5" /> PowerPoint
          </Button>
        </div>

        <AnimatePresence mode="wait">
          <motion.div key={loading ? "loading" : cur.id} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
            {loading ? (
              <div className="h-64 rounded-3xl bg-muted animate-pulse" />
            ) : stats.total === 0 ? (
              <div className="rounded-3xl border border-dashed p-16 text-center text-muted-foreground">لا توجد نتائج</div>
            ) : cur.id === "overview" ? <OverviewSlide s={stats} />
              : cur.id === "level" ? <LevelSlide rows={rows} t={trimestre} />
              : cur.id === "honors" ? <RankList s={stats} limit={10} />
              : <RankList s={stats} />}
          </motion.div>
        </AnimatePresence>
      </div>
    </div>
  );
}