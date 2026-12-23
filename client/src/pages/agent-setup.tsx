import { useState, useEffect, useCallback } from "react";
import { useToast } from "@/hooks/use-toast";
import { motion, AnimatePresence } from "framer-motion";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Bot, Download, Key, Trash2, Copy, Check, Monitor, Wifi,
  FolderSync, Shield, RefreshCw, Plus, CheckCircle2,
  Terminal, AlertTriangle, Loader2, FileSpreadsheet,
} from "lucide-react";

const BASE = import.meta.env.BASE_URL;

const pageVariants = {
  initial: { opacity: 0, y: 16 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.4 } },
};

const cardVariants = {
  initial: { opacity: 0, y: 20, scale: 0.98 },
  animate: (i: number) => ({
    opacity: 1, y: 0, scale: 1,
    transition: { delay: i * 0.08, duration: 0.4 },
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
    color: "bg-blue-500",
    title: "حمّل ملف التثبيت",
    desc: "اضغط زر «تنزيل الوكيل» بالحصول على ملف Windows جاهز — لا يحتاج Node.js أو أي أدوات برمجة.",
  },
  {
    icon: Monitor,
    color: "bg-violet-500",
    title: "ثبّت وشغّل البرنامج",
    desc: "شغّل ملف التثبيت واتبع المعالج — سيُنشئ اختصاراً على سطح المكتب ويعمل من علبة النظام.",
  },
  {
    icon: Terminal,
    color: "bg-emerald-500",
    title: "أدخل عنوان الخادم",
    desc: "عند فتح الوكيل لأول مرة، الصق عنوان المنصة الظاهر في الصفحة (زر «نسخ الرابط»).",
  },
  {
    icon: Key,
    color: "bg-amber-500",
    title: "أنشئ رمزاً والصقه",
    desc: "أنشئ رمز وكيل للجهاز من القسم بالأسفل، ثم الصقه في شاشة دخول الوكيل واضغط «اتصال».",
  },
  {
    icon: FolderSync,
    color: "bg-cyan-500",
    title: "حدّد المجلدات المسموحة",
    desc: "من تبويب «الصلاحيات» داخل الوكيل، أضف المجلدات التي يُسمح له بمزامنة ملفات Excel منها.",
  },
];

const FEATURES = [
  { icon: FileSpreadsheet, color: "text-cyan-400",   label: "مزامنة ملفات Excel تلقائياً عند اكتشافها" },
  { icon: Shield,         color: "text-emerald-400", label: "وصول مقيّد بمجلدات محددة فقط" },
  { icon: Wifi,           color: "text-blue-400",    label: "اتصال دائم عبر WebSocket مع إعادة اتصال تلقائية" },
  { icon: Monitor,        color: "text-violet-400",  label: "يعمل في الخلفية من علبة النظام (System Tray)" },
  { icon: Shield,         color: "text-amber-400",   label: "الرمز مشفّر بـ Electron safeStorage" },
  { icon: RefreshCw,      color: "text-fuchsia-400", label: "تشغيل تلقائي عند بدء تشغيل Windows" },
];

function CopyButton({ text, label = "نسخ" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <Button size="sm" variant="ghost" onClick={copy} className="h-7 px-2 gap-1 text-xs shrink-0">
      {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
      {copied ? "تم" : label}
    </Button>
  );
}

export default function AgentSetupPage() {
  const { toast } = useToast();
  const [tokens, setTokens] = useState<AgentToken[]>([]);
  const [deviceName, setDeviceName] = useState("");
  const [creating, setCreating] = useState(false);
  const [newToken, setNewToken] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [loadingTokens, setLoadingTokens] = useState(true);

  // Installer availability
  const [checking, setChecking] = useState(false);
  const [installerReady, setInstallerReady] = useState<boolean | null>(null);

  const serverUrl =
    typeof window !== "undefined"
      ? window.location.origin
      : "https://dalilrakmana.onrender.com";

  useEffect(() => {
    fetch(`${BASE}api/agent/download`, { method: "HEAD", credentials: "include" })
      .then(r => setInstallerReady(r.ok))
      .catch(() => setInstallerReady(false));
  }, []);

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

  const handleDownload = async () => {
    setChecking(true);
    try {
      const res = await fetch(`${BASE}api/agent/download`, { credentials: "include" });
      if (res.ok) {
        const blob = await res.blob();
        const url  = URL.createObjectURL(blob);
        const a    = document.createElement("a");
        a.href     = url;
        a.download = "DalilRa9manaAgent-Setup.exe";
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      } else {
        const data = await res.json().catch(() => ({}));
        toast({
          title: "المثبّت غير متوفر",
          description: data?.message || "لم يتم بناء ملف التثبيت بعد على الخادم.",
          variant: "destructive",
        });
      }
    } catch {
      toast({ title: "خطأ في الاتصال", description: "تعذّر الوصول إلى الخادم.", variant: "destructive" });
    } finally {
      setChecking(false);
    }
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
      setDeviceName("");
      fetchTokens();
      toast({ title: "تم إنشاء الرمز بنجاح", description: "انسخه الآن — لن يُعرض مرة أخرى." });
    } catch (err: any) {
      toast({ title: "خطأ", description: err.message, variant: "destructive" });
    } finally {
      setCreating(false);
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

  const fmtDate = (iso: string) => {
    try { return new Date(iso).toLocaleDateString("ar-DZ"); }
    catch { return iso; }
  };

  const isOnline = (t: AgentToken) =>
    t.lastSeenAt && Date.now() - new Date(t.lastSeenAt).getTime() < 90_000;

  return (
    <motion.div
      variants={pageVariants}
      initial="initial"
      animate="animate"
      className="min-h-screen bg-[#020d1d] text-slate-100"
      dir="rtl"
    >
      {/* Browser-chrome style header */}
      <div className="h-11 border-b border-slate-700/80 bg-[#111d2d] px-3">
        <div className="mx-auto flex h-full max-w-[1600px] items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-slate-300">
            <div className="flex items-center gap-1.5">
              <div className="h-3 w-3 rounded-sm bg-red-500/90" />
              <div className="h-3 w-3 rounded-sm bg-yellow-400/90" />
              <div className="h-3 w-3 rounded-sm bg-green-500/90" />
            </div>
            <div className="ml-2 flex items-center gap-2 text-xs">
              <span className="text-slate-300">Gmail</span>
              <span className="text-slate-500">YouTube</span>
              <span className="text-slate-500">Maps</span>
            </div>
          </div>

          <div className="flex flex-1 items-center justify-center px-4">
            <div className="flex w-full max-w-[760px] items-center gap-2 rounded-md border border-slate-700/70 bg-[#1b2d43] px-2 py-1.5 text-xs text-slate-300">
              <span className="text-sky-300">🔒</span>
              <span className="truncate">{serverUrl}</span>
            </div>
          </div>

          <div className="flex items-center gap-2 text-slate-300">
            <div className="h-8 w-8 rounded-full bg-slate-700/80" />
            <div className="h-8 w-8 rounded-full bg-slate-700/80" />
            <div className="h-8 w-8 rounded-full bg-slate-700/80" />
          </div>
        </div>
      </div>

      <div className="relative min-h-[calc(100vh-44px)] bg-[#020d1d] px-4 pb-10 pt-6">
        <div className="absolute inset-0 opacity-25" style={{
          backgroundImage: "radial-gradient(circle at 1px 1px, rgba(96,165,250,0.12) 1px, transparent 0)",
          backgroundSize: "22px 22px",
        }} />

        <div className="relative mx-auto max-w-[1100px] space-y-5">

          {/* ── Hero / Download ─────────────────────────────────────────── */}
          <motion.div variants={cardVariants} custom={0}>
            <Card className="border-blue-500/20 bg-[#081b30]/95">
              <CardHeader className="pb-2">
                <div className="flex items-center justify-between">
                  <CardTitle className="flex items-center gap-2 text-xl">
                    <Bot className="h-6 w-6 text-blue-400" />
                    تثبيت وكيل دليل الرقمنة
                  </CardTitle>
                  <Badge className="bg-blue-500/15 text-blue-300 border border-blue-500/30">Windows</Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <p className="text-sm leading-7 text-slate-300">
                  الوكيل المكتبي يعمل على حاسوب الإدارة ويربطه بالمنصة: مزامنة ملفات Excel تلقائياً،
                  تنفيذ مهام مجدولة، وإدارة الملفات — كل ذلك بأمان وبدون رفع يدوي.
                </p>

                {/* Server URL */}
                <div className="rounded-xl border border-slate-700/70 bg-[#0d1d2d] p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-sm font-bold text-slate-200">عنوان الخادم (تحتاجه عند أول تشغيل)</span>
                    <CopyButton text={serverUrl} label="نسخ الرابط" />
                  </div>
                  <div className="flex items-center gap-2 rounded-lg border border-slate-700 bg-[#091a2d] px-3 py-2.5">
                    <span className="text-sky-300">🔒</span>
                    <span className="flex-1 truncate text-left text-sm text-slate-100" dir="ltr">{serverUrl}</span>
                  </div>
                </div>

                {/* Download button */}
                <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 p-5 text-center space-y-3">
                  {installerReady === false && (
                    <div className="mx-auto flex max-w-md items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-right">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
                      <p className="text-xs leading-5 text-amber-200">
                        ملف التثبيت غير موجود على الخادم حالياً. تأكد من نشر مجلد <code className="font-mono">agent/dist</code> مع التطبيق.
                      </p>
                    </div>
                  )}
                  <Button
                    onClick={handleDownload}
                    disabled={checking || installerReady === false}
                    size="lg"
                    className="bg-blue-600 px-8 text-base font-bold text-white hover:bg-blue-500"
                  >
                    {checking ? <Loader2 className="ml-2 h-5 w-5 animate-spin" /> : <Download className="ml-2 h-5 w-5" />}
                    {checking ? "جارٍ التحضير…" : "تنزيل مثبّت الوكيل (Windows 64-bit)"}
                  </Button>
                  <p className="text-[11px] text-muted-foreground">
                    Electron · ملف واحد · حجم ≈ 80 MB · لا يتطلب أي برامج إضافية
                  </p>
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* ── Steps ───────────────────────────────────────────────────── */}
          <motion.div variants={cardVariants} custom={1}>
            <Card className="border-slate-700/60 bg-[#081b30]/80">
              <CardHeader className="pb-3">
                <CardTitle className="text-lg">خطوات التثبيت</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-1">
                  {STEPS.map((step, i) => (
                    <div key={step.title} className="flex items-start gap-4 rounded-xl p-3 transition-colors hover:bg-white/[0.03]">
                      <div className="flex flex-col items-center">
                        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${step.color} text-white shadow-lg`}>
                          <step.icon className="h-5 w-5" />
                        </div>
                        {i < STEPS.length - 1 && (
                          <div className="mt-1 w-px flex-1 bg-slate-700/60" style={{ minHeight: 24 }} />
                        )}
                      </div>
                      <div className="pb-4 pt-1.5">
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-bold text-slate-500">{i + 1}</span>
                          <h3 className="font-bold text-slate-100">{step.title}</h3>
                        </div>
                        <p className="mt-1 text-sm leading-6 text-slate-400">{step.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* ── Features ────────────────────────────────────────────────── */}
          <motion.div variants={cardVariants} custom={2}>
            <Card className="border-slate-700/60 bg-[#081b30]/80">
              <CardHeader className="pb-3">
                <CardTitle className="text-lg">ماذا يقدم الوكيل؟</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {FEATURES.map((f) => (
                    <div key={f.label} className="flex items-start gap-3 rounded-xl border border-slate-700/50 bg-[#0b1f33] p-3.5">
                      <f.icon className={`mt-0.5 h-5 w-5 shrink-0 ${f.color}`} />
                      <span className="text-sm leading-6 text-slate-300">{f.label}</span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* ── Agent tokens ────────────────────────────────────────────── */}
          <motion.div variants={cardVariants} custom={3}>
            <Card className="border-slate-700/60 bg-[#081b30]/80">
              <CardHeader className="pb-3">
                <CardTitle className="flex items-center gap-2 text-lg">
                  <Key className="h-5 w-5 text-emerald-400" />
                  رموز الوكيل (Agent Tokens)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                {/* Create token */}
                <div className="rounded-xl border border-slate-700/60 bg-[#0b1f33] p-4">
                  <label className="mb-2 block text-sm font-bold text-slate-200">
                    اسم الجهاز
                  </label>
                  <div className="flex gap-2">
                    <Input
                      value={deviceName}
                      onChange={e => setDeviceName(e.target.value)}
                      onKeyDown={e => e.key === "Enter" && createToken()}
                      placeholder="مثال: حاسوب إدارة القسم"
                      className="bg-[#091a2d] border-slate-700 text-slate-100"
                    />
                    <Button
                      onClick={createToken}
                      disabled={creating || !deviceName.trim()}
                      className="shrink-0 bg-emerald-600 px-5 font-bold text-white hover:bg-emerald-500"
                    >
                      {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="ml-1 h-4 w-4" />}
                      إنشاء رمز
                    </Button>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    أنشئ رمزاً واحداً لكل جهاز — ستحتاجه مرة واحدة فقط عند أول تشغيل للوكيل.
                  </p>
                </div>

                {/* New token (shown once) */}
                <AnimatePresence>
                  {newToken && (
                    <motion.div
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                      className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-4"
                    >
                      <div className="mb-2 flex items-center gap-2 text-sm font-bold text-emerald-300">
                        <CheckCircle2 className="h-4 w-4" />
                        الرمز الجديد — انسخه الآن، لن يُعرض مرة أخرى
                      </div>
                      <div className="flex items-center gap-2 rounded-lg border border-emerald-500/30 bg-[#091a2d] px-3 py-2.5" dir="ltr">
                        <code className="flex-1 truncate font-mono text-sm text-emerald-200">{newToken}</code>
                        <CopyButton text={newToken} />
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                {/* Tokens list */}
                <div className="space-y-2">
                  <div className="text-sm font-bold text-slate-300">الأجهزة المرتبطة</div>
                  {loadingTokens ? (
                    <div className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
                      <Loader2 className="h-4 w-4 animate-spin" /> جارٍ التحميل…
                    </div>
                  ) : tokens.length === 0 ? (
                    <div className="rounded-xl border border-dashed border-slate-700 p-6 text-center text-sm text-muted-foreground">
                      لا توجد رموز بعد — أنشئ أول رمز من الأعلى.
                    </div>
                  ) : (
                    tokens.map(t => (
                      <div key={t.id} className="flex items-center gap-3 rounded-xl border border-slate-700/50 bg-[#0b1f33] p-3.5">
                        <div className={`h-2.5 w-2.5 rounded-full ${isOnline(t) ? "bg-emerald-400 animate-pulse" : "bg-slate-600"}`} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="truncate font-bold text-slate-100">{t.deviceName}</span>
                            {isOnline(t) && <Badge className="bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[10px]">متصل</Badge>}
                          </div>
                          <div className="mt-0.5 text-xs text-muted-foreground">
                            أُنشئ {fmtDate(t.createdAt)}
                            {t.lastSeenAt && ` · آخر ظهور ${fmtDate(t.lastSeenAt)}`}
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => revokeToken(t.id)}
                          disabled={revoking === t.id}
                          className="h-8 px-2 text-rose-400 hover:bg-rose-500/10 hover:text-rose-300"
                        >
                          {revoking === t.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                        </Button>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          </motion.div>

          {/* Security note */}
          <motion.div variants={cardVariants} custom={4}>
            <div className="flex items-start gap-3 rounded-xl border border-slate-700/50 bg-[#0b1f33]/60 p-4 text-sm leading-6 text-slate-400">
              <Shield className="mt-1 h-4 w-4 shrink-0 text-slate-500" />
              <p>
                الوكيل لا ينفّذ أي أوامر عشوائية — يعمل فقط على المهام المعتمدة مسبقاً،
                ومحدود بالمجلدات التي تسمح بها، وتُخزَّن رموزه مشفّرة على الجهاز.
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </motion.div>
  );
}
