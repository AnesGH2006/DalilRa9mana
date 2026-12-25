import { useState, useEffect, useCallback } from "react";
import { useToast } from "@/hooks/use-toast";
import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Bot, Download, Key, Trash2, Copy, Check, Monitor, Wifi,
  FolderSync, Shield, RefreshCw, Plus, CheckCircle2, Circle,
  Terminal, AlertTriangle, Server, Eye, EyeOff, Laptop,
} from "lucide-react";

const BASE = import.meta.env.BASE_URL;

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.4 } },
};

const cardVariants = {
  initial: { opacity: 0, y: 20 },
  animate: (i: number) => ({
    opacity: 1, y: 0,
    transition: { delay: i * 0.07, duration: 0.4 },
  }),
};

interface AgentToken {
  id: string;
  deviceName: string;
  createdAt: string;
  expiresAt: string;
  lastSeenAt?: string;
}

const STEPS = [
  {
    icon: Download,
    color: "from-blue-500 to-indigo-600",
    title: "حمّل وثبّت الوكيل",
    desc: "نزّل مثبّت Windows وشغّله — لا يحتاج Node.js أو أي أدوات مطوّر.",
  },
  {
    icon: Server,
    color: "from-violet-500 to-purple-600",
    title: "انسخ عنوان الخادم",
    desc: "عنوان المنصة يظهر في البطاقة أدناه — انسخه بلصقة واحدة.",
  },
  {
    icon: Key,
    color: "from-emerald-500 to-teal-600",
    title: "أنشئ رمز وكيل",
    desc: "سمِّ جهازك وأنشئ رمزاً خاصاً — يُعرض مرة واحدة فقط.",
  },
  {
    icon: Wifi,
    color: "from-amber-500 to-orange-600",
    title: "الصق الرمز في الوكيل",
    desc: "في شاشة الاتصال بالوكيل: الصق الرابط والرمز ثم «اتصال».",
  },
  {
    icon: FolderSync,
    color: "from-cyan-500 to-sky-600",
    title: "حدّد المجلدات المسموحة",
    desc: "في تبويب الصلاحيات داخل الوكيل أضف مجلدات التقارير المسموح الوصول إليها.",
  },
];

const FEATURES = [
  { icon: FolderSync, color: "text-cyan-500",    label: "مزامنة ملفات Excel تلقائياً عند اكتشافها" },
  { icon: Shield,     color: "text-emerald-500", label: "وصول مقيّد بمجلدات محددة فقط" },
  { icon: Wifi,       color: "text-blue-500",    label: "اتصال دائم عبر WebSocket مع إعادة اتصال تلقائية" },
  { icon: Monitor,    color: "text-violet-500",  label: "يعمل في الخلفية من علبة النظام" },
  { icon: Shield,     color: "text-amber-500",   label: "الرمز مشفّر داخل الوكيل" },
  { icon: RefreshCw,  color: "text-fuchsia-500", label: "تشغيل تلقائي عند بدء Windows" },
];

function CopyButton({ text, label }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <Button size="sm" variant="outline" onClick={copy} className="gap-1.5 h-8 text-xs">
      {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
      {copied ? "تم النسخ" : (label ?? "نسخ")}
    </Button>
  );
}

export default function AgentSetupPage() {
  const { toast } = useToast();
  const [tokens, setTokens] = useState<AgentToken[]>([]);
  const [deviceName, setDeviceName] = useState("");
  const [creating, setCreating] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [showToken, setShowToken] = useState(false);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [pinging, setPinging] = useState<string | null>(null);
  const [loadingTokens, setLoadingTokens] = useState(true);
  const [downloading, setDownloading] = useState(false);
  const [installerReady, setInstallerReady] = useState<boolean | null>(null);
  const [taskText, setTaskText] = useState("");
  const [taskRunning, setTaskRunning] = useState(false);
  const [taskSteps, setTaskSteps] = useState<{ label: string; ok?: boolean }[]>([]);
  const [taskFinal, setTaskFinal] = useState("");

  const serverUrl =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://dalilra9mana.onrender.com";

  const fetchTokens = useCallback(async () => {
    setLoadingTokens(true);
    try {
      const res = await fetch(`${BASE}api/agent/tokens`, { credentials: "include" });
      if (res.ok) setTokens(await res.json());
    } finally {
      setLoadingTokens(false);
    }
  }, []);

  useEffect(() => { fetchTokens(); }, [fetchTokens]);

  useEffect(() => {
    fetch(`${BASE}api/agent/download`, { method: "HEAD", credentials: "include" })
      .then(r => setInstallerReady(r.ok))
      .catch(() => setInstallerReady(false));
  }, []);

  const downloadInstaller = () => {
    setDownloading(true);
    const link = document.createElement("a");
    link.href = `${BASE}api/agent/download`;
    link.rel = "noopener noreferrer";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => setDownloading(false), 1500);
  };

  const createToken = async () => {
    const name = deviceName.trim();
    if (!name) return;
    setCreating(true);
    try {
      const res = await fetch(`${BASE}api/agent/token`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceName: name }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setNewToken(data.token);
      setShowToken(true);
      setDeviceName("");
      fetchTokens();
      toast({ title: "تم إنشاء الرمز بنجاح", description: "انسخه الآن — لن يُعرض مرة أخرى." });
    } catch (err: any) {
      toast({ title: "خطأ", description: err.message, variant: "destructive" });
    } finally {
      setCreating(false);
    }
  };

  const pingAgent = async (id: string) => {
    setPinging(id);
    try {
      const res = await fetch(`${BASE}api/agent/command`, {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ agentTokenId: id, action: "syncData", payload: {} }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        toast({ title: "الوكيل يستجيب", description: "الاتصال يعمل — الأوامر تصل للجهاز." });
      } else {
        toast({
          title: "الوكيل لا يستجيب",
          description: data?.message || data?.error || "تأكد أن تطبيق الوكيل شغال ومسجل الدخول.",
          variant: "destructive",
        });
      }
    } catch {
      toast({ title: "خطأ في الاتصال", description: "تعذر الوصول للخادم.", variant: "destructive" });
    } finally {
      setPinging(null);
    }
  };

  const revokeToken = async (id: string) => {
    setRevoking(id);
    try {
      const res = await fetch(`${BASE}api/agent/tokens/${id}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (!res.ok) throw new Error(await res.text());
      setTokens(t => t.filter(x => x.id !== id));
      toast({ title: "تم إلغاء الرمز" });
    } catch (err: any) {
      toast({ title: "خطأ", description: err.message, variant: "destructive" });
    } finally {
      setRevoking(null);
    }
  };

  const SUGGESTED_TASKS = [
    "ادخل يوتيوب وابحث عن Valorant",
    "افتح كروم ودوّر على آخر أخبار الرياضة",
    "نظّم ملفاتي في مجلد Documents — رتّب حسب النوع والتاريخ",
    "شوف سطح مكتبي الحين وقلّي وش مفتوح",
    "احسب مساحة الملفات في مجلد Downloads",
  ];

  const runTask = async (text?: string) => {
    const task = (text ?? taskText).trim();
    if (!task || taskRunning) return;
    setTaskRunning(true);
    setTaskSteps([]);
    setTaskFinal("");
    try {
      const res = await fetch(`${BASE}api/assistant/run`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ messages: [{ role: "user", content: task }] }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { error?: string }).error || `HTTP ${res.status}`);
      }
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const chunks = buf.split("\n\n");
        buf = chunks.pop() ?? "";
        for (const chunk of chunks) {
          let evtName = "";
          let dataStr = "";
          for (const line of chunk.split("\n")) {
            if (line.startsWith("event: ")) evtName = line.slice(7).trim();
            if (line.startsWith("data: ")) dataStr = line.slice(6).trim();
          }
          if (!dataStr) continue;
          let data: any;
          try { data = JSON.parse(dataStr); } catch { continue; }
          if (evtName === "step") {
            if (data.type === "final") {
              setTaskFinal(data.content ?? "");
            } else if (data.type === "tool_call") {
              setTaskSteps(prev => [...prev, { label: data.tool_label || data.tool || "أداة" }]);
            } else if (data.type === "tool_result") {
              setTaskSteps(prev => {
                const next = [...prev];
                const idx = next.map(s => s.ok).lastIndexOf(undefined);
                if (idx >= 0) next[idx] = { ...next[idx], ok: data.success !== false };
                return next;
              });
            }
          } else if (evtName === "error") {
            setTaskFinal(`❌ ${data.message || "خطأ غير متوقع"}`);
          }
        }
      }
    } catch (err: any) {
      setTaskFinal(`❌ ${err.message || "تعذّر تنفيذ المهمة — تأكد أن الوكيل متصل ولديك اشتراك فعّال."}`);
    } finally {
      setTaskRunning(false);
    }
  };

  const fmtDate = (iso: string) => {
    try { return new Date(iso).toLocaleDateString("ar-DZ"); }
    catch { return iso; }
  };

  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      className="min-h-screen bg-slate-50 dark:bg-slate-950 p-6"
      dir="rtl"
    >
      <div className="max-w-5xl mx-auto space-y-6">

        {/* ── Hero ─────────────────────────────────────────── */}
        <motion.div variants={cardVariants} custom={0}
          className="rounded-3xl bg-gradient-to-l from-indigo-600 via-violet-600 to-purple-600 p-8 text-white shadow-xl shadow-violet-500/20">
          <div className="flex flex-col md:flex-row md:items-center gap-6">
            <div className="flex-1">
              <div className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-bold mb-3">
                <Bot className="w-3.5 h-3.5" /> وكيل سطح المكتب
              </div>
              <h1 className="text-3xl font-black mb-2">وكيل دليل الرقمنة</h1>
              <p className="text-white/80 text-sm leading-7 max-w-xl">
                برنامج Windows يعمل على حاسوب الإدارة: يربط المنصة بجهازك ليراقب مجلدات
                التقارير، يزامن ملفات Excel تلقائياً، وينفّذ المهام بدون رفع يدوي.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {FEATURES.slice(0, 3).map(f => (
                  <span key={f.label} className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-[11px] font-semibold">
                    <f.icon className="w-3 h-3" /> {f.label}
                  </span>
                ))}
              </div>
            </div>
            <div className="shrink-0 flex flex-col items-center gap-3">
              <div className="w-24 h-24 rounded-3xl bg-white/10 border border-white/20 flex items-center justify-center">
                <Laptop className="w-12 h-12 text-white" />
              </div>
              <Button
                onClick={downloadInstaller}
                disabled={downloading || installerReady === false}
                className="bg-white text-indigo-700 hover:bg-indigo-50 font-bold gap-2 px-6"
              >
                <Download className="w-4 h-4" />
                {downloading ? "جارٍ التحضير…" : "تحميل المثبّت"}
              </Button>
              <p className="text-[11px] text-white/60">Windows · ~80 MB · بدون متطلبات إضافية</p>
            </div>
          </div>
        </motion.div>

        {installerReady === false && (
          <motion.div variants={cardVariants} custom={1}
            className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 dark:border-amber-800 p-4 flex items-center gap-3">
            <AlertTriangle className="w-5 h-5 text-amber-500 shrink-0" />
            <p className="text-sm text-amber-800 dark:text-amber-300">
              المثبّت غير متوفر حالياً — حاول لاحقاً أو تواصل مع الدعم.
            </p>
          </motion.div>
        )}

        {/* ── AI Task console ──────────────────────────────── */}
        <motion.div variants={cardVariants} custom={1}>
          <Card className="border-0 shadow-lg overflow-hidden">
            <div className="bg-gradient-to-l from-indigo-600 via-violet-600 to-purple-600 px-5 py-4">
              <h3 className="font-bold text-white flex items-center gap-2">
                <Bot className="w-5 h-5" /> أوامر مباشرة للوكيل
              </h3>
              <p className="text-white/75 text-xs mt-1">
                اكتب أي مهمة بالعربي — الوكيل ينفذها على جهازك مباشرة (يتطلب اتصال الوكيل + اشتراك فعّال).
              </p>
            </div>
            <CardContent className="p-5 space-y-4">
              <div className="flex flex-col sm:flex-row gap-2">
                <Input
                  value={taskText}
                  onChange={e => setTaskText(e.target.value)}
                  onKeyDown={e => e.key === "Enter" && !e.shiftKey && runTask()}
                  placeholder="مثال: ادخل يوتيوب وابحث عن Valorant…"
                  className="flex-1 h-11 text-sm"
                  disabled={taskRunning}
                />
                <Button
                  onClick={() => runTask()}
                  disabled={taskRunning || !taskText.trim()}
                  className="h-11 px-6 bg-gradient-to-l from-indigo-600 to-violet-600 hover:from-indigo-700 hover:to-violet-700 text-white gap-2"
                >
                  {taskRunning ? (
                    <><span className="w-4 h-4 border-2 border-white/40 border-t-white rounded-full animate-spin" /> ينفّذ…</>
                  ) : (
                    <><Bot className="w-4 h-4" /> نفّذ المهمة</>
                  )}
                </Button>
              </div>

              <div className="flex flex-wrap gap-2">
                {SUGGESTED_TASKS.map(t => (
                  <button
                    key={t}
                    onClick={() => { setTaskText(t); runTask(t); }}
                    disabled={taskRunning}
                    className="rounded-full border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 px-3 py-1.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 transition disabled:opacity-50"
                  >
                    {t}
                  </button>
                ))}
              </div>

              {(taskSteps.length > 0 || taskRunning || taskFinal) && (
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 p-4 space-y-2">
                  <p className="text-[11px] font-bold text-slate-400 flex items-center gap-1.5">
                    <span className={`w-2 h-2 rounded-full ${taskRunning ? "bg-amber-400 animate-pulse" : "bg-emerald-400"}`} />
                    {taskRunning ? "الوكيل ينفّذ المهمة…" : "انتهى التنفيذ"}
                  </p>
                  {taskSteps.map((s, i) => (
                    <div key={i} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      {s.ok === undefined
                        ? <span className="w-3 h-3 rounded-full border-2 border-indigo-300 border-t-indigo-600 animate-spin shrink-0" />
                        : s.ok
                          ? <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                          : <AlertTriangle className="w-3.5 h-3.5 text-red-500 shrink-0" />}
                      <span>{s.label}</span>
                    </div>
                  ))}
                  {taskFinal && (
                    <div className="mt-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 p-3 text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-7">
                      {taskFinal}
                    </div>
                  )}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {/* ── Steps ────────────────────────────────────────── */}
        <motion.div variants={cardVariants} custom={1}>
          <h2 className="text-lg font-bold text-slate-800 dark:text-slate-100 mb-3 flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-500" /> خطوات الإعداد — 5 دقائق
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            {STEPS.map((s, i) => (
              <motion.div key={s.title} variants={cardVariants} custom={i + 2}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 relative overflow-hidden">
                <div className={`absolute top-0 right-0 left-0 h-1 bg-gradient-to-l ${s.color}`} />
                <div className="flex items-center gap-2 mb-2">
                  <span className="text-[10px] font-black text-slate-400">{i + 1}</span>
                  <div className={`w-8 h-8 rounded-xl bg-gradient-to-br ${s.color} flex items-center justify-center shadow`}>
                    <s.icon className="w-4 h-4 text-white" />
                  </div>
                </div>
                <p className="font-bold text-sm text-slate-800 dark:text-slate-100 mb-1">{s.title}</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-5">{s.desc}</p>
              </motion.div>
            ))}
          </div>
        </motion.div>

        <div className="grid gap-6 lg:grid-cols-2">
          {/* ── Server URL ─────────────────────────────────── */}
          <motion.div variants={cardVariants} custom={3}>
            <Card className="border-0 shadow-lg h-full">
              <CardContent className="p-5">
                <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2 mb-3">
                  <Server className="w-4 h-4 text-indigo-500" /> عنوان الخادم
                </h3>
                <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-3 py-2.5 flex items-center gap-2">
                  <span className="flex-1 truncate text-sm font-mono text-slate-700 dark:text-slate-200 text-left" dir="ltr">
                    {serverUrl}
                  </span>
                  <CopyButton text={serverUrl} label="نسخ" />
                </div>
                <p className="text-[11px] text-slate-400 mt-2">
                  الصقه في إعدادات الوكيل بعد التثبيت — هذا هو عنوان هذه المنصة.
                </p>
              </CardContent>
            </Card>
          </motion.div>

          {/* ── Features ───────────────────────────────────── */}
          <motion.div variants={cardVariants} custom={4}>
            <Card className="border-0 shadow-lg h-full">
              <CardContent className="p-5">
                <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2 mb-3">
                  <Shield className="w-4 h-4 text-emerald-500" /> ماذا يستطيع الوكيل؟
                </h3>
                <ul className="space-y-2">
                  {FEATURES.map(f => (
                    <li key={f.label} className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-300">
                      <f.icon className={`w-4 h-4 ${f.color} shrink-0`} />
                      {f.label}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          </motion.div>
        </div>

        {/* ── Tokens ───────────────────────────────────────── */}
        <motion.div variants={cardVariants} custom={5}>
          <Card className="border-0 shadow-lg">
            <CardContent className="p-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <h3 className="font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
                  <Key className="w-4 h-4 text-amber-500" /> رموز الأجهزة
                  <Badge variant="secondary" className="text-[10px]">{tokens.length}</Badge>
                </h3>
                <div className="flex items-center gap-2">
                  <Input
                    value={deviceName}
                    onChange={e => setDeviceName(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && createToken()}
                    placeholder="اسم الجهاز (مثال: حاسوب المدير)"
                    className="h-9 w-56 text-sm"
                  />
                  <Button onClick={createToken} disabled={creating || !deviceName.trim()} className="gap-1.5 h-9">
                    <Plus className="w-4 h-4" />
                    {creating ? "…" : "إنشاء رمز"}
                  </Button>
                </div>
              </div>

              {/* New token reveal */}
              {newToken && (
                <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }}
                  className="mb-4 rounded-xl border-2 border-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 p-4">
                  <p className="text-sm font-bold text-emerald-700 dark:text-emerald-300 mb-2 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4" /> الرمز الجديد — انسخه الآن، لن يظهر مرة أخرى
                  </p>
                  <div className="flex items-center gap-2">
                    <code className="flex-1 rounded-lg bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-800 px-3 py-2 text-sm font-mono text-slate-800 dark:text-slate-100 break-all" dir="ltr">
                      {showToken ? newToken : "••••••••••••••••••••••••••••••••"}
                    </code>
                    <Button size="sm" variant="outline" onClick={() => setShowToken(v => !v)} className="h-9">
                      {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </Button>
                    <CopyButton text={newToken} label="نسخ الرمز" />
                    <Button size="sm" variant="ghost" onClick={() => setNewToken(null)} className="h-9 text-xs">
                      إخفاء
                    </Button>
                  </div>
                </motion.div>
              )}

              {/* Tokens list */}
              {loadingTokens ? (
                <p className="text-sm text-slate-400 py-4 text-center">جارٍ التحميل…</p>
              ) : tokens.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center">
                  <Circle className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                  <p className="text-sm text-slate-500">لا توجد رموز بعد — أنشئ أول رمز لربط جهاز.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {tokens.map(t => (
                    <motion.div key={t.id} layout
                      className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/50 px-4 py-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 flex items-center justify-center shrink-0">
                          <Monitor className="w-4 h-4 text-white" />
                        </div>
                        <div className="min-w-0">
                          <p className="font-bold text-sm text-slate-800 dark:text-slate-100 truncate">{t.deviceName}</p>
                          <p className="text-[11px] text-slate-400">
                            أُنشئ {fmtDate(t.createdAt)}
                            {t.lastSeenAt && ` · آخر اتصال ${fmtDate(t.lastSeenAt)}`}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="sm" variant="outline"
                          onClick={() => pingAgent(t.id)}
                          disabled={pinging === t.id}
                          className="gap-1.5 h-8 text-xs"
                          title="اختبار الاتصال بالوكيل"
                        >
                          <Wifi className={`w-3.5 h-3.5 ${pinging === t.id ? "animate-pulse" : ""}`} />
                          {pinging === t.id ? "…" : "اختبار"}
                        </Button>
                        <Button
                          size="sm" variant="ghost"
                          onClick={() => revokeToken(t.id)}
                          disabled={revoking === t.id}
                          className="text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30 gap-1.5"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          {revoking === t.id ? "…" : "إلغاء"}
                        </Button>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </motion.div>

        {/* ── Requirements ─────────────────────────────────── */}
        <motion.div variants={cardVariants} custom={6}>
          <div className="rounded-2xl bg-slate-800 dark:bg-slate-900 p-5 flex flex-col sm:flex-row items-start sm:items-center gap-3">
            <Terminal className="w-5 h-5 text-emerald-400 shrink-0" />
            <p className="text-sm text-slate-300 leading-6">
              <span className="font-bold text-white">متطلبات:</span> جهاز Windows 10/11 ·
              صلاحيات مسؤول عند التثبيت · اتصال إنترنت دائم بالمنصة.
              الوكيل لا ينفّذ أي أمر غير مصرّح به — فقط المهام المعتمدة من الخادم.
            </p>
          </div>
        </motion.div>

      </div>
    </motion.div>
  );
}
